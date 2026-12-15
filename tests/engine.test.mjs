import test from 'node:test';
import assert from 'node:assert/strict';
import {model,simulate,service} from '../src/engine.mjs';
import {workload,corpus,families,random} from '../src/workloads.mjs';
import {fixed,pack} from '../src/policies.mjs';
import {policies,suites} from '../src/catalog.mjs';
import {offline} from '../src/oracle.mjs';
import {explain} from '../src/explain.mjs';
import {teacher} from '../research/train.mjs';
import {train,validation} from '../research/dev.mjs';
import {compare,percentile} from '../src/metrics.mjs';

test('inclusive deadline, simultaneous arrivals, timer interrupt and completion tie',()=>{
  assert.equal(simulate(Array(8).fill(0),fixed(8)).late,0);
  assert.equal(simulate(Array(8).fill(0),fixed(8),{...model,deadline:31}).late,8);
  assert.deepEqual(simulate([0,0,1,11],fixed(3,8)).lat,[18,18,17,19]);
  assert.deepEqual(simulate([0,11,11],fixed(5)).lat,[11,14,14]);
  assert.deepEqual(simulate([0,0,0,1,5,8],fixed(5)).lat,[17,17,17,33,29,26]);
  assert.equal(simulate([0,0,0,1,5,8],fixed(5,1)).late,0);
});

test('reject malformed work or policy decisions',()=>{
  for (const a of [[],[-1],[1,0],[0,NaN],[1.5]]) assert.throws(()=>simulate(a,fixed(2)));
  for (const choice of [{size:99},{size:2},{size:0,wait:0},{size:-2},{size:0,wait:11000}])
    assert.throws(()=>simulate([0],()=>choice));
  assert.throws(()=>simulate([0],s=>{s.recent.push(0);return {size:1};}));
});

test('all policies see identical decisions before diverging futures, including timer rechecks',()=>{
  for (const p of Object.values(policies)) for(let kind=0;kind<families.length;kind++) {
    const prefix=workload(kind,820000+kind,17);
    const t=prefix.at(-1)+6;
    const run=a=>simulate(a,state=>{
      assert.deepEqual(Object.keys(state).sort(),['depth','m','now','queue','recent']);
      assert.ok([...state.queue,...state.recent].every(v=>v<=state.now));
      assert.ok(Object.isFrozen(state)&&Object.isFrozen(state.queue)&&Object.isFrozen(state.recent));
      return p.run(state);
    },model,true).events.filter(e=>e.now<=t);
    const expected=run(prefix);
    assert.deepEqual(run([...prefix,t+1,t+1,t+1,t+4]),expected);
    assert.deepEqual(run([...prefix,t+500]),expected);
  }
});

test('disjoint training, validation, historical and fresh benchmark seeds',()=>{
  const seeds=new Set();
  const add=seed=>{assert.ok(!seeds.has(seed));seeds.add(seed);};
  for(let i=0;i<256;i++) add(i);
  for(const t of [...train(),...validation()]) add(t.seed);
  for(const {first,count} of Object.values(suites)) for(let i=first;i<first+count;i++) add(i);
});

test('FIFO conservation, timing, reproducibility, offline bound and attribution',()=>{
  for(let kind=0;kind<families.length;kind++) for(let i=0;i<5;i++){
    const seed=810000+kind*10+i, a=workload(kind,seed);
    assert.deepEqual(workload(kind,seed),a);
    const floor=offline(a).late;
    for(const p of Object.values(policies)) {
      const run=simulate(a,p.run,model,true);
      let count=0,free=0;
      for(const b of run.batches) {
        assert.equal(b.head,count);
        assert.ok(b.start>=free && b.size<=model.cap && b.size>=1);
        assert.equal(b.end-b.start,service(b.size));
        for(let j=0;j<b.size;j++) {
          assert.ok(b.start>=a[count]);
          assert.equal(b.end-a[count],run.lat[count++]);
        }
        free=b.end;
      }
      assert.equal(count,a.length);
      assert.equal(run.busy,run.count*8+3*a.length);
      assert.equal(run.sum,run.lat.reduce((s,t)=>s+t,0));
      assert.equal(run.late,run.lat.filter(x=>x>model.deadline).length);
      const x=explain(a,run);
      assert.equal(x.floor,floor);
      assert.ok(x.steps.every(e=>e.lost>=0));
      assert.equal(x.steps.reduce((s,e)=>s+e.lost,0),run.late-floor);
      assert.deepEqual(simulate(a.map(t=>t+71),p.run).lat,run.lat);
    }
  }
});

// No caching, dominance or state reuse. Enumerate every ordered partition.
function exhaustive(a,m,i=0,time=0) {
  if (i===a.length) return {miss:0,cost:0};
  let miss=Infinity,cost=Infinity;
  for(let n=1;n<=m.cap && n+i<=a.length;n++) {
    const end=Math.max(time,a[i+n-1])+m.setup+n*m.unit;
    const tail=exhaustive(a,m,i+n,end);
    let late=0,delay=0;
    for(let j=i;j<i+n;j++) {
      late+=+(end-a[j]>m.deadline);
      delay+=end-a[j];
    }
    miss=Math.min(miss,late+tail.miss);
    cost=Math.min(cost,late*2000+delay+tail.cost);
  }
  return {miss,cost};
}

test('exact clairvoyant bound and training objective match every partition on small inputs',()=>{
  const u=random(1423);
  for(let k=0;k<120;k++) {
    const a=workload(k%12,830000+k,1+Math.floor(10*u()));
    const alt={setup:1+Math.floor(u()*10),unit:1+Math.floor(u()*6),
      deadline:9+Math.floor(u()*30),cap:1+Math.floor(u()*8)};
    for(const m of [model,alt]) {
      const x=exhaustive(a,m);
      assert.equal(offline(a,m).late,x.miss);
      assert.ok(simulate(a,pack,m).late>=x.miss);
      if (m===model) assert.equal(teacher(a).value(0,0),x.cost);
    }
  }
});

test('six shared arrivals have incompatible zero-miss first actions',()=>{
  for(const d of [1,5]) {
    const a=[0,0,0,0,0,0,d];
    const t=teacher(a,null,1000000);
    const costs=[t.value(0,1),...Array.from({length:6},(_,i)=>t.take(0,0,i+1))];
    assert.deepEqual(costs.map(c=>c<1e6),[d===1,false,false,false,false,false,d===5]);
    assert.equal(offline(a).late,0);
  }
});

test('nearest-rank p95 and stratified paired bootstrap',()=>{
  assert.equal(percentile(Array.from({length:20},(_,i)=>20-i),.95),19);
  const list=corpus(800000,4,[1,2]);
  assert.deepEqual(compare(list,[4,2,4,2],[2,1,2,1],100).interval,[.5,.5]);
  assert.equal(compare(list,[0,0,0,0],[0,0,0,0],100).interval,null);
});
