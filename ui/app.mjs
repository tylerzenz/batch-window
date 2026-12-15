import {model,simulate} from '../src/engine.mjs';
import {workload,families} from '../src/workloads.mjs';
import {choices} from './choices.mjs';
import {fixed} from '../src/policies.mjs';
import {explain} from '../src/explain.mjs';
import {percentile} from '../src/metrics.mjs';
import {latency,timeline} from './charts.mjs';
import {$,icon,range,value,dot,modal,download,fmt,percent,palette,randomSeed,tip,bounded} from './shared.mjs';
import {benchPage} from './bench.mjs';
import {tokenPage} from './tokens.mjs';
import {findingsPage} from './findings.mjs';
import {decisionPage} from './stream.mjs';
import {driftPage} from './drift.mjs';

import {memoryPage} from './memory.mjs';
import {calibrationPage} from './calibration.mjs';

const presets=[
  {title:'The burst win',note:'Hybrid halves misses at the same busy time. Both workers finish at 511 ms.',kind:2,seed:300634},
  {title:'Double burst',note:'An unseen traffic pattern. Hybrid saves 24 deadlines and reaches the offline minimum.',kind:10,seed:500866},
  {title:'The steady loss',note:'The biggest Hybrid regression on the original mix. Inspect the decision at 122 ms.',kind:1,seed:300229},
  {title:'A smaller failure',note:'13 requests reduced from a Poisson trace. The dispatch at 24 ms costs one deadline.',arrivals:evidence.failures[401164].reduced.a},
  {title:'One millisecond late',note:'The original six requests. Compare the previous winner with a 1 ms wait.',arrivals:evidence.audit.subset.arrivals,b:'custom'},
  {title:'Six now, one later',note:'See what a 1 ms wait does when request seven arrives at 5 ms.',arrivals:[0,0,0,0,0,0,5],a:'eight',b:'custom',cap:8}
];
let state,frame,playing=false,time=0,preview=true,side=1,drawLatency,drawTimeline,current='replay';
let cleanup=()=>{};
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
$('kind').innerHTML=families.map((name,i)=>`<option value="${i}">${name}</option>`).join('')+'<option value="-1">Custom arrivals</option>';
const options=Object.entries(choices).map(([id,p])=>`<option value="${id}">${p.name}</option>`).join('');
$('primary').innerHTML=options;
$('secondary').innerHTML=options+'<option value="custom">Custom rule</option>';

function setPage(page) {
  pause(); tip(); cleanup(); cleanup=()=>{};
  $('viewer').classList.remove('expanded');
  $('expand').innerHTML=icon('expand');
  $('expand').setAttribute('aria-label','Expand chart');
  current=page;
  document.querySelectorAll('[data-page]').forEach(btn=>{
    const on=btn.dataset.page===page;
    btn.classList.toggle('active',on);
    btn.setAttribute('aria-pressed',on);
    $(btn.dataset.page).hidden=!on;
  });
  if (page==='bench') benchPage(load);
  if (page==='tokens') cleanup=tokenPage();
  if (page==='decisions') cleanup=decisionPage();
  if (page==='drift') cleanup=driftPage();
  if (page==='memory') cleanup=memoryPage();
  if (page==='calibration') cleanup=calibrationPage();
  if (page==='findings') findingsPage(load);
  if (page==='replay' && state) draw();
  window.scrollTo(0,0);
}
function load(preset=presets[0]) {
  $('modal').close();
  if (current!=='replay') setPage('replay');
  $('kind').value=preset.arrivals?-1:preset.kind;
  $('seed').value=preset.seed??300634;
  $('length').value=preset.length??48;
  $('custom').value=preset.arrivals?.join(', ')??'';
  $('primary').value=preset.a??'five';
  $('secondary').value=preset.b??'hybrid';
  $('cap').value=preset.cap??5;
  $('wait').value=preset.wait??1;
  $('deadline').value=preset.deadline??32;
  $('onlyloss').checked=false;
  $('speed').value='1';
  side=1;
  compute();
}
function getPolicy(id) {
  return id==='custom'?{name:'Custom',info:'Choose a batch cap and maximum time from the oldest arrival. Zero wait still batches queued requests.',run:fixed(value('cap'),value('wait'))}:choices[id];
}
function compute() {
  pause();tip();
  const kind=+$('kind').value,seed=value('seed'),m={...model,deadline:+$('deadline').value};
  $('seedRow').hidden=kind<0;
  $('customField').hidden=kind>=0;
  $('tuning').hidden=$('secondary').value!=='custom';
  $('dvalue').textContent=m.deadline+' ms';
  range($('deadline'));
  const a=kind<0?$('custom').value.trim().split(/[,\s]+/).map(Number):workload(kind,seed,+$('length').value);
  if(kind<0 && (!/^\d+(?:[\s,]+\d+)*$/.test($('custom').value.trim()) || a.length>192 || a.some((t,i)=>
    !Number.isSafeInteger(t)||t<0||t>100000||t<a[i-1]))) {
    $('error').textContent='Use 1–192 sorted whole numbers from 0 to 100000. Showing the last valid run.';
    return;
  }
  $('error').textContent='';
  const ids=[$('primary').value,$('secondary').value];
  const selected=ids.map(getPolicy);
  const names=selected.map(p=>p.name);
  const runs=selected.map(p=>simulate(a,p.run,m,true));
  const analysis=runs.map(r=>explain(a,r,m));
  const duration=Math.max(...runs.map(r=>r.finish));
  const events=[...new Set([...a,...runs.flatMap(r=>r.events.map(e=>e.now)),...runs.flatMap(r=>r.batches.map(b=>b.end))])].sort((a,b)=>a-b);
  state={a,ids,names,runs,m,duration,analysis,events,kind,seed:kind>=0?seed:null,
    custom:ids.includes('custom')?{cap:value('cap'),wait:value('wait')}:null};
  time=0;preview=true;
  $('progress').max=duration;
  $('machines').innerHTML=names.map((name,i)=>`<div class="worker ${i?'b':'a'}">
    <div class="bar"><b>${name}</b><span class="mono push" id="live${i}"></span></div>
    <div class="work"><div class="slots" id="slots${i}">${'<i></i>'.repeat(8)}</div>
    <span class="mono" id="active${i}"></span></div>
    <div class="workbar"><i id="fill${i}"></i></div></div>`).join('');
  $('context').innerHTML=`<b>${kind<0?'Custom arrivals':families[kind]}</b><i></i>${a.length} request${a.length===1?'':'s'}<i></i>1 worker<i></i>FIFO`;
  $('legend').innerHTML=names.map((n,i)=>`<span style="--color:${palette[i]}"><b></b>${n}</span>`).join('')+
    `<span><em></em>${m.deadline} ms deadline</span>`;
  results();
  log();
  draw();
}
function results() {
  const {runs,analysis,a}=state;
  const delta=runs[0].late-runs[1].late;
  $('verdict').className='tag '+(delta>0?'positive':delta<0?'negative':'');
  $('verdict').textContent=delta?`${Math.abs(delta)} ${delta>0?'fewer':'more'} ${Math.abs(delta)===1?'miss':'misses'} with B`:'Equal misses';
  $('lower').textContent=`Offline minimum · ${analysis[0].floor} late`;
  const rows=[
    ['Missed deadlines',r=>r.late,'',r=>percent(r.late/a.length)],
    ['Mean latency',r=>r.sum/a.length,'ms'],
    ['P95 latency',r=>percentile(r.lat,.95),'ms'],
    ['Worker busy time',r=>r.busy,'ms',r=>r.count+' batches']
  ];
  $('metrics').innerHTML=rows.map(([label,get,unit,sub])=>`<div class="stat"><span class="subtle">${label}</span>
    <div class="big">${runs.map(r=>`<strong>${fmt(get(r))}<small>${unit?' '+unit:''}</small></strong>`).join(icon('arrow'))}</div>
    ${sub?`<div class="mini">${runs.map(sub).join(' → ')}</div>`:''}</div>`).join('');
}
function log() {
  const {analysis,names}=state;
  document.querySelectorAll('[data-side]').forEach((btn,i)=>{
    btn.innerHTML=dot(i)+names[i];
    btn.classList.toggle('active',i===side);
  });
  const rows=analysis[side].steps.filter(e=>!$('onlyloss').checked||e.lost);
  $('journal').innerHTML=rows.length?`<table><thead><tr><th>Time</th><th>Queue</th><th>Action</th><th>Added misses</th><th>Decision</th></tr></thead><tbody>${
    rows.map(e=>`<tr data-time="${e.now}"><td><button>${icon('play')}${e.now} ms</button></td><td>${e.depth}</td><td>${e.size?'Send '+e.size:'Wait '+(e.end-e.now)+' ms'}</td><td class="${e.lost?'negative':''}">${e.lost?'+'+e.lost:'–'}</td><td>${e.reason}</td></tr>`).join('')
  }</tbody></table>`:'<p>This schedule matched the offline minimum. No decision forced an extra miss.</p>';
  $('journal').scrollTop=0;
  $('journal').querySelectorAll('tr[data-time]').forEach(row=>row.onclick=()=>{
    seek(+row.dataset.time);
    $('viewer').scrollIntoView({block:'center',behavior:'smooth'});
  });
}
function draw() {
  if (current!=='replay'||!state) return;
  drawLatency=latency(state,seek);
  drawTimeline=timeline(state,seek);
  paint();
}
function machines(t) {
  $('machines').hidden=preview;
  if(preview) return;
  state.runs.forEach((r,i)=>{
    const job=r.batches.find(b=>b.start<=t && b.end>t);
    const n=job?.size??0;
    const done=r.batches.find(b=>b.end>t)?.head??state.a.length;
    const late=r.lat.slice(0,done).filter(d=>d>state.m.deadline).length;
    const next=r.events.findLast(e=>e.now<=t);
    const waiting=!job && done<state.a.length && next?.size===0;
    const detail=job?(n===1?'#'+(job.head+1):'#'+(job.head+1)+'–'+(job.head+n)):waiting?'Waiting':done===state.a.length?'Finished':'Idle';
    $('active'+i).textContent=detail;
    $('live'+i).textContent=done+' done · '+late+' late';
    [...$('slots'+i).children].forEach((el,k)=>el.classList.toggle('busy',k<n));
    $('fill'+i).style.width=(job?100*(t-job.start)/(job.end-job.start):0)+'%';
  });
}
function paint() {
  const t=Math.floor(time);
  $('clock').textContent=`${t} / ${state.duration} ms`;
  $('progress').value=t;
  range($('progress'));
  machines(t);
  drawLatency(t,preview);
  drawTimeline(t,preview);
  const event=state.analysis[side].steps.findLast(e=>e.now<=t);
  const row=event && !preview?$('journal').querySelector('tr[data-time="'+event.now+'"]'):null;
  const old=$('journal').querySelector('tr.current');
  if(old!==row) {
    old?.classList.remove('current');
    row?.classList.add('current');
  }
}
function pause() {
  playing=false;cancelAnimationFrame(frame);
  $('play').innerHTML=icon('play');
  $('play').setAttribute('aria-label','Play simulation');
}
function seek(t) {
  pause();time=bounded(t,state.duration);preview=false;paint();
}
function play() {
  if(playing) return pause();
  if(time>=state.duration) time=0;
  playing=true;preview=false;
  $('play').innerHTML=icon('pause');
  $('play').setAttribute('aria-label','Pause simulation');
  let last=performance.now();
  function tick(now) {
    time=Math.min(state.duration,time+(now-last)*Math.max(.02,state.duration/11000)*+$('speed').value);
    last=now;paint();
    if(time<state.duration) frame=requestAnimationFrame(tick);
    else pause();
  }
  frame=requestAnimationFrame(tick);
}
$('play').onclick=play;
$('progress').oninput=()=>seek(+$('progress').value);
$('restart').onclick=()=>{seek(0);preview=true;paint();};
$('step').onclick=()=>seek(state.events.find(t=>t>time)??0);
$('expand').onclick=()=>{
  const big=$('viewer').classList.toggle('expanded');
  $('expand').innerHTML=icon(big?'shrink':'expand');
  $('expand').setAttribute('aria-label',big?'Collapse chart':'Expand chart');
  draw();
};
$('shuffle').onclick=()=>{$('seed').value=randomSeed();compute();};
$('reset').onclick=()=>load();
$('kind').onchange=()=>{
  if(+$('kind').value===-1) $('custom').value=state.a.join(', ');
  compute();
};
for(const id of ['primary','secondary','seed','length','cap','wait']) $(id).onchange=compute;
$('deadline').oninput=$('custom').oninput=compute;
$('onlyloss').onchange=()=>{log();paint();};
document.querySelectorAll('[data-side]').forEach(btn=>btn.onclick=()=>{side=+btn.dataset.side;log();paint();});
document.querySelectorAll('[data-page]').forEach(btn=>btn.onclick=()=>setPage(btn.dataset.page));
document.querySelectorAll('[data-about]').forEach(btn=>btn.onclick=()=>{
  const p=getPolicy($(btn.dataset.about).value);
  modal(p.name,`<p>${p.info}</p><p>All policies see only arrived requests. The two trained models were fitted for a 32 ms deadline. Other deadlines are exploratory.</p>`);
});
$('examples').onclick=()=>{
  pause();
  modal('Load example',presets.map((p,i)=>`<button class="example" data-preset="${i}"><span>${p.title}<small>${p.note}</small></span>${icon('right')}</button>`).join(''));
  document.querySelectorAll('[data-preset]').forEach(btn=>btn.onclick=()=>load(presets[+btn.dataset.preset]));
};
$('export').onclick=()=>download('batch-window-'+(state.seed??'custom')+'.json',JSON.stringify({simulation:true,...state},null,2));
$('explainLog').onclick=()=>modal('The cost of a decision','<p>After a run, a separate solver checks every possible batch size at each step using the complete trace. It finds the fewest late requests still achievable.</p><p><b>Added misses</b> counts how much that minimum rises after a dispatch or wait. The sum equals the final misses minus the offline minimum. These are lost opportunities. The late response itself can come much later.</p><p>The scheduler never sees these calculations. Select any timestamp to replay from that point.</p>');
$('help').onclick=()=>modal('How it works',`<p><b>Replay</b> runs two policies on the same arrivals. Each gets one FIFO worker, up to eight requests per batch, and a service time of 8 + 3 × batch size in milliseconds. At exactly the deadline a response is still on time.</p>
<p>The chart starts with the full trace visible. Press Space to play. Drag the time bar or select a batch to seek. Hover over a point for its latency. Select <b>Custom rule</b> for scheduler B to adjust cap and wait.</p>
<p><b>Decisions</b> lets you change one prompt allocation and replay the same stream. <b>Benchmarks</b> compares frozen algorithms. <b>Token lab</b> is a separate, illustrative GPU model. <b>Findings</b> includes the audit and a two-future experiment.</p>
<p><b>Memory</b> compares KV cache policies on the same requests. Choose a run, scrub to a shortage, then change which reply gives up its pages. Every replay uses synthetic service times.</p>
<p><b>Drift</b> changes prompt execution time while replies are streaming. <b>Token lab</b> also accepts an Azure workload sample and local CSV files. <b>Calibration</b> replays measured times from one CPU block inside a simulated queue. GPU timings are synthetic. The browser runs offline.</p>`);
$('close').onclick=()=>$('modal').close();
$('modal').onclick=e=>{if(e.target===$('modal')) {
  const b=e.target.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom) e.target.close();
}};
document.addEventListener('keydown',e=>{
  if(current!=='replay'||$('modal').open) return;
  if(e.key==='Escape' && $('viewer').classList.contains('expanded')) $('expand').click();
  if(e.code==='Space' && !e.target.closest('input,textarea,select,button,a')) {e.preventDefault();play();}
});
window.addEventListener('resize',()=>tip());
new ResizeObserver(draw).observe($('latency'));
load();
if(location.hash==='#decisions') setPage('decisions');
if(location.hash==='#drift') setPage('drift');
if(location.hash==='#memory'){
  setPage('memory');
  requestAnimationFrame(()=>window.scrollTo(0,0));
}
if(location.hash==='#calibration'){
  setPage('calibration');
  requestAnimationFrame(()=>window.scrollTo(0,0));
}
