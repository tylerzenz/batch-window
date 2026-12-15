import {writeFileSync} from 'node:fs';
import {workload,corpus} from '../src/workloads.mjs';
import {simulate,model} from '../src/engine.mjs';
import {policies} from '../src/catalog.mjs';
import {explain} from '../src/explain.mjs';
import {offline} from '../src/oracle.mjs';
const replay=(a,id)=>simulate(a,policies[id].run,model,true);
const loss=a=>replay(a,'hybrid').late>replay(a,'five').late;

// Greedy single-deletion reduction. Repeated passes guarantee 1-minimality
// only. Removing an arrival can change all later decisions.
function reduce(a) {
  let t=a;
  for(;;) {
    let found=false;
    for(let i=0;i<t.length;i++) {
      const b=t.filter((_,j)=>j!==i);
      if (!loss(b)) continue;
      t=b; found=true; break;
    }
    if (!found) return t.map(x=>x-t[0]);
  }
}
function describe(a) {
  const data={a,minimum:offline(a).late};
  for(const id of ['five','pack','hybrid']) {
    const run=replay(a,id);
    const lost=explain(a,run).steps.filter(s=>s.lost);
    data[id]={late:run.late,batches:run.batches.map(b=>[b.start,b.size]),lost};
  }
  return data;
}
const out={};
for(const [kind,seed] of [[1,300229],[4,401164],[9,501141]]) {
  const t=workload(kind,seed);
  out[seed]={full:describe(t),reduced:describe(reduce(t))};
  console.log(seed,JSON.stringify(out[seed].reduced));
}
const regret={wait:0,dispatch:0,matches:0};
for (const {a} of corpus(300000,2048,[0,1,2,3])) {
  const run=replay(a,'hybrid');
  const {floor,steps}=explain(a,run);
  if (floor===run.late) regret.matches++;
  for (const step of steps) regret[step.size?'dispatch':'wait']+=step.lost;
}
console.log(regret);
out.classic=regret;
writeFileSync('results/failures.json',JSON.stringify(out,null,2)+'\n');
