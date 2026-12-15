import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenTraffic,tokenSim,tokenDefaults} from '../src/tokens.mjs';

test('one sequence has a prefill pass followed by one tick per generated token',()=>{
  const jobs=[{id:0,prompt:16,limit:8,length:2,arrival:700}];
  const r=tokenSim(jobs);
  assert.equal(r.duration,650+16*9+2+2*(650+55+4));
  assert.equal(r.done[0].first,700+650+16*9+2+650+55+4);
  assert.equal(r.output,2);
  assert.throws(()=>tokenSim(jobs,{...tokenDefaults,pages:1}));
});

test('continuous admission replenishes a slot before the other sequence finishes',()=>{
  const jobs=[1,7,2].map((length,id)=>({id,arrival:0,prompt:16,limit:8,length}));
  const cfg={...tokenDefaults,gpus:1,slots:2};
  for(const open of [true,false]) {
    const {done}=tokenSim(jobs,cfg,open);
    assert.equal(done.find(j=>j.id===2).start,done.find(j=>j.id===(open?0:1)).end);
  }
});

test('closed and continuous schedules conserve tokens, slots, FIFO admission, and pages',()=>{
  for(const gpus of [1,2,4]) for(const pages of [40,160]) for(const open of [true,false]) {
    const jobs=tokenTraffic(810060,36,4);
    const cfg={...tokenDefaults,gpus,pages};
    const r=tokenSim(jobs,cfg,open);
    const sorted=r.done.slice().sort((a,b)=>a.id-b.id);
    assert.equal(sorted.length,jobs.length);
    assert.ok(r.utilization>0 && r.utilization<=1);
    sorted.forEach((j,i)=>{
      assert.equal(j.id,i);
      assert.ok(j.arrival<=j.start && j.start<j.first && j.first<=j.end);
      assert.ok(!i || sorted[i-1].start<=j.start);
      assert.equal(j.output,jobs[i].length);
      assert.equal(j.input,jobs[i].prompt);
    });
    const ticks=r.gpus.flatMap(g=>g.ticks);
    assert.equal(ticks.reduce((s,t)=>s+t.decode,0),r.output);
    assert.equal(ticks.reduce((s,t)=>s+t.prefill,0),jobs.reduce((s,j)=>s+j.prompt,0));
    for(const g of r.gpus){
      assert.equal(g.reserved,0);
      g.ticks.forEach((t,i)=>{
        assert.ok(t.pages<=t.reserved && t.reserved<=pages && t.active<=cfg.slots && t.prefill<=cfg.chunk);
        assert.ok(!i || g.ticks[i-1].end<=t.start);
      });
    }
  }
});

test('later arrivals and unknown EOS cannot change a prior iteration',()=>{
  const jobs=tokenTraffic(810070,12,1);
  jobs[0].length=12;
  const t=tokenSim(jobs).done.find(j=>j.id===0).end;
  const changed=jobs.map(j=>({...j}));
  changed[0].length=120;
  changed.push({id:12,prompt:128,arrival:Math.max(t+1,jobs.at(-1).arrival),length:1,limit:128});
  const prefix=list=>tokenSim(list).gpus.map(g=>g.ticks.filter(x=>x.start<t));
  assert.deepEqual(prefix(jobs),prefix(changed));
});
