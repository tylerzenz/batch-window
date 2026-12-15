import {svg,text,line,rect,palette,bounded} from './shared.mjs';
import {kind} from '../src/calibration/service.mjs';

const [purple,lime]=palette,red='#ff907f',grid='#303540',white='#e9ecf2';
const circle=(x,y,r,c,extra='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${extra}/>`;
const path=(points,c)=>`<polyline points="${points.join(' ')}" fill="none" stroke="${c}" stroke-linejoin="round" stroke-width="1.5"/>`;

export function timelineCPU(el,points,current,target,zoom,choose) {
  const w=el.clientWidth,h=el.clientHeight;
  if(w<=0||h<=0)return;
  const left=39,right=w-9,top=23,bottom=h-36;
  const n=zoom?Math.min(w<455?11:23,points.length):points.length;
  const start=zoom?bounded(current-Math.floor(n/2),points.length-n):0;
  const visible=points.slice(start,start+n);
  const max=Math.ceil(Math.max(target+8,...visible.map(v=>Math.max(v.real,v.pred)))/40)*40;
  const step=(right-left)/n;
  const x=i=>left+step*(.5+i),y=v=>bottom-(bottom-top)*v/max;
  const pos=current-start,px=x(pos);
  let g=rect(left,top,right-left,y(target)-top,'#ff907f08');
  g+=rect(px-Math.max(2,step/2),top,Math.max(step,4),bottom-top,'#ffffff0b');
  for(let i=0;i<=4;i++){
    const t=max*i/4;
    g+=line(left,y(t),right,y(t),grid);
    if(Math.abs(y(t)-y(target))>14)g+=text(left-7,y(t)+4,t,'end');
  }
  g+=text(left-7,12,'µs','end')+text(left-7,y(target)+4,target,'end','fill="'+red+'"');
  g+=line(left,y(target),right,y(target),red,'stroke-dasharray="4 4"');
  for(const [i,v] of visible.entries()){
    const bw=Math.max(.45,Math.min(step*.56,22));
    const col=v.late?red:lime;
    g+=rect(x(i)-bw/2,y(v.real),bw,bottom-y(v.real),col,`opacity="${v.late||pos===i?.93:.34}" rx="${Math.min(2,bw/4)}"`);
    if(!zoom&&v.late)g+=circle(x(i),bottom+7,1.6,red);
  }
  g+=path(visible.map((v,i)=>[x(i),y(v.pred)].join(',')),purple);
  if(zoom)visible.forEach((v,i)=>g+=circle(x(i),y(v.pred),2.4,purple));
  const selected=visible[pos];
  g+=line(px,top,px,bottom,white,'opacity=".52" stroke-dasharray="2 3"');
  g+=circle(px,y(selected.real),4,selected.late?red:lime,'stroke="#14171e" stroke-width="1.5"');
  g+=circle(px,y(selected.pred),3.1,purple,'stroke="#14171e" stroke-width="1"');
  const every=Math.ceil(n/(w<420?5:10));
  for(let i=0;i<n;i+=every)g+=text(x(i),h-9,start+i+1,'middle');
  const labelX=bounded(px-25,w-50);
  g+=rect(labelX,1,50,18,'#343944','rx="5"')+text(labelX+25,14,'#'+(current+1),'middle','fill="'+white+'"');
  el.innerHTML=svg(w,h,g);
  el.onclick=e=>choose(start+bounded(Math.floor((e.clientX-el.getBoundingClientRect().left-left)/step),n-1));
}

export function parity(el,points,selected,choose) {
  const w=el.clientWidth,h=el.clientHeight;
  if(w<110)return;
  const left=42,bottom=h-35,right=w-14;
  const top=19,limit=Math.ceil(Math.max(...points.flatMap(r=>[r.us,r.pred]))/100)*100;
  const x=v=>left+(right-left)*v/limit,y=v=>bottom-(bottom-top)*v/limit;
  let g=text(0,11,'CPU · µs')+text((left+right)/2,h-1,'Forecast · µs','middle');
  for(let i=0;i<=4;i++){
    const t=limit*i/4;
    g+=line(left,y(t),right,y(t),grid)+text(left-8,y(t)+3,t,'end')
      +line(x(t),top,x(t),bottom,grid)+text(x(t),bottom+16,t,'middle');
  }
  g+=line(left,bottom,right,top,'#c6ccda','stroke-dasharray="4 4"');
  points.forEach(r=>g+=circle(x(r.pred),y(r.us),3.3,({mixed:purple,prompt:lime,decode:'#74caff'})[kind(r.s)],'opacity=".72"'));
  const r=points[selected];
  g+=circle(x(r.pred),y(r.us),7,'none','stroke="white" stroke-width="1.7"');
  el.innerHTML=svg(w,h,g);
  el.onclick=e=>{
    const box=el.getBoundingClientRect();
    let distance=Infinity,k=0;
    points.forEach((r,i)=>{
      const d=Math.hypot(x(r.pred)-e.clientX+box.left,y(r.us)-e.clientY+box.top);
      if(d<distance){distance=d;k=i;}
    });
    choose(k);
  };
}

export function uncertaintyPlot(el,rows,at,choose) {
  const w=el.clientWidth,h=el.clientHeight;
  if(w<80)return;
  const left=27,bottom=h-26,right=w-6;
  const col=(right-left)/rows.length;
  const x=i=>left+(i+.5)*col,y=v=>bottom-(bottom-8)*v/24;
  let g=rect(x(at)-col/2,8,col,bottom-8,'#ffffff0b');
  for(let i=0;i<=24;i+=6)g+=line(left,y(i),right,y(i),grid)+text(left-6,y(i)+3,i,'end');
  rows.forEach(({actual,expected,interval:[low,high]},i)=>{
    const outside=actual<low||actual>high;
    g+=line(x(i),y(low),x(i),y(high),purple,`stroke-width="${Math.min(6,col*.55)}" opacity=".32" stroke-linecap="round"`);
    if(expected!==undefined)g+=line(x(i)-col*.32,y(expected),x(i)+col*.32,y(expected),purple,'stroke-width="2"');
    g+=circle(x(i),y(actual),Math.min(3.2,col*.38),outside?red:lime);
    if(i===at)g+=circle(x(i),y(actual),6,'none','stroke="white" stroke-width="1.3"');
    if((i+1)%8===0||i===0)g+=text(x(i),h-5,i+1,'middle');
  });
  el.innerHTML=svg(w,h,g);
  el.onclick=e=>choose(bounded(Math.floor((e.clientX-el.getBoundingClientRect().left-left)/col),rows.length-1));
}

export function histogram(el,{stalls,actual}) {
  const w=el.clientWidth,h=el.clientHeight;
  if(w<80)return;
  const count=Array(25).fill(0);
  for(const s of stalls)count[s]++;
  const max=Math.max(...count),dx=(w-16)/25,b=h-20;
  let g=line(8,b,w-8,b,grid);
  count.forEach((n,i)=>{
    const x=8+i*dx,hh=(b-21)*n/max;
    g+=rect(x+1,b-hh,dx-2,hh,i===actual?lime:purple,'rx="1.5" opacity=".85"');
    if(i%6===0)g+=text(x+dx/2,h-4,i,'middle');
  });
  const x=8+(actual+.5)*dx;
  g+=line(x,15,x,b,lime,'stroke-dasharray="2 2"')+text(30+bounded(x-30,w-60),10,'CPU '+actual,'middle','fill="'+lime+'"');
  el.innerHTML=svg(w,h,g);
}
