import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import {aggregate} from '../../src/stream/metrics.mjs';
import {kind,cost,models,fromSamples,version} from '../../src/calibration/service.mjs';
import {policies,replayCPU,workloadCPU} from '../../src/calibration/replay.mjs';
import {shapes,runs,digest,hash,samples} from './design.mjs';
import {fit,errors} from './fit.mjs';

const folder=process.argv[2]??'data/calibration',dest=process.argv[3]??'results/calibration';
const raw=k=>readFileSync(join(folder,k+'.json')), get=k=>JSON.parse(raw(k));
const meta=get('development'),capture=get('challenge');
assert.deepEqual(meta.identity,capture.identity);
assert.equal(meta.binary,capture.binary);
assert.equal(meta.identity.version,version);
const lock=fit(folder);
assert.deepEqual(lock,get('freeze'),'Development freeze changed');
assert.equal(meta.identity.source,lock.sources['research/calibration/block.c']);
const {fits,selected}=lock,chosen=fits[selected],grid=shapes();
const test=samples(folder,'test',grid.test),repeat=samples(folder,'repeat',grid.repeat);
const train=samples(folder,'fit',grid.fit);
const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
const byModel=fn=>Object.fromEntries(models.map(key=>[key,fn(fits[key],key)]));
const byPolicy=fn=>Object.fromEntries(policies.map(k=>[k,fn(k)]));

function interval(rows,group,stat,seed) {
  const strata=Object.values(Object.groupBy(rows,group));
  const u=random(seed);
  const samples=Array.from({length:4000},()=>stat(strata.flatMap(a=>a.map(()=>a[Math.floor(u()*a.length)]))));
  return [stat(rows),percentile(samples,.025),percentile(samples,.975)];
}
const timing=byModel(m=>Object.fromEntries(['all','prompt','decode','mixed'].map(k=>
  [k,errors(test.filter(r=>k==='all'||kind(r.s)===k),m)])));
const pairs=test.map(({s,us})=>({group:kind(s),a:Math.abs(us-cost(fits.additive,s))/us,b:Math.abs(us-cost(chosen,s))/us}));
const reduction=interval(pairs,x=>x.group,a=>100*(1-avg(a.map(v=>v.b))/avg(a.map(v=>v.a))),14200000);
const pass=reduction[0]>=20&&reduction[1]>0;
const original=new Map(train.map(r=>[digest(r.s),r.us]));
const deltas=repeat.map(r=>100*(r.us/original.get(digest(r.s))-1));
const drift={n:deltas.length,median:percentile(deltas,.5),p95abs:percentile(deltas.map(Math.abs),.95)};
const records=get('schedules'),order=runs();
assert.equal(order.length,records.length);
const rows=[],traces=[],details={},hashes=new Set(),observed='native';
const keys=[observed,...models],sensitivity={};
let calls=0;
const csv=['seed,group,rule,service,requests,success,slow,stalled,late_gaps,first_sum_us,p95_first_us,p95_gap_us,duration_us,outputs,steps'];
function append(seed,rule,key,m) {
  csv.push([seed,seed%4,rule,key,m.n,m.good,m.slow,m.stalled,m.missedGaps,m.sumFirst,m.p95First,
    m.p95Gap,m.duration,m.tokens,m.count].join(','));
}
for(let i=0;i<order.length;i+=5){
  const seed=order[i].seed,jobs=workloadCPU(seed),id=digest(jobs);
  assert(!hashes.has(id));hashes.add(id);
  const by=Object.fromEntries(keys.map(k=>[k,{}]));
  const real={};
  for(let j=i;j<i+5;j++){
    const {rule,ns,workload,launches,...info}=records[j];
    assert.deepEqual({rule,...info},order[j]);assert.equal(id,workload);
    const us=ns.map(a=>fromSamples(a,3));
    const result=replayCPU(jobs,rule,chosen,(_,k)=>us[k]);
    assert.equal(result.count,ns.length);
    assert.equal(digest(result.events.map(e=>e.launch)),launches,'Observed shape stream changed');
    calls+=result.count;
    by.native[rule]=result.metrics;
    real[rule]=us;
    append(seed,rule,observed,result.metrics);
    for(const k of models){
      const m=replayCPU(jobs,rule,chosen,s=>cost(fits[k],s)).metrics;
      by[k][rule]=m;
      append(seed,rule,k,m);
    }
    if(['point','upper'].includes(rule)){
      for(const n of [0,3,10]){
        const r=replayCPU(jobs,rule,chosen,s=>cost(chosen,s),n).metrics;
        (sensitivity[rule+'+'+n]??=[]).push(r);
      }
    }
  }
  const errorsBy=byModel((m,key)=>ranking(by.native,by[key]));
  rows.push({seed,by,errorsBy});
  details[seed]=real;
  traces.push({seed,observed:policies.map(rule=>by.native[rule].good),
    estimated:byModel((_,k)=>policies.map(rule=>by[k][rule].good))});
}
assert.equal(calls*3,capture.measuredForwards);
assert.equal(capture.schedules,records.length);
assert.equal(meta.gridCalls,lock.counts.reduce((a,b)=>a+b));
assert.equal(capture.gridCalls,test.length+repeat.length);

function ranking(a,b) {
  let strict=0,wrong=0,tied=0;
  for(const [i,k] of policies.entries())for(const t of policies.slice(i+1)){
    const x=Math.sign(a[k].good-a[t].good),y=Math.sign(b[k].good-b[t].good);
    if(!x)continue;
    strict++;
    if(!y)tied++;else if(x!==y)wrong++;
  }
  return {strict,wrong,tied,loss:strict?(wrong+.5*tied)/strict:null};
}

const summarize=(subset,key)=>byPolicy(rule=>aggregate(subset.map(r=>r.by[key][rule])));
const totals=Object.fromEntries(keys.map(k=>[k,summarize(rows,k)]));
const compare=byModel((model,key)=>{
  const ranked=rows.filter(r=>r.errorsBy[key].strict>0);
  function take(a){return 100*avg(a.map(r=>r.errorsBy[key].loss));}
  const error=interval(ranked,r=>r.seed%4,take,14200001);
  const throughputError=rows.flatMap(r=>policies.map(k=>100*Math.abs(r.by.native[k].duration/r.by[key][k].duration-1)));
  return {error,ranked:ranked.length,strict:ranked.reduce((s,r)=>s+r.errorsBy[key].strict,0),
    wrong:ranked.reduce((s,r)=>s+r.errorsBy[key].wrong,0),ties:ranked.reduce((s,r)=>s+r.errorsBy[key].tied,0),
    half:[0,32].map(i=>take(rows.slice(i,i+32).filter(r=>r.errorsBy[key].strict>0))),
    throughputMAPE:avg(throughputError)};
});
const contrast=(a,b)=>interval(rows,r=>r.seed%4,s=>100*avg(s.map(r=>r.by.native[a].good-r.by.native[b].good))/24,14200002);
const groups=[0,1,2,3].map(i=>summarize(rows.filter(r=>r.seed%4===i),observed));
const differences={upperPoint:contrast('upper','point'),upperSmall:contrast('upper','small'),pointSmall:contrast('point','small')};
const sweep=Object.fromEntries(Object.entries(sensitivity).map(([k,a])=>[k,aggregate(a)]));
// Pick the largest ranking reversal between two rules, with stable ties.
function example(which){
  let best=-Infinity,item=null;
  for(const r of rows)for(const a of policies)for(const b of policies){
    if(a===b)continue;
    const actual=r.by.native[a].good-r.by.native[b].good;
    const predicted=r.by[which][a].good-r.by[which][b].good;
    const value=actual-predicted+(actual>0&&predicted<0?100:0);
    if(value>best){best=value;item={seed:r.seed,a,b,actual,predicted,which};}
  }
  return item;
}
const examples=[example(selected),example('additive')];
const plots=test.map(({s,us,ns})=>({s,us,ns}));
const study={version,selected,identity:meta.identity,inputs:Object.fromEntries(['development','fit','validation','calibration',
  'freeze','challenge','test','repeat','schedules'].map(k=>[k,hash(raw(k))])),
  calls,shapes:test.length,policies,episodes:rows.length,timing,reduction,pass,drift,compare,totals,groups,differences,sweep,examples};
mkdirSync(dest,{recursive:true});
for(const [f,obj] of Object.entries({study,replay:{fits,plots,traces,details}}))
  writeFileSync(join(dest,f+'.json'),JSON.stringify(obj)+'\n');
writeFileSync(join(dest,'episodes.csv'),csv.join('\n')+'\n');
console.log({selected,calls,reduction,pass,drift,compare,differences,examples});
console.table(Object.fromEntries(policies.map(k=>{
  const {good,stalled,meanFirst,p95Gap,throughput}=totals.native[k];
  return [k,{good,stalled,meanFirst,p95Gap,throughput}];
})));
