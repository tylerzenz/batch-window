import {random} from '../workloads.mjs';

export const binWidth=12000;
export const shapes=['Triangle','Random walk','Step change','Shock train'];
export const patterns=['Renewal','Grouped'];

// Inputs are integers in microseconds. Class is public, output length private.
export function arrivals(seed,kind=0,count=64) {
  if(!Number.isInteger(seed)||seed<0||seed>4294967295||![0,1].includes(kind)||
      !Number.isInteger(count)||count<1||count>128) throw Error('Invalid arrival settings');
  const u=random(seed);
  let t=0;
  const scale=.88+u()*.24;
  return Array.from({length:count},(_,id)=>{
    if(id) {
      const next=kind?(id%5?200+1100*u():49000+27500*u()):2900-9600*Math.log1p(-u());
      t+=Math.round(next*scale);
    }
    const tier=u()<.72?0:1;
    const prompt=tier?215+Math.floor(430*u()):24+Math.floor(360*u()**1.7);
    const length=12+Math.floor(u()**1.35*60);
    return {id,arrival:t,tier,prompt,length,limit:128};
  });
}

// A common clock for all contenders. No sampling is triggered by a policy
// action. Replaying a different schedule reuses the same external process.
export function field(seed,shape,options={}) {
  if(!Number.isInteger(seed)||seed<0||seed>4294967295||!shapes[shape]||!Number.isInteger(shape))
    throw Error('Invalid service settings');
  const u=random(seed+18000000),b=random(seed+39000000);
  const offset=Math.floor(16*u()),bins=[];
  let z=Math.floor(9*u()),burst=false;
  for(let i=0;i<2048;i++) {
    if(shape===0) z=8-Math.abs((i+offset)%16-8);
    if(shape===1) z=Math.max(0,Math.min(8,z+Math.floor(u()*3)-1));
    if(shape===2) z=(i+offset)%16<8?0:8;
    if(shape===3) z=(i+offset)%7===0?8:0;
    burst=b()<(burst?.58:.13);
    const delay=burst?32+(options.extraBurst??0):0;
    bins.push({z,delay});
  }
  const at=now=>{
    const cell=bins[Math.floor(now/binWidth)];
    if(!cell) throw Error('Service trace exhausted');
    return cell;
  };
  // Independent readout error field indexed by the launch start, sampled
  // every millisecond. Only the completed measurement leaves the environment.
  function error(now) {
    const u=random((seed+78000000)^Math.imul(0x9e3779b1,Math.floor(now/1000)));
    return Math.floor(u()*17)-8+(options.bias??0);
  }
  return {at,error,curved:true};
}

// Compatibility environment for the archived constant-price engine.
export function steady(price=9) {
  if(![9,10].includes(price))throw Error('Invalid service cost');
  const unit=Object.freeze({z:8*(price-9),delay:0});
  return {at:()=>unit,error:()=>0,curved:false};
}

export function service(world,start,nominal,input) {
  const {z,delay}=world.at(start);
  const curve=world.curved?Math.ceil(input*input/512):0;
  const residual=Math.ceil(z*input/8)+delay;
  const duration=nominal+curve+residual;
  if(!Number.isSafeInteger(duration)||duration<=0)throw Error('Invalid launch duration');
  return {duration,z,delay,curve,observed:residual+world.error(start)};
}
