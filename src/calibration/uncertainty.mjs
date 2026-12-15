import {cost,kind} from './service.mjs';
import {percentile} from '../metrics.mjs';
import {random} from '../workloads.mjs';
import {workloadCPU,replayCPU} from './replay.mjs';

export const contestants=['small','point','upper','margin'];
export const draws=48;
const cuts=[15,31,47,63,74,84,89,92,127,Infinity];
function band(s,us){return kind(s)+'-'+cuts.findIndex(c=>us<=c);}
export function learnNoise(fit,details) {
  const buckets={prompt:[],mixed:[],decode:[]},errors=[];
  for(const [seed,{point}] of Object.entries(details)){
    const measured=replayCPU(workloadCPU(+seed),'point',fit,(_,i)=>point[i]);
    for(const {launch:s,observed,streaming} of measured.events){
      const us=cost(fit,s),factor=observed/us;
      buckets[kind(s)].push(factor);
      (buckets[band(s,us)]??=[]).push(factor);
      if(streaming&&s.prompt&&us>=75)errors.push(observed-us);
    }
  }
  const margin=Math.min(46,Math.max(0,Math.ceil(percentile(errors,.95))));
  return {buckets,margin,n:errors.length};
}
export function challenger(rule,fit,margin) {
  if(rule!=='margin')return [rule,fit];
  return ['upper',{...fit,multiplier:92/(92-margin)}];
}
export function forecast(jobs,rule,fit,noise,seed) {
  const [name,model]=challenger(rule,fit,noise.margin);
  const simulate=u=>replayCPU(jobs,name,model,s=>{
    const us=cost(fit,s);
    if(!u)return us;
    const subset=noise.buckets[band(s,us)];
    const pool=subset?.length>=32?subset:noise.buckets[kind(s)];
    return Math.max(1,Math.round(us*pool[Math.floor(u()*pool.length)]));
  }).metrics;
  const point=simulate(null);
  const ensemble=Array.from({length:draws},(_,i)=>simulate(random(seed*draws+i)));
  const stalls=ensemble.map(m=>m.stalled);
  const mean=k=>ensemble.reduce((s,m)=>s+m[k],0)/draws;
  return {deterministic:point.stalled,good:point.good,stalls,expected:mean('stalled'),expectedGood:mean('good'),
    interval:[percentile(stalls,.05),percentile(stalls,.95)]};
}
