import {tokenTraffic,tokenSim,tokenDefaults} from '../src/tokens.mjs';
import {writeFileSync} from 'node:fs';
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const results=[];
for (const spacing of [4,12,32]) for (const gpus of [1,2,4]) {
  const cfg={...tokenDefaults,gpus};
  const traces=Array.from({length:64},(_,i)=>tokenTraffic(700000+i,96,spacing));
  const runs=[false,true].map(open=>traces.map(t=>tokenSim(t,cfg,open)));
  const [closed,continuous]=runs.map(rs=>({
    speed:mean(rs.map(r=>r.tokensPerSec)),first:mean(rs.map(r=>r.p95First)),p95:mean(rs.map(r=>r.p95)),
    busy:mean(rs.map(r=>r.utilization))
  }));
  const slower=runs[1].filter((r,i)=>r.tokensPerSec<runs[0][i].tokensPerSec).length;
  results.push({spacing,gpus,closed,continuous,slower});
  console.log({spacing,gpus,closed,continuous,slower});
}
writeFileSync('results/tokens.json',JSON.stringify(results,null,2)+'\n');
