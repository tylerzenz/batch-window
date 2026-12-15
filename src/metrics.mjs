import {simulate,model} from './engine.mjs';
import {random} from './workloads.mjs';

export function percentile(values,p) {
  return values.slice().sort((a,b)=>a-b)[Math.ceil(p*values.length)-1];
}

export function evaluate(list,policy,m=model) {
  let sum=0,late=0,busy=0,finish=0,batches=0;
  const lat=[],misses=[];
  for (const {a} of list) {
    const r=simulate(a,policy,m);
    sum+=r.sum;
    late+=r.late;
    busy+=r.busy;
    finish+=r.finish-a[0];
    batches+=r.count;
    lat.push(...r.lat);
    misses.push(r.late);
  }
  const n=lat.length;
  return {n,late,rate:late/n,mean:sum/n,p95:percentile(lat,.95),p99:percentile(lat,.99),
    busy,batches,util:busy/finish,throughput:1000*n/finish,misses};
}

// Positive differences mean fewer misses than the reference. Resample whole
// traces in matched pairs within each equally represented traffic family.
export function compare(list,base,candidate,reps=0) {
  const d=base.map((v,i)=>v-candidate[i]);
  const info=i=>({seed:list[i].seed,kind:list[i].kind,delta:d[i],before:base[i],after:candidate[i]});
  const out={win:d.filter(x=>x>0).length,tie:d.filter(x=>x===0).length,loss:d.filter(x=>x<0).length,
    best:info(d.indexOf(Math.max(...d))),worst:info(d.indexOf(Math.min(...d)))};
  if (reps) {
    const u=random(771927), strata={};
    list.forEach(({kind},i)=>(strata[kind]??=[]).push(i));
    const ratios=[];
    const groups=Object.values(strata);
    for(let rep=0;rep<reps;rep++){
      let total=0,saved=0;
      for(const indices of groups) for(let k=0;k<indices.length;k++){
        const i=indices[Math.floor(u()*indices.length)];
        total+=base[i]; saved+=d[i];
      }
      if (total) ratios.push(saved/total);
    }
    out.interval=ratios.length?[percentile(ratios,.025),percentile(ratios,.975)]:null;
  }
  return out;
}
