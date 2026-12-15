// 03d stepper. Keep the frozen 03c runner as a second implementation.
// Share admission, prompt allocation, controller, and service primitives.
import {admit,launch} from './engine.mjs';
import {makeController,plan,protection} from './control.mjs';
import {service} from './world.mjs';

export function constrain(state,pred,remaining) {
  const desired=plan(state,pred);
  const protectedGaps=state.ready.filter(j=>j.output).map(j=>j.gap).sort((a,b)=>a-b);
  let ceiling=desired.budget;
  if(protectedGaps.length>remaining&&state.pending.length) {
    // Every job at or above the (K+1)-st deadline is protected, including
    // ties. Retain the page and decode costs of ALL jobs in the prediction.
    const limit=protectedGaps[remaining];
    const ready=state.ready.map(j=>j.output&&j.gap<limit?{...j,gap:limit}:j);
    ceiling=plan({...state,ready},{upper:8}).budget;
  }
  return {...desired,desired:desired.budget,budget:Math.min(desired.budget,ceiling)};
}

export function boundedRun(jobs,world,cap,{record=false,overhead=10,observe=null}={}) {
  if(!Number.isInteger(cap)||cap<0||cap>7||!Number.isInteger(overhead)||overhead<0||overhead>500||
      !jobs.length||jobs.length>128)throw Error('Invalid episode');
  for(let i=0;i<jobs.length;i++){
    const j=jobs[i];
    if(j.id!==i||!Number.isInteger(j.arrival)||j.arrival<(jobs[i-1]?.arrival??0)||j.arrival>10000000||
      !Number.isInteger(j.prompt)||j.prompt<1||j.prompt>1800||j.limit!==128||![0,1].includes(j.tier)||
      !Number.isInteger(j.length)||j.length<1||j.length>128)throw Error('Invalid job');
  }
  const controller=makeController({mode:'track'}),done=Array(jobs.length),events=[];
  const outputs=record?jobs.map(()=>[]):null;
  const stats={busy:0,count:0,activeChanges:0,changesQueued:0,exposure:0,measured:0,surprises:0,
    maxWaiters:0,prefill:0,decode:0,peak:0,restricted:0,spent:0};
  let now=jobs[0].arrival,next=0,seen=0,oldZ=null,live=[];
  while(next<jobs.length||live.length) {
    if(!live.length)now=Math.max(now,jobs[next].arrival);
    while(seen<jobs.length&&jobs[seen].arrival<=now)seen++;
    let reserved=live.reduce((v,j)=>v+j.hold,0);
    while(next<seen&&live.length<8){
      const job=admit(jobs[next],now);
      if(reserved+job.hold>160)break;
      reserved+=job.hold;live.push(job);next++;
    }
    const ready=live.filter(j=>j.input===j.prompt);
    const pending=live.filter(j=>j.input<j.prompt)
      .sort((a,b)=>(a.prompt-a.input)-(b.prompt-b.input)||a.id-b.id);
    const state=Object.freeze({now,ready:Object.freeze(ready),pending:Object.freeze(pending),overhead});
    const pred=controller.forecast(now);
    const remaining=Math.max(0,cap-stats.spent);
    const pick=constrain(state,pred,remaining);
    const {budget,desired,cause,limit}=pick;
    if(observe)observe(state,Object.freeze({...pred,...pick,remaining}));
    const {pages,input,parts,nominal}=launch(state,budget);
    if(pages>reserved||reserved>160)throw Error('Invalid page count');
    const {duration,z,delay,curve,observed}=service(world,now,nominal,input);
    const allowance=protection(pred,input),predicted=nominal+allowance;
    const end=now+duration;
    const survivors=[];
    let broken=0,late=0,pace=0,streams=0;
    for(const j of ready){
      const gap=j.output?end-j.last:0;
      const misses=Number(gap>j.gap);
      const behind=Number(j.output>0&&end>j.first+j.period*j.output+400);
      broken+=misses;pace+=behind;
      if(j.output)streams++;
      else if(end-j.arrival>j.firstTarget)late++;
      const v=Object.freeze({...j,first:j.first??end,last:end,output:j.output+1,worst:Math.max(j.worst,gap),
        lateGaps:j.lateGaps+misses,paceMiss:j.paceMiss+behind});
      if(record)outputs[j.id].push(end);
      if(v.output===jobs[j.id].length)done[j.id]=v;
      else survivors.push(v);
    }
    pending.forEach((j,i)=>survivors.push(Object.freeze({...j,input:j.input+parts[i]})));
    live=survivors.sort((a,b)=>a.id-b.id);
    controller.update({start:now,observed,input,curve,upper:pred.upper});
    stats.spent+=broken;
    const waiting=seen-next,over=duration>predicted;
    if(oldZ!==null&&oldZ!==z&&streams){
      stats.activeChanges++;
      if(waiting)stats.changesQueued++;
    }
    if(record)events.push({start:now,end,step:stats.count,input,budget,desired,pages,reserved,waiting,
      active:ready.length+pending.length,streams,decoding:ready.length,nominal,allowance,predicted,duration,
      z,delay,observed,curve,upper:pred.upper,reason:budget<desired?'Gap cap':pred.reason,
      limit,cause,over,broken,late,pace,remaining,spent:stats.spent,
      parts:pending.map((j,i)=>[j.id,parts[i]]),emits:ready.map(j=>j.id)});
    stats.restricted+=+(budget<desired);
    stats.busy+=duration;stats.peak=Math.max(stats.peak,pages);stats.count++;
    stats.maxWaiters=Math.max(stats.maxWaiters,waiting);
    stats.exposure+=input*z;stats.prefill+=input;stats.decode+=ready.length;
    stats.measured+=+(input>0);stats.surprises+=+over;
    oldZ=z;now=end;
  }
  if(done.includes(undefined))throw Error('Unfinished request');
  return {...stats,duration:now-jobs[0].arrival,events,outputs,done};
}
