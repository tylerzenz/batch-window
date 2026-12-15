// Immutable v1 launch descriptors have no job IDs, traffic or outcomes.
// prompt = rows appended to a single sequence with 'prior' cached tokens.
// past = cached lengths for each one-row decode. Times are integer µs.
export const version='cpu-block-v1';
export const models=['additive','attention','tile','grid'];
export const gridP=[0,1,2,4,7,8,12,15,16,20,24,28,31,32];
export const gridD=[0,1,2,4,6,7,8];
export const gridH=[0,16,48,96,160,224];
const nat=(x,n)=>Number.isInteger(x)&&x>=0&&x<=n;
export function shape(prompt,prior,past) {
  if(!nat(prompt,32)||!nat(prior,224)||(!prompt&&prior!==0)||!Array.isArray(past)||
    !nat(past.length,8-(prompt>0))||!past.length&&!prompt||!past.every(x=>nat(x,224)))
    throw Error('Outside CPU profile domain');
  return Object.freeze({prompt,prior,past:Object.freeze([...past])});
}
export function kind(s) {
  return !s.prompt?'decode':s.past.length?'mixed':'prompt';
}
export function pairs(s) {
  return s.prompt*(2*s.prior+s.prompt+1)/2+s.past.reduce((a,x)=>a+x+1,0);
}
export function occupied(s) {
  return Math.ceil((s.prior+s.prompt)/16)+s.past.reduce((a,x)=>a+Math.ceil((x+1)/16),0);
}
export function variables(s,key) {
  const {prompt:p,past}=s, d=past.length, n=p+d;
  if(key==='additive') return [1,p,d,occupied(s)];
  if(key==='attention') return [1,p,d,pairs(s)/100];
  if(key==='tile') return [1,Math.floor(n/4),n%4,d+Number(p>0),pairs(s)/100];
  throw Error('Missing regression model');
}
// Interpolate across contexts first. Each axis uses only legal vertices.
// Empty prefill with width zero and a ninth stream are never vertices.
function between(grid,x,read) {
  const i=grid.findIndex(v=>v>=x);
  if(i<0||x<grid[0]) throw Error('Outside interpolation grid');
  if(grid[i]===x) return read(x);
  const a=grid[i-1],b=grid[i],u=(x-a)/(b-a);
  return read(a)*(1-u)+read(b)*u;
}
function interpolate(table,s) {
  const d=s.past.length,p=s.prompt;
  const h=(s.prior*p+s.past.reduce((a,x)=>a+x,0))/(p+d);
  return between(p?gridD.slice(0,-1):gridD.slice(1),d,width=>
    between(p?gridP.slice(1):[0],p,n=>
      between(gridH,h,k=>table[n+','+width+','+k])));
}
export function cost(model,s,upper=false) {
  if(model?.version!==version) throw Error('Unknown service profile');
  const v=model.key==='grid'?interpolate(model.table,s)
    :variables(s,model.key).reduce((a,x,i)=>a+x*model.beta[i],0);
  const point=Math.max(1,Math.round(v));
  const ms=upper?Math.ceil(point*model.multiplier):point;
  if(!Number.isSafeInteger(ms)||ms<1) throw Error('Invalid service estimate');
  return ms;
}
// Original 02 accounting includes all resident pages, even inactive prompts.
export function legacyTime(input,decodes,pages,overhead=10) {
  return overhead+650+9*input+55*decodes+2*pages;
}
export function fromSamples(ns,count) {
  if(!Array.isArray(ns)||ns.length!==count||!ns.every(n=>Number.isSafeInteger(n)&&n>0&&n<1e10))
    throw Error('Missing or invalid forward timing');
  return Math.max(1,Math.round(ns.slice().sort((a,b)=>a-b)[count>>1]/1000));
}
