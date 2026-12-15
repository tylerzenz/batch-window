import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tokenSim} from '../src/tokens.mjs';
import {parseTrace,tracePages} from '../src/trace.mjs';

const raw=readFileSync('data/azure-code-128.csv','utf8');
const sha256=createHash('sha256').update(raw).digest('hex');
assert.equal(sha256,'6b00a63c78624e7ee9e8ae1187d301c0f3854f10f4c9f643723ae05c295ecf51');
const {jobs,input,output,span,schema}=parseTrace(raw);
assert.equal(jobs.length,128);
const rows=[];
for(const gpus of [1,2,4]){
  const cfg={gpus,slots:8,pages:tracePages,chunk:128};
  for(const continuous of [false,true]){
    const r=tokenSim(jobs,cfg,continuous);
    assert.equal(r.done.length,jobs.length);
    assert.equal(r.output,output);
    assert.equal(r.gpus.flatMap(g=>g.ticks).reduce((s,t)=>s+t.prefill,0),input);
    const {duration,peakQueue,peakPages,peakReserved,tokensPerSec,p95First,p95,utilization}=r;
    rows.push({...cfg,continuous,duration,peakQueue,peakPages,peakReserved,tokensPerSec,p95First,p95,utilization});
  }
}
mkdirSync('results/trace',{recursive:true});
writeFileSync('results/trace/azure.json',JSON.stringify({sha256,schema,n:jobs.length,span,input,output,
  outputLimit:jobs[0].limit,rows},null,2)+'\n');
console.table(rows.map(r=>[r.gpus,r.continuous,r.tokensPerSec.toFixed(1),r.p95First.toFixed(2),r.p95.toFixed(2)]));
