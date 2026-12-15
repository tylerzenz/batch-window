import {random} from './workloads.mjs';
import {percentile} from './metrics.mjs';

// Separate illustrative model, integer microseconds. No hardware calibration.
// One page holds 16 tokens. Reserve the declared upper bound, never the
// realized generation length. Each GPU owns its pages until completion.
export const tokenDefaults=Object.freeze({gpus:2,slots:8,pages:160,chunk:128});
export function tokenTraffic(seed,count=96,spacing=8) {
  const u=random(seed),jobs=[];
  let now=0;
  for(let id=0;id<count;id++) {
    if (id) now+=Math.round(-Math.log1p(-u())*spacing*1000);
    const prompt=16+Math.floor(u()**2*496);
    const limit=128;
    const length=4+Math.floor(u()**2*125);
    jobs.push({id,arrival:now,prompt,limit,length});
  }
  return jobs;
}

const pagesFor=tokens=>Math.ceil(tokens/16);
function reserve(job) {return pagesFor(job.prompt+job.limit);}

// Only public fields of jobs that have arrived are available at admission.
// An open cohort replenishes vacant slots at every token iteration.
function admit(queue,gpu,cfg,open,now) {
  if (!open && gpu.active.length) return;
  while (queue.length && gpu.active.length<cfg.slots) {
    const first=queue[0];
    if (gpu.reserved+reserve(first)>cfg.pages) break;
    gpu.reserved+=reserve(first);
    gpu.active.push({...queue.shift(),start:now,gpu:gpu.id,input:0,output:0,first:null});
  }
}

// Ready sequences decode one token each. Divide the prefill budget among
// the remaining sequences, in FIFO order, returning any unused share.
function iteration(gpu,cfg,now) {
  const active=gpu.active;
  let budget=cfg.chunk,need=active.filter(j=>j.input<j.prompt).length,decode=0,pages=0;
  for(const j of active) {
    if (j.input===j.prompt) {
      j.output++;
      decode++;
    } else {
      const part=Math.min(j.prompt-j.input,Math.ceil(budget/need--));
      j.input+=part;
      budget-=part;
    }
    pages+=pagesFor(j.input+j.output);
  }
  const prefill=cfg.chunk-budget;
  const duration=650+9*prefill+55*decode+2*pages;
  gpu.end=now+duration;
  gpu.busy+=duration;
  gpu.ticks.push({start:now,end:gpu.end,active:active.length,prefill,decode,
    reserved:gpu.reserved,pages});
}

export function tokenSim(jobs,cfg=tokenDefaults,open=true) {
  if (![cfg.gpus,cfg.slots,cfg.pages,cfg.chunk].every(x=>Number.isInteger(x)&&x>0)
    || cfg.gpus>64 || !jobs.length || !jobs.every((j,i)=>j.id===i &&
      [j.prompt,j.length,j.limit,j.arrival].every(Number.isSafeInteger) &&
      j.prompt>0 && j.length>0 && j.length<=j.limit && j.arrival>=0 &&
      (!i || j.arrival>=jobs[i-1].arrival) && reserve(j)<=cfg.pages))
    throw Error('Invalid jobs or insufficient space to admit a single request');
  const gpus=Array.from({length:cfg.gpus},(_,id)=>({id,end:0,busy:0,reserved:0,active:[],ticks:[]}));
  const done=[],queue=[];
  let now=jobs[0].arrival,next=0,peakQueue=0;
  while (done.length<jobs.length) {
    while(next<jobs.length && jobs[next].arrival<=now) {
      const {id,arrival,prompt,limit}=jobs[next++];
      queue.push({id,arrival,prompt,limit});
    }
    for(const gpu of gpus) {
      if (gpu.end>now) continue;
      gpu.active=gpu.active.filter(j=>{
        if (j.output && j.first===null) j.first=now;
        // Environment reveals end-of-sequence only after a decode completes.
        if (j.output<jobs[j.id].length) return true;
        gpu.reserved-=reserve(j);
        done.push({...j,end:now});
        return false;
      });
      admit(queue,gpu,cfg,open,now);
      if (gpu.active.length) iteration(gpu,cfg,now);
    }
    peakQueue=Math.max(peakQueue,queue.length);
    if (done.length===jobs.length) break;
    now=Math.min(jobs[next]?.arrival??Infinity,...gpus.map(g=>g.end>now?g.end:Infinity));
    if (!Number.isFinite(now)) throw Error('No runnable work');
  }
  const duration=now-jobs[0].arrival;
  const output=done.reduce((s,j)=>s+j.output,0);
  const ticks=gpus.flatMap(g=>g.ticks);
  const peak=field=>ticks.reduce((v,t)=>Math.max(v,t[field]),0);
  return {gpus,done,duration,output,peakQueue,peakPages:peak('pages'),peakReserved:peak('reserved'),
    tokensPerSec:1e6*output/duration,
    p95First:percentile(done.map(j=>j.first-j.arrival),.95)/1000,
    p95:percentile(done.map(j=>j.end-j.arrival),.95)/1000,
    utilization:gpus.reduce((s,g)=>s+g.busy,0)/duration/cfg.gpus};
}
