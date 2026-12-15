import {$,palette,dot,svg,text,line,rect,tip,bounded} from './shared.mjs';

export function latency({a,runs,names,m},seek) {
  const el=$('latency'),w=el.clientWidth,h=el.clientHeight;
  const n=a.length,L=w<470?29:42,R=w-12,T=15,B=h-32;
  const highest=Math.max(...runs.flatMap(r=>r.lat),m.deadline);
  const step=highest<=63?10:highest<=120?20:Math.ceil(highest/50)*10;
  const top=step*Math.ceil((highest+1)/step);
  const x=i=>n===1?(L+R)/2:L+i*(R-L)/(n-1);
  const y=ms=>B-(B-T)*ms/top;
  let body='';
  for (let v=0;v<=top;v+=step) {
    body+=line(L,y(v),R,y(v),'#2b303b','stroke-dasharray="3 4"');
    body+=text(L-10,y(v)+4,v,'end');
  }
  const spacing=Math.max(1,Math.ceil((n-1)/Math.floor((R-L)/65)));
  const jump=[1,2,4,6,8,12,16,24,32,48,64,96,192].find(v=>v>=spacing)??n;
  const marks=[0];
  for (let i=jump-1;i<n-1;i+=jump) if (x(i)-L>25 && R-x(i)>28) marks.push(i);
  if (n>1) marks.push(n-1);
  for (const i of marks) {
    body+=line(x(i),T,x(i),B,'#222731');
    body+=text(x(i),B+20,'#'+(i+1),'middle');
  }
  const deadlineY=y(m.deadline);
  body+=line(L,deadlineY,R,deadlineY,'#ff907f','stroke-dasharray="6 5" stroke-width="1.4" opacity=".9"');
  for(const [j,r] of runs.entries()) {
    const color=palette[j];
    const path=r.lat.map((v,i)=>(i?'L':'M')+x(i)+','+y(v)).join(' ');
    const rad=(R-L)/n>=12?3.05:(R-L)/n>5?2:0;
    body+=`<defs><linearGradient id="shade${j}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0%" stop-color="${color}" stop-opacity=".19"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient><clipPath id="clip${j}"><rect id="clipRect${j}" x="0" width="${w}" height="${h}"/></clipPath></defs>`;
    const series=`<path d="${path} L${x(n-1)},${B} L${x(0)},${B} Z" fill="url(#shade${j})"/>
      <path d="${path}" stroke="${color}" stroke-width="${n>100?1.6:2.15}" stroke-linejoin="round" stroke-linecap="round" fill="none"/>`+
      (rad?r.lat.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="${rad}" stroke="${color}" fill="#191c24" stroke-width="1.7"/>`).join(''):'');
    body+=`<g opacity=".20">${series}</g><g clip-path="url(#clip${j})">${series}</g>`;
  }
  body+=`<g id="crosshair" visibility="hidden">${line(0,T,0,B,'#8e97a9','stroke-dasharray="3 3"')}${palette.map((c,j)=>`<circle id="cursor${j}" r="5" fill="${c}" stroke="#14171e" stroke-width="2"/>`).join('')}</g>`;
  el.innerHTML=svg(w,h,body);
  const index=e=>n===1?0:bounded(Math.round((e.clientX-el.getBoundingClientRect().left-L)/(R-L)*(n-1)),n-1);
  el.onpointermove=e=>{
    const i=index(e);
    $('crosshair').setAttribute('transform',`translate(${x(i)} 0)`);
    $('crosshair').setAttribute('visibility','visible');
    runs.forEach((r,j)=>$('cursor'+j).setAttribute('cy',y(r.lat[i])));
    tip(e,`Request #${i+1} · at ${a[i]} ms`+runs.map((r,j)=>`<div>${dot(j)} ${names[j]} <b>${r.lat[i]} ms</b>${r.lat[i]>m.deadline?'<span class="negative">late</span>':''}</div>`).join(''));
  };
  el.onpointerleave=()=>{tip();$('crosshair').setAttribute('visibility','hidden');};
  el.onclick=e=>{tip();seek(a[index(e)]+runs[1].lat[index(e)]);};
  return (t,preview)=>{
    runs.forEach((r,j)=>{
      const k=r.lat.findIndex((d,i)=>d+a[i]>t);
      const end=preview||k<0?w:k===0?0:(x(k)+x(k-1))/2;
      $('clipRect'+j).setAttribute('width',end);
    });
  };
}

export function timeline({runs,names,duration,m,a},seek) {
  const el=$('timeline'),w=el.clientWidth,h=el.clientHeight;
  const L=w<510?26:100,R=w-12,sy=(h-32)/2;
  const x=t=>L+t*(R-L)/duration;
  let body='';
  const markers=Math.max(2,Math.floor((R-L)/95));
  const inc=[5,10,20,25,50,100,200,250,500,1000,2000,5000,10000,20000].find(i=>i>=duration/markers)??duration;
  for(let i=0;i<duration;i+=inc) {
    if (R-x(i)<40) break;
    body+=text(x(i),h-4,i+' ms',i===0?'start':'middle');
    body+=line(x(i),4,x(i),h-22,'#2c313b');
  }
  body+=text(R,h-4,duration+' ms','end');
  for (const [j,r] of runs.entries()) {
    const top=4+j*sy,c=palette[j],bar=sy-7;
    body+=text(0,top+bar/2+4,w<510?(j?'B':'A'):names[j],'start',`fill="${c}" font-size="12" font-family="system-ui" font-weight="550"`);
    body+=rect(L,top,R-L,bar,'#1e222c','rx="4"');
    for (const b of r.batches) {
      const width=x(b.end)-x(b.start);
      const ww=Math.max(.5,width-Math.min(2.5,width*.12));
      body+=rect(x(b.start),top,ww,bar,c,`rx="${Math.min(4,width*.17)}" fill-opacity=".9"`);
      if(ww>14) body+=text(x(b.start)+ww/2,top+bar/2+4,b.size,'middle','fill="#171922" font-weight="bold"');
    }
  }
  body+=rect(L+1,0,0,2*sy+5,'#101319','id="future" opacity=".62"');
  body+=`<g id="needle">${line(0,0,0,sy*2+6,'#f0f1f6','stroke-width="1.5"')}<path d="M-4 0h8L0 6z" fill="#f0f1f6"/></g>`;
  el.innerHTML=svg(w,h,body);
  const position=e=>bounded(Math.round((e.clientX-el.getBoundingClientRect().left-L)/(R-L)*duration),duration);
  el.onpointermove=e=>{
    const j=+(e.clientY-el.getBoundingClientRect().top>sy+1);
    const t=position(e),b=runs[j].batches.find(b=>b.start<=t && t<b.end);
    const late=b?runs[j].lat.slice(b.head,b.head+b.size).filter(v=>v>m.deadline).length:0;
    tip(e,`${names[j]} · ${t} ms`+(b?`<div>Requests <b>#${b.head+1} – #${b.head+b.size}</b></div><div>Batch <b>${b.start} – ${b.end} ms</b></div><div>Late <b>${late} / ${b.size}</b></div>`:'<div>Worker idle</div>'));
  };
  el.onpointerleave=()=>tip();
  el.onclick=e=>{tip();seek(position(e));};
  return (t,preview)=>{
    $('future').setAttribute('x',x(t));
    $('future').setAttribute('width',preview?0:R-x(t));
    $('needle').setAttribute('transform',`translate(${x(t)} 0)`);
    const live=runs.map(r=>{
      const started=r.batches.filter(b=>b.start<=t).reduce((s,b)=>s+b.size,0);
      return a.filter(v=>v<=t).length-started;
    });
    $('timeInfo').textContent=preview?'Numbers show batch size':`Queued  A ${live[0]}  ·  B ${live[1]}`;
  };
}
