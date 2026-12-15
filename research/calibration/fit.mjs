import {readFileSync} from 'node:fs';
import {models,variables,cost,version} from '../../src/calibration/service.mjs';
import {percentile} from '../../src/metrics.mjs';
import {shapes,hash,sources,samples} from './design.mjs';

const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
// Solve the small regularized weighted normal equations with pivoting.
function regression(rows,key) {
  const n=variables(rows[0].s,key).length;
  const m=Array.from({length:n},(_,i)=>Array.from({length:n+1},(_,j)=>i===j?1e-8:0));
  for(const {s,us} of rows) {
    const a=[...variables(s,key),us].map(x=>x/us);
    for(let i=0;i<n;i++) for(let j=0;j<=n;j++)m[i][j]+=a[i]*a[j];
  }
  for(let i=0;i<n;i++){
    let k=i;
    for(let j=i+1;j<n;j++) if(Math.abs(m[j][i])>Math.abs(m[k][i])) k=j;
    [m[i],m[k]]=[m[k],m[i]];
    const pivot=m[i][i];
    if(Math.abs(pivot)<1e-12)throw Error('Singular timing fit');
    for(let j=i;j<=n;j++)m[i][j]/=pivot;
    for(let h=0;h<n;h++)if(h!==i){
      const factor=m[h][i];
      for(let j=i;j<=n;j++)m[h][j]-=factor*m[i][j];
    }
  }
  return m.map(a=>Number(a[n].toFixed(10)));
}
export function errors(rows,model) {
  const r=rows.map(({s,us})=>({diff:cost(model,s)-us,covered:cost(model,s,true)>=us,us}));
  const percent=r.map(v=>100*Math.abs(v.diff)/v.us);
  return {n:r.length,mape:mean(percent),mae:mean(r.map(v=>Math.abs(v.diff))),p95:percentile(percent,.95),
    bias:mean(r.map(v=>v.diff)),under:r.filter(v=>v.diff<0).length,covered:r.filter(v=>v.covered).length};
}
export function fit(folder) {
  const sh=shapes();
  const [train,validation,cal]=['fit','validation','calibration'].map(k=>samples(folder,k,sh[k]));
  const fits={},scores={};
  for(const key of models){
    const model={version,key,multiplier:1};
    if(key==='grid') model.table=Object.fromEntries(train.map(({s,us})=>
      [[s.prompt,s.past.length,s.prompt?s.prior:s.past[0]].join(','),us]));
    else model.beta=regression(train,key);
    const ratios=cal.map(({s,us})=>us/cost(model,s)).sort((a,b)=>a-b);
    model.multiplier=Math.max(1,ratios[Math.ceil(.95*(ratios.length+1))-1]);
    fits[key]=model;
    scores[key]=errors(validation,model);
  }
  const selected=models.slice(1).sort((a,b)=>scores[a].mape-scores[b].mape)[0];
  const inputs=Object.fromEntries(['fit','validation','calibration'].map(k=>[k,hash(readFileSync(folder+'/'+k+'.json'))]));
  return {version,sources:sources(),inputs,counts:[train.length,validation.length,cal.length],selected,scores,fits};
}
