'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const api = RtkLogCheck;
  const states = ['fixed','float','other','none'];
  let lang = 0, filter = 'all', page = 0, job = 0;
  let source = { kind:'demoName', text:DEMO_LOG };
  let report = api.analyze(DEMO_LOG), limits = {...api.DEFAULTS};
  const t = key => labels[key][lang];
  const show = (n, suffix = '') => n == null ? '—' : n.toLocaleString(lang ? 'en-US' : 'zh-CN',
    { maximumFractionDigits: 6 }) + suffix;
  const withSeconds = n => show(n, ' s');
  const size = 8;
  const icon = key => '<svg aria-hidden="true"><use href="#' + key + '"/></svg>';
  const num = key => report.issueCounts[key] || 0;

  // Only program-owned labels, numeric fields and constant codes reach markup.
  // The log and the selected filename are never interpolated into the DOM.
  function metric(name, symbol, amount, unit, caption) {
    return '<article class="metric"><div class="metrichead">' + t(name) + icon(symbol) +
      '</div><div class="big">' + amount + '<small>' + unit + '</small></div>' +
      '<div class="caption">' + caption + '</div></article>';
  }

  function overview() {
    const r = report, g = r.gga;
    byId('source').textContent = t(source.kind);
    byId('source').classList.toggle('real',source.kind !== 'demoName');
    byId('demo').disabled = source.kind === 'demoName';
    byId('info').textContent = show(r.lines) + (lang ? ' lines' : ' 行') + '  ·  GGA ' +
      show(g.count) + '  /  RMC ' + show(r.rmc.count) + '  /  GST ' + show(r.gst.count);
    const pct = g.fixedPercent == null ? '—' : g.fixedPercent.toFixed(1);
    byId('metrics').innerHTML = [
      metric('rate','target',pct,g.count ? '%' : '',show(g.fixed) + ' / ' + show(g.count) + ' ' + t('metric1')),
      metric('drops','wave',show(g.drops),t('n'),show(num('NO_FIX')) + ' ' + t('metric2')),
      metric('maxGap','clock',show(g.maxGap),g.maxGap == null ? '' : 's',
        lang ? 'Over ' + limits.gap + ' s: ' + show(num('GAP')) : show(num('GAP')) + ' 次间隔超过 ' + limits.gap + ' 秒'),
      metric('check','shield',show(r.checksumErrors),t('unit'),show(r.rejected) + ' ' + t('metric4'))
    ].join('');
    const stats = [
      [t('allLines'),show(r.lines)],[t('recv'),show(r.recognized)],[t('unsupported'),show(r.unsupported)],
      [t('ignored'),show(r.ignored)],[t('minSv'),show(g.minSatellites)],[t('maxAge'),withSeconds(g.maxAge)],
      [t('maxHdop'),show(g.maxHdop)],[t('gst'),show(r.gst.maxHorizontalSigma,' m')],
      ['RMC · V',show(r.rmc.void)],[t('limit'),withSeconds(limits.gap)],[t('limitAge'),withSeconds(limits.age)],
      [lang ? 'HDOP threshold' : 'HDOP 阈值',show(limits.hdop)]
    ];
    byId('stats').innerHTML = stats.map(([key,v])=>'<div><dt>'+key+'</dt><dd>'+v+'</dd></div>').join('');
  }

  function plot() {
    const bins = report.bins, g = report.gga, el = byId('plot');
    byId('legend').innerHTML = states.map(k =>
      '<span class="key"><i style="background:var(--' + k + ')"></i>' + t(k) + ' <b>' +
      show(g[k]) + '</b></span>').join('');
    byId('axis').textContent = t('axis');
    byId('inspect').textContent = bins.length ? t('hover') : '';
    el.setAttribute('aria-label',states.map(k => t(k) + ' ' + g[k]).join(', '));
    if (!bins.length) { el.innerHTML = '<div class="empty">' + t('noPlot') + '</div>'; return; }
    const width = Math.max(el.clientWidth, 200), left = lang ? 52 : 50;
    const step = (width - left) / bins.length;
    let svg = '<svg aria-hidden="true" viewBox="0 0 ' + width + ' 104" preserveAspectRatio="none">';
    states.forEach((k,j) => {
      const y = 13 + j * 26;
      svg += '<text x="0" y="' + (y + 4) + '">' + t(k) + '</text><path stroke="#426065" stroke-dasharray="3 4" stroke-width=".8" d="M' + left + ' ' + y + 'H' + width + '"/>';
    });
    bins.forEach((b,i) => {
      const x = left + i * step, gap = Math.min(step * .23, 2);
      states.forEach((k,j) => {
        if (!b[k]) return;
        const h = 4 + 14 * b[k] / b.count;
        svg += '<rect x="' + (x + gap/2) + '" y="' + (13 + j*26 - h/2) + '" width="' +
          (step-gap) + '" height="' + h + '" rx="' + Math.min(2,step/3) +
          '" fill="var(--' + k + ')"/>';
      });
      svg += '<rect class="bucket" data-index="' + i + '" x="' + x + '" width="' + step +
        '" height="104" fill="transparent"/>';
    });
    el.innerHTML = svg + '</svg>';
  }

  byId('plot').onpointermove = e => {
    const b = report.bins[e.target.dataset.index];
    if (!b) return;
    byId('inspect').textContent = 'GGA #' + b.first + (b.last === b.first ? '' : '–' + b.last) +
      '  ·  ' + states.filter(k => b[k]).map(k => t(k) + ' ' + b[k]).join(' / ');
  };
  byId('plot').onpointerleave = () => { byId('inspect').textContent = report.bins.length ? t('hover') : ''; };
  new ResizeObserver(plot).observe(byId('plot'));

  function table() {
    const colors = { signal:'#d58b20', timing:'#357fd1', integrity:'#d75d4c' };
    byId('count').textContent = show(report.issueTotal);
    const cols = ['all','signal','timing','integrity'];
    byId('filters').innerHTML = cols.map(k=>{
      const n = Object.entries(report.issueCounts).reduce((s,[code,v]) =>
        s + (k === 'all' || findings[code][0] === k ? v : 0), 0);
      return '<button data-filter="' + k + '" aria-pressed="' + (k === filter) + '">' + t(k) + ' ' + show(n) + '</button>';
    }).join('');
    const list = report.issues.filter(d => filter === 'all' || findings[d.code][0] === filter);
    const pages = Math.max(1, Math.ceil(list.length/size));
    page = Math.min(page,pages-1);
    const rows = list.slice(page*size,page*size+size).map(d => {
      const x = findings[d.code];
      let v = show(d.value, ['AGE','GAP','REVERSED','DUPLICATE'].includes(d.code) ? ' s' : '');
      if (d.code === 'FIX_LOST') v = '4 → ' + d.value;
      const n = ['NO_GGA','NO_FIXED'].includes(d.code) ? '—' : show(d.line);
      return '<tr><td>' + n + '</td><td title="' + d.code + '"><i class="dot" style="background:' +
        colors[x[0]] + '"></i>' + x[lang+1] + '</td><td>' + v + '</td><td>' + x[lang+3] + '</td></tr>';
    });
    byId('rows').innerHTML = rows.join('') || '<tr><td colspan="4">' +
      t(report.truncated ? 'sparse' : report.issueTotal ? 'ok' : 'allGood') + '</td></tr>';
    byId('pagebuttons').hidden = pages <= 1;
    byId('prev').disabled = page <= 0;
    byId('next').disabled = page >= pages-1;
    byId('page').textContent = (page+1) + ' / ' + pages;
    byId('notes').textContent = (report.truncated ? t('sparse') + ' ' : '') + t('hintReport');
  }

  function status(key) {
    byId('status').hidden = !key;
    byId('status').textContent = key ? t(key) : '';
  }
  function render() {
    document.documentElement.lang = lang ? 'en' : 'zh-CN';
    document.title = 'RTK Log Check · ' + t('title');
    document.querySelectorAll('[data-i]').forEach(el => { el.textContent = t(el.dataset.i); });
    byId('language').textContent = lang ? '中文' : 'EN';
    byId('prev').setAttribute('aria-label',t('prev'));
    byId('next').setAttribute('aria-label',t('next'));
    byId('ver').textContent = 'RTK Log Check  v' + api.VERSION;
    overview(); plot(); table(); status(report.gga.count ? '' : 'invalid');
  }
  async function load(input, next = limits) {
    const current = ++job;
    status('working');
    try {
      const reader = api.stream(next);
      if (input.file) {
        const decoder = new TextDecoder('utf-8');
        const step = 512 * 1024;
        for (let start = 0; start < input.file.size; start += step) {
          const data = await input.file.slice(start,start+step).arrayBuffer();
          if (current !== job) return;
          reader.write(decoder.decode(data,{stream:true}));
        }
        reader.write(decoder.decode());
      } else reader.write(input.text);
      if (current !== job) return;
      report = reader.finish();
      limits = next;
      source = input;
      page = 0; filter = 'all'; render();
    } catch { if (current === job) status('error'); }
  }
  function save(format) {
    const json = format === 'json';
    const data = json ? JSON.stringify(report,null,2) : api.csv(report);
    const url = URL.createObjectURL(new Blob([data], {type:json ? 'application/json' : 'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = (source.kind === 'demoName' ? 'rtk-demo' : 'rtk-report') + '.' + format;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  function inputs(values) {
    byId('inputs').innerHTML = Object.keys(api.DEFAULTS).map(k=>'<label>' + t(k) +
      '<input type="number" required min="0.000001" max="1000000" step="any" id="limit-' + k +
      '" value="' + values[k] + '"></label>').join('');
  }
  byId('language').onclick = () => { lang = 1-lang; render(); };
  byId('pick').onclick = () => byId('log').click();
  byId('log').onchange = e => {
    const file = e.target.files[0]; e.target.value = '';
    if (file) load({kind:'fileName', file});
  };
  byId('paste').onclick = () => { byId('pasteBox').showModal(); byId('raw').focus(); };
  byId('read').onclick = () => {
    const text = byId('raw').value;
    byId('pasteBox').close(); load({kind:'textName',text});
  };
  byId('pasteBox').onclose = () => { byId('raw').value = ''; };
  byId('demo').onclick = () => load({kind:'demoName',text:DEMO_LOG});
  byId('tune').onclick = () => { inputs(limits); byId('tuneBox').showModal(); };
  byId('reset').onclick = () => inputs(api.DEFAULTS);
  byId('apply').onclick = () => {
    const next = {};
    for (const k of Object.keys(api.DEFAULTS)) {
      const el = byId('limit-' + k);
      if (!el.reportValidity()) return;
      next[k] = el.valueAsNumber;
    }
    byId('tuneBox').close(); load(source,next);
  };
  document.querySelectorAll('.close').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  byId('filters').onclick = e => {
    if (!e.target.dataset.filter) return;
    filter = e.target.dataset.filter; page = 0; table();
    byId('filters').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  };
  byId('prev').onclick = () => { if (page > 0) page--; table(); };
  byId('next').onclick = () => { page++; table(); };
  byId('json').onclick = () => save('json');
  byId('csv').onclick = () => save('csv');
  window.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); byId('overlay').hidden = false;
  });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) byId('overlay').hidden = true; });
  window.addEventListener('drop', e => {
    e.preventDefault(); byId('overlay').hidden = true;
    if (e.dataTransfer.files.length !== 1) { status('one'); return; }
    load({kind:'fileName',file:e.dataTransfer.files[0]});
  });
  render();
})();
