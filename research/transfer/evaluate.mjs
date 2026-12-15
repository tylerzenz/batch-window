import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {model,read,lock,counts,rules,forecast} from './design.mjs';
import {digest,hash} from '../calibration/design.mjs';
import {workloadCPU,replayCPU} from '../../src/calibration/replay.mjs';
import {fromSamples} from '../../src/calibration/service.mjs';

const folder=process.argv[2]||'data/transfer';
const out=process.argv[2]||'results/transfer';
const file=folder+'/forecast.json',pred=lock();
if(process.argv[3]==='lock'){
  writeFileSync(file,JSON.stringify(pred)+'\n',{flag:'wx'});
  console.log('Locked predictions',hash(readFileSync(file)));
  process.exit();
}
assert.deepEqual(read(file),pred);
const raw=readFileSync(folder+'/observations.json');
const {info,shapes,schedules}=JSON.parse(raw);
assert.equal(hash(readFileSync(file)),info.prediction);
assert.equal(shapes.length,192);
assert.equal(schedules.length,72);
assert.equal(info.forwards,7*192+schedules.reduce((a,x)=>a+x.ns.length*3,0));
assert(info.forwards<=100000);
function replay(row){
  const sim=replayCPU(workloadCPU(row.seed),row.rule,model,(_,i)=>fromSamples(row.ns[i],3));
  assert.equal(row.ns.length,sim.events.length);
  assert.equal(digest(sim.events.map(e=>e.launch)),row.launches);
  return counts(sim.metrics);
}
const earlier=read('data/calibration/schedules.json');
const totals=rows=>rows.reduce((a,x)=>a.map((v,i)=>v+x[i]),[0,0,0,0,0]);
const median=x=>(x.slice().sort((a,b)=>a-b)[15]+x.slice().sort((a,b)=>a-b)[16])/2;
function analysis(width){
  const src=readFileSync('research/calibration/block.c','utf8').replace('F=128','F='+width);
  assert.equal(info.builds[width].source,hash(src));
  const times=shapes.filter(s=>s.width===width).map((s,i)=>{
    assert.equal(i,s.index);
    return fromSamples(s.ns,7);
  });
  assert.equal(times.length,96);
  const factor=median(times.slice(0,32).map((t,i)=>t/pred.unique[i].us));
  const mape=f=>times.slice(32).reduce((a,t,i)=>a+Math.abs(t-Math.max(1,Math.round(pred.unique[i+32].us*f)))/t,0)*100/64;
  const runs=schedules.filter(x=>x.width===width).map((r,i)=>{
    const {seed,rule,workload}=r;
    const p=pred.rows[i];
    assert.deepEqual([seed,rule,workload],[p.seed,p.rule,p.workload]);
    assert.deepEqual(replay(r),r.values);
    return {seed,rule,observed:r.values,point:p.values,scaled:forecast(seed,rule,factor)};
  });
  assert.equal(runs.length,36);
  const fresh=runs.filter(x=>x.seed>=2e7);
  function reversals(field){
    let reversed=0,ties=0,total=0;
    for(const [i,a] of fresh.entries())for(const b of fresh.slice(i+1)){
      if(a.seed!==b.seed)continue;
      total++;
      const sign=(a[field][0]-b[field][0])*(a.observed[0]-b.observed[0]);
      if(sign<0)reversed++;
      if(!sign)ties++;
    }
    return {reversed,ties,total};
  }
  const study={},repeat={};
  for(const rule of rules){
    const rows=fresh.filter(r=>r.rule===rule);
    study[rule]=Object.fromEntries(['point','scaled','observed'].map(k=>[k,totals(rows.map(r=>r[k]))]));
    repeat[rule]={earlier128:totals(earlier.filter(r=>r.rule===rule&&r.seed<14100004).map(replay)),
      now:totals(runs.filter(r=>r.rule===rule&&r.seed<2e7).map(r=>r.observed))};
  }
  return {width,factor,originalMAPE:mape(1),scaledMAPE:mape(factor),study,repeat,point:reversals('point'),scaled:reversals('scaled')};
}
const evidence={capture:hash(raw),info,profiles:[128,256].map(analysis)};
mkdirSync(out,{recursive:true});
writeFileSync(out+'/study.json',JSON.stringify(evidence)+'\n');
console.log(JSON.stringify(evidence.profiles));
