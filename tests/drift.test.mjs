import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stream} from '../src/stream/engine.mjs';
import {arrivals,field,steady,binWidth} from '../src/drift/world.mjs';
import {runDrift,launch} from '../src/drift/engine.mjs';
import {names,protection} from '../src/drift/control.mjs';
import {driftScore} from '../src/drift/metrics.mjs';

test('no drift matches prior engine for every launch and emission',()=>{
  for(const reserve of [0,108,176]) for(const price of [9,10]) for(let i=0;i<3;i++){
    const jobs=arrivals(13001000+i,i%2,20).map(j=>({...j,tier:0}));
    const a=stream(jobs,{order:'short',scope:'all',cap:256,reserve},{},{record:true,actualPrice:price});
    const b=runDrift(jobs,steady(price),{mode:'tuned',reserve},{record:true});
    assert.deepEqual(a.outputs,b.outputs);
    const rows=r=>r.events.map(t=>[t.start,t.end,t.budget,t.input,t.pages,t.reserved,t.parts]);
    assert.deepEqual(rows(a),rows(b));
  }
});

test('future slowdown, arrival, and extra tokens cannot leak into the prefix',()=>{
  const jobs=arrivals(13005000,1,19),end=17000;
  const variant=jobs.map(j=>({...j,arrival:j.arrival>=end?j.arrival+100000:j.arrival,
    length:j.length===128?127:128}));
  const world=field(13006000,0);
  const altered={...world,at:now=>now<end?world.at(now):{z:8,delay:32}};
  for(const mode of Object.keys(names)){
    function prefix(input,service){
      const d=[];
      runDrift(input,service,{mode},{observe:(s,p)=>{
        if(s.now>=end)return;
        assert.ok(Object.isFrozen(s)&&Object.isFrozen(p)&&Object.isFrozen(s.pending));
        for(const j of [...s.pending,...s.ready]){
          assert.ok(j.arrival<=s.now&&Object.isFrozen(j));
          assert.ok(!('length' in j)&&!('z' in j));
        }
        d.push([s,p]);
      }});
      assert.ok(d.length>=3);
      return d;
    }
    assert.deepEqual(prefix(jobs,world),prefix(variant,altered));
  }
});

test('bounded clock respects service assumptions, pages, EOS and gap guarantees',()=>{
  for(let i=0;i<8;i++) {
    const seed=13000000+i;
    const jobs=arrivals(seed,i%2,40),world=field(seed,i%2);
    for(let k=1;k<100;k++){
      const now=k*binWidth;
      assert.ok(Math.abs(world.at(now).z-world.at(now-1).z)<=1);
      assert.ok(Math.abs(world.error(now))<=8);
    }
    for(const mode of ['ceiling','track','pace']){
      const r=runDrift(jobs,world,{mode},{record:true});
      assert.deepEqual(driftScore(r),driftScore(runDrift(jobs,world,{mode})));
      assert.equal(r.prefill,jobs.reduce((v,j)=>v+j.prompt,0));
      assert.equal(r.decode,jobs.reduce((v,j)=>v+j.length,0));
      assert.equal(driftScore(r).stalled,0);
      for(const e of r.events){
        assert.ok(e.pages<=e.reserved&&e.reserved<=160&&e.active<=8);
        assert.ok(e.z<=e.upper&&e.duration<=e.predicted);
        assert.equal(e.end-e.start,e.duration);
      }
      for(const j of jobs)assert.equal(r.outputs[j.id].length,j.length);
    }
  }
});

test('integer prompt allocation agrees with exhaustive feasible maximum',()=>{
  let checked=0;
  for(const mode of ['track','rolling','pace','legacy']){
    const jobs=arrivals(13009000,1,48);
    runDrift(jobs,field(13009000,2),{mode},{observe:(s,p)=>{
      if(!s.pending.length||p.limit===null)return;
      let best=0;
      for(let n=0;n<=256;n++){
        const l=launch(s,n);
        if(l.nominal+protection(p,n)<=p.limit)best=n;
      }
      assert.equal(p.budget,best);
      checked++;
    }});
  }
  assert.ok(checked>120);
});

test('malformed traces, reservations and unknown policies are rejected',()=>{
  const jobs=arrivals(1,0,4);
  for(const input of [[],jobs.slice(1),[{...jobs[0],length:129}],[{...jobs[0],prompt:2000}]])
    assert.throws(()=>runDrift(input,steady(),{mode:'track'}));
  assert.throws(()=>runDrift(jobs,steady(),{mode:'untrusted'}));
});
