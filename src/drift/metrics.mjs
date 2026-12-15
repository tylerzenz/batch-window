import {percentile} from '../metrics.mjs';

export function driftScore(r) {
  const {duration,busy,count,activeChanges,changesQueued,exposure,measured,surprises,maxWaiters,prefill,decode,peak}=r;
  const a={n:r.done.length,good:0,slow:0,stalled:0,gaps:0,both:0,behind:0,sumFirst:0,sumWait:0,
    long:0,longWait:0,longGood:0,chat:0,chatGood:0,chatStalled:0,docStalled:0,worst:0,
    duration,busy,count,activeChanges,changesQueued,exposure,measured,surprises,maxWaiters,prefill,decode,peak};
  const first=[],complete=[];
  for(const j of r.done){
    const ttft=j.first-j.arrival,wait=j.start-j.arrival;
    const slow=ttft>j.firstTarget,stall=j.worst>j.gap,ok=!slow&&!stall;
    a.good+=+ok;a.slow+=+slow;a.stalled+=+stall;a.gaps+=j.lateGaps;
    a.both+=+(stall&&slow);a.behind+=+(j.paceMiss>0);
    a.sumFirst+=ttft;a.sumWait+=wait;a.worst=Math.max(a.worst,j.worst);
    if(j.prompt>=384){a.long++;a.longWait+=wait;a.longGood+=+ok;}
    if(!j.tier){a.chat++;a.chatGood+=+ok;a.chatStalled+=+stall;}
    else a.docStalled+=+stall;
    first.push(ttft);complete.push(j.last-j.arrival);
  }
  a.p95First=percentile(first,.95);
  a.p95End=percentile(complete,.95);
  return a;
}

export function summarize(rows) {
  const total={};
  for(const key of Object.keys(rows[0]))total[key]=rows.reduce((v,r)=>v+r[key],0);
  const a=total;
  return {...total,episodes:rows.length,passRate:100*a.good/a.n,stallRate:100*a.stalled/a.n,
    meanFirst:a.sumFirst/a.n/1000,meanWait:a.sumWait/a.n/1000,
    meanLongWait:a.long?a.longWait/a.long/1000:null,p95First:a.p95First/rows.length/1000,
    p95End:a.p95End/rows.length/1000,throughput:1e6*a.decode/a.duration,
    maxWaiters:Math.max(...rows.map(r=>r.maxWaiters)),peak:Math.max(...rows.map(r=>r.peak)),
    worst:Math.max(...rows.map(r=>r.worst)),price:9+a.exposure/a.prefill/8};
}
