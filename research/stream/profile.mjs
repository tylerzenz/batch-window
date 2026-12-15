// Small host-side microbenchmark. Excludes scoring, I/O, rendering and GPU service.
import {performance} from 'node:perf_hooks';
import {stream} from '../../src/stream/engine.mjs';
import {chooseChunk} from '../../src/stream/policy.mjs';
import {percentile} from '../../src/metrics.mjs';
import {datasets,read} from './common.mjs';
const list=datasets().splits.discovery.slice(0,32);
const rules={fixed:read('study').rules.fixed,adaptive:read('study').rules.adaptive,strict:read('diagnostics').rules.strict};
const states=[];
for(const t of list) stream(t.jobs,rules.fixed,{},{observe:s=>{if(s.pending.length&&s.ready.length) states.push(s);}});
let checksum=0;
console.log(process.version,process.arch,process.platform,'mixed states',states.length);
for (const [id,rule] of Object.entries(rules)){
  const batch=[],policy=[];
  for(let trial=0;trial<9;trial++){
    const start=performance.now();
    let calls=0;
    for(const t of list) calls+=stream(t.jobs,rule).count;
    const end=performance.now();
    for(let i=0;i<12;i++) for (const s of states) checksum+=chooseChunk(s,rule).budget;
    const finish=performance.now();
    if (trial>=2) {
      batch.push(1000*(end-start)/calls);
      policy.push(1000*(finish-end)/(states.length*12));
    }
  }
  const show=values=>[Math.min(...values),percentile(values,.5),Math.max(...values)].map(x=>x.toFixed(3));
  console.log(id,'µs/simulated step',show(batch),'µs/mixed decision',show(policy));
}
console.log('Checksum',checksum);
