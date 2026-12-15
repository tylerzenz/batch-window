export const $=id=>document.getElementById(id);
export const fmt=x=>x.toLocaleString('en-US',{maximumFractionDigits:1});
export const percent=(x,d=1)=>(100*x).toFixed(d)+'%';
export const palette=['#a69bff','#c0f475'];
const paths={
  scope:'M12 2v5m0 10v5M2 12h5m10 0h5M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  fork:'M12 21v-5c0-6-7-5-7-10V3m0 0L2 6m3-3 3 3m4 10c0-6 7-5 7-10V3m0 0-3 3m3-3 3 3',
  activity:'M2 12h5l3-9 4 18 3-9h5',
  chart:'M4 20v-6m7 6V4m7 16V9',
  cpu:'M7 3v2m5-2v2m5-2v2M7 19v2m5-2v2m5-2v2M3 7h2m-2 5h2m-2 5h2M19 7h2m-2 5h2m-2 5h2M5 5h14v14H5zM9 9h6v6H9z',
  book:'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.3c-1 .8-2 1.2-2 2.7m0 3h.01',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9h.01',
  layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  down:'M6 9l6 6 6-6',arrow:'M4 12h16m-6-6 6 6-6 6',
  expand:'M4 9V4h5M15 4h5v5M4 15v5h5m6 0h5v-5',
  shrink:'M9 4v5H4M20 9h-5V4M4 15h5v5m6 0v-5h5',
  play:'M6 4v16l13-8z',pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  restart:'M3 5v6h6M3.5 10a9 9 0 1 1 2 8',
  step:'M5 5v14l10-7zM19 5v14',
  sliders:'M3 6h5m4 0h9M3 18h9m4 0h5M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m4 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  dice:'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M8 8h.1M16 8h.1m-4 4h.1m-4 4h.1m8 0h.1',
  x:'M5 5l14 14M19 5 5 19',up:'M6 17 17 6M6 6h11v11',
  left:'m15 6-6 6 6 6', right:'m9 6 6 6-6 6'
};
export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="${['play','pause'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-width="${['dice','chart'].includes(name)?2.4:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
export function modal(title,html) {
  $('modalTitle').textContent=title;
  $('body').innerHTML=html;
  $('modal').showModal();
}
export function range(el) {
  el.style.setProperty('--progress',100*(el.value-el.min)/(el.max-el.min)+'%');
}
export function value(id) {
  const el=$(id);
  const x=Math.round(+el.value);
  el.value=Math.min(+el.max,Math.max(+el.min,x));
  return +el.value;
}
export function download(filename,content,type='application/json') {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([content],{type}));
  link.download=filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
export function tip(event,content) {
  const t=$('tip');
  if (!event) {t.hidden=true;return;}
  t.innerHTML=content;
  t.hidden=false;
  const left=event.clientX+18+t.offsetWidth>innerWidth?event.clientX-16-t.offsetWidth:event.clientX+18;
  t.style.left=Math.max(6,left)+'px';
  t.style.top=Math.max(6,Math.min(innerHeight-t.offsetHeight-8,event.clientY-36))+'px';
}
export function dot(i) {
  return `<span class="dot ${i?'b':'a'}"></span>`;
}
export function svg(w,h,inside) {
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="SFMono-Regular,Consolas,monospace" font-size="11" fill="#929cad" aria-hidden="true">${inside}</svg>`;
}
export function text(x,y,t,align='start',extra='') {
  return `<text x="${x}" y="${y}" text-anchor="${align}" ${extra}>${t}</text>`;
}
export function line(x,y,x2,y2,stroke='#2a2f3a',extra='') {
  return `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${stroke}" ${extra}/>`;
}
export function rect(x,y,w,h,fill,extra='') {
  return `<rect x="${x}" y="${y}" width="${Math.max(0,w)}" height="${h}" fill="${fill}" ${extra}/>`;
}
export function bounded(v,max) {
  return Math.min(max,Math.max(0,v));
}
export function randomSeed() {
  return 1000000+crypto.getRandomValues(new Uint32Array(1))[0]%4000000000;
}
