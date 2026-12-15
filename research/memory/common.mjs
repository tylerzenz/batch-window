import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {memoryTraffic} from '../../src/memory/traffic.mjs';
import {memorySim} from '../../src/memory/engine.mjs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import assert from 'node:assert/strict';

export const folder='results/memory/';
export const read=k=>JSON.parse(readFileSync(folder+k+'.json'));
export const save=(k,v)=>{mkdirSync(folder,{recursive:true});writeFileSync(folder+k+'.json',JSON.stringify(v)+'\n');};
export const hash=x=>createHash('sha256').update(x).digest('hex');
export const sources=()=>Object.fromEntries(['src/workloads.mjs','src/metrics.mjs',...['policy','engine','pool','traffic'].map(f=>'src/memory/'+f+'.mjs'),
  ...['common.mjs','select.mjs','evaluate.mjs','protocol.md'].map(f=>'research/memory/'+f)].map(f=>[f,hash(readFileSync(f))]));
const blocks={pilot:[18100000,8],validation:[18200000,48],primary:[18300000,192],shift:[18400000,96]};
export function inputs(k){
  const [base,n]=blocks[k];
  return Array.from({length:n},(_,i)=>{
    const seed=base+i,regime=i%4+(k==='shift'?4:0);
    const jobs=memoryTraffic(seed,regime);
    return {seed,regime,jobs,id:hash(JSON.stringify(jobs))};
  });
}
export function unique(list){
  const ids=new Set(list.map(x=>x.id));
  assert.equal(ids.size,list.length,'Duplicate workload');
}
export function run(input,controller,params={},extra={}){
  const {rule,sharing}=controller;
  const sim=memorySim(input.jobs,rule,{sharing,...params},extra);
  assert.equal(sim.status,'ok');
  return sim.metrics;
}
export function combine(rows,size=16){
  const sum=key=>rows.reduce((s,r)=>s+r[key],0);
  const n=sum('n'),busy=sum('busy'),duration=sum('duration');
  return {n,good:sum('good'),stalled:sum('stalled'),slow:sum('slow'),lateGaps:sum('broken'),
    evictions:sum('evictions'),recomputed:sum('recomputed'),discarded:sum('discarded'),steps:sum('steps'),
    used:sum('liveTime')/busy,held:sum('heldTime')/busy,shared:sum('sharedTime')/busy,cold:sum('coldTime')/busy,
    slackTokens:sum('slackTime')/busy,saved:sum('hits')*size,hot:sum('hot'),hits:sum('hits'),
    replaced:sum('replaced'),maxWait:Math.max(...rows.map(r=>r.maxWait))/1000,firstSum:sum('firstSum'),
    meanFirst:sum('firstSum')/n/1000,p95First:sum('p95First')/rows.length/1000,
    p95End:sum('p95End')/rows.length/1000,output:sum('decoded'),duration,throughput:sum('decoded')*1e6/duration};
}
export function paired(rows,a,b){
  const u=random(18500000),groups=Object.values(Object.groupBy(rows,v=>v.regime));
  const differences=groups.map(group=>group.map(({by})=>['good','stalled','firstSum'].map(k=>by[b][k]-by[a][k])));
  const all=[[],[],[]],values=[0,0,0];
  const scale=[100/(32*rows.length),100/(32*rows.length),1/(32000*rows.length)];
  for(let i=-1;i<4000;i++){
    const sums=[0,0,0];
    for(const group of differences)for(let j=0;j<group.length;j++){
      const d=group[i<0?j:Math.floor(u()*group.length)];
      for(let t=0;t<3;t++)sums[t]+=d[t];
    }
    for(let t=0;t<3;t++)if(i<0)values[t]=sums[t]*scale[t];else all[t].push(sums[t]*scale[t]);
  }
  const [good,stall,first]=all.map((v,i)=>[values[i],percentile(v,.025),percentile(v,.975)]);
  return {a,b,good,stall,first,wins:rows.filter(v=>v.by[b].good>v.by[a].good).length,
    losses:rows.filter(v=>v.by[b].good<v.by[a].good).length};
}
