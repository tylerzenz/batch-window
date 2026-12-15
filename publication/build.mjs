// Repackage only the browser-facing artifacts. Leave the research build untouched.
import {mkdirSync, readFileSync, writeFileSync, readdirSync, lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {simulate,model} from '../src/engine.mjs';
import {fixed} from '../src/policies.mjs';

const folder=process.argv.includes('--release')?'dist':'cloudflare-preview-v1';
const name=process.env.PAGES_PROJECT||'tz-batch-window-preview';
assert.match(name,/^[a-z0-9]+(-[a-z0-9]+)*$/);
const origin=process.env.SITE_ORIGIN||'https://'+name+'.pages.dev';
if (process.env.SITE_ORIGIN) assert.match(origin,/^https:\/\/batch-window\.[a-z0-9]+(?:-[a-z0-9]+)*\.workers\.dev$/);
const read=f=>readFileSync(f,'utf8');
const site=read('index.html'),original=read('original/Batch_Window_Experiment.html');
const sha=s=>createHash('sha256').update(s).digest('hex');
assert.equal(sha(original),JSON.parse(read('results/audit.json')).sha256);
const {classic}=JSON.parse(read('results/benchmark.json'));
assert.ok(site.includes(JSON.stringify(classic)),'Rebuild the lab with the frozen results first');
const {five,hybrid,pack}=classic.rows;
assert.deepEqual([five.n,five.late,hybrid.late,five.p95,hybrid.p95,hybrid.loss,pack.late],[98304,14600,12423,41,43,128,12566]);
const fmt=n=>n.toLocaleString('en-US');
const pct=x=>(100*x).toFixed(1)+'%';
const fields={base:fmt(five.late),new:fmt(hybrid.late),saved:fmt(five.late-hybrid.late),
  reduction:pct(1-hybrid.late/five.late),ratio:pct(hybrid.late/five.late),interval:hybrid.interval.map(pct).join('–')};
const examples={};
for(const gap of [1,5]){
  examples[gap]=[0,1].map(delay=>{
    const {batches,late,finish}=simulate([0,0,0,0,0,0,gap],fixed(8,delay),model,true);
    return {batches,late,finish};
  });
}
assert.deepEqual(Object.values(examples).flat().map(x=>[x.finish,x.late]),[[37,1],[30,0],[37,0],[38,1]]);
const mark=site.match(/<div class="brand">(<svg.*?<\/svg>)/)[1];
const meta=`<meta name="theme-color" content="#0c0e12">
<meta name="robots" content="noindex,nofollow">
<meta name="description" content="Six AI requests are ready. Should the server send now or wait one millisecond? Test both choices in a browser-based inference scheduling lab.">
<meta property="og:type" content="website">
<meta property="og:title" content="Batch Window · AI inference scheduling">
<meta property="og:description" content="Change when a request arrives and watch the best batching decision reverse. Explore the simulation, test policies and inspect the failures.">
<meta property="og:url" content="${origin}/">
<meta property="og:image" content="${origin}/batch-window-preview.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/png">
<meta property="og:image:alt" content="Batch Window. Latency curves comparing two scheduling policies on a synthetic burst trace.">
<meta name="twitter:card" content="summary_large_image">`;
const home=read('publication/index.html')
  .replace('<!--META-->',meta+'\n<link rel="icon" href="data:,">')
  .replace('<!--LICENSE-->',()=>site.match(/<!-- Copyright[\s\S]*?-->/)[0])
  .replace('<!--FONT-->',()=>site.match(/@font-face\{[^}]+\}/)[0])
  .replace('<!--MARK-->',mark)
  .replace(/\{\{(\w+)\}\}/g,(_,k)=>{assert.ok(Object.hasOwn(fields,k));return fields[k];})
  .replace('/*DATA*/',JSON.stringify(examples));
// Use fixed routes only. Never feed visitors' URL input to the simulator.
const route=`
const firstPage=location.hash.slice(1);
if (['findings','bench','tokens'].includes(firstPage)) document.querySelector('[data-page="'+firstPage+'"]').click();
if (firstPage==='loss'||firstPage==='burst') {
  document.getElementById('examples').click();
  document.querySelector('[data-preset="'+(firstPage==='loss'?2:0)+'"]').click();
}
`;
const lab=site.replace('</head>',meta+'</head>')
  .replace(/<div class="brand">.*?<\/div>/,s=>s.replace('<div','<a href="index.html" title="Back to the introduction" style="color:inherit;text-decoration:none"').replace('</div>','</a>'))
  .replace('</script>',()=>route+'</script>');
assert.ok(lab.includes(route)&&lab.includes('Back to the introduction'));
const missing=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Page not found · Batch Window</title>
<style>body{margin:0;background:#0c0e12;color:#f2f4f8;min-height:100vh;display:grid;place-items:center;font:18px system-ui}main{max-width:85vw}a,b{color:#c0f475}h1{letter-spacing:-.04em}</style></head>
<body><main><b>Batch Window / 404</b><h1>Page not found</h1><a href="/">Return to Batch Window →</a></main></body></html>`;

const image=readFileSync('publication/batch-window-preview.png');
const output={'index.html':home,'lab.html':lab,'404.html':missing,'_headers':'/*\n  X-Robots-Tag: noindex\n',
  'batch-window-preview.png':image,'original/Batch_Window_Experiment.html':original};
mkdirSync(folder,{recursive:true});
assert.ok(!lstatSync(folder).isSymbolicLink());
mkdirSync(join(folder,'original'),{recursive:true});
const present=readdirSync(folder,{recursive:true});
for(const p of present) {
  assert.ok(p==='original'||Object.hasOwn(output,p),'Unexpected file in web folder '+p);
  assert.ok(!lstatSync(join(folder,p)).isSymbolicLink());
}
for (const [path,bytes] of Object.entries(output)) {
  if(typeof bytes==='string') assert.doesNotMatch(bytes,/\/Users\/|file:\/\/|CLOUDFLARE_API_TOKEN|\.env\b/);
  writeFileSync(join(folder,path),bytes);
}
console.log('Built '+folder+' for '+origin);
