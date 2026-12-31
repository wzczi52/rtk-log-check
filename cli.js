#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { VERSION, DEFAULTS, stream, csv } = require('./src/analyzer.js');

const help = [
  'rtk-log-check ' + VERSION,
  'Usage: node cli.js [options] <file | ->',
  '  --gap SEC     Flag GGA intervals above this value (default 2)',
  '  --age SEC     Flag correction age above this value (default 5)',
  '  --hdop VALUE  Flag HDOP above this value (default 2)',
  '  --json        Full summary and first 500 findings',
  '  --csv         First 500 findings only (line,code,value)',
  '  --strict      Exit 1 on any finding; otherwise 0 if GGA is usable',
  '  -h, --help    Show help. Use - to read UTF-8 from standard input.',
  'Exit 2 indicates an input error, bad arguments or no usable GGA.'
].join('\n');

async function run() {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: {
      gap: {type:'string'}, age: {type:'string'}, hdop: {type:'string'},
      json: {type:'boolean'}, csv: {type:'boolean'}, strict: {type:'boolean'},
      help: {type:'boolean', short:'h'}, version:{type:'boolean'}
    }});
  } catch { console.error(help); return 2; }
  const { values, positionals } = args;
  if (values.help) { console.log(help); return 0; }
  if (values.version) { console.log(VERSION); return 0; }
  if (positionals.length !== 1 || (values.csv && values.json)) { console.error(help); return 2; }
  const limits = {};
  for (const k of Object.keys(DEFAULTS)) if (values[k] !== undefined) limits[k] = Number(values[k]);
  let reader;
  try { reader = stream(limits); }
  catch { console.error('Thresholds must be positive numbers no greater than 1000000.'); return 2; }
  const source = positionals[0] === '-' ? process.stdin : fs.createReadStream(positionals[0]);
  source.setEncoding('utf8');
  try { for await (const chunk of source) reader.write(chunk); }
  catch { console.error('Could not read input. Check the path and permissions.'); return 2; }
  const r = reader.finish(), g = r.gga;
  if (values.json) console.log(JSON.stringify(r, null, 2));
  else if (values.csv) {
    process.stdout.write(csv(r));
    if (r.truncated) console.error('CSV limited to the first 500 findings. Use --json for full counts.');
  } else {
    console.log('RTK Log Check ' + VERSION + '  |  ' + r.lines + ' lines');
    console.log('GGA ' + g.count + '  |  fixed ' + g.fixed + ' (' +
      (g.fixedPercent === null ? 'n/a' : g.fixedPercent + '%') + ')  |  float ' +
      g.float + '  |  other ' + g.other + '  |  no fix ' + g.none);
    console.log('Fix losses ' + g.drops + '  |  max interval (s) ' + (g.maxGap ?? 'n/a') +
      '  |  max correction age (s) ' + (g.maxAge ?? 'n/a') + '  |  max HDOP ' + (g.maxHdop ?? 'n/a'));
    console.log('RMC ' + r.rmc.count + '  |  GST ' + r.gst.count + '  |  rejected ' + r.rejected);
    console.log('Findings ' + r.issueTotal);
    for (const [code,n] of Object.entries(r.issueCounts)) console.log('  ' + code + '  ' + n);
  }
  if (g.count === 0) return 2;
  return values.strict && r.issueTotal ? 1 : 0;
}
run().then(code => { process.exitCode = code; }).catch(() => {
  console.error('Unable to finish analysis.'); process.exitCode = 2;
});
