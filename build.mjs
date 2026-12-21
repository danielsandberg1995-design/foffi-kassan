import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const out = 'docs';
// Allt som skiljer en kassa från en annan (namn, personer, adress) står i kassa.json.
const K = JSON.parse(fs.readFileSync('kassa.json', 'utf8'));
const htmlEsc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync('public', out, { recursive: true });
await esbuild.build({
  entryPoints: ['src/app.js'], bundle: true, splitting: true, format: 'esm', minify: true,
  outdir: out, entryNames: '[name]', chunkNames: 'chunks/[name]-[hash]', target: ['safari15', 'chrome100'],
  legalComments: 'none', define: { __KASSA__: JSON.stringify(K) },
});
const files = [];
(function walk(d){ for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else files.push(p); } })(out);
const shell = ['./', ...files.map(f => './' + path.relative(out, f)).filter(f => !f.endsWith('config.js') && !f.includes('/chunks/ai-') && !f.endsWith('.nojekyll') && f !== './CNAME')];
const version = Date.now().toString(36);
fs.writeFileSync(path.join(out, 'sw.js'), fs.readFileSync('sw.template.js', 'utf8').replace('__VERSION__', version).replace('__FILES__', JSON.stringify(shell)));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
const idx = path.join(out, 'index.html');
fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replaceAll('__NAMN__', htmlEsc(K.namn)).replaceAll('__KORTNAMN__', htmlEsc(K.kortnamn)).replace('href="app.css"', 'href="app.css?v=' + version + '"').replace('src="app.js"', 'src="app.js?v=' + version + '"').replace('src="config.js"', 'src="config.js?v=' + version + '"'));
const mf = path.join(out, 'manifest.webmanifest');
fs.writeFileSync(mf, JSON.stringify({ ...JSON.parse(fs.readFileSync(mf, 'utf8')), name: K.namn, short_name: K.kortnamn, description: 'Hushållskassa för ' + K.personer.join(' & ') }, null, 2) + '\n');
console.log('built', version, files.length, 'files');
