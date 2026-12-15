import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {digest,hash} from '../calibration/design.mjs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import {aggregate} from '../../src/stream/metrics.mjs';
import {fromSamples} from '../../src/calibration/service.mjs';
import {replayCPU,workloadCPU} from '../../src/calibration/replay.mjs';
import {contestants,challenger} from '../../src/calibration/uncertainty.mjs';
import {order,freeze} from './forecast.mjs';

const folder=process.argv[2]??'data/uncertainty',dest=process.argv[3]??'results/uncertainty';
const raw=k=>readFileSync(join(folder,k+'.json')),get=k=>JSON.parse(raw(k));
const prediction=get('predictions');
assert.deepEqual(prediction,freeze(),'Forecast changed');
const {records,info}=get('observations');
assert.equal(digest(prediction),info.forecasts);
assert.equal(info.binary,JSON.parse(readFileSync('data/calibration/development.json')).binary);
assert.equal(records.length,order.length);
const fit=JSON.parse(readFileSync('data/calibration/freeze.json')).fits.tile;
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const each=fn=>Object.fromEntries(contestants.map(k=>[k,fn(k)]));
const primary={},repeat={};
let calls=0;
for(const [i,{ns,workload,launches,...key}] of records.entries()){
  assert.deepEqual(key,order[i]);
  const jobs=workloadCPU(key.seed);
  assert.equal(workload,digest(jobs));
  const model=challenger(key.rule,fit,prediction.margin);
  const run=replayCPU(jobs,...model,(_,i)=>fromSamples(ns[i],3));
  assert.equal(run.count,ns.length);
  assert.equal(digest(run.events.map(e=>e.launch)),launches);
  ((key.repeat?repeat:primary)[key.seed]??={})[key.rule]=run.metrics;
  calls+=run.count;
}
assert.equal(calls*3,info.forwards);
const csv=['seed,rule,stalled,deterministic,expected,lower,upper,good,deterministicGood,expectedGood,firstSumUs,durationUs,repeatStalled,repeatGood'];
const traces=prediction.forecasts.map(({seed,by})=>{
  const actual=primary[seed];
  const byRule=each(k=>{
    const {deterministic,expected,interval,good,expectedGood,stalls}=by[k],v=actual[k],again=repeat[seed]?.[k];
    csv.push([seed,k,v.stalled,deterministic,expected,...interval,v.good,good,expectedGood,
      v.sumFirst,v.duration,again?.stalled,again?.good].join(','));
    return {actual:v.stalled,deterministic,expected,interval,stalls,again:again?.stalled};
  });
  const comparisons=[];
  for(const [i,a] of contestants.entries())for(const b of contestants.slice(i+1)){
    const sign=Math.sign(actual[a].good-actual[b].good);
    if(sign)comparisons.push(['good','expectedGood'].map(k=>{
      const diff=Math.sign(by[a][k]-by[b][k]);
      return diff===sign?0:diff===0?.5:1;
    }));
  }
  return {seed,byRule,ranking:comparisons.length?[0,1].map(i=>mean(comparisons.map(v=>v[i]))):null};
});
function paired(fn,seed) {
  const u=random(seed),a=traces.map(fn);
  const dist=Array.from({length:4000},()=>mean(a.map((_,i)=>a[4*Math.floor(u()*16)+i%4])));
  return [mean(a),percentile(dist,.025),percentile(dist,.975)];
}
function gain({actual,deterministic,expected}) {
  return Math.abs(deterministic-actual)-Math.abs(expected-actual);
}
const improvement=paired(t=>gain(t.byRule.point),15200000);
const pass=improvement[0]>=1&&improvement[1]>0;
const summary=each(k=>{
  const a=traces.map(r=>r.byRule[k]), repeats=a.filter(v=>v.again!==undefined);
  return {measured:aggregate(Object.values(primary).map(v=>v[k])),
    forecast:mean(a.map(v=>v.expected)),meanStalls:mean(a.map(v=>v.actual)),
    pointMAE:mean(a.map(v=>Math.abs(v.deterministic-v.actual))),
    ensembleMAE:mean(a.map(v=>Math.abs(v.expected-v.actual))),
    covered:a.filter(v=>v.interval[0]<=v.actual&&v.interval[1]>=v.actual).length,
    repeatMAE:mean(repeats.map(v=>Math.abs(v.again-v.actual)))};
});
const ranked=traces.filter(t=>t.ranking);
const ranking={n:ranked.length,loss:[0,1].map(i=>100*mean(ranked.map(r=>r.ranking[i])))};
const marginAgainst=each((k,i)=>paired(t=>100*(primary[t.seed].margin.good-primary[t.seed][k].good)/24,15200001));
const flips=Object.entries(repeat).filter(([seed,b])=>{
  const a=primary[seed];
  return (a.point.good-a.margin.good)*(b.point.good-b.margin.good)<0;
}).length;
const study={calls,margin:prediction.margin,improvement,pass,summary,ranking,marginAgainst,flips,
  inputs:{forecasts:info.forecasts,observations:hash(raw('observations'))}};
console.log({calls,improvement,pass,ranking,marginAgainst,flips});
console.table(each(k=>{
  const {measured,...stats}=summary[k];
  return {good:measured.good,stalls:measured.stalled,start:measured.meanFirst,...stats};
}));
mkdirSync(dest,{recursive:true});
writeFileSync(join(dest,'study.json'),JSON.stringify(study)+'\n');
writeFileSync(join(dest,'traces.json'),JSON.stringify(traces)+'\n');
writeFileSync(join(dest,'episodes.csv'),csv.join('\n')+'\n');
