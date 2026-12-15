import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {memorySim} from '../src/memory/engine.mjs';
import {memoryTraffic} from '../src/memory/traffic.mjs';
import {PagePool} from '../src/memory/pool.mjs';
import {eager,reserve,target,commitment,victimOrder} from '../src/memory/policy.mjs';
import {hash,sources,read,unique} from '../research/memory/common.mjs';
import {lock,read as fromFile} from '../research/transfer/design.mjs';

const {rules}=read('freeze'),cases=read('cases');
const job=(id,config={})=>({id,arrival:0,prompt:15,prefix:0,group:null,length:2,limit:2,...config});
const replay=(jobs,rule=reserve,config={},options={})=>memorySim(jobs,rule,config,{record:true,audit:true,...options});
const poolJob=(id,group=id,prefix=16)=>({id,group,prefix,table:[],ctx:0});

test('hand timing, inclusive limits, exact page edge and final release',()=>{
  const r=replay([job(0)],reserve,{pages:2,first:1518,gap:723});
  // 660 + 15*9 + 2 + 4 = 801. Decode 1 fits on page 1, decode 2 needs a new page.
  assert.deepEqual(r.events.map(x=>[x.end,x.alloc,x.slack]),[[801,1,1],[1518,0,0],[2241,1,15]]);
  assert.deepEqual(r.outputs,[[1518,2241]]);
  assert.equal(r.metrics.good,1);
  assert.deepEqual(r.final,Array(2).fill({used:0,key:null,refs:[]}));
  const miss=replay([job(0)],reserve,{pages:2,first:1517,gap:722});
  assert.deepEqual([miss.metrics.good,miss.metrics.slow,miss.metrics.stalled],[0,1,1]);
});
test('public feasibility and input checks ignore how short the actual output is',()=>{
  const r=replay([job(0,{length:1})],eager,{pages:1});
  assert.deepEqual(r,{status:'infeasible',impossible:[{id:0,needed:2,available:1}]});
  for(const invalid of [{id:2},{arrival:-1},{group:null,prefix:4},{length:3},{prompt:0}])
    assert.throws(()=>replay([job(0,invalid)]),/request/);
  assert.throws(()=>replay([job(0)],reserve,{pages:1.1}),/configuration/);
  assert.throws(()=>replay([job(0)],{...reserve,victim:'length'}),/rule/);
  assert.throws(()=>memoryTraffic(3,9),/traffic/);
});
test('only complete same-group blocks are shareable and reader lifetimes are independent',()=>{
  const pool=new PagePool({pages:4,size:16,sharing:true,retain:true});
  const a=poolJob(0),b=poolJob(1,0);
  pool.append(a,15);
  assert.deepEqual(pool.lookup(b),[]);
  pool.append(a,2);
  assert.deepEqual(pool.lookup(poolJob(2,1)),[]);
  assert.deepEqual(pool.lookup(poolJob(2,0,15)),[]);
  pool.attach(b,pool.lookup(b));
  pool.append(b,1);
  assert.equal(a.table[0],b.table[0]);
  assert.notEqual(a.table[1],b.table[1]);
  assert.equal(pool.pinned,3);assert.equal(pool.logical,4);pool.check([a,b]);
  pool.release(a);pool.check([b]);
  assert.equal(pool.cold.size,0);assert.equal(pool.lookup(b).length,1);
  pool.release(b);pool.check([]);
  assert.equal(pool.cold.size,1);assert.equal(pool.pinned,0);
});
test('LRU replacement reclaims the oldest released key and never a live page',()=>{
  const pool=new PagePool({pages:3,size:16,sharing:true,retain:true});
  const [a,b,c,d]=[0,1,2,3].map(id=>poolJob(id));
  for(const j of [a,b,c])pool.append(j,16);
  pool.release(a);pool.release(b);
  const hit=poolJob(4,0);
  pool.attach(hit,pool.lookup(hit));pool.release(hit);
  pool.append(d,16);
  pool.check([c,d]);
  assert.deepEqual([...pool.index.keys()].sort(),['0/0','2/0','3/0']);
  assert.equal(pool.replaced,1);
  pool.release(c);pool.release(d);pool.check([]);
  const noCache=replay([job(0,{group:1,prefix:16,prompt:18})],reserve,{sharing:true,retain:false});
  assert.ok(noCache.final.every(x=>x.used===0));
});
test('feedback follows completed lengths and charges surviving streams, victims exclude the head',()=>{
  const rule=rules.feedback.rule;
  assert.equal(target(rule,[2,4,10,48],0),4);
  assert.equal(target(rule,[2,4,10,48],8),68);
  assert.equal(target(rule,[124],8),128);
  assert.equal(commitment({prompt:16,output:32,limit:128},32,rule,16),4);
  const active=[0,1,2].map(id=>({id,ctx:16+id,table:[{refs:[id]}]}));
  assert.deepEqual(victimOrder(active,rule).map(v=>v.id),[2,1]);
  assert.deepEqual(victimOrder(active,{...rule,victim:'cost'}).map(v=>v.id),[1,2]);
});
test('future traffic and undisclosed EOS cannot alter the common prefix of any locked policy',()=>{
  for(const {rule,sharing} of Object.values(rules)){
    const a=job(0,{prompt:49,prefix:32,group:1,limit:128,length:15});
    const b=job(1,{prompt:33,prefix:32,group:1,limit:128,length:13,arrival:1100});
    const c=job(2,{arrival:13000});
    const x=replay([a,b,c],rule,{sharing});
    const y=replay([a,b,{...c,arrival:16000,prompt:200,limit:128}],rule,{sharing});
    assert.deepEqual(x.events.filter(e=>e.start<13000),y.events.filter(e=>e.start<13000));
    const z=replay([{...a,length:5},b,c],rule,{sharing});
    const boundary=z.events.findIndex(e=>e.finished.includes(0));
    assert.ok(boundary>2);
    assert.deepEqual(x.events.slice(0,boundary),z.events.slice(0,boundary));
    assert.deepEqual({...x.events[boundary],finished:[]},{...z.events[boundary],finished:[]});
    assert.ok(x.events.every(e=>e.active.every(j=>!('length' in j)&&!('limit' in j))));
  }
});
test('full transitions conserve page ownership, input work and outputs across eight regimes',()=>{
  let lost=0;
  for(let i=0;i<8;i++)for(const size of [8,16,32]){
    const jobs=memoryTraffic(21300000+i,i),pages=512/size;
    for(const name of ['reserve','eager','feedback','prefix','shared']){
      const {rule,sharing}=rules[name];
      const config={pages,size,sharing,retain:i%2===0};
      const r=replay(jobs,rule,config);
      assert.deepEqual(r.metrics,memorySim(jobs,rule,config).metrics);
      const m=r.metrics;lost+=m.evictions;
      assert.equal(m.inputs+m.hits*size-m.discarded,jobs.reduce((n,j)=>n+j.prompt,0));
      assert.equal(m.n,jobs.length);
      if(rule.cushion===128)assert.equal(m.evictions,0);
      assert.ok(r.final.every(p=>!p.refs.length));
      for(const j of jobs){
        const a=r.outputs[j.id];
        assert.equal(a.length,j.length);
        assert.ok(a.every((t,k)=>k?t>a[k-1]:t>j.arrival));
      }
      for(const e of r.events){
        assert.ok(e.active.length<=8&&e.pinned+e.cold<=pages);
        assert.equal(e.pages.filter(p=>p.refs.length).length,e.pinned);
        assert.equal(e.pages.reduce((n,p)=>n+p.refs.length,0),e.pinned+e.shared);
        assert.ok(e.queue.every(id=>jobs[id].arrival<=e.start));
        assert.ok(e.faults.every(f=>f.id!==f.anchor));
      }
    }
  }
  assert.ok(lost>0);
});
test('the extra page admits #12 earlier and the missed gap includes recovery time',()=>{
  const {jobs,a,b}=cases.reduced;
  const run=pages=>replay(jobs,rules.shared.rule,{pages,sharing:true});
  const left=run(40),right=run(41);
  assert.deepEqual(left.metrics,a);assert.deepEqual(right.metrics,b);
  assert.deepEqual([left.done[11].start,right.done[11].start],[92215,75070]);
  assert.equal(right.events[68].faults[0].id,11);
  assert.deepEqual([right.events[77].extra,right.events[77].hits],[40,6]);
  assert.deepEqual(right.events[78].late,[11]);
  assert.equal(right.done[11].worst,11110);
  assert.deepEqual([a.good,b.good],[12,11]);
  const triple=replay(jobs,rules.shared.rule,{pages:41,sharing:true,recovery:3});
  assert.equal(triple.events[77].end-right.events[77].end,40*18);
});
test('one legal eviction edit preserves the earlier launches, rejects invalid choices and can add two passes',()=>{
  const {seed,regime,edit,step,a,b}=cases.fork;
  const jobs=memoryTraffic(seed,regime);
  const run=edit=>replay(jobs,eager,{pages:48},{edit});
  const l=run(),r=run(edit);
  assert.deepEqual(l.events.slice(0,step),r.events.slice(0,step));
  assert.deepEqual(l.metrics,a);assert.deepEqual(r.metrics,b);
  assert.equal(b.good-a.good,2);
  assert.throws(()=>run({...edit,id:l.events[step].faults[0].anchor}),/Ineligible/);
  assert.throws(()=>run({...edit,fault:2000}),/No matching/);
});
test('disjoint source-locked memory studies retain negative cases and predeclared gates',()=>{
  const freeze=read('freeze'),study=read('study'),cap=read('capacity');
  assert.deepEqual(freeze.sources,sources());
  for(const [f,id] of Object.entries(read('capacity-lock')))assert.equal(hash(readFileSync(f)),id);
  const all=[...freeze.inputs,...read('inputs'),...cap.profiles];unique(all);
  assert.equal(all.length,632);
  assert.deepEqual([study.count,cap.count,cases.count],[9600,8640,2775]);
  assert.deepEqual([study.first,study.second,cap.pass],[true,true,true]);
  assert.deepEqual([cases.negative,cases.adjacent],[28,1792]);
  assert.deepEqual(cap.primary.levels.map(x=>x.first),[96,80,64]);
  assert.deepEqual(cap.shift.levels.map(x=>x.first),[112,112,96]);
  for(const v of [cap.primary,cap.shift])for(const l of v.levels)for(const x of l.curve){
    assert.equal(x.pass,x.test.good[1]>=-2&&x.test.stall[2]<=2&&x.ratio>=.98);
    assert.equal(x.stats.output,v.baseline.output);
  }
  assert.equal(cap.shift.levels[2].curve[2].pass,false);
});
test('both widths use frozen forecasts, matched workloads, separate calibration shapes and preserved raw timing',()=>{
  const pred=fromFile('data/transfer/forecast.json'),obs=fromFile('data/transfer/observations.json');
  const report=fromFile('results/transfer/study.json');
  assert.deepEqual(lock(),pred);
  assert.equal(new Set(pred.unique.map(x=>JSON.stringify(x.shape))).size,96);
  assert.equal(new Set(pred.rows.map(r=>r.workload)).size,12);
  assert.equal(obs.info.prediction,hash(readFileSync('data/transfer/forecast.json')));
  assert.equal(report.capture,hash(readFileSync('data/transfer/observations.json')));
  assert.equal(obs.schedules.length,72);
  assert.ok(obs.info.forwards<=100000);
  for(const [i,r] of pred.rows.entries()){
    const group=obs.schedules.slice(2*i,2*i+2);
    assert.ok(group.every(x=>x.workload===r.workload&&x.rule===r.rule));
    assert.deepEqual(group.map(x=>x.width).sort(),[128,256]);
  }
  assert.deepEqual(report.profiles.map(x=>x.originalMAPE<=5),[true,false]);
  assert.ok(report.profiles[1].scaledMAPE>5);
});
test('the same requests can trade passes in either direction, with stalled replies concentrated in long generations',()=>{
  const impact=read('impact'),cap=read('capacity');
  for(const key of ['primary','shift']){
    const {all,short,long,examples}=impact[key],half=cap[key].levels[2].curve[2].stats;
    assert.equal(all.gain+all.both,half.good);
    assert.equal(all.loss+all.both,cap[key].baseline.good);
    assert.equal(all.stalledWithoutEviction,0);
    assert.equal(all.evicted,half.stalled);
    for(const k of Object.keys(all))assert.equal(short[k]+long[k],all[k]);
    for(const [kind,{seed,regime,index}] of Object.entries(examples)){
      const jobs=memoryTraffic(seed,regime);
      const ok=j=>j.first-j.arrival<=36000&&j.worst<=2000;
      const a=replay(jobs,reserve,{pages:128}).done[index];
      const b=replay(jobs,rules.shared.rule,{pages:64,sharing:true}).done[index];
      assert.equal(ok(a),kind==='loss');
      assert.equal(ok(b),kind==='gain');
    }
  }
  const {gain,loss}=impact.primary.all;
  assert.deepEqual([gain,loss,impact.primary.long.stalled],[172,109,40]);
  assert.deepEqual([impact.shift.all.gain,impact.shift.all.loss,impact.shift.long.stalled],[7,176,176]);
});
