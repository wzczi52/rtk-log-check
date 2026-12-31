'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { analyze, checksum, create, stream, csv, DETAIL_LIMIT } = require('../src/analyzer.js');
const demo = require('../scripts/demo.js');
const wrap = body => '$' + body + '*' + checksum(body);
function sample(time, q = 4) {
  return wrap('GNGGA,' + time + ',0100.1234,N,00200.1234,E,' + q + ',13,0.9,0,M,,M,0.5,');
}
const exec = (options, input) => spawnSync(process.execPath, ['cli.js',...options,'-'], {
  cwd: path.join(__dirname,'..'), input, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
});

test('demo exposes original source lines, omitting the gap before the second loss', () => {
  const report = analyze(demo());
  assert.deepEqual(report.recovery, {
    recovered: 2, timed: 2, longestSeconds: 8, openFromLine: null, truncated: false,
    episodes: [
      { lostLine: 53, recoveredLine: 59, samples: 6, seconds: 6, reason: null, gapBeforeLoss: false },
      { lostLine: 96, recoveredLine: 106, samples: 8, seconds: 8, reason: null, gapBeforeLoss: true }
    ]
  });
  assert.deepEqual(report.issueRanges.FIX_LOST, {first: 53, last: 96});
  assert.equal(report.issueTotal, 8);
});
test('acquisition before first fix never creates an outage or a recovery', () => {
  const input = [sample('000000',0),sample('000001',5),sample('000002')].join('\n');
  const r = analyze(input);
  assert.equal(r.gga.drops,0);
  assert.equal(r.recovery.longestSeconds,null);
  assert.equal(r.recovery.recovered,0);
  assert.deepEqual(r.recovery.episodes,[]);
});
test('mixed non-fixed solutions form one episode across midnight with sub-second timing', () => {
  const input = [sample('235959.500000'),sample('235959.700003',5),sample('000000.000000',0),
    sample('000000.200000',1),sample('000000.300004')].join('\r\n');
  const r = analyze(input);
  assert.equal(r.recovery.longestSeconds,0.600001);
  assert.equal(r.recovery.episodes[0].samples,3);
  assert.equal(r.recovery.timed,1);
  assert.equal(r.gga.drops,1);
});
test('open loss at EOF has no invented recovery time or final position', () => {
  const r = analyze([sample('010000'),sample('010001',5),sample('010002',5)].join('\n'));
  assert.equal(r.recovery.openFromLine,2);
  assert.equal(r.recovery.recovered,0);
  assert.deepEqual(r.recovery.episodes[0], {
    lostLine: 2, recoveredLine: null, samples: 2, seconds: null, reason:'open', gapBeforeLoss:false
  });
});
test('gaps, repeated timestamps, backwards UTC and missing fixes suppress duration', () => {
  for (const [middle,reason] of [
    [sample('000005',5),'gap'],[sample('000001',5),'order'],[sample('000000',5),'order'],
    ['$GPGGA,broken','missing'],['z'.repeat(65537),'missing']
  ]) {
    const r = analyze([sample('000000'),sample('000001',5),middle,sample('000006')].join('\n'));
    assert.equal(r.recovery.recovered,1);
    assert.equal(r.recovery.timed,0);
    assert.equal(r.recovery.episodes[0].reason,reason);
    assert.equal(r.recovery.episodes[0].seconds,null);
    assert.equal(r.recovery.longestSeconds,null);
  }
});
test('a bad RMC does not interrupt GGA timing, an interval equal to the threshold is valid', () => {
  const r = analyze([sample('000000'),sample('000001',5),'$GPRMC,broken',sample('000003')].join('\n'));
  assert.equal(r.recovery.longestSeconds,2);
  assert.equal(r.recovery.episodes[0].recoveredLine,4);
});
test('threshold changes recompute confidence and incomplete episodes do not affect later ones', () => {
  const input = [sample('010000'),sample('010001',5),sample('010006'),sample('010007',1),sample('010008')].join('\n');
  const a = analyze(input).recovery, b = analyze(input,{gap:5}).recovery;
  assert.deepEqual([a.timed,a.recovered,a.longestSeconds],[1,2,1]);
  assert.deepEqual([b.timed,b.recovered,b.longestSeconds],[2,2,5]);
});
test('same-line records, timestamp prefixes and small chunks retain exact line positions', () => {
  const s=stream();
  const input='device-prefix '+sample('000000')+sample('000001',5)+'\r\ncomment\n'+sample('000002');
  for (const ch of input) s.write(ch);
  const r=s.finish();
  assert.equal(r.recovery.episodes[0].lostLine,1);
  assert.equal(r.recovery.episodes[0].recoveredLine,3);
  assert.doesNotMatch(JSON.stringify(r),/device-prefix|0100\.1234|00200\.1234|000001|GNGGA/);
});
test('episode details and bins remain bounded while counts and last open loss are exact', () => {
  const reader=create();
  const pair=[sample('010001'),sample('010002',5)];
  for(let i=0;i<2004;i++) reader.line(pair[i%2]);
  const r=reader.finish();
  assert.equal(r.recovery.episodes.length,DETAIL_LIMIT);
  assert.equal(r.recovery.truncated,true);
  assert.equal(r.recovery.recovered,1001);
  assert.equal(r.recovery.openFromLine,2004);
  assert.equal(r.bins.at(-1).lastLine,2004);
  assert.ok(r.bins.every(b=>b.lastLine-b.line+1===b.count));
});
test('late timing findings remain discoverable after 500 failed checksums', () => {
  const input='$GNGGA,truncated\n'.repeat(501)+sample('120000')+'\n'+sample('120010',5);
  const r=analyze(input);
  assert.equal(r.truncated,true);
  assert.equal(r.issues.at(-1).line,500);
  assert.deepEqual(r.issueRanges.GAP,{first:503,last:503});
  assert.equal(r.recovery.openFromLine,503);
  const out=exec(['--csv-all','--strict'],input);
  assert.equal(out.status,1);
  assert.equal(out.stdout.trim().split(/\r?\n/).length,504);
  assert.match(out.stdout,/503,GAP,10\r\n503,FIX_LOST,5\r\n$/);
  assert.doesNotMatch(out.stdout,/truncated|0100\.1234|120010/);
});
test('full CSV honors backpressure boundaries, session findings and zero-issue headers', () => {
  const input='$GPGGA,invalid\n'.repeat(15000);
  const out=exec(['--csv-all'],input);
  assert.equal(out.status,2);
  assert.equal(out.stdout.match(/line,code,value/g).length,1);
  assert.equal(out.stdout.trim().split('\n').length,15002);
  assert.ok(out.stdout.endsWith('15000,NO_GGA,\r\n'));
  assert.equal(exec(['--csv-all'],sample('010203')).stdout,'line,code,value\r\n');
  assert.equal(exec(['--csv-all'],demo()).stdout,csv(analyze(demo())));
  for (const flag of ['--json','--csv']) assert.equal(exec(['--csv-all',flag],demo()).status,2);
});
test('a consumer cannot mutate the stored finding and finish is idempotent', () => {
  const events=[];
  const reader=stream({onIssue: item=>{events.push(item.code);item.line=99;}});
  reader.write(sample('120000',5));
  const r=reader.finish();
  reader.finish();
  assert.deepEqual(events,['NO_FIXED']);
  assert.equal(r.issues[0].line,1);
  assert.throws(()=>create({onIssue:42}),TypeError);
});
