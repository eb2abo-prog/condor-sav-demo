// Builds public/ from the demo page in ../shahadati: removes the answer keys from the page
// and points it at this server's API. The keys stay in source.js on the server only.
'use strict';
const fs = require('fs');
const path = require('path');
const { IMG } = require('./source.js');
const SRC = path.join(__dirname, '..', 'shahadati');
const OUT = path.join(__dirname, 'public');
let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const a = html.indexOf('/*SOURCE-START*/'), b = html.indexOf('/*SOURCE-END*/');
if (a < 0 || b < 0) throw new Error('SOURCE markers not found in shahadati/index.html');
html = html.slice(0, a) + 'var SOURCE=null;var IMG=' + JSON.stringify(IMG) + ';\n' + html.slice(b + '/*SOURCE-END*/'.length);
html = html.replace('<body>', '<body><script>window.SHAHADATI_API="/api"</script>');
if (/,c:\[?\d[\d,]*\]?,w:'/.test(html)) throw new Error('answer keys still present');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
for (const d of ['brand', 'catalog', 'gallery', 'videos', 'i18n', 'data']) fs.cpSync(path.join(SRC, d), path.join(OUT, d), { recursive: true });
for (const f of ['manifest.json', 'sw.js']) fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
console.log('public/ built (' + Math.round(html.length / 1024) + ' KB, no answer keys)');
