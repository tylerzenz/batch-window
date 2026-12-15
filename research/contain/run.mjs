import {writeFileSync,mkdirSync} from 'node:fs';
import {hashes,splits,get} from '../drift/common.mjs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import {arrivals,field} from '../../src/drift/world.mjs';
import {driftScore,summarize} from '../../src/drift/metrics.mjs';
import {runDrift} from '../../src/drift/engine.mjs';
import {boundedRun} from '../../src/drift/limited.mjs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const folder='results/contain/';
mkdirSync(folder,{recursive:true});
const history=get('freeze');
assert.deepEqual(history.hashes,hashes(Object.keys(history.hashes)));
const sources=['research/contain/protocol.md','src/drift/limited.mjs','research/contain/run.mjs','results/drift/manifest.json'];
const freeze=hashes(sources);
writeFileSync(folder+'freeze.json',JSON.stringify(freeze,null,2)+'\n');
const base=process.cpuUsage();
let count=0;
const seen=new Set(Object.values(splits('shift')).flat().map(r=>r.digest)),out={},csv=[];
function check(){
  const t=process.cpuUsage(base);
  if(count>4736||t.user+t.system>600000000)throw Error('Budget exceeded');
}
function contrast(a,b){
  const n=a.length,delta=a.map((x,i)=>x.good-b[i].good);
  const draw=random(11500000);
  const boot=Array.from({length:4000},()=>{
    let v=0;
    for(let group=0;group<4;group++)for(let i=0;i<n/4;i++)
      v+=delta[4*Math.floor(draw()*n/4)+group];
    return 100*v/(64*n);
  });
  return {gain:100*delta.reduce((s,x)=>s+x,0)/(64*n),interval:[percentile(boot,.025),percentile(boot,.975)],
    win:delta.filter(x=>x>0).length,tie:delta.filter(x=>!x).length,loss:delta.filter(x=>x<0).length};
}
for(const [k,block] of ['abrupt','gradual','bias','outside'].entries()){
  const table={},n=k<2?256:128;
  const keys=['ceiling','track','cap1','cap2','cap4','cap7'];
  let example={delta:-Infinity};
  for(let i=0;i<n;i++){
    const seed=11100000+100000*k+i,kind=i%2,shape=Math.floor(i/2)%2+(k===1?0:2);
    const jobs=arrivals(seed,kind);
    const digest=createHash('sha256').update(JSON.stringify(jobs.map(j=>[j.arrival,j.tier,j.prompt,j.limit,j.length]))).digest('hex');
    assert.ok(!seen.has(digest));seen.add(digest);
    const world=field(seed,shape,k===2?{bias:-40}:k===3?{extraBurst:80}:{});
    const choices=k<2&&i<64?[...keys,'plus5']:keys;
    for(const id of choices){
      count++;check();
      const cap=id==='plus5'?1:id.startsWith('cap')?+id.slice(3):null;
      const r=cap===null?runDrift(jobs,world,{mode:id}):boundedRun(jobs,world,cap,{overhead:id==='plus5'?15:10});
      const s=driftScore(r);
      s.clamped=r.restricted??0;
      s.breach=Number(cap!==null&&s.gaps>cap);
      if(k!==3)assert.equal(s.breach,0,'Violation inside the assumed envelope');
      if(!csv.length)csv.push(['block','rule','seed','kind','shape','sha256',...Object.keys(s)].join(','));
      csv.push([block,id,seed,kind,shape,digest,...Object.values(s)].join(','));
      (table[id]??=[]).push(s);
    }
    const delta=table.cap1[i].good-table.track[i].good;
    if(delta>example.delta)example={seed,shape,kind,delta,raw:table.track[i].good,protected:table.cap1[i].good};
  }
  const scores=Object.fromEntries(Object.entries(table).map(([id,a])=>[id,{...summarize(a),
    maxGaps:Math.max(...a.map(r=>r.gaps)),breaches:a.reduce((v,r)=>v+r.breach,0),
    clamped:a.reduce((v,r)=>v+r.clamped,0)}]));
  const primary=contrast(table.cap1,table.track),full=contrast(table.cap1,table.ceiling);
  const cost=k<2?contrast(table.plus5,table.ceiling.slice(0,64)):null;
  out[block]={scores,example,primary,full,cost};
  console.log(block,primary.gain,primary.interval,full.gain,'breaches',scores.cap1.breaches);
}
check();
assert.equal(count,4736);
assert.deepEqual(hashes(sources),freeze);
writeFileSync(folder+'study.json',JSON.stringify({out,runs:count,unique:seen.size-652},null,2)+'\n');
writeFileSync(folder+'episodes.csv',csv.join('\n')+'\n');
const manifest=hashes([folder+'freeze.json',folder+'study.json',folder+'episodes.csv']);
writeFileSync(folder+'manifest.json',JSON.stringify(manifest,null,2)+'\n');
