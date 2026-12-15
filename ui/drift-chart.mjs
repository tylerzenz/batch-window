import {svg,text,line,rect,palette,tip,bounded} from './shared.mjs';
import {binWidth} from '../src/drift/world.mjs';
import {frameAt} from './stream-chart.mjs';

export const stamp=v=>(v/1000).toFixed(3)+' ms';
const red='#ff8d78',white='#e7efff';

export function driftChart(el,runs,world,view,seek,warning){
  const w=el.clientWidth,mobile=w<480;
  if(w<100)return ()=>{};
  const [lo,hi]=view,L=mobile?38:59,R=w-10,W=R-L,H=330;
  const x=t=>+(L+(t-lo)*W/(hi-lo)).toFixed(2);
  const pos=t=>+(83-6*t).toFixed(2);
  const top=[119,221],ticks=mobile?3:6;
  let grid='',signals='',bars='';
  const bg=rect(L,25,W,67,'#10141c','rx="5"')+
    top.map(y=>rect(L,y,W,75,'#10141c','rx="5"')).join('');
  for(let i=0;i<=ticks;i++){
    const t=lo+i*(hi-lo)/ticks,px=x(t);
    grid+=line(px,25,px,301,'#282e3a')+
      text(px,321,(t/1000).toFixed(mobile?0:1)+(i===ticks?' ms':''),i===0?'start':i===ticks?'end':'middle');
  }
  for(const k of [0,4,8])grid+=text(L-8,pos(k)+4,(9+k/8).toFixed(k===4?1:0),'end');
  grid+=text(L,13,'Input cost · µs per token','start','fill="#c2cde0"');
  let truePath='';
  for(let t=lo;t<hi;){
    const {z,delay}=world.at(t);
    const next=Math.min(hi,(Math.floor(t/binWidth)+1)*binWidth);
    truePath+=(!truePath?'M'+x(t)+','+pos(z):'V'+pos(z))+'H'+x(next);
    if(delay)signals+=rect(x(t),26,x(next)-x(t),65,'#eab66d','opacity=".09"');
    t=next;
  }
  let scale=3200;
  for(const run of runs) for(const e of run.events)
    if(e.start<hi&&e.end>lo)scale=Math.max(scale,e.predicted,e.duration);
  for(let i=0;i<2;i++) {
    const base=top[i]+75,c=palette[i],events=runs[i].events;
    // A uniform time axis makes different boundaries and idle gaps visible.
    const y=d=>base-d*72/scale;
    grid+=text(3,top[i]+11,i?'B':'A','start',`fill="${c}" font-size="14" font-weight="bold"`)+
      text(L,top[i]-7,'Launch duration · µs','start',`fill="${c}"`)+
      text(L-7,y(1800)+4,'1800','end')+text(L-7,base,'0','end')+
      line(L,y(1800),R,y(1800),'#49566a','stroke-dasharray="4 4"');
    let d='',prev=null;
    for(const e of events) {
      if(e.end<=lo)continue;
      if(e.start>=hi)break;
      const a=x(Math.max(lo,e.start)),b=x(Math.min(hi,e.end));
      if(e.upper!==null){
        d+=prev===e.start?'V'+pos(e.upper):'M'+a+','+pos(e.upper);
        d+='H'+b;prev=e.end;
      }
      const width=Math.max(.45,b-a-(b-a>4?1.8:0));
      const fill=e.broken?red:c;
      bars+=rect(a,y(e.duration),width,base-y(e.duration),fill,
        `rx="${width>4?1.5:0}" opacity="${e.broken?1:e.input?.7:.28}"`);
      if(b-a>2)bars+=line(a,y(e.predicted),a+width,y(e.predicted),white,'stroke-width="1.4" opacity=".9"');
      if(e.broken)bars+=rect(a,base+2,Math.max(1.6,width),3,red);
    }
    if(d) signals+=`<path d="${d}" stroke="${c}" fill="none" stroke-width="2" stroke-opacity=".9" ${i?'stroke-dasharray="5 3"':''}/>`;
  }
  if(warning&&warning.end>=lo&&warning.end<=hi) {
    const p=x(warning.end);
    signals+=line(p,22,p,197,red,'stroke-dasharray="3 3"')+
      `<circle cx="${p}" cy="21" r="4" fill="${red}"/>`;
  }
  const cursor=`<g id="driftCursor">${line(0,20,0,301,white,'stroke-opacity=".9"')}<path d="M-4 17h8l-4 6z" fill="${white}"/></g>`;
  el.innerHTML=svg(w,H,bg+grid+bars+`<path d="${truePath}" fill="none" stroke="${white}" stroke-width="3.7" opacity=".78"/>`+signals+cursor);
  const at=e=>Math.round(lo+(hi-lo)*bounded((e.clientX-el.getBoundingClientRect().left-L)/W,1));
  el.onclick=e=>{tip();seek(at(e));};
  el.onpointermove=e=>{
    if(e.pointerType==='touch')return;
    const t=at(e),{z,delay}=world.at(t);
    const rows=runs.map((r,i)=>{
      const s=frameAt(r,t);
      return (i?'B':'A')+(s?' · '+s.input+' inputs · '+s.duration+' µs · '+s.broken+' late gaps':' · Idle');
    });
    tip(e,`<b>${stamp(t)}</b> · ${9+z/8} µs/input<br>Background delay ${delay} µs<br>${rows.join('<br>')}`);
  };
  el.onpointerleave=()=>tip();
  const node=el.querySelector('#driftCursor');
  return t=>node.setAttribute('transform','translate('+x(t)+' 0)');
}

export function frontier(el,scores,active,onPick){
  const w=el.clientWidth,h=224,L=46,R=w-21,B=h-30;
  if(w<130)return;
  const points=Object.entries(scores).filter(([id])=>id!=='plus5');
  const delays=points.map(([,s])=>s.meanFirst),rates=points.map(([,s])=>s.passRate);
  const lo=Math.min(...delays)-.03,hi=Math.max(...delays)+.03;
  const bottom=Math.floor(Math.min(...rates))-1,top=Math.ceil(Math.max(...rates))+1;
  const x=v=>L+(v-lo)/(hi-lo)*(R-L),y=v=>B-(v-bottom)/(top-bottom)*(B-23);
  let body='';
  for(let i=0;i<4;i++){
    const rate=bottom+(top-bottom)*i/3,t=lo+(hi-lo)*i/3;
    body+=line(L,y(rate),R,y(rate),'#303744')+text(L-6,y(rate)+3,rate.toFixed(1)+'%','end')+
      text(x(t),h-11,t.toFixed(2),'middle');
  }
  const locations=[];
  const sorted=points.slice().sort((a,b)=>a[1].meanFirst-b[1].meanFirst);
  let high=-1,best='';
  for(const [,s] of sorted){
    if(s.good>high){best+=(best?'L':'M')+x(s.meanFirst)+','+y(s.passRate);high=s.good;}
  }
  body+=`<path d="${best}" stroke="#778399" fill="none" stroke-dasharray="4 4"/>`;
  for(const [id,s] of points){
    const px=x(s.meanFirst),py=y(s.passRate),cx=s.stalled?red:palette[1];
    body+=`<circle cx="${px}" cy="${py}" r="5" fill="${cx}" stroke="#15171c" stroke-width="1.5"/>`;
    if(id===active)body+=`<circle cx="${px}" cy="${py}" r="9" fill="none" stroke="white"/>`;
    locations.push({px,py,id,s});
  }
  el.innerHTML=svg(w,h,body);
  function closest(e){
    const box=el.getBoundingClientRect();
    const d=p=>Math.hypot(p.px-e.clientX+box.left,p.py-e.clientY+box.top);
    const best=locations.reduce((a,b)=>d(a)<d(b)?a:b);
    return d(best)<23?best:null;
  }
  el.onpointermove=e=>{
    const a=closest(e);
    if(!a||e.pointerType==='touch')return tip();
    tip(e,`<b>${a.s.label}</b><br>${a.s.passRate.toFixed(2)}% pass · ${a.s.meanFirst.toFixed(3)} ms<br>${a.s.stalled} stalled`);
  };
  el.onpointerleave=()=>tip();
  el.onclick=e=>{const a=closest(e);if(a){tip();onPick(a.id);}};
}
