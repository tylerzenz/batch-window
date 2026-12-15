import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {windowsOf,compareWindow} from '../src/windows.mjs';
import {tracePages} from '../src/trace.mjs';

const files=['data/azure-code-128.csv','data/azure-code-next-1408.csv'];
const raw=files.map(path=>readFileSync(path,'utf8'));
const digests=raw.map(contents=>createHash('sha256').update(contents).digest('hex'));
assert.deepEqual(digests,['6b00a63c78624e7ee9e8ae1187d301c0f3854f10f4c9f643723ae05c295ecf51',
  '68dd9ac842a3058a75c18cc0b093dcccdd484e5f8f084c16194d7e58202136c4']);
const {windows,jobs}=windowsOf(...raw);
const conditions={};
for(const gpus of [1,2,4]){
  const settings={gpus,slots:8,pages:tracePages,chunk:128};
  const pairs=windows.map(t=>compareWindow(t.jobs,settings));
  const combined=compareWindow(jobs,settings);
  const resetDuration=[0,1].map(k=>pairs.reduce((v,p)=>v+p.rows[k].duration,0));
  const pooled=100*(resetDuration[0]/resetDuration[1]-1);
  const tally={faster:0,equal:0,slower:0,first:0,reversal:0};
  for(const p of pairs){
    tally.first+=+p.firstBetter;
    tally.reversal+=+(p.firstBetter&&p.slower);
    tally[p.faster?'faster':p.slower?'slower':'equal']++;
  }
  conditions[gpus]={settings,pairs,tally,pooled,combined};
  console.log(gpus,tally,'reset',pooled.toFixed(2),'continuous window',combined.speedChange.toFixed(2),
    combined.rows.map(r=>[r.speed.toFixed(3),r.p95First.toFixed(3),r.p95End.toFixed(3)]));
}
const result={digests,n:jobs.length,input:windows.reduce((s,x)=>s+x.input,0),
  output:windows.reduce((s,x)=>s+x.output,0),span:jobs.at(-1).arrival,conditions};
if(!process.argv.includes('--inspect')){
  mkdirSync('results/trace',{recursive:true});
  writeFileSync('results/trace/windows.json',JSON.stringify(result,null,2)+'\n');
}
