'use strict';

// Optional end-to-end checks run in a disposable, offline browser context.
// Point RTK_BROWSER_CHANNEL at "chrome" to use a local Chrome installation.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { analyze, csv, checksum } = require('../src/analyzer.js');
const demo = require('./demo.js');
const root = path.resolve(__dirname,'..');

async function main() {
  const browser = await chromium.launch({channel: process.env.RTK_BROWSER_CHANNEL || undefined});
  try {
    const context = await browser.newContext({
      offline: true, acceptDownloads: true, viewport: {width:1240,height:960}
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [], network = [];
    page.on('pageerror',error => errors.push(error.message));
    page.on('request',req => { if (/^https?:/.test(req.url())) network.push(req.url()); });
    const id = name => page.locator('#' + name);
    const click = name => id(name).click();
    const text = name => id(name).innerText();
    const shot = async (filename, height) => {
      if (!process.argv.includes('--screenshots')) return;
      await fs.mkdir(path.join(root,'docs'),{recursive:true});
      await page.screenshot({
        path:path.join(root,'docs',filename),clip:{x:0,y:0,width:1240,height}
      });
    };
    async function download(button) {
      const pending = page.waitForEvent('download');
      await click(button);
      const file = await pending;
      const data = await fs.readFile(await file.path(),'utf8');
      await file.delete();
      return data;
    }
    await page.goto(pathToFileURL(path.join(root,'rtk-log-check.html')).href);
    assert.match(await text('metrics'),/80\.8/);
    assert.equal(await id('windows').locator('tr').count(),2);
    assert.match(await text('windows'),/106/);
    await shot('dashboard.zh-CN.png',865);
    await click('language');
    assert.match(await text('recoveryNote'),/8 s/);
    await shot('dashboard.png',865);
    await id('plot').focus();
    await id('plot').press('End');
    assert.match(await text('inspect'),/Source lines 145/);
    await id('plot').press('Home');
    assert.match(await text('inspect'),/Source lines 1 /);
    await id('plot').press('ArrowRight');
    assert.match(await text('inspect'),/Source lines 4 /);
    await page.getByRole('button',{name:'Timing 1'}).click();
    assert.equal(await id('rows').locator('tr').count(),1);
    assert.match(await text('rows'),/96\s+Sampling gap\s+6 s/);
    assert.deepEqual(JSON.parse(await download('json')),analyze(demo()));
    assert.equal(await download('csv'),csv(analyze(demo())));
    console.log('PASS  offline demo, both languages, chart navigation, filters and report parity');

    await click('tune');
    await id('limit-gap').fill('6');
    await click('apply');
    assert.equal(await text('count'),'7');
    await click('tune');
    await click('reset'); await click('apply');
    assert.equal(await text('count'),'8');
    const gga=(s,q) => {
      const body='GNGGA,1200'+s+',0100.4444,N,00200.8888,E,'+q+',14,1,0,M,,M,1,';
      return '$'+body+'*'+checksum(body);
    };
    const data=['synthetic-private-label',gga('00',4),gga('01',5),gga('09',4),gga('10',0)].join('\n');
    await click('paste'); await id('raw').fill(data); await click('read');
    assert.match(await text('windows'),/Gap during recovery/);
    assert.match(await text('recoveryNote'),/Still open/);
    const report = await download('json');
    assert.deepEqual(JSON.parse(report),analyze(data));
    assert.doesNotMatch(report,/synthetic-private-label|0100\.4444|00200\.8888|120009/);
    await click('demo');
    assert.equal(await text('count'),'8');
    console.log('PASS  threshold changes, paste, censored timing, open loss, privacy and reset');

    // Hold one file read open so cancellation is deterministic even on fast disks.
    await page.evaluate(() => {
      const original = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        Blob.prototype.arrayBuffer = original;
        return new Promise(resolve => {
          window.releaseRead = () => resolve(original.call(this));
        });
      };
    });
    await id('log').setInputFiles({name:'cancel.log',mimeType:'text/plain',buffer:Buffer.from(data)});
    await id('stop').waitFor({state:'visible'});
    for (const key of ['json','csv','tune']) assert.ok(await id(key).isDisabled());
    await click('stop');
    await page.evaluate(()=>window.releaseRead());
    assert.equal(await text('count'),'8');
    assert.match(await text('status'),/cancelled/);
    assert.deepEqual(JSON.parse(await download('json')),analyze(demo()));
    console.log('PASS  interrupted read cannot overwrite the previous report');

    const large = 'prefix\n'.repeat(90000)+'$GNGGA,damaged\n'.repeat(501)+gga('00',4)+'\n'+gga('10',5);
    await id('log').setInputFiles({name:'private-test.nmea',mimeType:'text/plain',buffer:Buffer.from(large)});
    await id('ranges').waitFor({state:'visible'});
    await page.getByRole('button',{name:'Timing 1'}).click();
    assert.match(await text('ranges'),/90503/);
    assert.equal(await id('rows').locator('tr').count(),1);
    assert.deepEqual(JSON.parse(await download('json')),analyze(large));
    await page.setViewportSize({width:375,height:812});
    for(const language of ['en','zh-CN']) {
      if (language === 'zh-CN') await click('language');
      assert.equal(await page.locator('html').getAttribute('lang'),language);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),
        'Mobile layout overflow in ' + language);
    }
    await click('paste'); await id('raw').fill('No NMEA data'); await click('read');
    assert.equal(await id('recovery').isVisible(),false);
    assert.match(await text('status'),/没有可用/);
    assert.deepEqual(network,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS  chunked input, late findings, mobile widths, empty input and no HTTP requests');
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
