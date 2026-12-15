import {$,fmt,percent,icon,download,modal,randomSeed,value} from './shared.mjs';
import {suites} from '../src/catalog.mjs';
import {choices} from './choices.mjs';
import {corpus,families} from '../src/workloads.mjs';
import {model} from '../src/engine.mjs';
import {offline} from '../src/oracle.mjs';
import {fixed} from '../src/policies.mjs';
import {evaluate,compare} from '../src/metrics.mjs';

const labels={...choices};
const columns={late:'Misses',rate:'Miss rate',mean:'Mean',p95:'P95',p99:'P99',busy:'Busy time',throughput:'Req/s',win:'Wins',loss:'Losses'};
let active='classic',focus='hybrid',order='late',asc=true,custom;
const number=(id,x)=>id==='rate'?percent(x,2):fmt(x)+(['mean','p95','p99','busy'].includes(id)?' ms':'');
function data() {
  return active==='fresh'?custom:{...suites[active],...evidence.benchmark[active],deadline:32};
}
function stats(t,v,sub) {
  return `<div class="stat"><div class="subtle">${t}</div><strong>${v}</strong><div class="mini">${sub}</div></div>`;
}
function summary() {
  const {rows,optimum,deadline}=data();
  const base=rows.five,r=rows[focus],saved=base.late-r.late;
  const ci=r.interval?`95% interval  ${r.interval.map(x=>percent(x)).join(' to ')}`:'Relative to Fixed 5';
  $('benchStats').innerHTML=stats('Total requests',fmt(r.n),`${deadline} ms target · single worker`)+
    stats('Deadline misses',fmt(r.late),labels[focus].name+' · '+percent(r.rate,2))+
    stats('Miss reduction',base.late?percent(saved/base.late):'–',base.late?ci:'Fixed 5 missed none')+
    stats('Offline minimum',fmt(optimum),fmt(r.late-optimum)+' above the lower bound');
}
function board() {
  const {rows}=data();
  const items=Object.entries(rows).sort(([,x],[,y])=>(asc?1:-1)*(x[order]-y[order]));
  $('board').innerHTML=`<table><thead><tr><th>Scheduler</th>${Object.entries(columns).map(([k,v])=>`<th><button data-sort="${k}">${v}${order===k?asc?' ↑':' ↓':''}</button></th>`).join('')}</tr></thead>
  <tbody>${items.map(([k,r])=>`<tr data-focus="${k}" class="${focus===k?'selected':''}">
    <td><button>${labels[k].name}</button></td>${Object.keys(columns).map(c=>`<td>${number(c,r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  $('board').querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{
    const k=b.dataset.sort;
    asc=order===k?!asc:!['throughput','win'].includes(k);
    order=k;board();
  });
  $('board').querySelectorAll('[data-focus]').forEach(tr=>tr.onclick=()=>{
    focus=tr.dataset.focus;summary();board();detail();
  });
}
let openReplay;
function detail() {
  const {rows,kinds,floorByKind,deadline,length}=data();
  const r=rows[focus],base=rows.five,p=labels[focus];
  const scale=Math.max(1,...r.byKind,...base.byKind);
  const pair=key=>{
    const x=r[key],title=key==='best'?'Largest gain':'Largest loss';
    return `<button class="example" data-trace="${key}">
      <span>${title} · ${families[x.kind]}<small>Seed ${x.seed} · ${x.before} → ${x.after} late</small></span>${icon('right')}</button>`;
  };
  $('family').innerHTML=`<div class="bar"><h2>Misses by workload</h2>
    <div class="legend"><span><i class="dot a"></i>Fixed 5</span><span><i class="dot b"></i>${p.name}</span></div></div>
    <div class="familyRows">${kinds.map((k,i)=>`<div class="familyrow"><div>${families[k]}<div class="mini">Min ${fmt(floorByKind[i])}</div></div>
      <div>${[base,r].map((obj,j)=>`<div class="meter ${j?'b':'a'}"><div><b style="width:${obj.byKind[i]/scale*100}%"></b></div><span>${fmt(obj.byKind[i])}</span></div>`).join('')}</div></div>`).join('')}</div>`;
  $('comp').innerHTML=`<div class="bar"><h2>${p.name}</h2><span class="tag">${p.type}</span></div><p>${p.info}</p>
    <p>Against Fixed 5 on the same traces</p><div class="wl"><b>${fmt(r.win)} wins</b><span>${fmt(r.tie)} ties</span><span>${fmt(r.loss)} losses</span></div>
    ${r.win?pair('best'):''}${r.loss?pair('worst'):''}`;
  $('comp').querySelectorAll('[data-trace]').forEach(b=>b.onclick=()=>{
    const {kind,seed}=r[b.dataset.trace];
    openReplay({kind,seed,length,deadline,b:focus,cap:custom?.cap,wait:custom?.wait});
  });
}
function refresh() {
  const {info,first,count,length}=data();
  $('sets').innerHTML=Object.entries({...suites,...(custom?{fresh:{name:'Sandbox'}}:{})}).map(([key,s])=>`<button data-set="${key}" class="${key===active?'active':''}">${s.name}</button>`).join('');
  $('sets').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
    active=btn.dataset.set;
    if (focus==='custom'&&active!=='fresh') focus='hybrid';
    refresh();
  });
  $('suiteInfo').textContent=info+' '+fmt(count)+' traces × '+length+' requests. Seeds '+first+'–'+(first+count-1)+'.';
  summary(); board(); detail();
}
function trial() {
  modal('Run a local benchmark',`<p>Explore a fresh sample against all online policies. Every run uses 128 paired traces of 48 requests. These exploratory runs leave the frozen results unchanged.</p>
  <form id="trial"><label>Traffic<select id="mix"><option value="-1">All 12 families</option>${families.map((name,i)=>`<option value="${i}">${name}</option>`).join('')}</select></label>
  <div class="pair"><label>First seed<input required id="freshSeed" type="number" min="0" max="4294967168" value="${randomSeed()}"></label>
  <label>Deadline (ms)<input required id="freshDeadline" type="number" min="16" max="64" value="32"></label></div>
  <h3>Custom fixed rule</h3>
  <div class="pair"><label>Batch cap<input required id="freshCap" type="number" min="1" max="8" value="5"></label>
  <label>Wait (ms)<input required id="freshWait" type="number" min="0" max="45" value="1"></label></div>
  <button class="btn lime" type="submit">${icon('play')} Run benchmark</button></form>`);
  $('trial').onsubmit=e=>{
    e.preventDefault();
    const first=value('freshSeed'),deadline=value('freshDeadline'),cap=value('freshCap'),wait=value('freshWait');
    const kinds=+$('mix').value<0?families.map((_,i)=>i):[+$('mix').value];
    const list=corpus(first,128,kinds);
    const m={...model,deadline};
    const floor=list.map(({a})=>offline(a,m).late);
    labels.custom={name:'Custom',info:`Cap ${cap}, wait up to ${wait} ms.`,type:'Fixed rule',run:fixed(cap,wait)};
    const rows={};
    const byFamily=counts=>kinds.map(k=>counts.reduce((s,n,i)=>s+(list[i].kind===k?n:0),0));
    let base;
    for(const [id,p] of Object.entries({...choices,custom:labels.custom})) {
      const {misses,...r}=evaluate(list,p.run,m);
      if(id==='five') base=misses;
      rows[id]={...r,byKind:byFamily(misses),...compare(list,base,misses)};
    }
    custom={first,count:list.length,length:48,kinds,deadline,rows,optimum:floor.reduce((s,n)=>s+n,0),
      floorByKind:byFamily(floor),info:'Exploratory local run. Models were trained at 32 ms.',cap,wait};
    active='fresh';focus='custom';$('modal').close();refresh();
  };
}
export function benchPage(load) {
  openReplay=load;
  $('bench').innerHTML=`<div class="heading"><div><h1>Benchmarks</h1><p class="context">Paired runs on identical traffic, one FIFO worker per policy</p></div>
    <div class="tools"><button class="btn" id="saveBench">${icon('download')}Export CSV</button><button class="btn lime" id="runBench">${icon('play')}Run benchmark</button></div></div>
    <div class="bar"><div class="switch" id="sets"></div></div><p id="suiteInfo"></p>
    <div class="panel"><div id="benchStats" class="stats"></div></div>
    <div class="panel"><div class="bar"><h2>Policy comparison</h2><span class="subtle push">Select a row to compare with Fixed 5</span></div>
    <div id="board" class="scrolltable"></div>
    <p class="mini">Lower is better for misses and response times. Req/s includes idle time. Busy time is summed across traces. Wins and losses count traces against Fixed 5.</p></div>
    <div class="split space"><div class="panel" id="family"></div><div class="panel" id="comp"></div></div>
    <p class="footnote">Frozen Hybrid intervals use 2,000 paired resamples of whole traces within each family. Only the original mix was the primary comparison. Other results are exploratory. The offline solver knows future arrivals.</p>`;
  $('runBench').onclick=trial;
  $('saveBench').onclick=()=>{
    const s=data();
    const rows=Object.entries(s.rows).map(([id,r])=>[active,s.first,s.count,s.length,s.deadline,s.kinds.join('|'),labels[id].name,id==='custom'?s.cap:'',id==='custom'?s.wait:'',r.n,...Object.keys(columns).map(c=>r[c]),r.tie,s.optimum].join(','));
    download('batch-window-'+active+'.csv',['suite,firstSeed,traces,length,deadlineMs,kinds,policy,customCap,customWaitMs,requests,misses,missFraction,meanMs,p95Ms,p99Ms,busyMs,requestsPerSec,wins,losses,ties,offlineMinimum',...rows].join('\n'),'text/csv');
  };
  refresh();
}
