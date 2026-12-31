'use strict';
const fs = require('node:fs');
const path = require('node:path');
const demo = require('./demo.js')();
const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n');
const write = (name,data) => fs.writeFileSync(path.join(root,name),data);
const page = read('web/index.html')
  .replace('/* BUILD:CSS */', () => read('web/style.css'))
  .replace('/* BUILD:CORE */', () => read('src/analyzer.js'))
  .replace('/* BUILD:DATA */', () => 'const DEMO_LOG = ' + JSON.stringify(demo) + ';\n' + read('web/labels.js'))
  .replace('/* BUILD:APP */', () => read('web/app.js'));
if (page.includes('/* BUILD:')) throw new Error('Missing build step');
write('rtk-log-check.html',page);
write('examples/demo.nmea',demo);
