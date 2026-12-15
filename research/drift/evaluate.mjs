import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {splits,budget,hashes,get,save,folder,sources} from './common.mjs';
import {summarize} from '../../src/drift/metrics.mjs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';

const frozen=get('freeze');
assert.deepEqual(frozen.hashes,hashes([...sources,folder+'pilot.json',folder+'validation.json']));
const {trial,finish}=budget(30000);
const data=splits('shift'),rules=frozen.rules;
const csv=[],out={};

function compare(a,b,traces){
  const rows=a.map((x,i)=>({pass:x.good-b[i].good,stall:x.stalled-b[i].stalled,
    first:x.sumFirst-b[i].sumFirst,reference:b[i].sumFirst}));
  const n=rows.length,groups=[0,1,2,3].map(k=>rows.filter((r,i)=>i%4===k));
  const draw=random(10500000);
  const pass=[],stall=[],first=[];
  for(let k=0;k<4000;k++){
    let p=0,s=0,t=0,d=0;
    for(const group of groups)for(let j=0;j<group.length;j++){
      const r=group[Math.floor(draw()*group.length)];
      p+=r.pass;s+=r.stall;t+=r.first;d+=r.reference;
    }
    pass.push(100*p/(64*n));stall.push(100*s/(64*n));first.push(-100*t/d);
  }
  const sum=key=>rows.reduce((v,r)=>v+r[key],0);
  const interval=x=>[percentile(x,.025),percentile(x,.975)];
  function example(key,direction){
    const scores=rows.map(r=>r[key]*direction);
    const i=scores.indexOf(Math.max(...scores));
    const {seed,shape,kind}=traces[i];
    return {seed,shape,kind,...rows[i]};
  }
  const gain=100*sum('pass')/(64*n),cost=100*sum('stall')/(64*n);
  const reduction=-100*sum('first')/sum('reference');
  return {gain,cost,reduction,passCI:interval(pass),stallCI:interval(stall),firstCI:interval(first),
    win:rows.filter(r=>r.pass>0).length,tie:rows.filter(r=>!r.pass).length,loss:rows.filter(r=>r.pass<0).length,
    best:example('pass',1),worst:example('pass',-1),breakdown:example('stall',1),
    accepted:gain>=.25&&interval(pass)[0]>0&&reduction>=1&&interval(stall)[1]<=.20};
}

function record(block,key,t,r) {
  if(!csv.length)csv.push(['block','rule','seed','kind','shape','sha256',...Object.keys(r)].join(','));
  csv.push([block,key,t.seed,t.kind,t.shape,t.digest,...Object.values(r)].join(','));
  return r;
}
for(const block of ['primary','shift']){
  const traces=data[block],runs={},scores={},strata={};
  for(const [name,rule] of Object.entries(rules)){
    const rows=traces.map(t=>record(block,name,t,trial(t,rule)));
    runs[name]=rows;scores[name]=summarize(rows);
    for(let k=0;k<4;k++){
      const key=traces[k].kind+'-'+traces[k].shape;
      const m=summarize(rows.filter((r,i)=>i%4===k));
      (strata[key]??={})[name]={good:m.good,stalled:m.stalled,meanFirst:m.meanFirst,n:m.n};
    }
  }
  const contrast=compare(runs.track,runs.ceiling,traces);
  // Pareto membership is relative only to these policies and three axes.
  const frontier=Object.keys(scores).filter(name=>{
    const a=scores[name];
    return !Object.values(scores).some(b=>b.good>=a.good&&b.stalled<=a.stalled&&b.sumFirst<=a.sumFirst&&
      (b.good>a.good||b.stalled<a.stalled||b.sumFirst<a.sumFirst));
  });
  out[block]={scores,strata,frontier,contrast};
  console.log(block,contrast);
}
const sweep={};
const subset=data.primary.slice(0,96);
for(const [tag,world,extra] of [['normal',{},0],['plus2',{},2],['plus10',{},10],['plus25',{},25],
                                  ['biased',{bias:-40},0],['bursts',{extraBurst:32},0]]){
  const conditions={};
  for(const key of ['ceiling','track']){
    const rows=subset.map(t=>record(tag,key,t,trial(t,rules[key],world,key==='track'?extra:0)));
    conditions[key]=summarize(rows);
  }
  sweep[tag]=conditions;
}
const runs=finish();
assert.equal(runs,5760);
save('study',{out,sweep,runs,unique:Object.values(data).flat().length});
writeFileSync(folder+'episodes.csv',csv.join('\n')+'\n');
save('manifest',hashes([folder+'freeze.json',folder+'episodes.csv',folder+'study.json']));
