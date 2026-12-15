import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {streamTraffic} from '../../src/stream/traffic.mjs';
import {stream} from '../../src/stream/engine.mjs';
import {score} from '../../src/stream/metrics.mjs';

export const folder='results/stream/';
export const read=name=>JSON.parse(readFileSync(folder+name+'.json','utf8'));
export function save(name,obj) {
  mkdirSync(folder,{recursive:true});
  writeFileSync(folder+name+'.json',JSON.stringify(obj,null,2)+'\n');
}
const digest=data=>createHash('sha256').update(data).digest('hex');
export const hashes=files=>Object.fromEntries(files.map(path=>[path,digest(readFileSync(path))]));
export const core=['src/stream/engine.mjs','src/stream/policy.mjs','src/stream/traffic.mjs',
  'src/stream/metrics.mjs','src/workloads.mjs','src/metrics.mjs','research/stream/protocol.md',
  'research/stream/common.mjs','research/stream/select.mjs','research/stream/evaluate.mjs'];

const plan={
  discovery:[2100000,96,[0,1,2,3]],selection:[2200000,160,[0,1,2,3]],
  primary:[2300000,640,[0,1,2,3]],shift:[2400000,320,[4,5]]
};
export function datasets(includeTest=false) {
  const used=new Set(),rejected=[],splits={};
  for(const [name,[first,n,kinds]] of Object.entries(plan)) {
    if (!includeTest&&name==='primary') break;
    const data=[];
    for(let i=0;data.length<n;i++) {
      if (i>n+1000) throw Error('Duplicate limit');
      const kind=kinds[data.length%kinds.length],seed=first+i;
      const jobs=streamTraffic(kind,seed);
      const hash=digest(JSON.stringify(jobs.map(j=>[j.arrival,j.prompt,j.limit,j.length])));
      if (used.has(hash)) {rejected.push({name,seed,kind,hash});continue;}
      used.add(hash);
      data.push({kind,seed,hash,jobs});
    }
    splits[name]=data;
  }
  return {splits,rejected,unique:used.size};
}
export function runner(limit) {
  let calls=0;
  function run(data,rule,settings={},options={}) {
    calls+=data.length;
    if (calls>limit) throw Error('Experiment exceeded trace budget');
    return data.map(t=>score(stream(t.jobs,rule,settings,options)));
  }
  return {run,count:()=>calls};
}
