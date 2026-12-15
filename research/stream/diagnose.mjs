import {readFileSync,writeFileSync} from 'node:fs';
import {read,save,hashes,folder,datasets,runner} from './common.mjs';
import {aggregate} from '../../src/stream/metrics.mjs';
import {percentile} from '../../src/metrics.mjs';
import {random} from '../../src/workloads.mjs';

const report=read('study');
const {splits}=datasets(true);
const {run,count}=runner(25000-report.runs);
const strict={...report.rules.adaptive,scope:'all'};
const reserve={...strict,reserve:125};
const rows=readFileSync(folder+'traces.csv','utf8').trim().split('\n');
const csv=[rows[0]], data={};
for (const name of ['primary','shift']) {
  const traces=splits[name];
  const a=run(traces,strict),b=run(traces,reserve);
  const eligible=rows.map(r=>r.split(',')).filter(r=>r[0]===name&&r[4]==='adaptive');
  const d=a.map((v,i)=>{
    const {hash,seed,kind}=traces[i];
    if (hash!==eligible[i][3]) throw Error('Pairing drift');
    for (const [rule,r] of [['strict',v],['reserve',b[i]]])
      csv.push([name,seed,kind,hash,rule,...Object.values(r)].join(','));
    return v.good-Number(eligible[i][6]);
  });
  const strata=Array.from(new Set(traces.map(t=>t.kind)),k=>d.filter((v,i)=>traces[i].kind===k));
  const u=random(2500000);
  const boot=Array.from({length:4000},()=>{
    let gain=0;
    for (const group of strata) for(let i=0;i<group.length;i++) gain+=group[Math.floor(u()*group.length)];
    return 100*gain/(32*d.length);
  });
  data[name]={strict:aggregate(a),reserve:aggregate(b),strictMinusAdaptive:{
    points:100*d.reduce((s,x)=>s+x,0)/(32*d.length),
    interval:[percentile(boot,.025),percentile(boot,.975)]}};
}
const misspec={};
for (const [key,rule] of Object.entries({strict,reserve}))
  misspec[key]=aggregate(run(splits.primary.slice(0,128),rule,{}, {actualPrice:10}));
save('diagnostics',{rules:{strict,reserve},data,misspec,runs:count()+report.runs});
writeFileSync(folder+'diagnostics.csv',csv.join('\n')+'\n');
const files=['addendum.md','diagnose.mjs'].map(f=>'research/stream/'+f).concat(
  ['freeze.json','study.json','traces.csv','diagnostics.json','diagnostics.csv'].map(f=>folder+f));
save('manifest',hashes(files));
console.log('Total including secondary analyses',count()+report.runs);
