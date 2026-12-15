import {corpus, families} from '../src/workloads.mjs';
import {simulate,model} from '../src/engine.mjs';
import {fixed,slack,pulse,pack} from '../src/policies.mjs';
import {offline} from '../src/oracle.mjs';

export const train = () => corpus(100000,2048,[0,1,2,3,4,5,6,7]);
export const validation = () => corpus(200000,1024,[0,1,2,3,4,5,6,7]);
export function metrics(list,policy,m=model) {
  let late=0,sum=0,busy=0,count=0;
  const byKind=Array(8).fill(0);
  for (const {kind,a} of list) {
    const r=simulate(a,policy,m);
    byKind[kind]+=r.late;
    late+=r.late; sum+=r.sum; busy+=r.busy; count+=a.length;
  }
  return {late,mean:+(sum/count).toFixed(3),busy,kinds:byKind.join(' ')};
}
export function optimize(list) {
  const grid=[];
  for(let w=2;w<=10;w+=2) for(let g of [1,2,4,8,16]) for(let c of [0,1,2,4,6]){
    const trial=metrics(list,pulse(w,g,c));
    grid.push({w,g,c,...trial});
  }
  grid.sort((a,b)=>a.late-b.late||a.mean-b.mean);
  return grid;
}
if (process.argv[1]?.endsWith('/dev.mjs')) {
  const list=validation();
  const table={};
  for (const [id,policy] of Object.entries({reference:fixed(4,12),five:fixed(5),eight:fixed(8),slack,pack,pulse:pulse()}))
    table[id]=metrics(list,policy);
  console.table(table);
  console.log('Offline minimum', list.reduce((s,{a})=>s+offline(a).late,0));
  console.table(optimize(list).slice(0,8));
}
