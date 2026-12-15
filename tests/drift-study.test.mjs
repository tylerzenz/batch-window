import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {get,hashes,splits} from '../research/drift/common.mjs';
import {field,arrivals} from '../src/drift/world.mjs';
import {runDrift} from '../src/drift/engine.mjs';
import {boundedRun} from '../src/drift/limited.mjs';
import {driftScore,summarize} from '../src/drift/metrics.mjs';

const load=file=>JSON.parse(readFileSync('results/'+file+'.json','utf8'));
const drift=get('study'),contain=load('contain/study');

test('drift, cap and selection records match archived source hashes',()=>{
  for(const object of [get('freeze').hashes,get('manifest'),load('contain/freeze'),load('contain/manifest')])
    assert.deepEqual(hashes(Object.keys(object)),object);
  assert.equal(get('freeze').rules.tuned.reserve,160);
  assert.deepEqual([drift.unique,drift.runs,contain.unique,contain.runs],[652,5760,768,4736]);
});

test('all 10,496 rows are matched within episode and agree with summary tables',()=>{
  const index=new Map();
  for(const split of Object.values(splits('shift')))for(const t of split)index.set(t.seed,t.digest);
  for(const [study,folder] of [[drift,'drift'],[contain,'contain']]){
    const [head,...rows]=readFileSync('results/'+folder+'/episodes.csv','utf8').trim().split('\n');
    assert.equal(rows.length,study.runs);
    const keys=head.split(',');
    const blocks=new Map();
    for(const raw of rows){
      const fields=raw.split(',');
      assert.equal(fields.length,keys.length);
      const row=Object.fromEntries(keys.map((k,i)=>[k,i<2||k==='sha256'?fields[i]:Number(fields[i])]));
      assert.equal(row.n,64);
      assert.equal(row.good,row.n-row.stalled-row.slow+row.both);
      assert.equal(row.stalled,row.chatStalled+row.docStalled);
      if(!index.has(row.seed))index.set(row.seed,row.sha256);
      assert.equal(index.get(row.seed),row.sha256);
      const key=row.block+'/'+row.rule;
      if(!blocks.has(key))blocks.set(key,[]);
      blocks.get(key).push(row);
    }
    for(const [key,data] of blocks){
      const [block,id]=key.split('/');
      const expected=study.out[block]?.scores[id]??study.sweep[block][id];
      assert.equal(new Set(data.map(r=>r.seed)).size,data.length);
      const summary=summarize(data);
      for(const k of ['n','good','sumFirst','slow','meanFirst','stalled','gaps','behind','longGood','throughput'])
        assert.equal(summary[k],expected[k]);
      if(folder==='contain'&&id.startsWith('cap')&&block!=='outside')
        assert.ok(data.every(r=>r.gaps<=Number(id.slice(3))));
    }
  }
  assert.equal(index.size,1420);
  assert.equal(new Set(index.values()).size,1420);
  assert.equal(drift.out.primary.contrast.accepted,false);
  assert.equal(contain.out.outside.scores.cap1.breaches,126);
  assert.equal(contain.out.abrupt.scores.cap1.stalled,208);
});

test('the reduced counterexample still needs both requests and the shared clock',()=>{
  const demo=get('case');
  assert.equal(demo.jobs.length,2);
  const run=jobs=>runDrift(jobs,field(demo.seed,demo.shape),{mode:'track'},{record:true});
  const r=run(demo.jobs),e=r.events.find(t=>t.broken);
  assert.deepEqual(e,demo.first);
  assert.deepEqual([e.predicted,e.duration,e.limit],[2099,2185,2100]);
  for(const job of demo.jobs)assert.equal(driftScore(run([{...job,id:0}])).stalled,0);
});

test('the public demonstration replays the selected episode without changing its population',()=>{
  const {seed,kind,shape}=contain.out.abrupt.example;
  const jobs=arrivals(seed,kind),clock=field(seed,shape);
  const a=runDrift(jobs,clock,{mode:'track'}),b=boundedRun(jobs,clock,1),c=boundedRun(jobs,clock,0);
  assert.deepEqual([a,b,c].map(r=>[driftScore(r).good,driftScore(r).gaps]),[[28,126],[59,1],[60,0]]);
});
