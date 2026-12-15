import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const out = 'docs';
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync('public', out, { recursive: true });
await esbuild.build({
  entryPoints: ['src/app.js'], bundle: true, splitting: true, format: 'esm', minify: true,
  outdir: out, entryNames: '[name]', chunkNames: 'chunks/[name]-[hash]', target: ['safari15', 'chrome100'],
  legalComments: 'none',
});
const files = [];
(function walk(d){ for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else files.push(p); } })(out);
const shell = ['./', ...files.map(f => './' + path.relative(out, f)).filter(f => !f.endsWith('config.js') && !f.includes('/chunks/ai-') && !f.endsWith('.nojekyll') && f !== './CNAME')];
const version = Date.now().toString(36);
fs.writeFileSync(path.join(out, 'sw.js'), fs.readFileSync('sw.template.js', 'utf8').replace('__VERSION__', version).replace('__FILES__', JSON.stringify(shell)));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
const idx = path.join(out, 'index.html');
fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace('href="app.css"', 'href="app.css?v=' + version + '"').replace('src="app.js"', 'src="app.js?v=' + version + '"').replace('src="config.js"', 'src="config.js?v=' + version + '"'));
console.log('built', version, files.length, 'files');
