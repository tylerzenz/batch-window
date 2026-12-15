import {inputs,unique,combine,run,save,sources} from './common.mjs';
import {eager,reserve} from '../../src/memory/policy.mjs';
import assert from 'node:assert/strict';

const pilot=inputs('pilot'),validation=inputs('validation');
unique([...pilot,...validation]);
const fixed=[8,16,32,48,64,96].map(cushion=>({type:'fixed',cushion,victim:'newest'}));
const feedback=[.5,.75,.9].flatMap(quantile=>['newest','cost'].map(victim=>({type:'feedback',quantile,victim})));
const candidates=[reserve,eager,...fixed,...feedback],start=process.cpuUsage();
function score(group,check=false){
  return candidates.map(rule=>({rule,...combine(group.map(x=>run(x,{rule,sharing:false},{},{audit:check})))}));
}
function rank(a,b){
  const ok=v=>v.stalled/v.n<=.02;
  return Number(ok(b))-Number(ok(a))||(!ok(a)&&a.stalled-b.stalled)||
    b.good-a.good||a.stalled-b.stalled||a.firstSum-b.firstSum;
}
const pilotRows=score(pilot,true);
for(const x of pilot){
  run(x,{rule:eager,sharing:true},{pages:32},{audit:true});
  run(x,{rule:reserve,sharing:true},{pages:48},{audit:true});
}
const usage=process.cpuUsage(start);
console.log('Pilot runs',pilot.length*(candidates.length+2),'CPU ms',(usage.user+usage.system)/1000,'Peak KiB',process.resourceUsage().maxRSS);
if(process.argv[2]==='pilot'){
  console.table(pilotRows.map(({rule,good,stalled,evictions})=>({...rule,good,stalled,evictions})));
  process.exit(0);
}
const rows=score(validation);
const fixedRule=rows.slice(2,8).sort(rank)[0].rule;
const feedbackRule=rows.slice(8).sort(rank)[0].rule;
const rules={
  reserve:{rule:reserve,sharing:false},eager:{rule:eager,sharing:false},fixed:{rule:fixedRule,sharing:false},
  feedback:{rule:feedbackRule,sharing:false},prefix:{rule:reserve,sharing:true},shared:{rule:feedbackRule,sharing:true}
};
const count=(pilot.length+validation.length)*candidates.length+pilot.length*2;
assert(count<1500);
save('freeze',{sources:sources(),rules,count,pilot:pilotRows,validation:rows,
  inputs:[...pilot,...validation].map(({seed,id})=>({seed,id}))});
console.log('Frozen',rules);console.table(rows.map(({rule,good,stalled,meanFirst,evictions})=>({...rule,good,stalled,meanFirst,evictions})));
