// Retrospective decomposition of the exact two 05b comparison arms.
// No selection, new controls or new workloads. Compare every replayed
// aggregate against the frozen episode row before pairing requests.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {read,hash,save,folder,sources} from './common.mjs';
import {memorySim} from '../../src/memory/engine.mjs';
import {memoryTraffic} from '../../src/memory/traffic.mjs';

const lock=read('freeze'),capacity=read('capacity');
assert.deepEqual(sources(),lock.sources);
const [header,...rows]=readFileSync(folder+'capacity.csv','utf8').trim().split('\n');
const archive=new Map(rows.map(row=>{
  const [seed,,mask,name,pages]=row.split(',');
  return [[seed,mask,name,pages].join('/'),row];
}));
const csv=['seed,regime,request_index,prompt,generated,baseline_first_us,shared_first_us,baseline_gap_us,shared_gap_us,evictions,recomputed,baseline_pass,shared_pass'];
const pair=[['reserve',128,'all'],['shared',64,100]];
function replay(jobs,seed,regime,[name,pages,mask]){
  const {rule,sharing}=lock.rules[name];
  const result=memorySim(jobs,rule,{pages,sharing});
  assert.equal(header,['seed','regime','keyPercent','rule','pages',...Object.keys(result.metrics)].join(','));
  assert.equal([seed,regime,mask,name,pages,...Object.values(result.metrics)].join(','),
    archive.get([seed,mask,name,pages].join('/')));
  return result.done;
}
const first=j=>j.first-j.arrival;
const pass=j=>first(j)<=36000&&j.worst<=2000;
function block(key){
  const v=capacity[key],stats=v.levels[2].curve[2].stats;
  const counts=()=>({n:0,both:0,gain:0,loss:0,neither:0,earlier:0,stalled:0,evicted:0,stalledWithoutEviction:0,
    lostWithGap:0,lostWithLateFirst:0});
  const all=counts(),short=counts(),long=counts(),examples={};
  for(const {id,seed,regime} of capacity.profiles.filter(x=>(x.regime<4)===(key==='primary'))){
    const jobs=memoryTraffic(seed,regime);
    assert.equal(hash(JSON.stringify(jobs)),id);
    const [a,b]=pair.map(spec=>replay(jobs,seed,regime,spec));
    for(const [index,left] of a.entries()){
      const right=b[index],ok=pass(left),newOK=pass(right),stalled=right.worst>2000;
      assert.equal(left.id,right.id);assert.equal(left.output,right.output);
      if(!ok&&newOK)examples.gain??={seed,regime,index};
      if(ok&&stalled&&right.output>=64)examples.loss??={seed,regime,index};
      csv.push([seed,regime,index,left.prompt,left.output,first(left),first(right),
        left.worst,right.worst,right.faults,right.rebuild,+ok,+newOK].join(','));
      for(const r of [all,right.output>=64?long:short]){
        r.n++;
        r[ok?newOK?'both':'loss':newOK?'gain':'neither']++;
        r.earlier+=first(right)<first(left);
        r.stalled+=stalled;
        r.evicted+=right.faults>0;
        r.stalledWithoutEviction+=stalled&&!right.faults;
        r.lostWithGap+=ok&&stalled;
        r.lostWithLateFirst+=ok&&first(right)>36000;
      }
    }
  }
  assert.equal(all.gain+all.both,stats.good);
  assert.equal(all.loss+all.both,v.baseline.good);
  assert.equal(all.stalled,stats.stalled);
  assert.equal(all.n,stats.n);
  return {all,short,long,examples};
}
const impact={primary:block('primary'),shift:block('shift')};
save('impact',impact);
writeFileSync(folder+'impact.csv',csv.join('\n')+'\n');
console.log(JSON.stringify(impact));
