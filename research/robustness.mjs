// Exploratory analysis after the main experiment. No policy changes.
import {writeFileSync} from 'node:fs';
import {model} from '../src/engine.mjs';
import {evaluate} from '../src/metrics.mjs';
import {policies,suites} from '../src/catalog.mjs';
import {corpus} from '../src/workloads.mjs';
import {train,validation} from './dev.mjs';
const signature=t=>t.a.join(',');
const known=new Set([...train(),...validation(),...corpus(0,256,[0,1,2,3]),
  ...corpus(20000,1024,[0,1,2,3])].map(signature));
const unique={};
for(const [key,s] of Object.entries(suites)) {
  if (key==='archive') continue;
  const traces=corpus(s.first,s.count,s.kinds,s.length);
  const fresh=traces.filter(t=>!known.has(signature(t)));
  const distinct=[...new Map(fresh.map(t=>[signature(t),t])).values()];
  const base=evaluate(distinct,policies.five.run), hybrid=evaluate(distinct,policies.hybrid.run);
  unique[key]={overlap:traces.length-fresh.length,distinct:distinct.length,
    before:base.late,after:hybrid.late,reduction:1-hybrid.late/base.late};
}
console.log(unique);
const setups=[4,6,8,10,12],deadlines=[20,24,28,32,36,40,44,48];
const list=corpus(900000,1024,[0,1,2,3,4,5,6,7]);
const cells=[];
for(const setup of setups) {
  const row=[];
  for(const deadline of deadlines) {
    const m={...model,setup,deadline};
    const scores={setup,deadline};
    for(const id of ['five','hybrid','pack']) {
      const r=evaluate(list,policies[id].run,m);
      scores[id]={late:r.late,mean:r.mean,p95:r.p95};
    }
    cells.push(scores);
    row.push((100*(1-scores.hybrid.late/scores.five.late)).toFixed(1));
  }
  console.log(setup,row.join(' '));
}
writeFileSync('results/robustness.json',JSON.stringify({unique,setups,deadlines,cells},null,2)+'\n');
