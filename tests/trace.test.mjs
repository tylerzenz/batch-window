import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tokenSim} from '../src/tokens.mjs';
import {parseTrace} from '../src/trace.mjs';
import {windowsOf,compareWindow} from '../src/windows.mjs';

const header='ArrivalUs,ContextTokens,GeneratedTokens\n';
test('consecutive Azure windows preserve all tokens and inter-window arrival times',()=>{
  const read=name=>readFileSync('data/'+name+'.csv','utf8');
  const {windows,jobs}=windowsOf(read('azure-code-128'),read('azure-code-next-1408'));
  assert.equal(jobs.length,1536);
  assert.equal(jobs.at(-1).arrival,59894067);
  for(let i=0;i<jobs.length;i++){
    assert.equal(jobs[i].id,i);
    const w=windows[Math.floor(i/128)];
    assert.equal(jobs[i].arrival,w.offset+w.jobs[i%128].arrival);
  }
  const result=JSON.parse(readFileSync('results/trace/windows.json','utf8')).conditions[2];
  assert.deepEqual(result.tally,{faster:6,equal:4,slower:2,first:10,reversal:2});
  assert.deepEqual(compareWindow(jobs,result.settings),result.combined);
  assert.equal(result.combined.speedChange,0);
  for(const [i,window] of windows.entries())
    assert.deepEqual(compareWindow(window.jobs,result.settings),result.pairs[i]);
});
const iso='TIMESTAMP,ContextTokens,GeneratedTokens\n';
test('Azure UTC and numeric replay preserve microseconds, simultaneous arrivals and hidden lengths',()=>{
  const a=parseTrace(iso+'2024-02-29 23:59:59.999999+00:00,101,11\r\n2024-03-01T00:00:00Z,18,15\r\n2024-03-01T00:00:00Z,34,9');
  const b=parseTrace(header+'55,101,11\n56,18,15\n56,34,9');
  assert.deepEqual(a.jobs,b.jobs);
  assert.equal(a.span,1);
  assert.ok(a.jobs.every(j=>j.limit===2048));
});

test('invalid, oversized, unbounded or nonnumeric data fails without trimming job counts',()=>{
  for(const data of [header,header+'0,1,0',header+'2,1,2\n1,1,2',header+'0,=12,5',
      header+'2,1,2049',header+'0,8193,1',header+'0,1,1,extra',header+'0,1,1\n'.repeat(129),
      header+'0,1,2048\n'.repeat(17),iso+'2026-02-29 14:02:41Z,31,5','x'.repeat(65537)])
    assert.throws(()=>parseTrace(data));
});

test('Azure prefix hash, all input and output tokens and six paired runs reproduce',()=>{
  const raw=readFileSync('data/azure-code-128.csv','utf8');
  const evidence=JSON.parse(readFileSync('results/trace/azure.json','utf8'));
  assert.equal(createHash('sha256').update(raw).digest('hex'),evidence.sha256);
  const {jobs,span,input,output}=parseTrace(raw);
  assert.deepEqual([jobs.length,span,input,output],[128,4276945,329266,3619]);
  assert.equal(evidence.rows.length,6);
  for(const row of evidence.rows){
    const r=tokenSim(jobs,row,row.continuous);
    for(const k of ['duration','p95First','p95','tokensPerSec','peakReserved'])assert.equal(r[k],row[k]);
    assert.equal(r.output,output);
    assert.equal(r.done.length,128);
    if(row.gpus===2)assert.equal(r.done.at(-1).id,125);
  }
});
