import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {arrivals,field} from '../../src/drift/world.mjs';
import {runDrift} from '../../src/drift/engine.mjs';
import {driftScore} from '../../src/drift/metrics.mjs';
import {names} from '../../src/drift/control.mjs';

export const folder='results/drift/';
export const get=file=>JSON.parse(readFileSync(folder+file+'.json','utf8'));
export function save(file,data){
  mkdirSync(folder,{recursive:true});
  writeFileSync(folder+file+'.json',JSON.stringify(data,null,2)+'\n');
}
const sha=data=>createHash('sha256').update(data).digest('hex');
export const hashes=files=>Object.fromEntries(files.map(name=>[name,sha(readFileSync(name))]));
export const sources=['src/drift/engine.mjs','src/drift/control.mjs','src/drift/world.mjs','src/drift/metrics.mjs',
  'src/stream/probe.mjs','src/workloads.mjs','src/metrics.mjs','research/drift/protocol.md',
  'research/drift/common.mjs','research/drift/select.mjs','research/drift/evaluate.mjs'];

export const reserves=[108,128,144,160,176,192,208,224];
export const catalog=reserve=>Object.fromEntries(Object.keys(names).map(mode=>[mode,
  mode==='tuned'?{mode,reserve}:{mode}]));
export function splits(until='pilot'){
  const seen=new Set(),result={};
  for(const [k,block] of ['pilot','validation','primary','shift'].entries()){
    const count=[12,64,384,192][k];
    result[block]=Array.from({length:count},(_,i)=>{
      const seed=10100000+100000*k+i,kind=i%2,shape=Math.floor(i/2)%2+(k===3?2:0);
      const jobs=arrivals(seed,kind);
      const digest=sha(JSON.stringify(jobs.map(j=>[j.arrival,j.tier,j.prompt,j.limit,j.length])));
      if(seen.has(digest))throw Error('Repeated traffic across suites');
      seen.add(digest);
      return {seed,kind,shape,digest,jobs};
    });
    if(block===until)return result;
  }
  throw Error('Unknown split');
}

export function budget(limit) {
  let count=0;
  const base=process.cpuUsage();
  const cpu=()=>{const time=process.cpuUsage(base);return (time.user+time.system)/1e6;};
  const check=()=>{if(count>limit||cpu()>=600)throw Error('Research budget exhausted');};
  function trial(t,rule,settings={},cost=0){
    count++;check();
    const run=runDrift(t.jobs,field(t.seed,t.shape,settings),rule,{overhead:10+cost});
    const row=driftScore(run);check();
    return row;
  }
  function finish(){
    check();
    console.log(count+' schedules, '+cpu().toFixed(2)+' s CPU, peak RSS '+process.resourceUsage().maxRSS+' KiB');
    return count;
  }
  return {trial,finish};
}
