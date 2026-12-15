import {stream} from './engine.mjs';
import {score} from './metrics.mjs';

// Only accept the small, known settings used by the offline UI. No policy
// code or HTML is loaded. Regenerate both schedules before updating the UI.
export function validateReplay(payload,registry) {
  const fail=()=>{throw Error('Use an unmodified Decision lab v2 export.');};
  const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if (payload?.version!==2||payload.model!=='synthetic'||payload.timeUnit!=='microseconds'||
      !['compare','fork'].includes(payload.mode)||!Array.isArray(payload.jobs)||!int(payload.jobs.length,1,40)||
      !Array.isArray(payload.rules)||payload.rules.length!==2) fail();
  const {slots,pages,maxChunk,firstTarget,gapTarget,overhead,fused}=payload.config??{};
  const price=payload.actualPrice;
  if (!int(slots,1,16)||!int(pages,80,320)||maxChunk!==256||!int(firstTarget,1000,500000)||
      firstTarget%1000||!int(gapTarget,800,5000)||!int(overhead,0,500)||fused!==false||!int(price,5,15)) fail();
  const config={slots,pages,maxChunk,firstTarget,gapTarget,overhead,fused};
  const jobs=payload.jobs.map((j,i)=>{
    const {id,arrival,prompt,length,limit}=j??{};
    if(id!==i||!int(arrival,i?payload.jobs[i-1].arrival:0,1e7)||!int(prompt,1,1100)||
       limit!==128||!int(length,1,limit)) fail();
    return {id,arrival,prompt,length,limit};
  });
  const [base,alt]=payload.rules.map(r=>Object.keys(registry).find(id=>same(registry[id],r)));
  if(!base||!alt) fail();
  const a=stream(jobs,registry[base],config,{actualPrice:price,record:true});
  let edit=null;
  if (payload.mode==='fork') {
    const {step,budget}=payload.edit??{};
    if(base!==alt||!int(step,0,a.count-1)) fail();
    const e=a.events[step];
    if(e.ready===e.active.length||!int(budget,e.ready?0:1,maxChunk)) fail();
    edit={step,budget};
  } else if(payload.edit!==null) fail();
  const b=stream(jobs,registry[alt],config,{actualPrice:price,record:true,edit});
  if (!same([score(a),score(b)],payload.stats)||!same([timeline(a),timeline(b)],payload.timelines))
    throw Error('Replay mismatch. Timings or scores differ from this version.');
  return {jobs,config,price,base,alt,mode:payload.mode,edit,at:edit?a.events[edit.step].start:null};
}

export function timeline(r) {
  return {outputs:r.outputs,steps:r.events.map(e=>[e.start,e.end,e.budget,e.parts,e.reserved,e.pages])};
}
