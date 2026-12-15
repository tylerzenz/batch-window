import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {read,folder,datasets,hashes} from '../research/stream/common.mjs';
import {aggregate,score} from '../src/stream/metrics.mjs';
import {reserveFromHistory,measuredPrice} from '../src/stream/feedback.mjs';
import {firstReserve} from '../src/stream/probe.mjs';
import {stream} from '../src/stream/engine.mjs';
import {cliffJobs} from '../src/stream/traffic.mjs';
import {passes,parseWorkload,branchScore} from '../src/stream/fork.mjs';
import {validateReplay,timeline} from '../src/stream/replay.mjs';

const study=read('study'),diagnostics=read('diagnostics');
const rules={...study.rules,...diagnostics.rules};
function csv(file) {
  // These numeric study exports have no quoted fields.
  const [header,...rows]=readFileSync(folder+file+'.csv','utf8').trim().split('\n');
  const keys=header.split(',');
  return rows.map(raw=>{
    const cells=raw.split(',');
    assert.equal(cells.length,keys.length);
    return Object.fromEntries(keys.map((k,i)=>[k,/^-?\d+$/.test(cells[i])?+cells[i]:cells[i]]));
  });
}

test('preselection, diagnostics and feedback digests match the frozen studies',()=>{
  for(const manifest of [read('freeze').hashes,read('manifest'),read('feedback-manifest'),read('probe-manifest')])
    assert.deepEqual(hashes(Object.keys(manifest)),manifest);
  const {screen,finalists,controls}=read('search');
  assert.deepEqual([screen.length,finalists.length,controls.length],[32,8,40]);
  assert.equal(diagnostics.runs,24192);
});

test('one launch can safely release the reserve only within the stated error model',()=>{
  for(let input=1;input<=256;input++)for(let error=-64;error<=64;error++)
    assert.equal(firstReserve({input,residual:input*10+error},'interval'),108);
  assert.equal(firstReserve({input:64,residual:576},'interval'),108);
  assert.equal(firstReserve({input:64,residual:575},'interval'),0);
  const rows=csv('probe');
  assert.equal(rows.length,12288);
  const observations=new Map();
  for(const row of rows){
    if(!observations.has(row.sha256)) observations.set(row.sha256,{n:0,input:row.input});
    const pair=observations.get(row.sha256);
    assert.equal(row.input,pair.input);pair.n++;
    if(row.controller.includes('_')){
      assert.equal(firstReserve({input:row.input,residual:row.price*row.input+row.error},
        row.controller.split('_')[0]),row.reserve);
    }
    if(['constant','previous','interval_bounded','interval_exact'].includes(row.controller))
      assert.equal(row.stalled,0);
  }
  assert.equal(observations.size,768);
  for(const pair of observations.values()) assert.equal(pair.n,16);
  const {totals}=read('probe').out.primary;
  assert.deepEqual([totals.constant.good,totals.interval_bounded.good,totals.midpoint_bounded.stalled,
    totals.interval_biased.stalled],[16932,17081,996,8604]);
});

test('published stream totals match all 9,600 paired rows and their original inputs',()=>{
  const {splits,unique,rejected}=datasets(true);
  assert.equal(unique,1216);
  assert.deepEqual(rejected,[]);
  const all=[...csv('traces'),...csv('diagnostics')];
  assert.equal(all.length,9600);
  for(const suite of ['primary','shift']) {
    const target=splits[suite];
    const summary=study.suites[suite];
    const {strict,reserve}=diagnostics.data[suite];
    for(const [policy,expected] of Object.entries({...summary.metrics,strict,reserve})) {
      const rows=all.filter(row=>row.suite===suite&&row.policy===policy);
      assert.deepEqual(rows.map(r=>[r.kind,r.seed,r.sha256]),target.map(t=>[t.kind,t.seed,t.hash]));
      assert.deepEqual(aggregate(rows),expected);
    }
    const d=summary.comparisons.fixed;
    assert.equal(d.win+d.tie+d.loss,target.length);
    assert.equal(d.points,100*(summary.metrics.adaptive.good-summary.metrics.fixed.good)/strict.n);
    assert.equal(strict.stalled,0);
    assert.equal(reserve.stalled,0);
  }
  const {fixed,adaptive}=study.suites.primary.metrics;
  assert.deepEqual([fixed.good,adaptive.good,adaptive.stalled,diagnostics.data.primary.strict.good],
    [9425,11966,4057,11955]);
});

test('every recorded feedback action uses only prior windows in its own episode',()=>{
  const rows=csv('windows'),history=new Map(),unique=new Set();
  assert.equal(rows.length,9216);
  let upStalls=0;
  for (const row of rows) {
    const {episode,window,sha256,actualPrice,controller,reserve,measured}=row;
    const key=episode+'-'+controller;
    const previous=history.get(key)??[];
    assert.equal(previous.length,window);
    const expected=controller==='zero'?0:controller==='buffer'?125:
      !window||previous.slice(controller==='last'?-1:-3).includes(10)?125:0;
    assert.equal(reserve,expected);
    if(row.block==='persistent'&&controller==='last'&&row.stalled) {
      assert.equal(previous.at(-1),9);assert.equal(actualPrice,10);
      upStalls+=row.stalled;
    }
    assert.equal(measured,actualPrice);
    previous.push(measured);history.set(key,previous);unique.add(sha256);
  }
  assert.equal(upStalls,1503);
  assert.equal(unique.size,2304);
  for(const price of [9,10]) {
    const run=stream(cliffJobs(),rules.strict,{overhead:250},{record:true,actualPrice:price});
    assert.equal(measuredPrice(run.events,250),price);
  }
  assert.equal(reserveFromHistory([10,9,9,9],3),0);
  assert.throws(()=>measuredPrice([],0));
});

test('the budget interval reproduces and every one-request deletion breaks the reduced losses',()=>{
  const cases=read('cases'),jobs=cliffJobs(),rule={order:'share',cap:99};
  const at=stream(jobs,rule,{},{record:true}).events[2];
  const scan=Array.from({length:257},(_,n)=>branchScore(jobs,rule,{},9,at,n));
  assert.deepEqual(scan,cases.sweep);
  assert.deepEqual(scan.filter(x=>x.good===5).map(x=>x.budget),Array.from({length:21},(_,i)=>78+i));
  assert.equal(scan[77].stalls,4);
  for(const {jobs} of Object.values(cases.examples)) {
    const loss=js=>passes(stream(js,rules.fixed))>passes(stream(js,rules.adaptive));
    assert.ok(loss(jobs));
    for(const j of jobs)
      assert.ok(!loss(jobs.filter(x=>x!==j).map((job,id)=>({...job,id}))));
  }
});

test('local replay validates outcomes and accepts only bounded built-in simulations',()=>{
  const jobs=parseWorkload('0, 8, 5\n2000, 94, 7');
  assert.throws(()=>parseWorkload('300,1,2\n0,1,3'));
  assert.throws(()=>parseWorkload('0, 1, 129'));
  const pair=[rules.fixed,rules.strict];
  const runs=pair.map(rule=>stream(jobs,rule,{},{record:true,actualPrice:10}));
  const data={version:2,model:'synthetic',timeUnit:'microseconds',mode:'compare',config:runs[0].config,
    actualPrice:10,jobs,rules:pair,edit:null,stats:runs.map(score),timelines:runs.map(timeline)};
  assert.equal(validateReplay(data,rules).alt,'strict');
  for(const changes of [{version:1},{actualPrice:11},{timelines:[]},{rules:[{},{}]},{jobs:Array(41).fill(jobs[0])}])
    assert.throws(()=>validateReplay({...data,...changes},rules));
});
