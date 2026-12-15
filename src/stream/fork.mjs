import {stream} from './engine.mjs';
import {chooseChunk} from './policy.mjs';
import {outcome} from './metrics.mjs';

export function choicesAt(run) {
  return run.events.filter(e=>e.active.length>e.ready);
}

export function headroom(run,event,rule) {
  const pending=event.active.filter(j=>j.input<j.prompt);
  const ready=event.active.filter(j=>j.input===j.prompt);
  const state={pending,ready,config:run.config,now:event.start};
  return chooseChunk(state,{order:rule.order,cap:run.config.maxChunk,scope:'all',reserve:0}).budget;
}

// Strictly retrospective. The policy never receives this alternative, the
// suffix, the set of sampled budgets, or the score of an intervention.
export function intervention(jobs,rule,config,actualPrice,event,budget,record=true) {
  const r=stream(jobs,rule,config,{actualPrice,edit:{step:event.step,budget},record});
  return r;
}
export function passes(run) {
  return run.done.reduce((s,j)=>s+Number(outcome(j,run.config).ok),0);
}
export function branchScore(jobs,rule,config,actualPrice,event,budget) {
  const r=intervention(jobs,rule,config,actualPrice,event,budget,false);
  return {budget,good:passes(r),stalls:r.missedGaps,duration:r.duration};
}

export function parseWorkload(text) {
  const lines=text.trim().split(/\n/);
  if (lines.length>40) throw Error('Use at most 40 requests.');
  let previous=0;
  return lines.map((line,id)=>{
    if (!/^\s*\d+\s*,\s*\d+\s*,\s*\d+\s*$/.test(line)) throw Error('Line '+(id+1)+' needs arrival, prompt and output.');
    const [arrival,prompt,length]=line.split(',').map(Number);
    if (arrival<previous||arrival>1e7||prompt<1||prompt>1100||length<1||length>128)
      throw Error('Check the ranges and arrival order at line '+(id+1)+'.');
    previous=arrival;
    return {id,arrival,prompt,length,limit:128};
  });
}
