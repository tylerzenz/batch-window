// Optional live measurement. Never called by the offline analysis or browser.
import {spawn,execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {cpus} from 'node:os';
import {readFileSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {join,sep} from 'node:path';
import assert from 'node:assert/strict';
import {shapes,runs,digest,hash} from './design.mjs';
import {fit} from './fit.mjs';
import {shape,fromSamples,version} from '../../src/calibration/service.mjs';
import {schedule,workloadCPU} from '../../src/calibration/replay.mjs';

const [mode,target]=process.argv.slice(2);
assert(['pilot','development','freeze','challenge'].includes(mode));
const dir=realpathSync(target);
assert(dir.startsWith(realpathSync('build')+sep));
const save=(name,value)=>writeFileSync(join(dir,name+'.json'),JSON.stringify(value)+'\n',{flag:'wx'});
const compiler=['-std=c11','-O3','-Wall','-Wextra','-Werror'];
if(mode==='freeze'){
  const lock=fit(dir);
  save('freeze',lock);
  console.log('Selection frozen',lock.selected,lock.counts,lock.scores);
  process.exit(0);
}
const binary=join(dir,'block');
const fingerprint=()=>hash(readFileSync(binary));
const identity={version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,
  compiler:execFileSync('cc',['--version'],{encoding:'utf8'}).split('\n')[0],
  flags:compiler,source:hash(readFileSync('research/calibration/block.c'))};
let lock;
if(mode==='challenge'){
  assert(!existsSync(join(dir,'challenge.json')));
  const before=JSON.parse(readFileSync(join(dir,'development.json')));
  assert.deepEqual(before.identity,identity);
  assert.equal(fingerprint(),before.binary);
  lock=JSON.parse(readFileSync(join(dir,'freeze.json')));
  assert.deepEqual(fit(dir),lock);
}else{
  assert(!existsSync(binary));
  execFileSync('cc',[...compiler,'research/calibration/block.c','-lm','-o',binary],{env:{...process.env,TMPDIR:dir}});
  execFileSync('python3',['-B','research/calibration/check_block.py',binary],{stdio:'inherit'});
}
const start=performance.now();
const proc=spawn(binary,[],{stdio:['pipe','pipe','inherit']});
const exited=once(proc,'exit');
const timer=setTimeout(()=>proc.kill(),300000);
const reader=createInterface({input:proc.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]();
let count=0,forwards=0;
async function measure(s,reps) {
  if(reps===3) {forwards+=reps;assert(forwards<=390000);}
  else assert(++count<=3000);
  proc.stdin.write([reps,s.prompt,s.prior,s.past.length,...s.past].join(' ')+'\n');
  const line=await reader.next();
  assert(!line.done,'Native timing stream ended');
  const ns=line.value.trim().split(/\s+/).map(Number);
  fromSamples(ns,reps);
  return ns;
}
const grid=shapes();
async function record(seed,rule,model) {
  const jobs=workloadCPU(seed),iterator=schedule(jobs,rule,model);
  const ns=[],steps=[];
  let action=iterator.next();
  while(!action.done){
    const s=action.value.launch;
    const observed=await measure(s,3);
    ns.push(observed);
    steps.push(s);
    action=iterator.next(fromSamples(observed,3));
  }
  return {seed,rule,workload:digest(jobs),launches:digest(steps),ns};
}

let complete=false;
try{
  const data={},measurements=[];
  for(let i=0;i<64;i++)await measure(shape(8,16,[16,16,16,16]),7);
  for(const k of mode==='challenge'?['test','repeat']:mode==='development'?['fit','validation','calibration']:[]){
    const rows=[];
    for(const s of grid[k]) rows.push({s,ns:await measure(s,7)});
    data[k]=rows;
  }
  if(mode==='pilot'){
    for(const seed of [13900000,13900002])
      for(const rule of ['small','mid','large']) measurements.push(await record(seed,rule,null));
  }
  if(mode==='challenge'){
    for(const {seed,rule} of runs()){
      measurements.push(await record(seed,rule,lock.fits[lock.selected]));
      if(measurements.length%80===0) console.log(measurements.length,'runs,',forwards,'forwards');
    }
    assert.equal(measurements.length,320);
    data.schedules=measurements;
  }
  const info={identity,binary:fingerprint(),warmup:64,gridCalls:count-64,schedules:measurements.length,
    measuredForwards:forwards,elapsedMs:Math.round(performance.now()-start),
    driverPeakKiB:process.resourceUsage().maxRSS};
  for(const [k,v] of Object.entries(data))save(k,v);
  save(mode,info);
  console.log(info);
  complete=true;
}finally{
  proc.stdin.end();
  const [code]=await exited;
  clearTimeout(timer);
  if(complete)assert.equal(code,0);
}
