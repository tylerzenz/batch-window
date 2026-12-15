import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {datasets,runner,hashes,core,read,save,folder} from './common.mjs';
import {continuous,guarded,streamDefaults} from '../../src/stream/policy.mjs';
import {aggregate} from '../../src/stream/metrics.mjs';
import {trafficNames} from '../../src/stream/traffic.mjs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';

const frozen=read('freeze');
assert.deepEqual(hashes([...core,folder+'search.json']),frozen.hashes,'Experiment changed after freeze');
const {fixed,strong,adaptive}=frozen.chosen;
const rules={closed:{...continuous,closed:true},continuous,fixed,strong,
  guard:guarded,serial:{...guarded,order:'fifo'},ablation:{...adaptive,order:'share'},adaptive};
const {splits,unique,rejected}=datasets(true);
const {run,count}=runner(25000-frozen.runs);
const sum=a=>a.reduce((s,x)=>s+x,0);

function contrast(data,base,treatment) {
  const d=base.map((x,i)=>treatment[i].good-x.good);
  const groups=new Map();
  for (let i=0;i<data.length;i++) {
    const k=data[i].kind;
    if (!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(d[i]);
  }
  const draw=random(2500000),values=[];
  const n=sum(base.map(r=>r.n));
  for (let b=0;b<4000;b++) {
    let gain=0;
    for(const group of groups.values()) for(let j=0;j<group.length;j++) gain+=group[Math.floor(draw()*group.length)];
    values.push(gain*100/n);
  }
  function example(x) {
    const i=d.indexOf(x);
    return {seed:data[i].seed,kind:data[i].kind,delta:x,control:base[i].good,winner:treatment[i].good};
  }
  return {points:100*sum(d)/n,interval:[percentile(values,.025),percentile(values,.975)],
    win:d.filter(x=>x>0).length,tie:d.filter(x=>!x).length,loss:d.filter(x=>x<0).length,
    best:example(Math.max(...d)),worst:example(Math.min(...d))};
}
const table=[],suites={};
for(const key of ['primary','shift']) {
  const data=splits[key],metrics={},byFamily={},comparisons={};
  const results=Object.fromEntries(Object.entries(rules).map(([id,rule])=>[id,run(data,rule)]));
  for(const [id,rows] of Object.entries(results)) {
    metrics[id]=aggregate(rows);
    if (id!=='adaptive') comparisons[id]=contrast(data,rows,results.adaptive);
    for(let i=0;i<rows.length;i++) {
      const {hash,kind,seed}=data[i];
      if (!table.length) table.push(['suite','seed','kind','sha256','policy',...Object.keys(rows[i])].join(','));
      table.push([key,seed,kind,hash,id,...Object.values(rows[i])].join(','));
    }
    for(const kind of new Set(data.map(t=>t.kind))) {
      const group=byFamily[trafficNames[kind]]??={};
      group[id]=aggregate(rows.filter((r,i)=>data[i].kind===kind));
    }
  }
  suites[key]={metrics,byFamily,comparisons};
  console.log(key,comparisons.fixed);
}
const subset=splits.primary.slice(0,128),sweep=[];
const controls=run(subset,fixed);
function test(axis,value,settings={},options={}) {
  const ref=axis==='extraCost'?controls:run(subset,fixed,settings,options);
  const trial=run(subset,adaptive,settings,options);
  const a=aggregate(ref),b=aggregate(trial);
  sweep.push({axis,value,points:100*(b.share-a.share),fixed:a,adaptive:b});
}
for(const h of [0,10,25,50,100,200,400]) test('extraCost',h,{overhead:streamDefaults.overhead+h});
for(const g of [1400,1600,1800,2000,2400]) test('gap',g,{gapTarget:g});
for(const t of [12000,24000,48000]) test('first',t,{firstTarget:t});
test('fused',true,{fused:true});
test('actualPrice',10,{}, {actualPrice:10});
save('study',{rules,config:streamDefaults,unique,rejected,runs:count()+frozen.runs,suites,sweep});
writeFileSync(folder+'traces.csv',table.join('\n')+'\n');
console.log('Distinct traces',unique,'total runs',count()+frozen.runs);
