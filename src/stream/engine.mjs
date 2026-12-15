import {blocks,orders,orderPrefills,splitPrompt,streamDefaults,chooseChunk} from './policy.mjs';

const positive=(n,limit)=>Number.isSafeInteger(n)&&n>0&&n<=limit;
function check(jobs,c,price) {
  if (!positive(jobs.length,256)||!positive(c.slots,32)||!positive(c.pages,4096)||
      !positive(c.maxChunk,2048)||!positive(c.firstTarget,1e8)||!positive(c.gapTarget,1e8)||
      !positive(c.overhead+1,10001)||!positive(price,1000)||typeof c.fused!=='boolean') throw Error('Invalid stream settings');
  for (let i=0;i<jobs.length;i++) {
    const j=jobs[i];
    if (j.id!==i||!positive(j.prompt,4096)||!positive(j.limit,1024)||!positive(j.length,j.limit)||
      !positive(j.arrival+1,1e10)||j.arrival<jobs[i-1]?.arrival||blocks(j.prompt+j.limit)>c.pages)
      throw Error('Invalid stream request or reservation');
  }
}

// Copy a fixed allowlist, even for caller-supplied objects. Replace public
// records at boundaries so previous snapshots cannot change in hindsight.
function admit({id,arrival,prompt,limit},start) {
  return Object.freeze({id,arrival,prompt,limit,start,input:0,output:0,first:null,last:null,worst:0});
}
export function stream(jobs,rule,settings={},options={}) {
  const config={};
  for(const key of Object.keys(streamDefaults)) config[key]=settings[key]??streamDefaults[key];
  const c=Object.freeze(config);
  const {record=false,edit=null,actualPrice=9,observe=null}=options;
  check(jobs,c,actualPrice);
  if (!orders.includes(rule.order)||!positive(rule.cap,2048)||
     (rule.scope!==undefined&&!['all','eligible'].includes(rule.scope))||
     !positive((rule.reserve??0)+1,10001)) throw Error('Invalid policy');
  const done=Array(jobs.length), events=[], outputs=jobs.map(()=>[]);
  let active=[],now=jobs[0].arrival,next=0,seen=0,count=0,reserved=0,peakQueue=0;
  let peakPages=0,peakReserved=0,busy=0,prefilled=0,decoded=0,missedGaps=0,edited=false;
  while (next<jobs.length||active.length) {
    if (!active.length) now=Math.max(now,jobs[next].arrival);
    while (seen<jobs.length&&jobs[seen].arrival<=now) seen++;
    if (!rule.closed||active.length===0) {
      while (next<seen&&active.length<c.slots) {
        const j=jobs[next],pages=blocks(j.prompt+j.limit);
        if (pages+reserved>c.pages) break;
        reserved+=pages;
        active.push(admit(j,now));
        next++;
      }
    }
    peakQueue=Math.max(peakQueue,seen-next);
    const pending=[],ready=[];
    for (const j of active) (j.input===j.prompt?ready:pending).push(j);
    const state=Object.freeze({now,config:c,waiting:seen-next,reserved,
      pending:Object.freeze(pending),ready:Object.freeze(ready)});
    const choice=chooseChunk(state,rule);
    if (observe) observe(state,Object.freeze({...choice}));
    let budget=choice.budget;
    if (edit?.step===count) {budget=edit.budget;edited=true;}
    if (!Number.isInteger(budget)||budget<0||budget>c.maxChunk||(!ready.length&&!budget))
      throw Error('Illegal or stalled prompt allocation');
    const ordered=orderPrefills(pending,choice.order,now,c.firstTarget);
    const parts=splitPrompt(ordered,budget,choice.order);
    let pages=0,input=0;
    for(let i=0;i<ordered.length;i++) {
      input+=parts[i];
      pages+=blocks(ordered[i].input+parts[i]);
    }
    for (const j of ready) pages+=blocks(j.input+j.output+(c.fused?0:1));
    if (pages>reserved||reserved>c.pages) throw Error('Page accounting error');
    // Fused mode samples at the end of prefill. The sampled token is
    // charged to KV on the next iteration, when it becomes decode input.
    const duration=c.overhead+650+actualPrice*input+55*ready.length+2*pages;
    const end=now+duration;
    peakPages=Math.max(peakPages,pages); peakReserved=Math.max(peakReserved,reserved);
    busy+=duration;prefilled+=input;decoded+=ready.length;
    let broken=0;
    const keep=[];
    for (const j of active) {
      const idx=ordered.indexOf(j);
      const value=j.input+(idx===-1?0:parts[idx]);
      const emits=idx===-1||c.fused&&value===j.prompt;
      const gap=emits&&j.output?end-j.last:0;
      if (gap>c.gapTarget) {missedGaps++;broken++;}
      const updated=Object.freeze({id:j.id,arrival:j.arrival,prompt:j.prompt,limit:j.limit,start:j.start,
        input:value,output:j.output+Number(emits),first:emits?(j.first??end):null,
        last:emits?end:null,worst:Math.max(j.worst,gap)});
      if (emits) outputs[j.id].push(end);
      // This is the sole run-time query of realized length. No end-of-
      // sequence signal is revealed before the corresponding emission.
      if (emits&&updated.output===jobs[j.id].length) {
        done[j.id]=updated;
      } else keep.push(updated);
    }
    if (record) events.push({step:count,start:now,end,reserved,pages,waiting:seen-next,seen,
      active,ready:ready.length,input,budget,plan:choice.budget,broken,reason:choice.reason,
      parts:ordered.map((j,i)=>[j.id,parts[i]])});
    for (const j of active) if (done[j.id]) reserved-=blocks(j.prompt+j.limit);
    active=keep;
    count++;now=end;
  }
  if (edit&&!edited) throw Error('Edited step does not exist');
  if (reserved!==0) throw Error('Leaked reservation');
  return {events,outputs,done,config:c,count,busy,peakQueue,peakPages,peakReserved,
    duration:now-jobs[0].arrival,prefilled,decoded,missedGaps};
}
