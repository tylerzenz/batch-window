import {service,model} from './engine.mjs';

// Retrospective only. Price each dispatch (and each elapsed wait) in units
// of irrevocably lost deadlines, assuming optimal service thereafter.
export function explain(a,run,m=model) {
  const cache=Array.from(a,()=>new Map());
  function remaining(head,clock) {
    if (head===a.length) return 0;
    const now=Math.max(a[head],clock);
    const known=cache[head].get(now);
    if (known!==undefined) return known;
    let best=a.length-head;
    for(let n=1;n<=m.cap && head+n<=a.length;n++) {
      const done=Math.max(now,a[head+n-1])+service(n,m);
      let missed=0;
      while(missed<n && done-a[head+missed]>m.deadline) missed++;
      if (missed<best) best=Math.min(best,missed+remaining(head+n,done));
      if (best===0) break;
    }
    cache[head].set(now,best);
    return best;
  }
  const floor=remaining(0,0);
  let bound=floor,incurred=0;
  const steps=run.events.map(({now,head,size,depth,reason},index)=>{
    const end=size ? now+service(size,m) : run.events[index+1].now;
    for(let j=0;j<size;j++) incurred+=+(end-a[head+j]>m.deadline);
    const after=incurred+remaining(head+size,end);
    const lost=after-bound;
    bound=after;
    return {now,head,size,depth,reason,end,lost,bound};
  });
  return {floor,steps};
}
