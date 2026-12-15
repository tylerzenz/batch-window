import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {digest,hash} from '../calibration/design.mjs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import {fromSamples} from '../../src/calibration/service.mjs';
import {replayCPU,workloadCPU} from '../../src/calibration/replay.mjs';
import {learnNoise,forecast} from '../../src/calibration/uncertainty.mjs';

const [mode='score',folder='data/interval',dest='results/interval']=process.argv.slice(2);
const paths=['results/calibration/replay.json','results/uncertainty/traces.json',
  'research/uncertainty/interval.md','research/uncertainty/interval.mjs','research/calibration/reference.py',
  'research/calibration/interval_capture.py','src/calibration/service.mjs','src/calibration/replay.mjs',
  'src/calibration/uncertainty.mjs','src/workloads.mjs','src/metrics.mjs','src/stream/metrics.mjs',
  'src/stream/policy.mjs','research/calibration/design.mjs'];
const inputs=Object.fromEntries(paths.map(p=>[p,hash(readFileSync(p))]));
const {fits,details}=JSON.parse(readFileSync(paths[0]));
const training=JSON.parse(readFileSync(paths[1]));
const earlier=new Set([...Object.keys(details).map(Number),...training.map(t=>t.seed)].map(s=>digest(workloadCPU(s))));
assert.equal(earlier.size,128);
const prior=training.map(t=>t.byRule.point),noise=learnNoise(fits.tile,details);
const rank=(a,k)=>a.sort((x,y)=>x-y)[k-1];
const below=prior.map(({actual,interval})=>Math.max(0,interval[0]-actual));
const above=prior.map(({actual,interval})=>Math.max(0,actual-interval[1]));
const fixed=[4,61].map(k=>rank(prior.map(t=>t.actual),k));
const symmetric=rank(below.map((v,i)=>Math.max(v,above[i])),59);
const left=rank(below,62),right=rank(above,62);
const rows=Array.from({length:64},(_,i)=>{
  const seed=16100000+i,jobs=workloadCPU(seed),workload=digest(jobs);
  assert(!earlier.has(workload));earlier.add(workload);
  const {interval:[lo,hi],stalls}=forecast(jobs,'point',fits.tile,noise,seed);
  const expand=(l,r)=>[Math.max(0,lo-l),Math.min(24,hi+r)];
  return {seed,workload,stalls,bands:{raw:[lo,hi],fixed,symmetric:expand(symmetric,symmetric),separate:expand(left,right)}};
});
const pred={inputs,fixed,symmetric,left,right,rows},file=join(folder,'predictions.json');
if(mode==='freeze'){
  writeFileSync(file,JSON.stringify(pred)+'\n',{flag:'wx'});
  console.log({fixed,symmetric,left,right,sha:hash(readFileSync(file))});
  process.exit(0);
}
assert.equal(mode,'score');
assert.deepEqual(pred,JSON.parse(readFileSync(file)));
const raw=readFileSync(join(folder,'observations.json'));
const {records,info}=JSON.parse(raw);
assert.equal(info.predictions,hash(readFileSync(file)));
assert.equal(info.binary,JSON.parse(readFileSync('data/calibration/development.json')).binary);
assert.equal(records.length,64);
let calls=0;
const methods=Object.keys(rows[0].bands);
const cases=rows.map(({seed,workload,bands})=>{
  const rec=records.find(r=>r.seed===seed);
  assert.equal(rec.workload,workload);
  const run=replayCPU(workloadCPU(seed),'point',fits.tile,(_,i)=>fromSamples(rec.ns[i],3));
  const m=run.metrics;
  assert.equal(run.count,rec.ns.length);
  assert.equal(digest(run.events.map(e=>e.launch)),rec.launches);
  assert.deepEqual(rec.values,[m.good,m.stalled,m.sumFirst,m.duration,m.missedGaps]);
  calls+=run.count;
  const actual=m.stalled;
  const scores=Object.fromEntries(methods.map(k=>{
    const [a,b]=bands[k];
    return [k,b-a+20*Math.max(0,a-actual,actual-b)];
  }));
  return {seed,actual,bands,scores};
});
assert.equal(calls,info.calls);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const result=Object.fromEntries(methods.map(k=>{
  const covered=cases.filter(({actual,bands})=>bands[k][0]<=actual&&actual<=bands[k][1]).length;
  const width=mean(cases.map(t=>t.bands[k][1]-t.bands[k][0]));
  const score=mean(cases.map(t=>t.scores[k]));
  return [k,{covered,width,score}];
}));
const u=random(16200000),diff=cases.map(t=>t.scores.fixed-t.scores.separate);
const boot=Array.from({length:4000},()=>mean(diff.map((_,i)=>diff[4*Math.floor(u()*16)+i%4])));
const effect=[mean(diff),percentile(boot,.025),percentile(boot,.975)];
const reduction=100*effect[0]/result.fixed.score;
const pass=result.separate.covered>=58&&reduction>=10&&effect[1]>0;
const study={calls,result,effect,reduction,pass,fixed,symmetric,left,right,
  predictions:info.predictions,observations:hash(raw),cases};
mkdirSync(dest,{recursive:true});
writeFileSync(join(dest,'study.json'),JSON.stringify(study)+'\n');
console.table(result);
console.log({calls,effect,reduction,pass});
