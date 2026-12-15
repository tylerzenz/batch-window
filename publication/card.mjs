// Regenerate the checked-in share card when the featured trace changes.
// Only this optional tool needs Sharp. CI uses the reviewed, portable PNG.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {simulate} from '../src/engine.mjs';
import {policies} from '../src/catalog.mjs';
import {workload} from '../src/workloads.mjs';
const sharp=createRequire(import.meta.url)('sharp');
const {hybrid}=JSON.parse(readFileSync('results/benchmark.json','utf8')).classic.rows;

// The sharing card plots the two recorded latency series on the same scale.
const a=workload(2,hybrid.best.seed);
const curves=[['five','#a99cff'],['hybrid','#c0f475']].map(([id,color])=>{
  const run=simulate(a,policies[id].run);
  const xy=run.lat.map((v,i)=>[70+i*1060/47,556-v*4.8]);
  return `<polyline stroke="${color}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round" points="${xy.map(p=>p.join(',')).join(' ')}"/>
    ${xy.map(([x,y])=>`<circle fill="#101319" stroke="${color}" stroke-width="3" cx="${x}" cy="${y}" r="5"/>`).join('')}`;
}).join('');
const card=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#101319"/>
<g transform="translate(70 60) scale(1.3)" fill="#c0f475"><path d="M1 26 9 3h6L7 26zM10 26l8-23h6l-8 23zM19 26l8-23h5l-8 23z"/></g>
<g font-family="Helvetica,Arial,sans-serif"><text x="132" y="89" font-size="24" letter-spacing="3" fill="#c0f475">INFERENCE SYSTEMS LAB</text>
<text x="66" y="213" font-size="108" letter-spacing="-5" font-weight="bold" fill="#f2f4f8">Batch Window</text>
<text x="70" y="272" font-size="34" fill="#bdc6d4">Send now or wait one millisecond?</text>
<path d="M70 402.4H1130" stroke="#ff9483" stroke-width="2.5" stroke-dasharray="10 10"/>
${curves}
<text x="70" y="582" font-size="22" fill="#a99cff">Fixed 5</text><text x="202" y="582" font-size="22" fill="#c0f475">Hybrid</text>
<text x="1130" text-anchor="end" y="582" font-size="22" fill="#bdc6d4">Simulated latency · Burst trace #${hybrid.best.seed}</text></g></svg>`;
const image=await sharp(Buffer.from(card)).png().toBuffer();
writeFileSync('publication/batch-window-preview.png',image);
