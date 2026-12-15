import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {digest,hash,shapes,shuffle} from '../calibration/design.mjs';
import {shape,cost} from '../../src/calibration/service.mjs';
import {random} from '../../src/workloads.mjs';
import {workloadCPU,replayCPU} from '../../src/calibration/replay.mjs';

export const read=f=>JSON.parse(readFileSync(f));
export const model=read('data/calibration/freeze.json').fits.tile;
export const rules=['point','upper','small'];
export const counts=m=>[m.good,m.stalled,m.sumFirst,m.duration,m.missedGaps];
export function forecast(seed,rule,factor=1){
  return counts(replayCPU(workloadCPU(seed),rule,model,s=>Math.max(1,Math.round(factor*cost(model,s)))).metrics);
}
export function lock(){
  const files=['data/calibration/freeze.json','data/calibration/schedules.json','research/calibration/reference.py',
    ...['protocol.md','design.mjs','capture.py','evaluate.mjs'].map(k=>'research/transfer/'+k),
    ...Object.keys(read('data/calibration/freeze.json').sources)];
  const inputs=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
  const seen=new Set(Object.values(shapes()).flat().map(digest));
  const u=random(20500000),pick=n=>Math.floor(n*u()),unique=[];
  while(unique.length<96){
    const p=pick(33),d=pick(p?8:9);
    if(p+d===0) continue;
    const s=shape(p,p?pick(225):0,Array.from({length:d},()=>pick(225)));
    if(seen.has(digest(s))) continue;
    seen.add(digest(s));
    unique.push({shape:s,us:cost(model,s)});
  }
  const seeds=[...Array.from({length:4},(_,i)=>14100000+i),...Array.from({length:8},(_,i)=>20400000+i)];
  const old=new Set(read('data/calibration/schedules.json').map(r=>r.workload));
  const rows=shuffle(seeds,20500001).flatMap(seed=>{
    const workload=digest(workloadCPU(seed));
    assert.equal(old.has(workload),seed<2e7);
    old.add(workload);
    return shuffle(rules,seed+32).map(rule=>({seed,workload,rule,values:forecast(seed,rule)}));
  });
  return {inputs,unique,rows};
}
