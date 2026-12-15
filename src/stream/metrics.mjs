import {percentile} from '../metrics.mjs';

export function outcome(j,c) {
  const slow=j.first-j.arrival>c.firstTarget;
  const stall=j.worst>c.gapTarget;
  return {slow,stall,ok:!slow&&!stall};
}
export function score(run) {
  const {done,outputs,duration,missedGaps,count,peakQueue,config}=run;
  let good=0,slow=0,stalled=0,long=0,longGood=0,tokens=0,sumFirst=0,queue=0;
  const gaps=[],first=[],total=[];
  for (const j of done) {
    const result=outcome(j,config);
    if (result.ok) good++;
    if (result.stall) stalled++;
    if (result.slow) slow++;
    if (j.prompt>=384) { long++; longGood+=+result.ok; }
    tokens+=j.output; queue+=j.start-j.arrival;
    first.push(j.first-j.arrival); sumFirst+=j.first-j.arrival;
    total.push(j.last-j.arrival);
    const stamps=outputs[j.id];
    for(let k=1;k<stamps.length;k++) gaps.push(stamps[k]-stamps[k-1]);
  }
  return {n:done.length,good,slow,stalled,long,longGood,tokens,sumFirst,queue,duration,
    missedGaps,count,peakQueue,p95First:percentile(first,.95),p95End:percentile(total,.95),
    p95Gap:gaps.length?percentile(gaps,.95):null};
}

export function aggregate(rows) {
  const sum=k=>rows.reduce((n,row)=>n+row[k],0);
  const n=sum('n'),good=sum('good'),long=sum('long'),longGood=sum('longGood');
  const duration=sum('duration'),tokens=sum('tokens'),m=rows.length;
  const withGap=rows.filter(r=>r.p95Gap!==null).length;
  return {n,good,share:good/n,slow:sum('slow'),stalled:sum('stalled'),
    long,longGood,shortGood:good-longGood,tokens,missedGaps:sum('missedGaps'),duration,
    calls:sum('count'),queueUs:sum('queue')/n,meanPeakQueue:sum('peakQueue')/m,
    meanFirst:sum('sumFirst')/n/1000,p95First:sum('p95First')/m/1000,
    p95Gap:withGap?sum('p95Gap')/withGap/1000:null,p95End:sum('p95End')/m/1000,
    throughput:1e6*tokens/duration,goodput:1e6*good/duration};
}
