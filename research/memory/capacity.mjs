import {writeFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {random} from '../../src/workloads.mjs';
import {memoryTraffic} from '../../src/memory/traffic.mjs';
import {read,save,hash,folder,run,combine,paired,unique,sources} from './common.mjs';

const lock=read('freeze');
assert.deepEqual(sources(),lock.sources);
const csv=[],identity=[...lock.inputs,...read('inputs')],profiles=[];
const choices=[48,56,64,72,80,96,112,128],masks=[0,50,100];
const digest=()=>Object.fromEntries(['research/memory/capacity.md','research/memory/capacity.mjs',
  'results/memory/freeze.json'].map(f=>[f,hash(readFileSync(f))]));
if(process.argv[2]==='freeze'){
  save('capacity-lock',digest());
  process.exit(0);
}
assert.deepEqual(digest(),read('capacity-lock'));
let count=0;
function mask(input,rate){
  const u=random(input.seed+3000000);
  const jobs=input.jobs.map(j=>u()*100<rate||j.group===null?j:{...j,group:100+j.id});
  return {...input,jobs};
}
function collect(x,name,pages,mask){
  const m=run(x,lock.rules[name],{pages});
  if(!count++)csv.push(['seed','regime','keyPercent','rule','pages',...Object.keys(m)].join(','));
  if(count>11000)throw Error('Budget exceeded');
  csv.push([x.seed,x.regime,mask,name,pages,...Object.values(m)].join(','));
  return m;
}
function comparison(rows,sample,ref){
  const stats=combine(rows.map(v=>v.by[sample]));
  const test=paired(rows,ref,sample);
  const baseline=combine(rows.map(v=>v.by[ref]));
  const ratio=stats.throughput/baseline.throughput;
  return {stats,test,ratio,pass:test.good[1]>=-2&&test.stall[2]<=2&&ratio>=.98};
}
function suite(base,n,offset){
  const rows=Array.from({length:n},(_,i)=>{
    const seed=base+i,regime=offset+i%4,jobs=memoryTraffic(seed,regime);
    const input={seed,regime,jobs};
    const id=hash(JSON.stringify(jobs));
    identity.push({id});profiles.push({id,seed,regime});
    const by={base:collect(input,'reserve',128,'all'),private64:collect(input,'feedback',64,'all'),
      private128:collect(input,'feedback',128,'all')};
    for(const rate of masks){
      const variant=mask(input,rate);
      by['reserve'+rate]=collect(variant,'prefix',64,rate);
      for(const capacity of choices)by[rate+'-'+capacity]=collect(variant,'shared',capacity,rate);
    }
    return {seed,regime,by};
  });
  const levels=masks.map(rate=>{
    const curve=choices.map(pages=>({pages,...comparison(rows,rate+'-'+pages,'base')}));
    return {rate,curve,first:curve.find(v=>v.pass)?.pages??null,
      sustained:curve.find((v,i)=>curve.slice(i).every(v=>v.pass))?.pages??null,
      prefix64:comparison(rows,'reserve'+rate,'base')};
  });
  return {baseline:combine(rows.map(v=>v.by.base)),private64:comparison(rows,'private64','base'),
    private128:comparison(rows,'private128','base'),levels};
}
const primary=suite(19100000,192,0),shift=suite(19200000,96,4);
unique(identity);
const half=primary.levels[2].curve[2];
save('capacity',{primary,shift,count,profiles,pass:half.pass});
writeFileSync(folder+'capacity.csv',csv.join('\n')+'\n');
console.log(count,'policy runs',half.test,half.ratio,half.pass);
for(const block of [primary,shift]){
  console.log('baseline',block.baseline.good,block.baseline.stalled,block.baseline.throughput);
  console.table(block.levels.map(({rate,curve,first,sustained})=>({rate,first,sustained,
    passes:curve[2].stats.good,stalls:curve[2].stats.stalled,ratio:curve[2].ratio})));
}
