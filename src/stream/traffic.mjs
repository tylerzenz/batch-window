import {random} from '../workloads.mjs';

export const trafficNames=['Chat','Fan-out','Phases','Documents','Echoes','Correlated overload'];

// No family, seed, latent output length or future arrival is exposed to a scheduler.
export function streamTraffic(kind,seed,count=32) {
  if (!Number.isInteger(kind)||!trafficNames[kind]||!Number.isInteger(seed)||seed<0||seed>4294967295||
      !Number.isInteger(count)||count<1||count>256) throw Error('Invalid stream workload');
  const draw=random(seed), integer=(lo,hi)=>lo+Math.floor(draw()*(hi-lo+1));
  const exp=mean=>Math.round(-Math.log1p(-draw())*mean);
  let arrival=0,left=0;
  const scale=.8+draw()*.4;
  return Array.from({length:count},(_,id)=>{
    let gap=0;
    if (id) switch(kind) {
      case 0: gap=exp(12300); break;
      case 1:
        if (left===0) { left=integer(3,7); gap=id===1?0:integer(38000,64000); }
        else { left--; gap=integer(0,600); }
        break;
      case 2: gap=exp(Math.floor(id/8)%2 ? 3100 : 15800); break;
      case 3: gap=exp(10600); break;
      case 4: gap=id%8===0?60000:id%4===0?integer(1800,4400):integer(0,90); break;
      case 5: gap=integer(1200,5800); break;
    }
    arrival+=Math.round(gap*scale);
    let prompt=16+Math.floor(draw()**2*496);
    if (kind===3 && draw()<.46) prompt=integer(420,960);
    if (kind===4 && id%4===0) prompt=integer(650,1050);
    let length=4+Math.floor(draw()**2*125);
    if (kind===5) length=Math.min(128,Math.floor(prompt/6)+integer(4,48));
    return {id,arrival,prompt,limit:128,length};
  });
}

// All four incumbents have emitted a token when a fifth prompt arrives.
// A hand-built microscope for one launch, separate from the research suites.
export function cliffJobs() {
  return Array.from({length:5},(_,id)=>({
    id, arrival:id<4?0:1900, prompt:id<4?16:176, limit:128, length:id<4?9:5
  }));
}
