import {PagePool} from './pool.mjs';
import {validateRule,target,commitment,victimOrder} from './policy.mjs';
import {percentile} from '../metrics.mjs';

export const memoryDefaults=Object.freeze({pages:64,size:16,slots:8,chunk:64,first:36000,gap:2000,
  sharing:false,retain:true,recovery:1,dispatch:10});
const integer=(n,low,high)=>Number.isSafeInteger(n)&&n>=low&&n<=high;
function validate(jobs,c,rule){
  validateRule(rule);
  if(!Array.isArray(jobs)||!integer(jobs.length,1,128)||![8,16,32].includes(c.size)||
      !integer(c.pages,1,1024)||!integer(c.slots,1,16)||!integer(c.chunk,1,256)||
      !integer(c.first,1,1e7)||!integer(c.gap,1,1e7)||!integer(c.dispatch,0,1e5)||
      !integer(c.recovery,1,20)||typeof c.sharing!=='boolean'||typeof c.retain!=='boolean')
    throw Error('Invalid memory configuration');
  const impossible=[];
  for(let i=0;i<jobs.length;i++){
    const j=jobs[i];
    if(j.id!==i||!integer(j.arrival,0,1e10)||j.arrival<jobs[i-1]?.arrival||
       !integer(j.prompt,1,2048)||!integer(j.limit,1,128)||!integer(j.length,1,j.limit)||
       !integer(j.prefix,0,j.prompt-1)||(j.group===null?j.prefix!==0:!integer(j.group,0,1e6)))
      throw Error('Invalid memory request');
    const needed=Math.ceil((j.prompt+j.limit)/c.size);
    if(needed>c.pages)impossible.push({id:j.id,needed,available:c.pages});
  }
  return impossible;
}
function arrival({id,arrival,prompt,limit,group,prefix}){
  return {id,arrival,prompt,limit,group,prefix,start:null,output:0,ctx:0,first:null,last:null,worst:0,
    faults:0,high:0,rebuild:0,reuse:0,table:[]};
}
const remaining=j=>j.prompt+j.output-j.ctx;
const total=(a,f)=>a.reduce((n,x)=>n+f(x),0);

export function memorySim(jobs,rule,settings={},options={}){
  const c=Object.freeze({...memoryDefaults,...settings});
  const impossible=validate(jobs,c,rule);
  if(impossible.length)return {status:'infeasible',impossible};
  const {record=false,audit=false,edit=null}=options;
  const pool=new PagePool(c),active=[],queue=[],done=[],events=[],history=[32,32,32,32];
  const outputs=record?jobs.map(()=>[]):null;
  let now=jobs[0].arrival,next=0,busy=0,completed=0,paused=false,step=0,penalty=0,edited=false;
  let inputs=0,decoded=0,recomputed=0,discarded=0,evictions=0,broken=0,peak=0,blocks=0,failures=0;
  let liveTime=0,slackTime=0,sharedTime=0,heldTime=0,coldTime=0,blockedSteps=0;
  const pages=n=>Math.ceil(n/c.size);
  const check=()=>{
    if(audit)pool.check(active);
    if(pool.pinned+pool.free.length+pool.cold.size!==c.pages||pool.pinned>pool.logical||
       pool.tokens>pool.pinned*c.size||pool.tokens<0)throw Error('Page conservation failed');
  };
  const forecast=j=>commitment(j,allowance,rule,c.size);
  let allowance=0;
  while(completed<jobs.length){
    if(!active.length&&!queue.length)now=Math.max(now,jobs[next].arrival);
    while(next<jobs.length&&jobs[next].arrival<=now)queue.push(arrival(jobs[next++]));
    if(++step>jobs.length*(2048+128)*2)throw Error('Memory scheduler stalled');
    const oldAlloc=pool.allocated,oldHits=pool.hits,oldReplaced=pool.replaced;
    const faults=record?[]:null;
    let admitted=null,denied=0,reason='',wasPaused=paused;
    allowance=target(rule,history,penalty);
    let claimed=total(active,forecast)-pool.logical+pool.pinned;
    if(queue.length){
      if(paused)reason='drain';
      else if(active.length>=c.slots)reason='slots';
      else if(active.some(remaining))reason='prompt';
      else{
        const j=queue[0],hits=pool.lookup(j);
        const required=claimed+forecast(j)-total(hits,p=>Number(p.refs.length>0));
        if(required<=c.pages){
          admitted=j.id;
          j.start??=now;
          pool.attach(j,hits);
          j.reuse+=j.ctx;
          j.high=Math.max(j.ctx,j.high);
          active.push(queue.shift());
          if(j.faults)active.sort((a,b)=>a.id-b.id);
          claimed=required;
          check();
        }else{
          denied=required-c.pages;reason='commitment';blockedSteps++;
        }
      }
    }
    if(!active.length)throw Error('Admission made no progress');
    let lost=0,required=0;
    // Plan the entire launch first. Release unpinned cache pages on demand.
    while(true){
      required=pool.pinned;
      for(const j of active){
        const work=Math.min(c.chunk,remaining(j))||1;
        required+=pages(j.ctx+work)-j.table.length;
      }
      if(required<=c.pages)break;
      const candidates=victimOrder(active,rule);
      if(!candidates.length)throw Error('Protected head could not advance');
      let victim=candidates[0].id;
      if(edit&&edit.fault===evictions){
        if(!candidates.some(v=>v.id===edit.id))throw Error('Ineligible victim');
        victim=edit.id;edited=true;
      }
      const [j]=active.splice(active.findIndex(a=>a.id===victim),1);
      if(record)faults.push({index:evictions,id:j.id,context:j.ctx,short:required-c.pages,
        anchor:active[0].id,candidates});
      discarded+=j.ctx;
      j.faults++;lost++;evictions++;
      pool.release(j);
      queue.push(j);queue.sort((a,b)=>a.id-b.id);
      paused=true;check();
    }
    if(lost){
      failures++;penalty=8;
      claimed=total(active,forecast)-pool.logical+pool.pinned;
    }
    const pending=active.find(remaining);
    const part=pending?Math.min(c.chunk,remaining(pending)):0;
    const extra=part?Math.min(part,Math.max(0,pending.high-pending.ctx)):0;
    inputs+=part;recomputed+=extra;
    for(const j of active){
      const n=j===pending?part:1;
      pool.append(j,n);
      j.high=Math.max(j.high,j.ctx);
      if(j===pending)j.rebuild+=extra;
    }
    if(pool.pinned!==required)throw Error('Prediction differs from allocation');
    check();
    const decode=active.length-Number(!!pending),alloc=pool.allocated-oldAlloc,hits=pool.hits-oldHits;
    const replaced=pool.replaced-oldReplaced;
    const duration=650+c.dispatch+9*(part+(c.recovery-1)*extra)+55*decode+2*pool.logical+
      4*alloc+hits+3*replaced+40*lost;
    const end=now+duration;
    busy+=duration;decoded+=decode;blocks+=alloc;
    peak=Math.max(peak,pool.pinned);
    const slack=pool.pinned*c.size-pool.tokens;
    const held=Math.max(0,Math.min(c.pages,claimed)-pool.pinned);
    liveTime+=duration*pool.pinned;slackTime+=duration*slack;
    heldTime+=duration*held;coldTime+=duration*pool.cold.size;
    sharedTime+=duration*(pool.logical-pool.pinned);
    const event=record?{step:step-1,start:now,end,admitted,denied,reason,wasPaused,allowance,faults,
      part,decode,extra,alloc,hits,replaced,slack,held,claimed,pinned:pool.pinned,cold:pool.cold.size,
      shared:pool.logical-pool.pinned,queue:queue.map(j=>j.id),pages:pool.snapshot(),finished:[],late:[],
      active:active.map(j=>({id:j.id,table:j.table.map(p=>p.id),tokens:j.ctx,emits:j!==pending,
        output:j.output+Number(j!==pending),prompt:j.prompt,first:j.first}))}:null;
    // Only the environment can see the realized output length, at emission.
    for(let i=active.length-1;i>=0;i--){
      const j=active[i];
      if(j===pending)continue;
      if(j.output){
        const gap=end-j.last;
        j.worst=Math.max(j.worst,gap);
        if(gap>c.gap){broken++;if(record)event.late.push(j.id);}
      }
      j.output++;j.last=end;j.first??=end;
      if(record)outputs[j.id].push(end);
      if(j.output===jobs[j.id].length){
        history.push(j.output);if(history.length>16)history.shift();
        completed++;paused=false;penalty=Math.max(0,penalty-1);
        if(record)event.finished.push(j.id);
        active.splice(i,1);pool.release(j);
        done[j.id]=j;
        check();
      }
    }
    if(record)events.push(event);
    now=end;
  }
  if(edit&&!edited)throw Error('No matching eviction');
  const prompt=total(jobs,j=>j.prompt);
  if(pool.pinned||pool.logical||pool.tokens||active.length||queue.length||
    inputs+pool.hits*c.size-discarded!==prompt||decoded!==total(jobs,j=>j.length))
    throw Error('Unbalanced terminal state');
  const first=done.map(j=>j.first-j.arrival),end=done.map(j=>j.last-j.arrival);
  const metrics={n:done.length,good:total(done,j=>Number(j.first-j.arrival<=c.first&&j.worst<=c.gap)),
    slow:first.filter(t=>t>c.first).length,stalled:done.filter(j=>j.worst>c.gap).length,
    firstSum:total(first,t=>t),p95First:percentile(first,.95),p95End:percentile(end,.95),
    maxWait:Math.max(...done.map(j=>j.start-j.arrival)),maxGap:Math.max(...done.map(j=>j.worst)),
    duration:now-jobs[0].arrival,busy,steps:step,peak,blocks,blockedSteps,broken,inputs,decoded,
    evictions,failures,recomputed,discarded,hits:pool.hits,hot:pool.hotHits,replaced:pool.replaced,
    liveTime,slackTime,sharedTime,heldTime,coldTime};
  return {status:'ok',metrics,done,events,outputs,final:record?pool.snapshot():null};
}
