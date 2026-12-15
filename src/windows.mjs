import {parseTrace} from './trace.mjs';
import {tokenSim} from './tokens.mjs';

// Keep inter-arrival gaps across reset points in the continuous replay.
// The app accepts no private file as input to this bundled dataset.
export function windowsOf(first,following) {
  const [header,...a]=first.trim().split('\n');
  const [second,...b]=following.trim().split('\n');
  if(header!==second||a.length!==128||b.length!==1408)throw Error('Azure sample size changed');
  const all=a.concat(b);
  const windows=[],jobs=[];
  for(let k=0;k<12;k++){
    const group=all.slice(k*128,(k+1)*128);
    const offset=parseTrace([header,a[0],group[0]].join('\n')).span;
    const window=parseTrace([header,...group].join('\n'));
    for(const j of window.jobs){
      if(jobs.length&&offset+j.arrival<jobs.at(-1).arrival)throw Error('Out-of-order windows');
      jobs.push({...j,id:jobs.length,arrival:offset+j.arrival});
    }
    windows.push({...window,offset});
  }
  return {windows,jobs};
}
export function compareWindow(jobs,settings) {
  const rows=[false,true].map(open=>{
    const r=tokenSim(jobs,settings,open);
    return {output:r.output,duration:r.duration,speed:r.tokensPerSec,p95First:r.p95First,p95End:r.p95,
      peakQueue:r.peakQueue,tail:r.done.at(-1).id};
  });
  const [a,b]=rows;
  return {rows,speedChange:100*(b.speed/a.speed-1),firstChange:b.p95First-a.p95First,
    endChange:b.p95End-a.p95End,firstBetter:b.p95First<a.p95First,faster:b.duration<a.duration,
    slower:b.duration>a.duration};
}
