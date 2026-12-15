import {makeController,plan,protection} from './control.mjs';
import {service} from './world.mjs';

function check(jobs,overhead) {
  const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
  if(!integer(jobs.length,1,128)||!integer(overhead,0,500))throw Error('Invalid experiment size');
  jobs.forEach((j,i)=>{
    if(j.id!==i||!integer(j.arrival,i?jobs[i-1].arrival:0,10000000)||!integer(j.prompt,1,1800)||
       !integer(j.tier,0,1)||j.limit!==128||!integer(j.length,1,j.limit))throw Error('Invalid workload');
  });
}

export function admit({id,arrival,tier,prompt,limit},now) {
  return Object.freeze({id,arrival,tier,prompt,limit,start:now,input:0,output:0,
    first:null,last:null,worst:0,lateGaps:0,paceMiss:0,firstTarget:tier?48000:24000,
    gap:tier?2100:1800,period:tier?1850:1600,hold:Math.ceil((prompt+limit)/16)});
}

// The accountant materializes the chosen budget independently of prediction.
export function launch(state,budget) {
  const {pending,ready,overhead}=state;
  if(!Number.isInteger(budget)||budget<0||budget>256||(!ready.length&&!budget))
    throw Error('Launch cannot progress');
  let pages=0,input=0;
  const parts=pending.map(j=>{
    const take=Math.min(budget-input,j.prompt-j.input);
    pages+=Math.ceil((j.input+take)/16);
    input+=take;
    return take;
  });
  for(const j of ready)pages+=Math.ceil((j.input+j.output+1)/16);
  return {pages,input,parts,nominal:650+overhead+55*ready.length+9*input+2*pages};
}

export function runDrift(jobs,world,rule,options={}) {
  const {record=false,overhead=10,observe=null}=options;
  check(jobs,overhead);
  const controller=makeController(rule),events=[],done=Array(jobs.length);
  const outputs=record?jobs.map(()=>[]):null;
  let active=[],reserved=0,seen=0,next=0,now=jobs[0].arrival,count=0,busy=0;
  let activeChanges=0,changesQueued=0,lastZ=null,exposure=0,measured=0,surprises=0;
  let maxWaiters=0,prefill=0,decode=0,peak=0;
  while(active.length||next<jobs.length) {
    if(!active.length)now=Math.max(now,jobs[next].arrival);
    while(seen<jobs.length&&jobs[seen].arrival<=now)seen++;
    while(next<seen&&active.length<8) {
      const job=admit(jobs[next],now);
      if(reserved+job.hold>160)break;
      reserved+=job.hold;active.push(job);next++;
    }
    const waiting=seen-next;
    maxWaiters=Math.max(maxWaiters,waiting);
    const ready=[],pending=[];
    for(const j of active)(j.input===j.prompt?ready:pending).push(j);
    pending.sort((a,b)=>(a.prompt-a.input)-(b.prompt-b.input)||a.id-b.id);
    const state=Object.freeze({now,pending:Object.freeze(pending),ready:Object.freeze(ready),overhead});
    const pred=controller.forecast(now);
    const choice=plan(state,pred,rule.mode==='pace');
    if(observe)observe(state,Object.freeze({...pred,...choice}));
    const {pages,parts,input,nominal}=launch(state,choice.budget);
    if(pages>reserved||reserved>160)throw Error('Page overcommit');
    const allowance=protection(pred,input);
    const {duration,z,delay,curve,observed}=service(world,now,nominal,input);
    const end=now+duration;
    const keep=[];
    let broken=0,late=0,pace=0,streams=0;
    for(const j of active) {
      const idx=pending.indexOf(j);
      if(idx>=0) {
        keep.push(Object.freeze({...j,input:j.input+parts[idx]}));
        continue;
      }
      const gap=j.output?end-j.last:0;
      streams+=+(j.output>0);
      const missed=+(gap>j.gap);
      const behind=+(j.output>0&&end>j.first+j.output*j.period+400);
      broken+=missed;pace+=behind;late+=+(!j.output&&end-j.arrival>j.firstTarget);
      if(record)outputs[j.id].push(end);
      const advanced=Object.freeze({...j,first:j.first??end,last:end,output:j.output+1,
        worst:Math.max(j.worst,gap),lateGaps:j.lateGaps+missed,paceMiss:j.paceMiss+behind});
      // Only a completed output may reveal an end-of-sequence.
      if(advanced.output===jobs[j.id].length){done[j.id]=advanced;reserved-=j.hold;}
      else keep.push(advanced);
    }
    controller.update({start:now,input,observed,curve,upper:pred.upper});
    if(lastZ!==null&&lastZ!==z&&streams) {
      activeChanges++;
      if(waiting)changesQueued++;
    }
    exposure+=z*input;measured+=+(input>0);
    const over=duration>nominal+allowance;
    surprises+=+over;
    if(record)events.push({start:now,end,step:count,input,budget:choice.budget,pages,
      reserved:active.reduce((s,j)=>s+j.hold,0),waiting,active:active.length,streams,
      decoding:ready.length,nominal,allowance,predicted:nominal+allowance,duration,z,delay,
      observed,curve,upper:pred.upper,reason:pred.reason,limit:choice.limit,cause:choice.cause,
      over,broken,late,pace,parts:pending.map((j,i)=>[j.id,parts[i]]),
      emits:ready.map(j=>j.id)});
    lastZ=z;prefill+=input;decode+=ready.length;peak=Math.max(peak,pages);
    now=end;busy+=duration;count++;active=keep;
  }
  if(reserved||done.includes(undefined))throw Error('Incomplete episode');
  return {done,events,outputs,duration:now-jobs[0].arrival,busy,count,activeChanges,changesQueued,
    exposure,measured,surprises,maxWaiters,prefill,decode,peak};
}
