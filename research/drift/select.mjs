import {splits,budget,catalog,reserves,hashes,save,get,folder,sources} from './common.mjs';
import {summarize} from '../../src/drift/metrics.mjs';
import assert from 'node:assert/strict';

const block=process.argv[2]??'pilot';
if(!['pilot','validation'].includes(block))throw Error('Development only');
const traces=splits(block)[block];
const prior=block==='pilot'?0:get('pilot').runs;
const {trial,finish}=budget(2000-prior);
const {tuned,...base}=catalog(108);
const scores=[];
for(const [name,rule] of [...Object.entries(base),...reserves.map(reserve=>['tuned',{mode:'tuned',reserve}])]) {
  const summary=summarize(traces.map(t=>trial(t,rule)));
  scores.push({name,rule,...summary});
}
const fixed=scores.filter(s=>s.name==='tuned').sort((a,b)=>{
  const excess=x=>x.stallRate<=.20?0:x.stalled;
  return excess(a)-excess(b)||b.good-a.good||a.sumFirst-b.sumFirst||a.rule.reserve-b.rule.reserve;
});
const runs=finish();
console.table(scores.map(s=>[s.name,s.rule.reserve??'-',s.good,s.stalled,s.meanFirst.toFixed(2),s.activeChanges,s.changesQueued]));
assert.equal(runs,15*traces.length);
save(block,{runs,scores,traces:traces.map(({seed,kind,shape,digest})=>({seed,kind,shape,digest}))});
if(block==='validation'){
  const chosen=fixed[0].rule.reserve;
  save('freeze',{rules:catalog(chosen),development:prior+runs,hashes:hashes([...sources,folder+'pilot.json',folder+'validation.json'])});
  console.log('Frozen constant reserve',chosen);
}
