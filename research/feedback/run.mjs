import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {random} from '../../src/workloads.mjs';
import {percentile} from '../../src/metrics.mjs';
import {streamTraffic} from '../../src/stream/traffic.mjs';
import {stream} from '../../src/stream/engine.mjs';
import {score} from '../../src/stream/metrics.mjs';
import {measuredPrice,reserveFromHistory} from '../../src/stream/feedback.mjs';
import {save,folder,hashes,read} from '../stream/common.mjs';
import assert from 'node:assert/strict';

const template=read('diagnostics').rules.strict;
assert.deepEqual(template,{order:'short',scope:'all',reserve:0,cap:256});
const modes=['zero','buffer','last','peak'];
const rows=['block,episode,window,seed,kind,sha256,actualPrice,controller,reserve,measured,good,stalled,slow'];
const unique=new Set(),out={};
for(const [k,block] of ['persistent','constant','shock'].entries()) {
  const totals=Object.fromEntries(modes.map(id=>[id,{good:0,slow:0,stalled:0,upStalls:0,n:0}]));
  const episodes=[];
  for(let i=k*96;i<(k+1)*96;i++) {
    const rng=random(5100000+i);
    const shock=k===2?1+Math.floor(rng()*7):-1;
    let price=k===2?9:9+Number(rng()<.5);
    const history=Object.fromEntries(modes.map(id=>[id,[]]));
    let delta=0;
    for(let w=0;w<8;w++) {
      const before=price;
      if (k===0&&w&&rng()<.2) price=19-price;
      if (k===2) price=w===shock?10:9;
      const seed=4100000+8*i+w,kind=(i+w)%4,jobs=streamTraffic(kind,seed,24);
      const hash=createHash('sha256').update(JSON.stringify(jobs.map(j=>[j.arrival,j.prompt,j.limit,j.length]))).digest('hex');
      assert.ok(!unique.has(hash));unique.add(hash);
      for(const id of modes) {
        const reserve=id==='zero'?0:id==='buffer'?125:reserveFromHistory(history[id],id==='last'?1:3);
        const r=stream(jobs,{...template,reserve},{},{actualPrice:price,record:true});
        const observed=measuredPrice(r.events,r.config.overhead);
        history[id].push(observed);
        const {good,stalled,slow,n}=score(r),s=totals[id];
        s.good+=good;s.stalled+=stalled;s.slow+=slow;s.n+=n;
        if(price>before) s.upStalls+=stalled;
        if(id==='last') delta+=good;
        if(id==='buffer') delta-=good;
        rows.push([block,i,w,seed,kind,hash,price,id,reserve,observed,good,stalled,slow].join(','));
      }
    }
    episodes.push(delta);
  }
  const draw=random(6100000);
  const boot=Array.from({length:4000},()=>{
    let d=0;
    for(let i=0;i<episodes.length;i++) d+=episodes[Math.floor(draw()*episodes.length)];
    return d*100/totals.buffer.n;
  });
  out[block]={totals,points:100*(totals.last.good-totals.buffer.good)/totals.buffer.n,
    interval:[percentile(boot,.025),percentile(boot,.975)]};
  console.log(block,out[block]);
}
assert.equal(rows.length,9217);
save('feedback',{out,windows:unique.size,runs:rows.length-1});
writeFileSync(folder+'windows.csv',rows.join('\n')+'\n');
save('feedback-manifest',hashes(['research/feedback/run.mjs','research/feedback/protocol.md','src/stream/feedback.mjs',
  folder+'feedback.json',folder+'windows.csv',folder+'manifest.json']));
