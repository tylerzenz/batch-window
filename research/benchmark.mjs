import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {model} from '../src/engine.mjs';
import {offline} from '../src/oracle.mjs';
import {policies,suites} from '../src/catalog.mjs';
import {corpus,families} from '../src/workloads.mjs';
import {evaluate,compare} from '../src/metrics.mjs';

const report={};
const traces=['suite,seed,family,requests,offline,'+Object.keys(policies).join(',')+',pack5'];
for (const [key,{first,count,kinds,length}] of Object.entries(suites)) {
  const list=corpus(first,count,kinds,length);
  const floor=list.map(({a})=>offline(a).late);
  const all=Object.fromEntries(Object.entries(policies).map(([id,p])=>[id,evaluate(list,p.run)]));
  const pack5=evaluate(list,policies.pack.run,{...model,cap:5});
  const rows={};
  for(const [id,{misses,...metrics}] of Object.entries({...all,pack5})) {
    if (misses.some((n,i)=>n<floor[i])) throw Error('Offline bound violated');
    const byKind=kinds.map(k=>misses.reduce((s,x,i)=>s+(list[i].kind===k?x:0),0));
    rows[id]={...metrics,byKind,...compare(list,all.five.misses,misses,id==='hybrid'?2000:0)};
  }
  const vsPack=compare(list,all.pack.misses,all.hybrid.misses,2000);
  const optimum=floor.reduce((s,x)=>s+x,0);
  const floorByKind=kinds.map(k=>floor.reduce((s,x,i)=>s+(list[i].kind===k?x:0),0));
  report[key]={rows,vsPack,optimum,floorByKind};
  list.forEach(({seed,kind},i)=>traces.push([key,seed,families[kind],length,floor[i],
    ...Object.values(all).map(r=>r.misses[i]),pack5.misses[i]].join(',')));
  console.log(key,'offline',optimum,'hybrid vs pack',vsPack.interval);
  console.table(Object.fromEntries(Object.entries(rows).map(([id,r])=>[id,{
    late:r.late,mean:r.mean.toFixed(2),p95:r.p95,p99:r.p99,busy:r.busy,
    win:r.win,loss:r.loss,byKind:r.byKind.join(' ')}])));
  const {interval,best,worst}=rows.hybrid;
  console.log({interval,best,worst});
}
const files=['src/engine.mjs','src/workloads.mjs','src/policies.mjs','src/trees.mjs',
 'src/rollout.mjs','src/catalog.mjs','src/oracle.mjs','src/metrics.mjs','research/protocol.md',
 'research/train.mjs','research/rollout.mjs','research/dev.mjs','research/select.mjs','research/benchmark.mjs'];
const hashes=Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]));
writeFileSync('results/manifest.json',JSON.stringify({model,hashes,suites},null,2)+'\n');
writeFileSync('results/benchmark.json',JSON.stringify(report,null,2)+'\n');
writeFileSync('results/traces.csv',traces.join('\n')+'\n');
