import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenTraffic,tokenSim,tokenDefaults} from '../src/tokens.mjs';
import {stream} from '../src/stream/engine.mjs';
import {cliffJobs,streamTraffic} from '../src/stream/traffic.mjs';
import {continuous,guarded,orders,chooseChunk,orderPrefills,splitPrompt,blocks} from '../src/stream/policy.mjs';
import {score,outcome} from '../src/stream/metrics.mjs';
import {datasets} from '../research/stream/common.mjs';

test('zero controller cost exactly reproduces legacy single-GPU timing and every allocation',()=>{
  for (let i=0;i<24;i++) for (const open of [false,true]){
    const jobs=tokenTraffic(3155000+i,32,5);
    const cap=[32,64,128,256][i%4];
    const old=tokenSim(jobs,{...tokenDefaults,chunk:cap,gpus:1},open);
    const r=stream(jobs,{cap,order:'share',closed:!open},{overhead:0},{record:true});
    assert.equal(old.duration,r.duration);
    const ticks=old.gpus[0].ticks;
    assert.equal(ticks.length,r.count);
    for(const e of r.events) {
      const t=ticks[e.step];
      for (const k of ['start','end','pages','reserved']) assert.equal(e[k],t[k]);
      assert.equal(e.active.length,t.active);
      assert.equal(e.input,t.prefill);assert.equal(e.ready,t.decode);
    }
    for (const first of old.done) {
      const j=r.done[first.id];
      assert.deepEqual([first.first,first.end,first.start],[j.first,j.last,j.start]);
    }
  }
});

test('moving one token rescues four streams at identical first and last times',()=>{
  const jobs=cliffJobs(), rule={...continuous,cap:99};
  const a=stream(jobs,rule,{},{record:true});
  const b=stream(jobs,rule,{},{record:true,edit:{step:2,budget:98}});
  assert.deepEqual([score(a).good,score(b).good,a.duration,b.duration],[1,5,11323,11323]);
  assert.deepEqual(a.events.slice(0,2),b.events.slice(0,2));
  assert.equal(a.done[0].worst,1801);assert.equal(b.done[0].worst,1792);
  for (const j of a.done) {
    assert.equal(j.first,b.done[j.id].first);assert.equal(j.last,b.done[j.id].last);
  }
  assert.ok(outcome(a.done[0],{firstTarget:2140,gapTarget:1801}).ok);
  assert.equal(stream(jobs,guarded,{},{record:true}).events[2].budget,98);
});

test('visible observations and schedules are invariant to future arrivals and unrevealed EOS',()=>{
  const a=cliffJobs(),b=a.map(j=>({...j,length:j.id===0?60:j.length}));
  b.push({id:5,arrival:12000,prompt:20,limit:128,length:4});
  for (const order of orders) for(const scope of ['all','eligible']) {
    const rule={...guarded,order,scope};
    function rollout(jobs) {
      const seen=[];
      const r=stream(jobs,rule,{future:jobs},{record:true,observe:(s,d)=>{
        assert.ok(Object.isFrozen(s)&&Object.isFrozen(d)&&Object.isFrozen(s.config));
        assert.ok(!('future' in s.config));
        for(const j of [...s.pending,...s.ready]) {
          assert.ok(Object.isFrozen(j)&&!('length' in j)&&j.arrival<=s.now);
        }
        seen.push([s,d]);
      }});
      return {r,seen};
    }
    const x=rollout(a),y=rollout(b);
    const end=Math.min(12000,x.r.done[0].last);
    const prefix=run=>run.seen.filter(([s])=>s.now<end);
    assert.deepEqual(prefix(x),prefix(y));
  }
});

test('maximal safe budgets agree with exhaustive integer scan over every order',()=>{
  let checks=0;
  for (const order of orders) {
    const rule={...guarded,order};
    stream(streamTraffic(1,3160000,20),rule,{}, {observe:s=>{
      if (!s.pending.length||!s.ready.some(j=>j.output)) return;
      checks++;
      const ordered=orderPrefills(s.pending,order,s.now,s.config.firstTarget);
      let best=0,prev=-1;
      for (let n=0;n<=256;n++) {
        const parts=splitPrompt(ordered,n,order);
        const pages=s.ready.reduce((v,j)=>v+blocks(j.input+j.output+1),0)+
          ordered.reduce((v,j,i)=>v+blocks(j.input+parts[i]),0);
        const time=660+55*s.ready.length+2*pages+9*parts.reduce((x,y)=>x+y,0);
        assert.ok(time>=prev); prev=time;
        if (time<=1800) best=n;
      }
      assert.equal(chooseChunk(s,rule).budget,best);
    }});
  }
  assert.ok(checks>=20);
});

test('memory, throughput and token conservation including fused sampling, ties and page stalls',()=>{
  for(const fused of [false,true]) for(const order of orders) for(const pages of [80,160]) {
    const jobs=streamTraffic(3,4160013);
    const rule={...guarded,order,scope:'eligible'};
    const s={fused,pages,gapTarget:1300,overhead:180};
    const r=stream(jobs,rule,s,{record:true});
    assert.deepEqual(score(r),score(stream(jobs,rule,s)));
    assert.equal(r.prefilled,jobs.reduce((v,j)=>v+j.prompt,0));
    assert.equal(r.decoded+(fused?jobs.length:0),jobs.reduce((v,j)=>v+j.length,0));
    let bad=0;
    for(const j of r.done){
      const a=r.outputs[j.id];
      assert.equal(a.length,jobs[j.id].length);
      assert.equal(j.input,j.prompt);
      assert.ok(j.arrival<=j.start&&j.start<j.first&&j.last>=j.first);
      assert.ok(!j.id||j.start>=r.done[j.id-1].start);
      for(let i=1;i<a.length;i++){assert.ok(a[i]>a[i-1]);bad+=+(a[i]-a[i-1]>s.gapTarget);}
    }
    assert.equal(r.missedGaps,bad);
    for(const t of r.events){
      assert.ok(t.pages<=t.reserved&&t.reserved<=pages&&t.active.length<=8);
      assert.equal(t.reserved,t.active.reduce((v,j)=>v+blocks(j.prompt+j.limit),0));
      assert.ok(t.input<=256&&t.input+t.ready>0);
    }
  }
  const j={id:0,arrival:0,prompt:16,limit:1,length:1};
  const a=stream([j],continuous,{fused:true});
  assert.equal(a.done[0].first,806);
  assert.equal(score(a).p95Gap,null);
  const b=stream([j,{...j,id:1,arrival:806}],continuous,{fused:true,slots:1});
  assert.equal(b.done[1].start,806);
});

test('bad inputs and stalled or missing edits fail closed',()=>{
  const jobs=cliffJobs();
  assert.throws(()=>stream(jobs,continuous,{pages:1}));
  assert.throws(()=>stream(jobs,continuous,{slots:0}));
  assert.throws(()=>stream(jobs,{...continuous,cap:-1}));
  assert.throws(()=>stream(jobs.reverse(),continuous));
  for(const edit of [{step:0,budget:0},{step:1,budget:257},{step:400,budget:1}])
    assert.throws(()=>stream(cliffJobs(),continuous,{},{edit}));
});

test('discovery and selection use disjoint full workload fingerprints',()=>{
  const {unique,splits}=datasets();
  assert.equal(unique,256);
  assert.deepEqual(Object.keys(splits),['discovery','selection']);
});
