import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {corpus} from '../src/workloads.mjs';
import {policies,suites} from '../src/catalog.mjs';
import {fixed} from '../src/policies.mjs';
import {simulate,model} from '../src/engine.mjs';
import {evaluate,compare} from '../src/metrics.mjs';
import {offline} from '../src/oracle.mjs';

const read=f=>JSON.parse(readFileSync('results/'+f+'.json','utf8'));
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const audit=read('audit');

test('archive and benchmark source integrity',()=>{
  assert.equal(hash('original/Batch_Window_Experiment.html'),audit.sha256);
  for(const [file,digest] of Object.entries(read('manifest').hashes)) assert.equal(hash(file),digest,file);
  assert.deepEqual(read('manifest').suites,suites);
  assert.deepEqual(read('manifest').model,model);
});

test('new event engine matches Python across all 322 grid cells',()=>{
  const list=corpus(0,256,[0,1,2,3]);
  assert.equal(audit.grid.length,322);
  for(const {late,sum,cap,wait} of audit.grid) {
    let misses=0,latency=0;
    for(const {a} of list) {
      const r=simulate(a,fixed(cap,wait));
      misses+=r.late;latency+=r.sum;
    }
    assert.equal(misses,late);assert.equal(latency,sum);
  }
});

test('reference replay matches both archived totals, latencies, wins, ties and extremes',()=>{
  const list=corpus(20000,1024,[0,1,2,3]);
  const a=evaluate(list,policies.original.run), b=evaluate(list,policies.five.run);
  const c=compare(list,a.misses,b.misses);
  assert.deepEqual({base:a.late,win:b.late,bSum:a.mean*a.n,wSum:b.mean*b.n,better:c.win,
    worse:c.loss,tie:c.tie,best:c.best.seed,worst:c.worst.seed},audit.test);
});

test('recompute primary results and paired interval from frozen policies',()=>{
  const {first,count,kinds,length}=suites.classic;
  const list=corpus(first,count,kinds,length);
  const report=read('benchmark').classic;
  const base=evaluate(list,policies.five.run);
  const {misses,...metrics}=evaluate(list,policies.hybrid.run);
  const row=report.rows.hybrid;
  assert.equal(base.late,14600);assert.equal(metrics.late,12423);
  for(const [k,x] of Object.entries({...metrics,...compare(list,base.misses,misses,2000)}))
    assert.deepEqual(x,row[k],k);
  assert.equal(list.reduce((s,{a})=>s+offline(a).late,0),report.optimum);
});

test('the cap-five replay reproduces the restricted worker benchmark on every suite',async()=>{
  const {choices}=await import('../ui/choices.mjs');
  const report=read('benchmark');
  for(const [key,{first,count,kinds,length}] of Object.entries(suites)) {
    const list=corpus(first,count,kinds,length);
    const replay=evaluate(list,choices.pack5.run);
    const restricted=evaluate(list,policies.pack.run,{...model,cap:5});
    assert.deepEqual(replay,restricted);
    assert.equal(replay.late,report[key].rows.pack5.late);
  }
});
