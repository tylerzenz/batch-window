// Offline supervision only. No trace, future event, or objective evaluator
// crosses into a deployed policy. A leaf holds one legal action.
import {writeFileSync} from 'node:fs';
import {model, simulate, service} from '../src/engine.mjs';
import {actionGroup, features, pack, pulse, learned} from '../src/policies.mjs';
import {metrics, train, validation} from './dev.mjs';

const missPrice = 2000;

// Dynamic program for action costs. For a fixed partition it is always optimal
// to run each batch as early as possible. Unlike the benchmark oracle this
// teacher also charges 1 point per ms of response time.
export function teacher(a,prior=null,price=missPrice) {
  const cache = Array.from(a,()=>new Map());
  const prefix = [0];
  for (const t of a) prefix.push(prefix.at(-1)+t);
  function take(i,time,n) {
    const end = Math.max(time,a[i+n-1])+service(n);
    let cost = n*end - (prefix[i+n]-prefix[i]);
    for (let j=i;j<i+n && end-a[j]>model.deadline;j++) cost+=price;
    return cost+value(i+n,end);
  }
  function value(i,t) {
    if (i===a.length) return 0;
    t = Math.max(t,a[i]);
    const cached = cache[i].get(t);
    if (cached!==undefined) return cached;
    let best=Infinity;
    if (!prior) {
      for (let n=1;n<=model.cap && i+n<=a.length;n++) best=Math.min(best,take(i,t,n));
    } else {
      // Policy iteration variant. Only past data may reach the continuation policy.
      let seen=i+1;
      while (seen<a.length && a[seen]<=t) seen++;
      const {size,wait}=prior({now:t,depth:seen-i,m:model,
        queue:a.slice(i,Math.min(seen,i+2*model.cap)),recent:a.slice(Math.max(0,seen-16),seen)});
      best = size ? take(i,t,size) : value(i,Math.min(t+wait,a[seen]??Infinity));
    }
    cache[i].set(t,best);
    return best;
  }
  return {take,value};
}

// Label each unique state visited on training traces by evaluating every
// admissible first action with optimal downstream service.
export function samples(list,policies,prior=null,price=missPrice) {
  const groups = {};
  for (const {a} of list) {
    const seen = new Set(), oracle = teacher(a,prior,price);
    for (const policy of policies) {
      const {events}=simulate(a,policy,model,true);
      for (const {head,depth,now} of events) {
        const key=head+','+now;
        if (seen.has(key)) continue;
        seen.add(key);
        const end=head+depth;
        const state={now,depth,m:model,queue:a.slice(head,end),recent:a.slice(Math.max(0,end-16),end)};
        const group=actionGroup(state);
        const costs=[];
        if (group<0) costs.push(oracle.value(head,now+1));
        for(let n=1;n<=Math.abs(group);n++) costs.push(oracle.take(head,now,n));
        const best=Math.min(...costs);
        (groups[group]??=[]).push({x:features(state),costs:costs.map(c=>c-best)});
      }
    }
  }
  return groups;
}

// Cost-sensitive CART. Split on integer features to minimize total regret
// under the best constant action on each side, with minimum leaf support.
export function fit(rows,group,depth,minLeaf) {
  const actions=rows[0].costs.length;
  const totals=new Float64Array(actions);
  for(const row of rows) for(let j=0;j<actions;j++) totals[j]+=row.costs[j];
  let best=Math.min(...totals);
  const leaf=totals.indexOf(best)+(group>0?1:0);
  if (!depth || rows.length<2*minLeaf || !best) return leaf;
  let index=-1,cut;
  for(let i=0;i<rows[0].x.length;i++) {
    const buckets=new Map();
    for(const {x,costs} of rows) {
      const k=x[i];
      let b=buckets.get(k);
      if (!b) { b={n:0,sums:new Float64Array(actions)}; buckets.set(k,b); }
      b.n++;
      for(let j=0;j<actions;j++) b.sums[j]+=costs[j];
    }
    let count=0;
    const lsum=new Float64Array(actions);
    for(const k of [...buckets.keys()].sort((a,b)=>a-b)) {
      const {n,sums}=buckets.get(k);
      count+=n;
      if (rows.length-count<minLeaf) break;
      let left=Infinity,right=Infinity;
      for(let j=0;j<actions;j++) {
        lsum[j]+=sums[j];
        left=Math.min(left,lsum[j]);
        right=Math.min(right,totals[j]-lsum[j]);
      }
      if (count>=minLeaf && left+right<best) {
        index=i; cut=k; best=left+right;
      }
    }
  }
  if (index===-1) return leaf;
  const l=[],r=[];
  for(const row of rows) (row.x[index]<=cut?l:r).push(row);
  return [index,cut,fit(l,group,depth-1,minLeaf),fit(r,group,depth-1,minLeaf)];
}

function main() {
  const training=train(), dev=validation();
  const policies=[pack,pulse(10,2,6)];
  const history=[];
  let winner;
  for (let round=1;round<=3;round++) {
    const data=samples(training,policies);
    const count=Object.values(data).reduce((s,r)=>s+r.length,0);
    const options=[];
    for(const depth of [4,8,12]) for(const minLeaf of [4,16,64]) {
      const trees={};
      for(const [group,rows] of Object.entries(data)) trees[group]=fit(rows,+group,depth,minLeaf);
      const result={round,depth,minLeaf,count,...metrics(dev,learned(trees))};
      history.push(result);
      options.push({trees,result});
    }
    options.sort((a,b)=>a.result.late-b.result.late || a.result.mean-b.result.mean);
    console.table(options.map(o=>o.result));
    policies.push(learned(options[0].trees));
    if (!winner || options[0].result.late<winner.result.late ||
        (options[0].result.late===winner.result.late && options[0].result.mean<winner.result.mean))
      winner=options[0];
  }
  writeFileSync('results/training.json', JSON.stringify({missPrice,selected:winner.result,history},null,2)+'\n');
  writeFileSync('src/trees.mjs','// Generated by research/train.mjs\nexport const trees = '+JSON.stringify(winner.trees)+';\n');
  console.log('Selected on validation only',winner.result);
}

if (process.argv[1]?.endsWith('/train.mjs')) main();
