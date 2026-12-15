import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {workload,corpus} from '../src/workloads.mjs';
import {teacher} from '../research/train.mjs';
import {simulate} from '../src/engine.mjs';
import {policies} from '../src/catalog.mjs';

test('original numerical code agrees with the audit, including exhaustive subset search',()=>{
  const original=readFileSync('original/Batch_Window_Experiment.html','utf8');
  // Only the inspected, immutable reference is used in this test.
  assert.equal(createHash('sha256').update(original).digest('hex'),
    '06c565897fe47dfde8b546373a7c37b9ebe70b18fb59f1255e465f10fada051d');
  const audit=JSON.parse(readFileSync('results/audit.json','utf8'));
  const code=original.split('<script>')[1].split('const $=id=>')[0];
  const result=JSON.parse(runInNewContext(code+`
    const reduced=smallestExample(runs.find(x=>x.id===total.worst),selected,6);
    JSON.stringify({grid:study.results,total,arrivals:[...train,...test].map(id=>[id,trace(id)]),
      subset:{checked:reduced.checked,indices:reduced.idx,arrivals:reduced.a}})
  `,Object.create(null),{timeout:60000}));
  assert.deepEqual(result.grid,audit.grid);
  assert.deepEqual(result.subset,audit.subset);
  for(const [id,a] of result.arrivals) assert.deepEqual(workload(id%4,id),a);
  for(const k of ['base','win','better','tie','worse','best','worst']) assert.equal(result.total[k],audit.test[k]);
  assert.equal(result.total.bMean*result.total.count,audit.test.bSum);
  assert.equal(result.total.wMean*result.total.count,audit.test.wSum);
});
test('rollout continuation matches a full causal simulation',()=>{
  for(const {a} of corpus(850000,32,[0,1,2,3,4,5,6,7])) {
    for(const {run} of Object.values(policies)) {
      const r=simulate(a,run);
      assert.equal(teacher(a,run,2000).value(0,0),r.late*2000+r.sum);
    }
  }
});
