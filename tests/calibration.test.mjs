import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shape,cost,fromSamples,legacyTime,models,pairs,occupied,version} from '../src/calibration/service.mjs';
import {config,plan,replayCPU,workloadCPU,schedule,policies} from '../src/calibration/replay.mjs';
import {stream} from '../src/stream/engine.mjs';
import {digest,sources,shapes,samples,hash} from '../research/calibration/design.mjs';
import {fit} from '../research/calibration/fit.mjs';
import {learnNoise,forecast,challenger} from '../src/calibration/uncertainty.mjs';

const read=f=>JSON.parse(readFileSync(f)),base='data/calibration';
const lock=read(base+'/freeze.json'),study=read('results/calibration/study.json');
const {fits,details}=read('results/calibration/replay.json'),guard=fits[lock.selected];

test('µs conversions, causal attention counts and the native domain boundary',()=>{
  assert.equal(fromSamples([1400,1500,7000],3),2);
  assert.equal(fromSamples([2100,1400,1300],3),1);
  for(const bad of [[1,2],[1,0,3],[-1,3,4],[1,2,NaN]])assert.throws(()=>fromSamples(bad,3));
  const s=shape(12,13,[51,22,17,34,10]);
  assert.equal(pairs(s),373);
  assert.equal(occupied(s),2+4+2+2+3+1);
  assert.equal(cost(guard,s),91);
  assert.ok(Object.isFrozen(s)&&Object.isFrozen(s.past));
  for(const args of [[0,0,[]],[0,1,[4]],[33,0,[]],[1,0,Array(8).fill(1)],[0,0,[225]],[1,-1,[]],[1.1,0,[]]])
    assert.throws(()=>shape(...args));
  assert.throws(()=>cost({...guard,version:'unrecognized'},s));
  assert.throws(()=>cost({...guard,beta:[0]},s));
});
test('the original additive law is step-identical for matched allocations',()=>{
  for(let i=0;i<8;i++){
    const jobs=workloadCPU(17100000+i);
    const prior=stream(jobs,{order:'fifo',cap:1},config,{record:true});
    const now=replayCPU(jobs,1,guard,(s,_,pages)=>legacyTime(s.prompt,s.past.length,pages,config.overhead)-config.overhead);
    assert.equal(now.duration,prior.duration);
    assert.deepEqual(now.outputs,prior.outputs);
    assert.deepEqual(now.events.map(e=>[e.start,e.end,e.occupied,e.reservedBefore]),
      prior.events.map(e=>[e.start,e.end,e.pages,e.reserved]));
  }
});
test('duration driver sees a frozen current shape only, independent of hidden EOS and future arrivals',()=>{
  const first={id:0,prompt:32,limit:32,length:3,arrival:0};
  const paths=[[first],[{...first,length:7},{...first,id:1,arrival:450}]];
  const traces=paths.map(jobs=>{
    const iter=schedule(jobs,'point',guard);
    const states=[iter.next().value,iter.next(90).value,iter.next(11).value];
    for(const v of states){
      assert.deepEqual(Object.keys(v).sort(),['launch','occupied']);
      assert.deepEqual(Object.keys(v.launch).sort(),['past','prior','prompt']);
      assert.ok(Object.isFrozen(v)&&Object.isFrozen(v.launch.past));
    }
    return states;
  });
  assert.deepEqual(...traces);
  assert.throws(()=>replayCPU([first],'small',guard,()=>0));
  assert.throws(()=>replayCPU([{...first,prompt:193}],'point',guard,()=>1));
  assert.throws(()=>replayCPU([{...first,length:33}],'upper',guard,()=>1));
  assert.throws(()=>replayCPU([first],'invalid',guard,()=>1));
});
test('guard chooses the largest feasible mixed budget by enumeration, including exact deadlines',()=>{
  const state={streaming:true,prior:0,remaining:32,past:[50,81,23],overhead:3};
  for(const key of models)for(const rule of ['point','upper']) {
    const feasible=[];
    for(let i=1;i<=32;i++)if(cost(fits[key],shape(i,0,state.past),rule==='upper')<=92)feasible.push(i);
    assert.equal(plan(state,rule,fits[key]),feasible.at(-1)??0);
  }
  const synthetic={version,key:'additive',beta:[80,1,0,0],multiplier:1};
  assert.equal(plan(state,'point',synthetic),12);
  const jobs=[{id:0,prompt:1,length:2,limit:32,arrival:0}];
  for(const us of [92,93])assert.equal(replayCPU(jobs,'point',guard,()=>us).metrics.stalled,+(us===93));
});
test('disjoint shape sets, calibrated lookup vertices and pre-test selection can be reproduced',()=>{
  const grid=shapes();
  assert.deepEqual(sources(),lock.sources);
  assert.deepEqual(fit(base),lock);
  assert.deepEqual(fits,lock.fits);
  const seen=new Set();
  for(const group of ['fit','validation','calibration','test']){
    for(const {s,us} of samples(base,group,grid[group])){
      assert(!seen.has(digest(s)));seen.add(digest(s));
      if(group==='fit')assert.equal(cost(fits.grid,s),us);
      for(const model of Object.values(fits))assert.ok(cost(model,s,true)>=cost(model,s));
    }
  }
  assert.equal(seen.size,1288);
  assert.ok(grid.repeat.every(s=>seen.has(digest(s))));
  assert(!grid.fit.some(s=>[3,5].includes(s.past.length)));
  assert.equal(study.selected,'tile');
  assert.equal(study.pass,true);
});
test('every archived CPU replay regenerates and consumes every median exactly once',()=>{
  for(const [name,value] of Object.entries(study.inputs))
    assert.equal(hash(readFileSync(base+'/'+name+'.json')),value);
  const workloads=new Set(),totals={};
  let steps=0;
  for(const [seed,by] of Object.entries(details)){
    const jobs=workloadCPU(+seed);
    workloads.add(digest(jobs));
    for(const k of policies){
      const r=replayCPU(jobs,k,guard,(_,i)=>by[k][i]);
      assert.equal(r.count,by[k].length);steps+=r.count;
      assert.deepEqual(r.outputs.map(a=>a.length),jobs.map(j=>j.length));
      assert(r.events.every(e=>e.occupied<=e.reservedBefore&&e.reservedBefore<=96));
      const v=totals[k]??={good:0,stalled:0};
      v.good+=r.metrics.good;v.stalled+=r.metrics.stalled;
    }
  }
  assert.equal(workloads.size,64);assert.equal(steps,74998);
  for(const k of policies)for(const j of ['stalled','good'])assert.equal(totals[k][j],study.totals.native[k][j]);
  assert.equal(totals.point.stalled,596);
  assert.equal(study.totals.tile.point.stalled,0);
  assert.equal(study.examples[0].seed,14100029);
});
test('follow-up forecasts are reproducible from earlier errors, independent of new responses',()=>{
  const forecastFile=read('data/uncertainty/predictions.json'),result=read('results/uncertainty/study.json');
  assert.equal(digest(forecastFile),result.inputs.forecasts);
  for(const [f,v] of Object.entries(forecastFile.inputs))assert.equal(hash(readFileSync(f)),v);
  assert.equal(hash(readFileSync('data/uncertainty/observations.json')),result.inputs.observations);
  const noise=learnNoise(guard,details);
  assert.equal(noise.margin,9);
  assert.equal(challenger('margin',guard,9)[1].multiplier,92/83);
  const {seed,by}=forecastFile.forecasts[6];
  assert.deepEqual(forecast(workloadCPU(seed),'point',guard,noise,seed),by.point);
  assert.equal(by.point.stalls.length,48);
  const known=new Set(Object.keys(details).map(k=>digest(workloadCPU(+k))));
  for(const t of forecastFile.forecasts){assert(!known.has(t.workload));known.add(t.workload);}
  assert.equal(known.size,128);
  assert.equal(result.calls,87335);
  assert.equal(result.summary.point.covered,38);
  assert.ok(result.summary.upper.ensembleMAE>result.summary.upper.pointMAE);
  assert.equal(result.pass,true);
});
test('an independent block of CPU episodes tests frozen intervals against constant and raw baselines',()=>{
  const study=read('results/interval/study.json'),pred=read('data/interval/predictions.json');
  assert.equal(study.predictions,hash(readFileSync('data/interval/predictions.json')));
  assert.equal(study.observations,hash(readFileSync('data/interval/observations.json')));
  for(const [f,v] of Object.entries(pred.inputs))assert.equal(hash(readFileSync(f)),v);
  assert.equal(study.calls,12101);
  assert.equal(study.cases.length,64);
  assert.equal(new Set(study.cases.map(t=>t.seed)).size,64);
  assert.deepEqual([study.left,study.right,study.symmetric],[10,1,8]);
  for(const [name,expected] of Object.entries(study.result)){
    let sum=0,covered=0;
    for(const {bands,actual} of study.cases){
      const [a,b]=bands[name];
      assert.ok(a>=0&&a<=b&&b<=24);
      if(actual>=a&&actual<=b) covered++;
      sum+=b-a+20*Math.abs(actual-Math.max(a,Math.min(b,actual)));
    }
    assert.equal(sum/64,expected.score);
    assert.equal(covered,expected.covered);
  }
  assert.deepEqual([study.result.raw.covered,study.result.separate.covered],[25,60]);
});
