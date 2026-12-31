'use strict';

// One implementation for the offline page and the Node.js CLI.
const RtkLogCheck = (() => {
  const VERSION = '0.2.0';
  const DEFAULTS = Object.freeze({ gap: 2, age: 5, hdop: 2 });
  const DETAIL_LIMIT = 500;
  const MAX_LINE = 65536;
  const MAX_BINS = 240;

  function checksum(body) {
    let value = 0;
    for (let i = 0; i < body.length; i++) value ^= body.charCodeAt(i);
    return value.toString(16).toUpperCase().padStart(2, '0');
  }

  function utc(value) {
    if (!/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?:\.\d{1,6})?$/.test(value)) return null;
    return Math.round((Number(value.slice(0, 2)) * 3600 +
      Number(value.slice(2, 4)) * 60 + Number(value.slice(4))) * 1e6);
  }

  function angle(value, side, lat) {
    const shape = lat ? /^\d{4}(?:\.\d+)?$/ : /^\d{5}(?:\.\d+)?$/;
    if (!shape.test(value) || !(lat ? /^[NS]$/ : /^[EW]$/).test(side)) return false;
    const n = lat ? 2 : 3;
    const deg = Number(value.slice(0, n)), min = Number(value.slice(n));
    const bound = lat ? 90 : 180;
    return min < 60 && (deg < bound || (deg === bound && min === 0));
  }

  function position(fields, index) {
    return angle(fields[index], fields[index + 1], true) &&
      angle(fields[index + 2], fields[index + 3], false);
  }

  function decimal(value) {
    return /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) &&
      Number(value) <= 1e6;
  }

  // Keep a bounded overview even for long sessions. Adjacent buckets retain
  // all four counts so a short loss of fix survives downsampling.
  function timeline() {
    let width = 1, bins = [];
    function push(key, line, number) {
      if (bins.length === MAX_BINS && bins.at(-1).count === width) {
        const merged = [];
        for (let i = 0; i < bins.length; i += 2) {
          const a = bins[i], b = bins[i + 1];
          for (const k of ['count', 'fixed', 'float', 'other', 'none']) a[k] += b[k];
          a.last = b.last;
          a.lastLine = b.lastLine;
          merged.push(a);
        }
        bins = merged;
        width *= 2;
      }
      if (!bins.length || bins.at(-1).count === width) {
        bins.push({ first: number, last: number, line, lastLine: line, count: 0, fixed: 0, float: 0, other: 0, none: 0 });
      }
      const bin = bins.at(-1);
      bin[key]++;
      bin.count++;
      bin.last = number;
      bin.lastLine = line;
    }
    return { push, get: () => bins };
  }

  // A loss begins at the first accepted non-fixed GGA after quality 4.
  // Count transitions even with incomplete timing, but never invent a duration.
  function trackRecovery(data) {
    let active = null, elapsed = 0, reason = null;
    function interrupt(why) {
      if (active && !reason) reason = why;
    }
    function record(line, key, previousKey, micros, discontinuity) {
      if (active) {
        if (discontinuity) interrupt(discontinuity);
        if (!reason) elapsed += micros;
        if (key !== 'fixed') { active.samples++; return; }
        active.recoveredLine = line;
        active.reason = reason;
        data.recovered++;
        data.openFromLine = null;
        if (!reason) {
          active.seconds = elapsed / 1e6;
          data.timed++;
          data.longestSeconds = Math.max(data.longestSeconds ?? 0, active.seconds);
        }
        active = null;
      } else if (previousKey === 'fixed' && key !== 'fixed') {
        // The interval *before* the first non-fixed sample is outside the
        // measured window. A gap there must not inflate the recovery time.
        active = { lostLine: line, recoveredLine: null, samples: 1, seconds: null,
          reason: 'open', gapBeforeLoss: discontinuity === 'gap' };
        data.openFromLine = line;
        elapsed = 0;
        reason = null;
        if (data.episodes.length < DETAIL_LIMIT) data.episodes.push(active);
        else data.truncated = true;
      }
    }
    return { record, interrupt };
  }

  function create(options = {}) {
    const onIssue = options.onIssue;
    if (onIssue !== undefined && typeof onIssue !== 'function') throw new TypeError('onIssue');
    const thresholds = {};
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      const v = options[key] === undefined ? fallback : options[key];
      if (!Number.isFinite(v) || v <= 0 || v > 1e6) throw new RangeError(key);
      thresholds[key] = v;
    }
    const report = {
      version: VERSION, thresholds, lines: 0, ignoredLines: 0, unsupported: 0,
      recognized: 0, rejected: 0, checksumErrors: 0,
      gga: { count: 0, fixed: 0, float: 0, other: 0, none: 0, fixedPercent: null,
        drops: 0, maxGap: null, maxAge: null, maxHdop: null, minSatellites: null },
      rmc: { count: 0, void: 0 }, gst: { count: 0, maxHorizontalSigma: null },
      recovery: { recovered: 0, timed: 0, longestSeconds: null, openFromLine: null,
        episodes: [], truncated: false },
      issueCounts: {}, issueRanges: {}, issueTotal: 0, issues: [], truncated: false, bins: []
    };
    const g = report.gga;
    const plot = timeline();
    const recovery = trackRecovery(report.recovery);
    let previous = null, lastQuality = null, finished = false;
    function issue(code, value = null) {
      report.issueCounts[code] = (report.issueCounts[code] || 0) + 1;
      const range = report.issueRanges[code] ??= {first: report.lines, last: report.lines};
      range.last = report.lines;
      report.issueTotal++;
      if (onIssue) onIssue({ line: report.lines, code, value });
      if (report.issues.length < DETAIL_LIMIT) {
        report.issues.push({ line: report.lines, code, value });
      } else report.truncated = true;
    }
    function reject(code) {
      report.rejected++;
      if (code === 'CHECKSUM' || code === 'NO_CHECKSUM') report.checksumErrors++;
      issue(code);
    }
    function quality(f, t) {
      if (f.length < 9 || !/^[0-9]$/.test(f[6])) return reject('FIELDS');
      const q = Number(f[6]);
      if (q && !position(f, 2)) return reject('POSITION');
      if ((f[7] && !/^\d{1,3}$/.test(f[7])) || (f[8] && !decimal(f[8])) ||
          (f[13] && !decimal(f[13]))) return reject('FIELDS');
      const key = q === 4 ? 'fixed' : q === 5 ? 'float' : q === 0 ? 'none' : 'other';
      g.count++;
      g[key]++;
      plot.push(key, report.lines, g.count);
      let dt = 0, discontinuity = null;
      if (previous !== null) {
        // Time-of-day only. Assume a backward jump > 12 h crosses midnight.
        dt = t - previous;
        if (dt < -43200e6) dt += 86400e6;
        const seconds = dt / 1e6;
        if (dt <= 0) {
          discontinuity = 'order';
          issue(dt < 0 ? 'REVERSED' : 'DUPLICATE', seconds);
        }
        else {
          g.maxGap = Math.max(g.maxGap ?? 0, seconds);
          if (seconds > thresholds.gap) { discontinuity = 'gap'; issue('GAP', seconds); }
        }
      }
      recovery.record(report.lines, key, lastQuality, dt, discontinuity);
      previous = t;
      if (lastQuality === 'fixed' && key !== 'fixed') { g.drops++; issue('FIX_LOST', q); }
      if (key === 'none' && lastQuality !== 'none') issue('NO_FIX');
      lastQuality = key;
      if (f[7]) g.minSatellites = Math.min(g.minSatellites ?? Infinity, Number(f[7]));
      if (f[8]) {
        const hdop = Number(f[8]);
        g.maxHdop = Math.max(g.maxHdop ?? 0, hdop);
        if (hdop > thresholds.hdop) issue('HDOP', hdop);
      }
      if (f[13]) {
        const age = Number(f[13]);
        g.maxAge = Math.max(g.maxAge ?? 0, age);
        if (age > thresholds.age) issue('AGE', age);
      }
    }

    function sentence(raw) {
      const id = /^\$[A-Z]{2}(GGA|RMC|GST)(?=,|\*|$)/.exec(raw);
      if (!id) { report.unsupported++; return; }
      report.recognized++;
      const star = raw.indexOf('*');
      if (star < 0) return reject('NO_CHECKSUM');
      const body = raw.slice(1, star), stamp = raw.slice(star + 1);
      if (!/^[\x20-\x7e]+$/.test(body) || !/^[\dA-Fa-f]{2}$/.test(stamp) ||
          checksum(body) !== stamp.toUpperCase()) return reject('CHECKSUM');
      const f = body.split(',');
      const t = utc(f[1]);
      if (t === null) return reject('TIME');
      if (id[1] === 'GGA') return quality(f, t);
      if (id[1] === 'RMC') {
        if (f.length < 10 || !/^[AV]$/.test(f[2])) return reject('FIELDS');
        if (f[2] === 'A' && !position(f, 3)) return reject('POSITION');
        report.rmc.count++;
        if (f[2] === 'V') { report.rmc.void++; issue('RMC_VOID'); }
        return;
      }
      if (f.length < 9 || !decimal(f[6]) || !decimal(f[7])) return reject('FIELDS');
      report.gst.count++;
      const sigma = Math.hypot(Number(f[6]), Number(f[7]));
      report.gst.maxHorizontalSigma = Math.max(report.gst.maxHorizontalSigma ?? 0,
        Number(sigma.toFixed(6)));
    }

    function line(value) {
      if (finished) throw new Error('Analysis already finalized');
      report.lines++;
      if (value === null || value.length > MAX_LINE) {
        recovery.interrupt('missing'); issue('LONG_LINE'); return;
      }
      const start = value.indexOf('$');
      if (start < 0) { report.ignoredLines++; return; }
      const parts = value.slice(start + 1).split('$');
      for (const part of parts) {
        const before = report.rejected;
        sentence('$' + part.trimEnd());
        if (report.rejected !== before && /^[A-Z]{2}GGA/.test(part)) recovery.interrupt('missing');
      }
    }

    function finish() {
      if (!finished) {
        if (!g.count) issue('NO_GGA');
        else {
          g.fixedPercent = Number((g.fixed * 100 / g.count).toFixed(4));
          if (!g.fixed) issue('NO_FIXED');
        }
        report.bins = plot.get();
        finished = true;
      }
      return report;
    }
    return { line, finish };
  }

  // Stream UTF-8 text in arbitrary chunks. CR, LF and CRLF each count once.
  function stream(options) {
    const checker = create(options);
    let partial = '', overflow = false, afterCR = false, done = false;
    function append(s) {
      if (partial.length + s.length > MAX_LINE) overflow = true;
      if (!overflow) partial += s;
    }
    function flush() {
      checker.line(overflow ? null : partial);
      partial = ''; overflow = false;
    }
    function write(chunk) {
      if (done) throw new Error('Analysis already finalized');
      if (!chunk.length) return;
      let start = afterCR && chunk[0] === '\n' ? 1 : 0;
      afterCR = false;
      for (let i = start; i < chunk.length; i++) {
        if (chunk[i] !== '\r' && chunk[i] !== '\n') continue;
        append(chunk.slice(start, i));
        flush();
        if (chunk[i] === '\r') {
          if (i === chunk.length - 1) afterCR = true;
          else if (chunk[i + 1] === '\n') i++;
        }
        start = i + 1;
      }
      append(chunk.slice(start));
    }
    function finish() {
      if (!done && (partial.length || overflow)) flush();
      done = true;
      return checker.finish();
    }
    return { write, finish };
  }

  function analyze(text, options) {
    const reader = stream(options);
    reader.write(text);
    return reader.finish();
  }

  const CSV_HEADER = 'line,code,value\r\n';
  const csvRow = ({line, code, value}) => [line, code, value].join(',') + '\r\n';
  const csv = report => CSV_HEADER + report.issues.map(csvRow).join('');

  return { VERSION, DEFAULTS, DETAIL_LIMIT, create, stream, analyze, checksum, csv, csvRow, CSV_HEADER };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RtkLogCheck;
