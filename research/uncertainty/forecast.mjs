import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {hash,digest,shuffle,sources} from '../calibration/design.mjs';
import {workloadCPU} from '../../src/calibration/replay.mjs';
import {contestants,learnNoise,forecast} from '../../src/calibration/uncertainty.mjs';
const read=k=>JSON.parse(readFileSync(k));
export const seeds=Array.from({length:64},(_,i)=>15100000+i);
export const order=[false,true].flatMap(repeat=>shuffle(repeat?seeds.slice(0,16):seeds,15300000+Number(repeat))
  .flatMap(seed=>shuffle(contestants,seed+(repeat?2000:1000)).map(rule=>({seed,rule,repeat}))));
export function freeze(){
  const prev='results/calibration/replay.json', lock=read('data/calibration/freeze.json');
  const {fits,details}=read(prev);
  assert.deepEqual(sources(),lock.sources);
  assert.deepEqual(fits,lock.fits);
  assert.equal(lock.selected,'tile');
  const fit=fits.tile,noise=learnNoise(fit,details);
  const unique=new Set(Object.keys(details).map(k=>digest(workloadCPU(+k))));
  assert.equal(unique.size,64);
  const forecasts=seeds.map(seed=>{
    const jobs=workloadCPU(seed),workload=digest(jobs);
    assert(!unique.has(workload));unique.add(workload);
    return {seed,workload,by:Object.fromEntries(contestants.map(k=>[k,forecast(jobs,k,fit,noise,seed)]))};
  });
  const files=[prev,'data/calibration/freeze.json','src/calibration/uncertainty.mjs',
    ...['protocol.md','forecast.mjs','measure.mjs','report.mjs'].map(n=>'research/uncertainty/'+n)];
  return {margin:noise.margin,trainingSteps:noise.n,inputs:Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),
    forecasts};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const lock=freeze();
  writeFileSync(join(process.argv[2],'predictions.json'),JSON.stringify(lock)+'\n',{flag:'wx'});
  console.log('Frozen',lock.forecasts.length,'workloads,',lock.margin,'µs margin,',lock.trainingSteps,'boundary steps.',digest(lock));
}
