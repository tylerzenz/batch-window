import {firstReserve} from '../stream/probe.mjs';
import {binWidth} from './world.mjs';

export const names={
  legacy:'Fixed 108',probe:'First reading',tuned:'Tuned fixed',ceiling:'Full reserve',
  track:'Rate bound',rolling:'Rolling p90',fallback:'P90 + fallback',pace:'Cumulative'
};

export function makeController(rule) {
  const {mode,reserve=108}=rule;
  if(!Object.hasOwn(names,mode)||!Number.isInteger(reserve)||reserve<0||reserve>500)
    throw Error('Invalid controller');
  const history=[];
  let probe=null,recover=0,q=8;
  function forecast(now) {
    if(mode==='legacy'||mode==='tuned'||mode==='probe') {
      const fixed=mode==='probe'?probe??108:mode==='legacy'?108:reserve;
      return {fixed,upper:null,reason:mode==='probe'&&probe!=null?'First reading':'Fixed allowance'};
    }
    if(mode==='rolling'||mode==='fallback'){
      if(mode==='fallback'&&recover>now)return {upper:8,reason:'Recovery'};
      return {upper:q,reason:history.length?'Last 12 readings':'Cold start'};
    }
    if(mode==='track') {
      let upper=8;
      for(const row of history) {
        const drift=Math.ceil((now-row.start)/binWidth);
        upper=Math.min(upper,row.upper+drift);
      }
      return {upper,reason:upper===8?'Full envelope':'Bound from history'};
    }
    return {upper:8,reason:mode==='pace'?'Cumulative limit':'Full envelope'};
  }

  // Only finished readings enter this interface. It cannot consult the
  // environment clock, true coefficient or list of outstanding requests.
  function update({start,input,observed,curve,upper}) {
    if(!input)return;
    if(mode==='probe'&&probe===null)
      probe=firstReserve({input,residual:9*input+observed+curve},'interval');
    if(!['track','rolling','fallback'].includes(mode))return;
    const high=Math.max(0,Math.min(8,Math.floor(8*(observed+8)/input)));
    const estimate=Math.max(0,Math.min(8,Math.ceil(8*observed/input)));
    history.push({start,upper:high,estimate});
    if(history.length>12) history.shift();
    if(mode==='track')return;
    if(observed>Math.ceil(upper*input/8)+32+8)recover=start+4*binWidth;
    const ordered=history.map(a=>a.estimate).sort((a,b)=>a-b);
    q=ordered[Math.ceil(.9*ordered.length)-1];
  }
  return {forecast,update};
}

// Ceiling on delay in excess of the nominal linear step. Constant policies
// intentionally retain their old linear predictor for comparison.
export function protection(prediction,input) {
  if(prediction.fixed!=null)return prediction.fixed;
  return Math.ceil(input*input/512)+Math.ceil(input*prediction.upper/8)+32;
}

// Pending prompts are ordered once per decision. Each larger allocation
// weakly increases the prompt work and post-launch page count.
export function plan(state,prediction,pace=false) {
  const {pending,ready,overhead,now}=state;
  let limit=Infinity,cause='Free',pages=0;
  for(const j of ready) {
    pages+=Math.ceil((j.prompt+j.output+1)/16);
    if(!j.output)continue;
    if(j.gap<limit){limit=j.gap;cause='Gap';}
    const due=j.first+j.output*j.period+400-now;
    if(pace&&due<limit){limit=due;cause='Pace';}
  }
  const base=650+overhead+55*ready.length+2*pages;
  function cost(n) {
    let price=base;
    for(const j of pending) {
      const added=Math.min(n,j.prompt-j.input);
      price+=9*added+2*Math.ceil((j.input+added)/16);
      n-=added;
    }
    return price;
  }
  let low=0,high=pending.length?256:0;
  if(!Number.isFinite(limit))low=high;
  else while(low<high) {
    const n=Math.ceil((high+low)/2);
    if(cost(n)+protection(prediction,n)<=limit)low=n;
    else high=n-1;
  }
  return {budget:low,limit:Number.isFinite(limit)?limit:null,cause};
}
