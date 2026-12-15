// Session-specific live acquisition. Use the already checked 04b binary.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,sep} from 'node:path';
import assert from 'node:assert/strict';
import {digest,hash} from '../calibration/design.mjs';
import {order} from './forecast.mjs';
import {shape,fromSamples} from '../../src/calibration/service.mjs';
import {schedule,workloadCPU} from '../../src/calibration/replay.mjs';
import {challenger} from '../../src/calibration/uncertainty.mjs';

const dir=realpathSync(process.argv[2]),binary=realpathSync(process.argv[3]);
for(const path of [dir,binary]) assert(path.startsWith(realpathSync('build')+sep));
const meta=JSON.parse(readFileSync('data/calibration/development.json'));
assert.equal(hash(readFileSync(binary)),meta.binary);
const locked=JSON.parse(readFileSync(join(dir,'predictions.json')));
assert.equal(digest(locked),process.argv[4],'Predictions changed after freeze');
for(const [path,value] of Object.entries(locked.inputs))assert.equal(hash(readFileSync(path)),value);
const fit=JSON.parse(readFileSync('data/calibration/freeze.json')).fits.tile;
const now=performance.now(),records=[];
const proc=spawn(binary,[],{stdio:['pipe','pipe','inherit']});
const exited=once(proc,'exit');
const timer=setTimeout(()=>proc.kill(),300000);
const reader=createInterface({input:proc.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]();
let forwards=0;
async function measure(s,reps){
  proc.stdin.write([reps,s.prompt,s.prior,s.past.length,...s.past].join(' ')+'\n');
  const line=await reader.next();
  assert(!line.done,'Native timing stream ended');
  return line.value.trim().split(/\s+/).map(Number);
}
try{
  for(let i=0;i<64;i++)fromSamples(await measure(shape(8,16,[16,16,16,16]),7),7);
  for(const entry of order){
    const {seed,rule}=entry;
    const jobs=workloadCPU(seed),workload=digest(jobs);
    assert.equal(workload,locked.forecasts[seed-15100000].workload);
    const seq=schedule(jobs,...challenger(rule,fit,locked.margin));
    const ns=[],launches=[];
    let step=seq.next();
    while(!step.done){
      forwards+=3;assert(forwards<=390000);
      const s=step.value.launch;
      const values=await measure(s,3);
      ns.push(values);launches.push(s);
      step=seq.next(fromSamples(values,3));
    }
    records.push({...entry,workload,launches:digest(launches),ns});
    if(records.length%80===0) console.log(records.length,'schedules',forwards,'timed forwards');
  }
}finally{
  proc.stdin.end();
  const [code]=await exited;
  clearTimeout(timer);
  assert.equal(code,0);
}
assert.equal(records.length,320);
const info={binary:meta.binary,identity:meta.identity,forecasts:digest(locked),warmup:64,forwards,
  elapsedMs:Math.round(performance.now()-now),driverPeakKiB:process.resourceUsage().maxRSS};
writeFileSync(join(dir,'observations.json'),JSON.stringify({info,records})+'\n',{flag:'wx'});
console.log(info);
