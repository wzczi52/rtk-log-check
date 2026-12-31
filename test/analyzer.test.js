'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {create,analyze,stream,checksum,csv,DETAIL_LIMIT,VERSION} = require('../src/analyzer.js');
const demo = require('../scripts/demo.js');
const root = path.join(__dirname,'..');
const wrap = body => '$' + body + '*' + checksum(body);
const gga = (time='120000',q=4,age='0.5',hdop='0.8',talker='GN') => wrap(
  [talker+'GGA',time,'1234.11111','S','04500.99999','W',q,'12',hdop,'7.1','M','2.0','M',age,''].join(','));
const run = (args,input) => spawnSync(process.execPath,['cli.js',...args],{input,encoding:'utf8',cwd:root});

test('known XOR check and lower-case checksum',()=>{
  assert.equal(checksum('123456789'),'31');
  assert.equal(analyze('$GNGGA,000000,,,,,0,00,,,,,,*' + checksum('GNGGA,000000,,,,,0,00,,,,,,').toLowerCase()).gga.none,1);
});
test('different talkers, prefix noise, mixed line endings and multiple sentences',()=>{
  const r=analyze('\uFEFFstatus\r# '+gga('010203',4,'1','2','GP')+gga('010204',5,'1','2','GA')+'\r\n$GPGSV,3,1*00\n');
  assert.equal(r.lines,3);assert.equal(r.ignoredLines,1);assert.equal(r.unsupported,1);
  assert.equal(r.gga.fixedPercent,50);assert.equal(r.gga.drops,1);
});
test('bad or missing checksums never count as fixed',()=>{
  const r=analyze([gga('120000',5),gga().replace('1234.11111','1234.11112'),gga().split('*')[0]].join('\n'));
  assert.equal(r.checksumErrors,2);assert.equal(r.issueCounts.NO_CHECKSUM,1);
  assert.equal(r.gga.fixedPercent,0);assert.equal(r.issueCounts.NO_FIXED,1);
});
test('quality 0 is included, floating fixes and other quality codes stay distinct',()=>{
  const r=analyze([gga(),gga('120001',5),gga('120002',2),wrap('GNGGA,120003,,,,,0,00,,,,,,,'),gga('120004',0)].join('\n'));
  assert.deepEqual([r.gga.fixed,r.gga.float,r.gga.other,r.gga.none],[1,1,1,2]);
  assert.equal(r.gga.fixedPercent,20);assert.equal(r.issueCounts.NO_FIX,1);
  assert.equal(r.gga.drops,1);assert.equal(r.gga.minSatellites,0);
});
test('rejects invalid coordinates without emitting input',()=>{
  for(const item of ['1260.000,N,01000.000,E','9000.01,N,00000.00,W','0100.0,W,10000.0,E','0000.00,S,18000.01,E','0000,N,18000,N']){
    assert.equal(analyze(wrap('GPGGA,082153,'+item+',4,10,1.0,0,M,0,M,0,')).issueCounts.POSITION,1);
  }
  assert.equal(analyze(wrap('GPGGA,082153,9000.000,S,18000.000,W,4,10,1.0,0,M,0,M,0,')).gga.fixed,1);
});
test('midnight rollover respects microseconds',()=>{
  const r=analyze(gga('235959.800001')+'\n'+gga('000000.000001'));
  assert.equal(r.gga.maxGap,0.2);assert.equal(r.issueTotal,0);
});
test('duplicate timestamps, backward movement and a long gap',()=>{
  const r=analyze(['120001','120001','120000','120008'].map(x=>gga(x)).join('\n'));
  assert.deepEqual(r.issues.map(i=>[i.line,i.code,i.value]),[[2,'DUPLICATE',0],[3,'REVERSED',-1],[4,'GAP',8]]);
});
test('thresholds are strictly greater than, not greater or equal',()=>{
  const input=[gga('120000',4,'5','2'),gga('120002',4,'5.1','2.1')].join('\n');
  assert.deepEqual(analyze(input).issueCounts,{HDOP:1,AGE:1});
  assert.equal(analyze(input,{gap:1,age:6,hdop:3}).issueCounts.GAP,1);
  for (const value of [0,-1,NaN,Infinity,'1',1000001]) assert.throws(()=>create({gap:value}),RangeError);
});
test('empty optional fields remain null, zero is retained',()=>{
  const r=analyze(gga('010203',4,'',''));
  assert.equal(r.gga.maxHdop,null);assert.equal(r.gga.maxAge,null);
  assert.equal(analyze(gga('010203',4,'0','0')).gga.maxAge,0);
});
test('rejects unusable time and non-numeric fields',()=>{
  for(const tm of ['240001','236010','234560','00120','000000.1234567']) assert.equal(analyze(gga(tm)).issueCounts.TIME,1);
  for(const arg of ['abc','-1','1e7','0x10','NaN','Infinity']) assert.equal(analyze(gga('000000',4,arg)).issueCounts.FIELDS,1);
  assert.equal(analyze(wrap('GNGGA,083020,0')).issueCounts.FIELDS,1);
});
test('RMC void, GST horizontal RSS and no GGA',()=>{
  const r=analyze([wrap('GNRMC,020304,V,,,,,,,010125,,,N'),wrap('GPGST,020304,0,0,0,0,0.03,0.04,0.16')].join('\n'));
  assert.equal(r.rmc.void,1);assert.equal(r.gst.maxHorizontalSigma,0.05);
  assert.equal(r.issueCounts.NO_GGA,1);assert.equal(r.gga.fixedPercent,null);
});
test('RMC active positions are checked and GST needs two deviations',()=>{
  assert.equal(analyze(wrap('GPRMC,000000,A,1234.00,N,01100.0,E,0,0,010125,,,A')).rmc.count,1);
  assert.equal(analyze(wrap('GNRMC,010101,A,,,,,,,010125,,,A')).issueCounts.POSITION,1);
  assert.equal(analyze(wrap('GNGST,010101,1,1,1,1,,0.5,0.2')).issueCounts.FIELDS,1);
});
test('streaming and direct analysis agree across CRLF and decoding boundaries',()=>{
  const input='备注\r\n'+demo()+'no data\n\n'+gga();
  const expected=analyze(input);
  for(const step of [1,3,31,4096]) {
    const s=stream();
    for(let i=0;i<input.length;i+=step) s.write(input.slice(i,i+step));
    assert.deepEqual(s.finish(),expected);assert.deepEqual(s.finish(),expected);
    assert.throws(()=>s.write('x'));
  }
});
test('long lines recover on the next line',()=>{
  const s=stream();s.write('a'.repeat(65000));s.write('a'.repeat(1000)+'\r');s.write('\n'+gga());
  const r=s.finish();assert.equal(r.issueCounts.LONG_LINE,1);assert.equal(r.lines,2);assert.equal(r.gga.fixed,1);
});
test('bounded memory with exact aggregate counts',()=>{
  const s=create(),a=gga(),b=gga('120000',5);
  for(let i=0;i<10001;i++) s.line(i%2 ? a : b);
  const r=s.finish();
  assert.equal(r.issues.length,DETAIL_LIMIT);assert.equal(r.truncated,true);
  assert.equal(r.issueCounts.DUPLICATE,10000);assert.equal(r.gga.drops,5000);
  assert.ok(r.bins.length<=240);assert.equal(r.bins.at(-1).last,10001);
  for(const k of ['fixed','float','other','none','count']) assert.equal(r.bins.reduce((a,b)=>a+b[k],0),r.gga[k]);
});
test('JSON and CSV exclude raw input, coordinates, absolute time and arbitrary prefixes',()=>{
  const r=analyze('#private-device-id '+gga('112233.25',4,'10.5')+'\n<img onerror=alert(1)>');
  const serialized=JSON.stringify(r)+csv(r);
  for(const original of ['private-device-id','112233.25','1234.11111','04500.99999','GNGGA','onerror']) assert.ok(!serialized.includes(original));
  assert.equal(csv(r),'line,code,value\r\n1,AGE,10.5\r\n');
});
test('demo stays reproducible with the documented findings',()=>{
  assert.equal(fs.readFileSync(path.join(root,'examples/demo.nmea'),'utf8').replace(/\r\n/g,'\n'),demo().replace(/\r\n/g,'\n'));
  const r=analyze(demo());
  assert.deepEqual([r.lines,r.gga.count,r.gga.fixed,r.gga.drops,r.gga.maxGap,r.checksumErrors,r.issueTotal],[145,120,97,2,6,1,8]);
  assert.equal(r.issues.find(i=>i.code==='GAP').line,96);
});
test('CLI input, reporting and exit codes',()=>{
  assert.equal(run(['--version']).stdout.trim(),VERSION);
  assert.equal(run(['-'],gga()).status,0);
  const a=run(['--strict','--json','examples/demo.nmea']);
  assert.equal(a.status,1);assert.deepEqual(JSON.parse(a.stdout),analyze(demo()));
  assert.equal(run(['--csv','-'],gga()).stdout.trim(),'line,code,value');
  for(const args of [['--bad'],['--gap','0','-'],['--csv','--json','-'],['does-not-exist'],['-']]){
    const result=run(args,'not a log');assert.equal(result.status,2);assert.ok(!result.stderr.includes('does-not-exist'));
  }
});
test('empty logs never claim a healthy fix',()=>{
  const r=analyze('');assert.equal(r.lines,0);assert.equal(r.gga.fixedPercent,null);assert.equal(r.issueCounts.NO_GGA,1);
});
test('generated offline page has no remote scripts or external resource links',()=>{
  const page=fs.readFileSync(path.join(root,'rtk-log-check.html'),'utf8');
  assert.ok(page.includes("connect-src 'none'"));assert.doesNotMatch(page,/(?:src|href)=["'](?:http|\/\/)|\bfetch\s*\(|XMLHttpRequest|BUILD:/i);
  assert.ok(page.includes('const DEMO_LOG = '));assert.equal(require('../package.json').version,VERSION);
});
