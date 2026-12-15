import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDrift} from '../src/drift/engine.mjs';
import {arrivals,field} from '../src/drift/world.mjs';
import {boundedRun} from '../src/drift/limited.mjs';
import {driftScore} from '../src/drift/metrics.mjs';

test('cap zero reproduces full reserve, including when the instrument is biased',()=>{
  for(let i=0;i<12;i++){
    const jobs=arrivals(13100000+i,i%2,20),world=field(13100000+i,i%4,{bias:-40});
    const a=runDrift(jobs,world,{mode:'ceiling'},{record:true});
    const b=boundedRun(jobs,world,0,{record:true});
    assert.deepEqual(a.outputs,b.outputs);
    assert.deepEqual(a.done,b.done);
    assert.equal(b.spent,0);
  }
});

test('integer enumeration maximizes work under both the immediate estimate and the remaining risk limit',()=>{
  let checks=0;
  for(let k=0;k<=7;k++){
    const jobs=arrivals(13101022,1,25),world=field(13101022,3,{bias:-40});
    const run=boundedRun(jobs,world,k,{observe:(s,p)=>{
      if(!s.pending.length||!s.ready.some(j=>j.output))return;
      const gaps=s.ready.filter(j=>j.output).map(j=>j.gap);
      const available=s.pending.reduce((n,j)=>n+j.prompt-j.input,0);
      let best=0;
      for(let n=0;n<=Math.min(available,256);n++) {
        let x=n,totalPages=s.ready.reduce((v,j)=>v+Math.ceil((j.prompt+j.output+1)/16),0);
        for(const j of s.pending) {
          const m=Math.min(j.prompt-j.input,x);
          x-=m;totalPages+=Math.ceil((j.input+m)/16);
        }
        const common=660+9*n+55*s.ready.length+2*totalPages+Math.ceil(n*n/512)+32;
        const predicted=common+Math.ceil(p.upper*n/8),worst=common+n;
        if(gaps.every(g=>g>=predicted)&&gaps.filter(g=>g<worst).length<=p.remaining)best=n;
      }
      assert.equal(Math.min(available,p.budget),best);
      checks++;
    }});
    assert.equal(run.spent,driftScore(run).gaps);
    assert.ok(run.spent<=k);
  }
  assert.ok(checks>120);
});

test('an abrupt future can change only later actions and the cap persists through idle gaps',()=>{
  const jobs=arrivals(13100200,0,58);
  const world=field(13100200,2);
  const other={...world,at:t=>t<200000?world.at(t):{z:8,delay:32}};
  for(const cap of [1,2,4,7]){
    const a=boundedRun(jobs,world,cap,{record:true});
    const b=boundedRun(jobs,other,cap,{record:true});
    assert.deepEqual(a.events.filter(e=>e.start<200000),b.events.filter(e=>e.start<200000));
    let spent=0;
    for(const e of a.events){
      assert.equal(e.remaining,cap-spent);
      spent+=e.broken;assert.ok(spent<=cap);
    }
  }
});
