import {read,save} from './common.mjs';
import {cliffJobs,streamTraffic} from '../../src/stream/traffic.mjs';
import {stream} from '../../src/stream/engine.mjs';
import {branchScore,passes} from '../../src/stream/fork.mjs';

const {rules,suites}=read('study');
const jobset=cliffJobs(),cliffRule={order:'share',cap:99};
const step=stream(jobset,cliffRule,{},{record:true}).events[2];
const sweep=Array.from({length:257},(_,budget)=>branchScore(jobset,cliffRule,{},9,step,budget));
function reduce({seed,kind}) {
  const original=streamTraffic(kind,seed);
  const run=(jobs,name)=>stream(jobs,rules[name]);
  let tests=0;
  function loses(jobs) {
    if (!jobs.length) return false;
    if (++tests>512) throw Error('Reached deletion limit');
    return passes(run(jobs,'adaptive'))<passes(run(jobs,'fixed'));
  }
  let jobs=original;
  outer:while (true) {
    for(let i=0;i<jobs.length;i++) {
      const subset=jobs.filter((_,k)=>k!==i).map((j,id)=>({...j,id}));
      if (loses(subset)) {jobs=subset;continue outer;}
    }
    break;
  }
  const fixed=run(original,'fixed'),winner=run(original,'adaptive');
  const changed=winner.done.flatMap((j,id)=>{
    const a=fixed.done[id];
    return (j.first-j.arrival>24000)===(a.first-a.arrival>24000)?[]:
      [{id,prompt:j.prompt,wait:[a.start-a.arrival,j.start-j.arrival],first:[a.first-a.arrival,j.first-j.arrival]}];
  });
  const offset=jobs[0].arrival;
  jobs=jobs.map(j=>({...j,arrival:j.arrival-offset}));
  return {seed,kind,changed,tests,jobs,fixed:passes(run(jobs,'fixed')),adaptive:passes(run(jobs,'adaptive'))};
}
const examples=Object.fromEntries(Object.entries(suites).map(([key,value])=>[key,reduce(value.comparisons.fixed.worst)]));
save('cases',{sweep,examples});
console.log('Passing budgets',sweep.filter(x=>x.good===5).map(x=>x.budget));
console.log('Reduced losses',Object.values(examples).map(x=>[x.seed,x.tests,x.jobs.length,x.fixed,x.adaptive]));
