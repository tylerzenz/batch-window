import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {folder,save,read,inputs,unique,run,sources,combine,paired} from './common.mjs';

const freeze=read('freeze'),rules=freeze.rules;
assert.deepEqual(freeze.sources,sources(),'Locked code or protocol changed');
const primary=inputs('primary'),shift=inputs('shift');
unique([...freeze.inputs,...primary,...shift]);
const names=Object.keys(rules);
const capacities=[32,48,64,96,128];
const csv=[],columns=['seed','regime','variant','pages','size','policy'];
let count=0;
const collect=(x,name,pages,variant='capacity',config={})=>{
  const r=run(x,rules[name],{pages,...config});
  if(!count++)csv.push([...columns,...Object.keys(r)].join(','));
  if(count>12000)throw Error('Experiment budget exhausted');
  assert.equal(r.n,32);
  if(name==='reserve'||name==='prefix')assert.equal(r.evictions,0);
  csv.push([x.seed,x.regime,variant,pages,config.size??16,name,...Object.values(r)].join(','));
  return r;
};
const perRule=fn=>Object.fromEntries(names.map(name=>[name,fn(name)]));
function suite(list){
  const curve=[],profiles=[];
  let target;
  for(const pages of capacities){
    const rows=list.map(x=>({seed:x.seed,regime:x.regime,by:perRule(k=>collect(x,k,pages))}));
    curve.push({pages,by:perRule(k=>combine(rows.map(r=>r.by[k])))});
    if(pages===64)target=rows;
  }
  const contrasts=[['reserve','feedback'],['feedback','shared'],['reserve','prefix'],['fixed','feedback'],
    ['eager','feedback'],['prefix','shared']].map(([a,b])=>paired(target,a,b));
  for(const group of Object.values(Object.groupBy(target,x=>x.regime)))
    profiles.push({regime:group[0].regime,by:perRule(k=>combine(group.map(x=>x.by[k])))});
  const example=(a,b,direction)=>target.slice().sort((x,y)=>direction*((y.by[b].good-y.by[a].good)-(x.by[b].good-x.by[a].good)))[0];
  const extremes=[example('reserve','feedback',1),example('reserve','feedback',-1),example('feedback','shared',1)];
  return {curve,contrasts,profiles,extremes};
}
const start=process.cpuUsage();
const study={primary:suite(primary),shift:suite(shift)};
const sensitivity={};
for(const size of [8,16,32])sensitivity['size'+size]=perRule(name=>
  combine(primary.slice(0,32).map(x=>collect(x,name,1024/size,'granularity',{size})),size));
for(const [label,config] of [['triple',{recovery:3}],['activeOnly',{retain:false}]]){
  sensitivity[label]=perRule(name=>combine(primary.slice(0,32).map(x=>collect(x,name,64,label,config))));
}
const [a,b]=study.primary.contrasts,main=study.primary.curve[2].by;
const first=a.good[0]>=2&&a.good[1]>0&&a.stall[2]<=2;
const second=b.good[1]>0&&main.shared.throughput>main.feedback.throughput;
save('study',{...study,first,second,sensitivity,count});
save('inputs',[...primary,...shift].map(({seed,id,regime})=>({seed,regime,id})));
writeFileSync(folder+'episodes.csv',csv.join('\n')+'\n');
const took=process.cpuUsage(start);
console.log({count,first,second,CPUms:(took.user+took.system)/1000,peakKiB:process.resourceUsage().maxRSS});
for(const [name,v] of Object.entries(study)){
  console.log(name,v.contrasts.slice(0,2));
  console.table(Object.entries(v.curve[2].by).map(([k,d])=>({k,good:d.good,stalled:d.stalled,first:d.meanFirst,
    throughput:d.throughput,evictions:d.evictions,recomputed:d.recomputed,saved:d.saved})));
}
