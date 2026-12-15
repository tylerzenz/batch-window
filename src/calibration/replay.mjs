import {cost,shape} from './service.mjs';
import {random} from '../workloads.mjs';
import {blocks} from '../stream/policy.mjs';
import {score} from '../stream/metrics.mjs';

export const config=Object.freeze({slots:8,pages:96,firstTarget:3000,gapTarget:95,overhead:3,maxChunk:32,fused:false});
export const names=Object.freeze({small:'Cap 4',mid:'Cap 16',large:'Cap 32',point:'Point guard',upper:'Upper guard'});
export const policies=Object.keys(names);
export const groups=['Short · steady','Short · bursts','Long · steady','Long · bursts'];

export function workloadCPU(seed) {
  const u=random(seed),burst=seed%2,long=(seed%4)>=2;
  let arrival=0;
  const jobs=[];
  for(let id=0;id<24;id++) {
    if(id) arrival+=Math.round(burst?(id%6?u()*60:1400+u()*1600):-Math.log1p(-u())*430);
    const prompt=long?48+Math.floor(145*u()**2):8+Math.floor(41*u());
    jobs.push({id,arrival,prompt,limit:32,length:4+Math.floor(21*u())});
  }
  return jobs;
}

function check(jobs,rule,extra) {
  if(!Array.isArray(jobs)||!jobs.length||jobs.length>256||!policies.includes(rule)&&
      !(Number.isInteger(rule)&&rule>=1&&rule<=32)||!Number.isInteger(extra)||extra<0||extra>1000)
    throw Error('Invalid CPU replay');
  for(const [i,j] of jobs.entries()) {
    if(j.id!==i||![j.arrival,j.prompt,j.limit,j.length].every(Number.isSafeInteger)||
        j.arrival<0||j.arrival>1e10||(i&&j.arrival<jobs[i-1].arrival)||j.prompt<1||j.prompt>192||
        j.limit!==32||j.length<1||j.length>j.limit) throw Error('Invalid CPU workload');
  }
}
export function plan(state,rule,model) {
  const {prior,remaining,past,streaming,overhead}=state;
  const cap=typeof rule==='number'?rule:({small:4,mid:16})[rule]??32;
  const top=Math.min(remaining,cap);
  if(!streaming||rule!=='point'&&rule!=='upper') return top;
  // Not necessarily monotone. The last row can complete a faster tile.
  for(let p=top;p>0;p--) {
    if(overhead+cost(model,shape(p,prior,past),rule==='upper')<=config.gapTarget) return p;
  }
  return 0;
}

// The policy runs before yielding. The driver can supply a native measurement,
// a recorded observation, or a prediction. No driver has to see future work.
export function* schedule(jobs,rule,model,extra=0) {
  check(jobs,rule,extra);
  const overhead=config.overhead+extra;
  let now=jobs[0].arrival,next=0,seen=0,reserved=0,peakQueue=0,missedGaps=0;
  let active=[];
  const outputs=jobs.map(()=>[]),done=Array(jobs.length),events=[];
  while(next<jobs.length||active.length) {
    if(!active.length) now=Math.max(now,jobs[next].arrival);
    while(seen<jobs.length&&jobs[seen].arrival<=now)seen++;
    while(next<seen&&active.length<config.slots){
      const {id,arrival,prompt,limit}=jobs[next],need=blocks(prompt+limit);
      if(need+reserved>config.pages)break;
      reserved+=need;
      active.push({id,arrival,prompt,limit,input:0,output:0,first:null,last:null,worst:0,start:now});
      next++;
    }
    peakQueue=Math.max(peakQueue,seen-next);
    const pending=active.find(j=>j.input<j.prompt), ready=active.filter(j=>j.input===j.prompt);
    const past=Object.freeze(ready.map(j=>j.input+j.output));
    const state=Object.freeze({prior:pending?.input??0,remaining:pending?pending.prompt-pending.input:0,
      past,streaming:ready.some(j=>j.output!==0),overhead});
    const p=plan(state,rule,model);
    const launch=shape(p,p?state.prior:0,past);
    const occupied=active.reduce((a,j)=>a+blocks(j.input+j.output+(pending===j?p:Number(j.input===j.prompt))),0);
    if(occupied>reserved||reserved>config.pages) throw Error('Reservation invariant failed');
    const time=yield Object.freeze({launch,occupied});
    if(!Number.isSafeInteger(time)||time<1||time>1e7) throw Error('Invalid observed duration');
    const end=now+time+overhead;
    if(pending) pending.input+=p;
    let broken=0;
    for(const j of ready){
      if(j.output) {
        const gap=end-j.last;
        j.worst=Math.max(j.worst,gap);
        if(gap>config.gapTarget)broken++;
      }
      j.first??=end;
      j.last=end;
      outputs[j.id].push(end);
      // Consume EOS only at the corresponding emission.
      if(++j.output===jobs[j.id].length){
        done[j.id]=j;
        reserved-=blocks(j.prompt+j.limit);
      }
    }
    events.push({start:now,end,launch,observed:time,waiting:seen-next,occupied,broken,
      reservedBefore:active.reduce((a,j)=>a+blocks(j.prompt+j.limit),0),
      ids:ready.map(j=>j.id),promptId:p?pending.id:null,streaming:state.streaming});
    missedGaps+=broken;
    active=active.filter(j=>!done[j.id]);
    now=end;
  }
  if(reserved||done.includes(undefined)) throw Error('Incomplete CPU replay');
  const run={config,events,outputs,done,count:events.length,duration:now-jobs[0].arrival,missedGaps,peakQueue};
  return {...run,metrics:score(run)};
}
export function replayCPU(jobs,rule,model,service,extra=0) {
  const sim=schedule(jobs,rule,model,extra);
  let step=sim.next(),i=0;
  while(!step.done) {
    const {launch,occupied}=step.value;
    step=sim.next(service(launch,i++,occupied));
  }
  return step.value;
}
