import {svg,line,rect,text,palette,tip,fmt} from './shared.mjs';

const coral='#ff907f';
const ms=t=>(t/1000).toFixed(3)+' ms';
export function frameAt(run,clock) {
  let lo=0,hi=run.events.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(run.events[mid].end<=clock) lo=mid+1;
    else hi=mid;
  }
  const event=run.events[lo];
  return event&&event.start<=clock?event:null;
}

// Both rails use the same real-time axis. A vertical hairline marks the
// intervention. The time cursor is independent of the selected launch.
export function lanes(el,runs,jobs,selected,decision,view,pick,seek) {
  const w=el.clientWidth,small=w<540,L=small?38:61,R=w-10,
    spacing=small?42:48,T=32, [lo,hi]=view;
  if(w<100) return;
  const x=t=>+(L+(R-L)*(t-lo)/(hi-lo)).toFixed(2);
  const visible=jobs.filter(j=>j.arrival<=hi&&runs.some(r=>r.done[j.id].last>=lo));
  const ids=visible.map(j=>j.id);
  if(!ids.includes(selected)) ids.push(selected);
  if(ids.length>9){
    const ix=Math.max(0,ids.indexOf(selected)-4);
    ids.splice(0,Math.min(ids.length-9,ix));ids.splice(9);
  }
  ids.sort((a,b)=>a-b);
  const H=T+ids.length*spacing+28;
  let marks='',grid='',rows='';
  const N=w<450?3:6;
  for(let i=0;i<=N;i++) {
    const at=lo+(hi-lo)*i/N,p=x(at);
    grid+=line(p,T-8,p,H-24,'#282f3a')+text(p,H-5,fmt(at/1000)+(i===N?' ms':''),i===0?'start':i===N?'end':'middle');
  }
  const mask='clip-path="url(#timeClip)"';
  for(let k=0;k<ids.length;k++){
    const id=ids[k],y=T+k*spacing,job=jobs[id];
    if(id===selected) grid+=rect(0,y,w,spacing,'#202635','rx="6"');
    rows+=line(L,y+spacing,R,y+spacing,'#252b35');
    rows+=text(6,y+spacing/2+4,'#'+(id+1),'start',id===selected?'fill="#f0f6ff"':'');
    for(let i=0;i<2;i++) {
      const r=runs[i],j=r.done[id],t=r.outputs[id],Y=y+spacing*(i?.69:.31),color=palette[i];
      if(j.start>job.arrival) marks+=line(x(job.arrival),Y,x(j.start),Y,'#8a94a7','stroke-dasharray="2 3"');
      marks+=line(x(j.start),Y,x(j.last),Y,color,'stroke-opacity=".42" stroke-width="1.8"');
      if(!small) rows+=text(L-8,Y+3,i?'B':'A','end',`fill="${color}" font-size="9"`);
      for(const step of r.events) {
        if(step.start>hi) break;
        if(step.end<lo||!step.input)continue;
        const part=step.parts.find(a=>a[0]===id);
        if(!part||!part[1])continue;
        marks+=rect(x(step.start)+.4,Y-4,x(step.end)-x(step.start)-.8,8,color,'rx="1.8" opacity=".42"');
      }
      for(let q=0;q<t.length;q++){
        if(t[q]<lo)continue;
        const bad=q?t[q]-t[q-1]>r.config.gapTarget:t[q]-j.arrival>r.config.firstTarget;
        if(bad&&q) marks+=line(x(t[q-1]),Y,x(t[q]),Y,coral,'stroke-width="3"');
        if(t[q]>hi)break;
        const rDot=(R-L)/(hi-lo)*1000<4?1.5:3;
        marks+=`<circle cx="${x(t[q])}" cy="${Y}" r="${q?rDot:4.4}" fill="${bad?coral:color}" ${q?'':'stroke="#11161e" stroke-width="1.3"'}/>`;
      }
    }
  }
  if(decision&&decision.start>=lo&&decision.start<=hi){
    const p=x(decision.start);
    marks+=rect(p,T-6,x(decision.end)-p,H-T-18,'#a69bff','opacity=".075"');
    rows+=line(p,18,p,H-24,'#e0dafa','stroke-dasharray="3 4"')+
      text(Math.max(L,Math.min(R-91,p)),13,'↓ '+ms(decision.start),'start','fill="#e0dafa"');
  }
  const body=`<defs><clipPath id="timeClip"><rect x="${L}" width="${R-L}" height="${H-23}"/></clipPath></defs>${grid}<g ${mask}>${marks}</g>${rows}`;
  el.innerHTML=svg(w,H,body+`<g id="decisionCursor" visibility="hidden">${line(0,20,0,H-24,'#f2f4f8','stroke-width="1.4"')}<path d="M-4 18H4L0 23Z" fill="#f2f4f8"/></g>`);
  const point=e=>{
    const box=el.getBoundingClientRect(),px=e.clientX-box.left,py=e.clientY-box.top-T;
    const at=Math.round(lo+(hi-lo)*Math.max(0,Math.min(1,(px-L)/(R-L))));
    return {at,id:ids[Math.floor(py/spacing)],side:py%spacing>spacing/2?1:0};
  };
  el.onpointermove=e=>{
    const {at,id,side}=point(e);
    if(id==null||e.pointerType==='touch')return tip();
    const times=runs[side].outputs[id],i=times.findIndex(t=>t>=at);
    const detail=i<0?'Complete':i?'Token '+(i+1)+' · gap '+ms(times[i]-times[i-1]):'First token · '+ms(times[0]-jobs[id].arrival);
    tip(e,`<b>${side?'B':'A'} · Request ${id+1}</b><br>${detail}<br>Clock ${ms(at)}`);
  };
  el.onpointerleave=()=>tip();
  el.onclick=e=>{const {id,at}=point(e);tip();if(id!=null)pick(id);seek(at);};
  return t=>{
    const cursor=el.querySelector('#decisionCursor');
    cursor.setAttribute('visibility',t==null||t<lo||t>hi?'hidden':'visible');
    if(t!=null) cursor.setAttribute('transform','translate('+x(t)+' 0)');
  };
}

// A click on the prompt strip selects an actual baseline launch, even
// when multiple short iterations share one screen pixel.
export function strip(el,options,index,choose) {
  const w=el.clientWidth,h=48;
  if(!w||!options.length)return;
  const stride=w/options.length;
  let bars='';
  options.forEach((t,i)=>{
    const y=37*t.input/256,px=(i+.5)*stride,wide=Math.max(1,Math.min(stride-1,23));
    bars+=rect(px-wide/2,43-Math.max(3,y),wide,Math.max(3,y),i===index?'#c0f475':t.broken?coral:'#897eca','rx="1.2"');
    if(i===index)bars+=line(px,2,px,46,'#c0f475','stroke-width="1.6"');
  });
  el.innerHTML=svg(w,h,bars);
  const idx=e=>Math.max(0,Math.min(options.length-1,Math.floor((e.clientX-el.getBoundingClientRect().left)/stride)));
  el.onpointermove=e=>{
    const t=options[idx(e)];
    if(e.pointerType!=='touch')tip(e,`<b>Step ${t.step+1} · ${ms(t.start)}</b><br>${t.input} prompt tokens · ${t.broken} late gaps`);
  };
  el.onpointerleave=()=>tip();
  el.onclick=e=>{tip();choose(idx(e));};
}
