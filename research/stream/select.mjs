import {orders} from '../../src/stream/policy.mjs';
import {datasets,runner,hashes,core,save,folder} from './common.mjs';
import {aggregate} from '../../src/stream/metrics.mjs';

const {splits:{discovery,selection},rejected}=datasets();
const {run,count}=runner(10752);
function rank(data,rules) {
  return rules.map(rule=>{
    const rows=run(data,rule), {good,stalled,slow,p95First,p95Gap,throughput,duration}=aggregate(rows);
    const sumFirst=rows.reduce((v,r)=>v+r.sumFirst,0);
    return {rule,good,sumFirst,duration,stalled,slow,p95First,p95Gap,throughput};
  }).sort((a,b)=>b.good-a.good||a.sumFirst-b.sumFirst||a.duration-b.duration);
}
const adaptive=[],fixed=[];
for(const order of orders) {
  for(const scope of ['all','eligible']) for(const reserve of [0,100]) for(const cap of [128,256])
    adaptive.push({order,scope,reserve,cap});
  for(const cap of [16,32,48,64,80,96,112,128,192,256]) fixed.push({order,cap});
}
const screen=rank(discovery,adaptive);
const finalists=rank(selection,screen.slice(0,8).map(s=>s.rule));
const controls=rank(selection,fixed);
const chosen={adaptive:finalists[0].rule,fixed:controls.find(s=>s.rule.order==='share').rule,
  strong:controls[0].rule};
save('search',{screen,finalists,controls});
save('freeze',{chosen,runs:count(),rejected,hashes:hashes([...core,folder+'search.json'])});
console.log('Selection frozen',JSON.stringify(chosen),count(),'trace runs');
