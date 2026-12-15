import {get,save} from './common.mjs';
import {field,arrivals} from '../../src/drift/world.mjs';
import {runDrift} from '../../src/drift/engine.mjs';
import {driftScore} from '../../src/drift/metrics.mjs';

const {seed,shape,kind}=get('study').out.shift.contrast.breakdown;
const world=field(seed,shape);
let jobs=arrivals(seed,kind),runs=0;
function test(jobs){
  if(!jobs.length)return false;
  if(++runs>500)throw Error('Deletion limit');
  return driftScore(runDrift(jobs,world,{mode:'track'})).stalled>0;
}
// Start with a deterministic chunk reduction. Keep original time coordinates.
for(let n=32;n>=1;n/=2){
  outer:while(true){
    for(let i=0;i<jobs.length;i+=n){
      const subset=jobs.filter((_,k)=>k<i||k>=i+n).map((j,id)=>({...j,id}));
      if(test(subset)){jobs=subset;continue outer;}
    }
    break;
  }
}
const execute=mode=>runDrift(jobs,world,{mode},{record:true});
const track=execute('track'),ceiling=execute('ceiling');
const first=track.events.find(e=>e.broken);
if(!first||driftScore(ceiling).stalled)throw Error('Reduction failed');
save('case',{seed,shape,kind,jobs,runs:runs+2,first,track:driftScore(track),ceiling:driftScore(ceiling)});
console.log(jobs,first,runs+2);
