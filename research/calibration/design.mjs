import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {random} from '../../src/workloads.mjs';
import {shape,gridP,gridH,gridD,fromSamples} from '../../src/calibration/service.mjs';
import {policies,workloadCPU} from '../../src/calibration/replay.mjs';
import assert from 'node:assert/strict';

export const hash=x=>createHash('sha256').update(x).digest('hex');
export const digest=x=>hash(JSON.stringify(x));
export const files=['src/workloads.mjs','src/metrics.mjs','src/stream/policy.mjs','src/stream/metrics.mjs',
  'src/calibration/service.mjs','src/calibration/replay.mjs',...['protocol.md','block.c','check_block.py',
  'design.mjs','fit.mjs','capture.mjs','evaluate.mjs'].map(f=>'research/calibration/'+f)];
export const sources=()=>Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
export function shuffle(list,seed) {
  const u=random(seed);
  const a=list.slice();
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(u()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
export function shapes() {
  const blocks={fit:[],validation:[],calibration:[],test:[]},used=new Set();
  function add(list,s){
    const id=digest(s);
    if(used.has(id)) return false;
    used.add(id);list.push(s);return true;
  }
  const legal=(p,d)=>p+d>0&&d+(p>0)<=8;
  for(const p of gridP)for(const d of gridD)if(legal(p,d))for(const h of gridH)
    assert(add(blocks.fit,shape(p,p?h:0,Array(d).fill(h))));
  const split=[['validation',[3,6,10,13,18,23,27,30],[0,1,2,4,6]],
    ['calibration',[0,5,9,14,17,21,25,29],[0,1,2,4,6]],
    ['test',[0,11,19,22,26],[0,3,5,6]]];
  for(const [i,[key,widths,counts]] of split.entries()){
    const u=random(14001000+i),ctx=()=>Math.floor(u()*225);
    for(const p of widths)for(const d of counts)if(legal(p,d)){
      for(let j=0;j<8;j++){
        let tries=0;
        while(!add(blocks[key],shape(p,p?ctx():0,Array.from({length:d},ctx))))
          assert(++tries<100);
      }
    }
  }
  blocks.repeat=shuffle(blocks.fit,14004000).slice(0,48);
  return Object.fromEntries(Object.entries(blocks).map(([k,v],i)=>[k,shuffle(v,14005000+i)]));
}
export function runs() {
  const episodes=shuffle(Array.from({length:64},(_,i)=>14100000+i),14006000);
  const digests=new Set(episodes.map(seed=>digest(workloadCPU(seed))));
  assert.equal(digests.size,64);
  for(let i=0;i<16;i++)assert(!digests.has(digest(workloadCPU(13900000+i))));
  return episodes.flatMap(seed=>shuffle(policies,seed+1e6).map(rule=>({seed,rule})));
}

export function samples(folder,key,shapes) {
  const records=JSON.parse(readFileSync(folder+'/'+key+'.json'));
  assert.equal(records.length,shapes.length);
  return records.map(({s,ns},i)=>{
    assert.deepEqual(s,shapes[i]);
    return {s,us:fromSamples(ns,7),ns};
  });
}
