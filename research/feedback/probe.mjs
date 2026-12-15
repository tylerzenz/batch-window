import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import {streamTraffic} from '../../src/stream/traffic.mjs';
import {stream} from '../../src/stream/engine.mjs';
import {score} from '../../src/stream/metrics.mjs';
import {firstReserve} from '../../src/stream/probe.mjs';
import {save,folder,hashes,read} from '../stream/common.mjs';

const strict=read('diagnostics').rules.strict;
const files=['research/feedback/probe-protocol.md','research/feedback/probe.mjs','src/stream/probe.mjs'];
const source=hashes(files);
const rows=['suite,seed,kind,sha256,price,input,controller,error,reserve,good,stalled'];
const used=new Set(),out={};

// Simulate only the initial boundary. No constant-cost term is paid twice.
// This calculation receives no generation lengths or later arrivals.
function initial(arrivals,price) {
  let remaining=160;
  const chosen=[];
  for(const {id,prompt,limit} of arrivals){
    const pages=Math.ceil((prompt+limit)/16);
    if(chosen.length===8||pages>remaining)break;
    remaining-=pages;
    chosen.push({id,prompt});
  }
  chosen.sort((a,b)=>a.prompt-b.prompt||a.id-b.id);
  let input=0,pages=0;
  const parts=chosen.map(j=>{
    const n=Math.min(j.prompt,256-input);
    input+=n;pages+=Math.ceil(n/16);
    return [j.id,n];
  });
  const base=660+2*pages;
  return {input,parts,base,elapsed:base+price*input};
}

for(const suite of ['primary','shift']) {
  const isMain=suite==='primary',totals={},groups=Array.from({length:isMain?4:2},()=>[]);
  for(let i=isMain?0:512;i<(isMain?512:768);i++) {
    const kind=isMain?i%4:4+i%2,seed=7100000+i;
    const jobs=streamTraffic(kind,seed,28);
    const digest=createHash('sha256').update(JSON.stringify(jobs.map(j=>[j.arrival,j.prompt,j.limit,j.length]))).digest('hex');
    assert.ok(!used.has(digest));used.add(digest);
    const visible=[];
    for(const {id,prompt,limit,arrival} of jobs) {
      if(arrival>0)break;
      visible.push({id,prompt,limit});
    }
    const draw=random(8100000+i);
    const noise={exact:0,bounded:Math.floor(draw()*129)-64,biased:Math.floor(draw()*129)-160};
    let gain=0;
    for(const price of [9,10]) {
      const launch=initial(visible,price);
      function evaluate(controller,reserve,error=0) {
        if(rows.length>12288)throw Error('Budget exceeded');
        const result=stream(jobs,{...strict,reserve},{},{record:true,actualPrice:price});
        const first=result.events[0];
        assert.equal(first.end,launch.elapsed);
        assert.equal(first.input,launch.input);
        assert.deepEqual(first.parts,launch.parts);
        const {n,good,stalled}=score(result);
        const m=totals[controller]??={n:0,good:0,stalled:0,release9:0,release10:0};
        m.n+=n;m.good+=good;m.stalled+=stalled;m['release'+price]+=Number(reserve===0);
        rows.push([suite,seed,kind,digest,price,launch.input,controller,error,reserve,good,stalled].join(','));
        return good;
      }
      evaluate('previous',125);
      gain-=evaluate('constant',108);
      for(const [condition,error] of Object.entries(noise)) {
        const observation=Object.freeze({input:launch.input,residual:launch.elapsed-launch.base+error});
        for(const method of ['interval','midpoint']) {
          const id=method+'_'+condition;
          const good=evaluate(id,firstReserve(observation,method),error);
          if(id==='interval_bounded')gain+=good;
        }
      }
    }
    groups[kind%groups.length].push(gain);
  }
  const draw=random(9100000),n=totals.constant.n;
  const boot=Array.from({length:4000},()=>{
    let gain=0;
    for(const group of groups)for(let j=0;j<group.length;j++)gain+=group[Math.floor(draw()*group.length)];
    return 100*gain/n;
  });
  out[suite]={totals,points:100*(totals.interval_bounded.good-totals.constant.good)/n,
    interval:[percentile(boot,.025),percentile(boot,.975)]};
  console.log(suite,out[suite].points,out[suite].interval);
  console.table(totals);
}
assert.equal(rows.length,12289);
assert.deepEqual(hashes(files),source);
save('probe',{out,runs:rows.length-1,unique:used.size});
writeFileSync(folder+'probe.csv',rows.join('\n')+'\n');
save('probe-manifest',{...source,...hashes([folder+'probe.json',folder+'probe.csv',folder+'feedback-manifest.json'])});
