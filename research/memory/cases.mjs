import {memorySim} from '../../src/memory/engine.mjs';
import {read,save,inputs} from './common.mjs';
import assert from 'node:assert/strict';

const {rules}=read('freeze'),study=read('study');
const profiles=[...inputs('primary').slice(0,24),...inputs('shift').slice(0,8)];
let count=0;
function launch(jobs,pages,key='shared',record=false,edit=null){
  if(++count>3000)throw Error('Illustration budget exceeded');
  const {sharing,rule}=rules[key];
  return memorySim(jobs,rule,{pages,sharing},{record,edit});
}
let paradox=null,negative=0,adjacent=0;
for(const x of profiles){
  let a=launch(x.jobs,32).metrics;
  for(let p=33;p<=88;p++){
    const b=launch(x.jobs,p).metrics;
    adjacent++;
    if(b.good<a.good){
      negative++;
      if(b.evictions>a.evictions&&b.stalled>a.stalled&&(!paradox||a.good-b.good>paradox.diff))
        paradox={pages:p-1,seed:x.seed,regime:x.regime,jobs:x.jobs,diff:a.good-b.good,a,b};
    }
    a=b;
  }
}
assert(paradox);
function pair(jobs){
  const a=launch(jobs,paradox.pages).metrics,b=launch(jobs,paradox.pages+1).metrics;
  return a.good>b.good&&b.evictions>a.evictions&&b.stalled>a.stalled?{jobs,a,b}:null;
}
let reduced=pair(paradox.jobs);
outer:while(reduced.jobs.length>1){
  for(let i=0;i<reduced.jobs.length;i++){
    const candidate=pair(reduced.jobs.filter((_,k)=>i!==k).map((j,id)=>({...j,id})));
    if(candidate){reduced=candidate;continue outer;}
  }
  break;
}
const {jobs,...full}=paradox;
let fork=null;
outer:for(const x of profiles){
  const a=launch(x.jobs,48,'eager',true);
  for(const e of a.events)for(const fault of e.faults)for(const alt of fault.candidates.slice(1)){
    if(count>=2980)break outer;
    const edit={fault:fault.index,id:alt.id};
    const b=launch(x.jobs,48,'eager',false,edit).metrics;
    const delta=b.good-a.metrics.good;
    if(!fork||delta>fork.delta)fork={seed:x.seed,regime:x.regime,edit,baseId:fault.id,step:e.step,delta,a:a.metrics,b};
  }
}
assert(fork);
save('cases',{count,negative,adjacent,full,reduced,fork,win:study.primary.extremes[2].seed});
console.log({count,negative,adjacent,seed:full.seed,pages:full.pages,loss:full.diff,
  reduced:[reduced.jobs.length,...[reduced.a,reduced.b].map(m=>[m.good,m.evictions,m.stalled])],
  fork:[fork.seed,fork.step,fork.baseId,fork.edit,fork.delta],win:study.primary.extremes[2].seed});
