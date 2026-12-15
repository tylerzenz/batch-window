import {$,fmt,icon,range,value,download,tip} from './shared.mjs';
import {arrivals,field,patterns,shapes} from '../src/drift/world.mjs';
import {names} from '../src/drift/control.mjs';
import {runDrift} from '../src/drift/engine.mjs';
import {boundedRun} from '../src/drift/limited.mjs';
import {driftScore} from '../src/drift/metrics.mjs';
import {frameAt} from './stream-chart.mjs';
import {driftChart,frontier,stamp} from './drift-chart.mjs';

const rules=evidence.driftRules;
const limited=evidence.contain.out;
const scenes={
  shock:['One shock train, 33 stalls',11100026,0,3,'cap1',0,0],
  pair:['Two requests, one miss',evidence.small.seed,evidence.small.kind,evidence.small.shape,'ceiling',0,0],
  slow:['Gradual changes',10300302,0,1,'ceiling',0,0],
  timer:['A biased timer',11300117,1,2,'cap1',-40,0],
  invalid:['Beyond the cost limit',11400126,0,3,'cap1',0,80]
};
const label=id=>id.startsWith('cap')?'Gap cap '+id.slice(3):id==='tuned'?'Fixed '+rules.tuned.reserve:names[id];
const options=list=>list.map(([v,s])=>`<option value="${v}">${s}</option>`).join('');
const indexed=a=>options(a.map((s,i)=>[i,s]));
const describe={
  ceiling:'Budget for the largest input cost and background delay on every launch.',
  track:'Estimate the highest plausible cost from recent measurements. Assume gradual changes.',
  rolling:'Reserve for the 90th percentile of the last twelve measured prompt rates.',
  fallback:'After a surprise, use full reserve for 48 ms from the start of that step.',
  probe:'Use the first prompt reading to choose one allowance for the entire run.',
  legacy:'Keep a fixed allowance of 108 µs over the linear estimate.',
  tuned:'A constant reserve selected on a separate validation set.',
  pace:'Keep a cumulative cadence target alongside the hard gap limit.'
};
function page(){
  return `<div class="heading"><div><h1>Service drift</h1><div class="context" id="dContext"></div></div>
    <div class="tools drift-tools">
      <select id="dScene" aria-label="Drift example">${options(Object.entries(scenes).map(([id,row])=>[id,row[0]]))}<option value="custom" disabled>Edited workload</option></select>
      <button class="btn" id="dExport">${icon('download')}Export CSV</button>
    </div></div>
    <div class="d-controls bar"><button id="dSettings" class="textbtn">${icon('sliders')}Service &amp; traffic</button>
    <button id="dReset" class="textbtn">${icon('restart')}Reset</button>
    <span class="subtle push">Same jobs · Same service clock</span></div>
    <div id="dConfig" hidden class="panel">
      <div class="d-params">
      <label>Traffic<select id="dKind">${indexed(patterns)}</select></label>
      <label>Seed<input type="number" id="dSeed" min="0" max="4294967295"></label>
      <label>Rate changes<select id="dShape">${indexed(shapes)}</select></label>
      <label>Timer bias · µs<input type="number" id="dBias" min="-80" max="80"></label>
      <label>Extra burst · µs<input type="number" id="dBurst" min="0" max="120"></label>
      <label>Extra cost for B · µs<input type="number" id="dExtra" min="0" max="100"></label></div>
      <div class="bar"><span id="dHint" class="subtle"></span><button id="dApply" class="btn lime push">Run again</button></div>
    </div>
    <div class="d-main">
      <div class="panel d-stage">
        <div class="bar"><h2>Cost &amp; token gaps</h2><button class="textbtn push" id="dZoom"></button></div>
        <div id="dTotals"></div>
        <div class="bar d-legend"><span>━ Actual cost</span><span class="a">━ A estimate</span><span class="b">╌ B estimate</span><span class="negative">▰ Late gap</span></div>
        <div id="dChart" aria-label="Hidden input price, controller estimates and launch durations on a shared clock"></div>
        <div class="playback">
          <button class="play" id="dPlay" aria-label="Play both schedules">${icon('play')}</button>
          <button class="iconbtn" id="dBack" aria-label="Previous launch in A">${icon('left')}</button>
          <button class="iconbtn" id="dNext" aria-label="Next launch in A">${icon('right')}</button>
          <input id="dTime" type="range" aria-label="Service clock"><output id="dClock"></output>
        </div>
      </div>
      <aside class="panel d-side">
        <div class="bar"><h2>Compare controllers</h2></div>
        <label class="a">A · Baseline<select id="dBase">${options(Object.keys(rules).map(k=>[k,label(k)]))}</select></label>
        <label class="b">B · Challenger<select id="dAlt"><option value="cap">Limited risk</option>${options(Object.keys(rules).map(k=>[k,label(k)]))}</select></label>
        <div id="dRisk">
          <label class="bar" for="dCap">Max late gaps per run<output class="push" id="dCapValue"></output></label>
          <input id="dCap" type="range" min="0" max="7" value="1">
          <div id="dCells"></div>
        </div>
        <p class="s-note" id="dPolicy"></p>
        <div id="dFinding"></div>
        <button id="dMiss" class="btn">Next late gap in A ${icon('arrow')}</button>
        <button id="dOther" class="textbtn">Jump to first late gap in B</button>
      </aside>
    </div>
    <div class="panel d-examine"><div class="bar"><h2>Launch inspector</h2><span id="dAt" class="subtle push"></span></div>
    <div id="dReadings"></div><p class="s-copy" id="dStory"></p>
    <div class="bar d-warning"><span id="dWarning" class="subtle"></span>
    <button class="textbtn push" id="dSignal">At first warning ${icon('arrow')}</button></div></div>
    <details class="panel space s-detail"><summary>Reading the clock and the gap limit</summary>
    <p>The upper plot reveals the true prompt cost in hindsight. Each controller sees only a noisy measurement after a launch finishes. The white line shows actual cost, colored lines show the assumed upper rate. Linear fixed-budget policies have no rate estimate. Amber regions add background delay.</p>
    <p>Both lower rows use the same clock. Each bar is one launch. The thin white mark is its predicted upper duration. Dim bars have no prompt work. Red marks an excessive gap. The 1,800 µs guide is the interactive class limit. Document streams allow 2,100 µs. A long launch is safe when nobody is streaming yet.</p>
    <p>A pass requires the first token within 24 ms for chat or 48 ms for documents, plus every later gap on time. The separate pacing diagnostic tests cumulative token deadlines. Time is counted from arrival. The inspector pairs the launches running at the selected time, which may begin at different times.</p>
    <p>Limited risk reserves enough time to protect all but the remaining number of most urgent streams. Every excessive token gap spends one unit. This bound assumes a maximum input coefficient of 10 µs, a quadratic input term and at most 32 µs of background delay. Timer bias can fool the rate estimate. Extra physical delay can break the guarantee. All runs use one simulated GPU with eight slots and 160 pages.</p></details>
    <div class="panel space d-results">
      <div class="s-kicker">Frozen evidence · 03c &amp; 03d</div>
      <div class="bar"><h2>What is a faster start worth?</h2>
        <select id="dStudy" class="push" aria-label="Study comparison">
          <option value="abrupt">Gap caps · sudden jumps</option><option value="gradual">Gap caps · gradual</option>
          <option value="bias">Gap caps · biased timer</option><option value="outside">Gap caps · extra delay</option>
          <option value="primary">Controllers · gradual</option><option value="shift">Controllers · sudden jumps</option>
        </select></div>
      <p class="s-copy" id="dSummary"></p>
      <div class="d-evidence"><div><div id="dPlot"></div><div class="s-note">Mean first token in ms → &nbsp; · &nbsp; Joint success ↑</div>
      <p class="s-note">The dotted line connects the best tradeoffs on these two axes. Green dots have zero stalled requests. Select a dot or policy to run it as B on your current workload.</p></div>
      <div id="dTable" class="scrolltable"></div></div>
      <p id="dCI" class="s-note"></p>
    </div>`;
}

export function driftPage(){
  const el=$('drift');
  el.innerHTML=page();
  let scene='shock',minimal=false,seed,kind,shape,bias,extraBurst,extra,base='track',alt='cap1';
  let runs,stats,world,jobs,clock,start,end,playing=false,frame,zoom=true,view,cursor,warning;
  const capped=()=>alt.startsWith('cap');
  const cap=()=>+alt.slice(3);
  function draw(){
    const span=Math.min(end-start,zoom?48000:Infinity);
    const lo=Math.max(start,Math.min(clock-Math.round(.36*span),end-span));
    view=[lo,lo+span];
    cursor=driftChart($('dChart'),runs,world,view,t=>seek(t),warning);
    cursor(clock);
    $('dZoom').textContent=zoom?'Full run':'Focus';
    $('dZoom').hidden=end-start<=48000;
  }
  function update(){
    if(clock<view[0]||clock>view[1])draw();
    cursor(clock);
    $('dTime').value=clock;range($('dTime'));
    $('dClock').textContent=stamp(clock);
    const pair=runs.map(r=>frameAt(r,clock));
    $('dAt').textContent='At '+stamp(clock)+' · retrospective';
    $('dReadings').innerHTML=pair.map((e,i)=>{
      const who=i?'B':'A',title=who+' · '+label(i?alt:base);
      if(!e)return `<div><b>${title}</b><p class="s-note">Idle or complete</p></div>`;
      const items=[['Prompt inputs',e.input],['Streaming',e.streams],['Reserve',e.allowance+' µs'],
        ['Predicted limit',e.predicted+' µs'],['Actual',e.duration+' µs'],['Late gaps',e.broken]];
      return `<div class="${i?'b':'a'}"><div class="bar"><b>${title}</b><span class="mono push">Step ${e.step+1} · ${stamp(e.start)}</span></div>
        <div class="d-values">${items.map(([k,v])=>`<span>${k}<strong class="${(k==='Late gaps'&&e.broken)||(k==='Actual'&&e.over)?'negative':''}">${v}</strong></span>`).join('')}</div>
        <div class="s-note">${e.reason} · ${e.waiting} queued · ${e.pages}/${e.reserved} KV pages in use</div></div>`;
    }).join('');
    const [a,b]=pair;
    $('dStory').textContent=!a?'A has no running launch here.':
      (a.broken?'A exceeded the earliest active gap by '+(a.duration-Math.min(...a.emits.map(id=>runs[0].done[id]).filter(j=>j.first<a.end).map(j=>j.gap)))+' µs. ':
      a.streams?'A kept every active gap on time. ':'A had no ongoing gap to protect. ')+
      (a.over?'Its launch took '+(a.duration-a.predicted)+' µs longer than budgeted. ':'')+
      (b&&b.desired>b.budget?'B reduced its prompt budget from '+b.desired+' to '+b.budget+' tokens. ':'')+
      (b&&capped()?'B has used '+b.spent+' of '+cap()+' allowed late gaps by the end of this step.':'');
    if(capped()){
      let spent=b?.spent;
      if(spent===undefined) spent=runs[1].events.findLast(e=>e.end<=clock)?.spent??0;
      $('dCells').innerHTML=Array.from({length:7},(_,i)=>`<i class="${i<spent?'spent':i<cap()?'available':''}"></i>`).join('');
    }
  }
  function pause(){
    playing=false;cancelAnimationFrame(frame);
    $('dPlay').innerHTML=icon('play');$('dPlay').setAttribute('aria-label','Play both schedules');
  }
  function seek(t,center=false){
    pause();clock=Math.max(start,Math.min(end,Math.round(t)));
    if(center)draw();
    update();
  }
  function play(){
    if(playing)return pause();
    if(clock>=end)clock=start;
    playing=true;
    $('dPlay').innerHTML=icon('pause');$('dPlay').setAttribute('aria-label','Pause both schedules');
    const wall=performance.now(),from=clock,speed=zoom?8:(end-start)/14000;
    let last=-Infinity;
    const tick=at=>{
      if(!playing)return;
      if(at-last>=30){
        clock=Math.min(end,from+Math.round(Math.max(0,at-wall)*speed));
        update();last=at;
      }
      if(clock<end)frame=requestAnimationFrame(tick);else pause();
    };
    frame=requestAnimationFrame(tick);
  }
  function setAlt(id){
    alt=id;
    $('dAlt').value=capped()?'cap':id;
    if(capped())$('dCap').value=cap();
  }
  function run(){
    pause();tip();
    world=field(seed,shape,{bias,extraBurst});
    jobs=minimal?evidence.small.jobs:arrivals(seed,kind);
    runs=[base,alt].map((id,i)=>{
      const settings={record:true,overhead:10+(i?extra:0)};
      return id.startsWith('cap')?boundedRun(jobs,world,cap(),settings):runDrift(jobs,world,rules[id],settings);
    });
    stats=runs.map(driftScore);
    warning=runs[0].events.find(e=>e.input>0&&e.observed+e.curve>e.allowance+8);
    $('dSignal').hidden=!warning;
    $('dWarning').textContent=warning?
      `A’s first warning arrives at ${stamp(warning.end)}. The measured step exceeded its forecast by ${warning.observed+warning.curve-warning.allowance} µs, beyond the assumed ±8 µs timer error.`:
      'No completed prompt measurement in A exceeded its forecast by more than the assumed 8 µs timer error.';
    start=jobs[0].arrival;end=start+Math.max(...stats.map(s=>s.duration));
    $('dTime').min=start;$('dTime').max=end;
    $('dContext').innerHTML=`${jobs.length} requests<i></i>${minimal?'Reduced case':patterns[kind]} · ${seed}<i></i>${shapes[shape]}<i></i>Simulated${bias?' · '+bias+' µs bias':''}${extraBurst?' · +'+extraBurst+' µs bursts':''}${extra?' · B +'+extra+' µs':''}`;
    $('dRisk').hidden=!capped();$('dCapValue').textContent=$('dCap').value;
    range($('dCap'));
    $('dPolicy').textContent=capped()?'B spends one unit per excessive gap. Once the allowance is gone, every stream gets full protection within the assumed cost limit.':describe[alt];
    const [a,b]=stats,delta=b.good-a.good;
    $('dFinding').innerHTML=`<h3>${delta?'B passes '+Math.abs(delta)+(delta>0?' more':' fewer'):'Same pass count'}</h3>
      <p class="s-note">${fmt(a.gaps)} → ${fmt(b.gaps)} late gaps over the whole run.${extraBurst?' Extra delay exceeds the assumed limit.':capped()&&cap()===0?' Zero allowance protects every reply.':''}</p>`;
    $('dTotals').innerHTML=stats.map((s,i)=>`<div class="${i?'b':'a'}"><b>${i?'B':'A'} · ${label(i?alt:base)}</b>
      <strong>${s.good}<small> / ${s.n} pass</small></strong>
      <span>${s.slow} late starts · <em class="${s.stalled?'negative':''}">${s.stalled} stalled</em></span></div>`).join('');
    $('dMiss').disabled=!a.gaps;$('dOther').disabled=!b.gaps;
    const interesting=runs[0].events.find(e=>e.broken)??runs[1].events.find(e=>e.broken)??
      runs[0].events.find(e=>e.streams&&e.input);
    clock=interesting?.start??start;
    draw();update();showStudy();
  }
  function configure(){
    for(const [k,v] of Object.entries({Seed:seed,Kind:kind,Shape:shape,Bias:bias,Burst:extraBurst,Extra:extra}))
      $('d'+k).value=v;
    $('dHint').textContent=minimal?'Applying settings generates a new 64-request workload.':'The tracker assumes gradual changes. Extra burst delay violates the physical limit.';
  }
  function example(key){
    scene=key;minimal=key==='pair';zoom=true;
    const [,s,k,h,id,err,burst]=scenes[key];
    seed=s;kind=k;shape=h;bias=err;extraBurst=burst;extra=0;
    $('dScene').value=key;$('dConfig').hidden=true;
    $('dBase').value=base='track';setAlt(id);
    $('dStudy').value=({pair:'shift',slow:'primary',timer:'bias',invalid:'outside'})[key]??'abrupt';
    configure();run();
  }

  function pick(id) {
    setAlt(id);run();
    $('drift').scrollIntoView({block:'start'});
  }
  function showStudy(){
    const key=$('dStudy').value,follow=!!limited[key],group=limited[key]??evidence.drift.out[key];
    const scores=Object.fromEntries(Object.entries(group.scores).filter(([id])=>id!=='plus5')
      .map(([id,s])=>[id,{...s,label:label(id)}]));
    const rows=Object.entries(scores).sort((a,b)=>b[1].good-a[1].good);
    $('dTable').innerHTML=`<table><thead><tr><th>Controller</th><th>Both</th><th>Stalled</th><th>Mean start</th></tr></thead>
      <tbody>${rows.map(([id,s])=>`<tr data-d-rule="${id}" class="${alt===id?'chosen':''}"><td><button>${s.label} ↗</button></td>
      <td>${s.passRate.toFixed(2)}%</td><td class="${s.stalled?'negative':'positive'}">${fmt(s.stalled)}</td>
      <td>${s.meanFirst.toFixed(3)} ms</td></tr>`).join('')}</tbody></table>`;
    for(const row of $('dTable').querySelectorAll('[data-d-rule]'))row.onclick=()=>pick(row.dataset.dRule);
    const diff=follow?group.primary:group.contrast;
    const ref=follow?'Gap cap 1 vs Rate bound':'Rate bound vs Full reserve';
    const ci=follow?diff.interval:diff.passCI;
    const why={
      primary:'Under gradual changes, tracking met the safety target. Its gain fell short of the 0.25-point minimum set before testing.',
      shift:'The same tracker assumes gradual changes. Sudden jumps caused interruptions even when starts got faster.',
      abrupt:'One allowed late gap saved many replies against unrestricted tracking. Full reserve still passed more requests.',
      gradual:'On gradual changes, a strict cap gave up most of the speed gain. All six rules kept gaps on time.',
      bias:'A biased timer misled the rate estimate. The physical limit still held, so each gap cap held too.',
      outside:'An extra 80 µs of background delay broke the physical assumption. The one-gap cap failed in '+limited.outside.scores.cap1.breaches+' of '+limited.outside.scores.cap1.episodes+' runs.'
    };
    $('dSummary').textContent=why[key];
    $('dCI').textContent=`${ref} · ${diff.gain>0?'+':''}${diff.gain.toFixed(2)} percentage points (paired 95% interval ${ci[0].toFixed(2)} to ${ci[1].toFixed(2)}). ${fmt(scores.track.n)} requests per controller. These study results stay fixed when the replay changes.`;
    frontier($('dPlot'),scores,alt,pick);
  }
  $('dSettings').onclick=()=>{pause();configure();$('dConfig').hidden=!$('dConfig').hidden;};
  $('dApply').onclick=()=>{
    minimal=false;seed=value('dSeed');shape=+$('dShape').value;kind=+$('dKind').value;
    bias=value('dBias');extraBurst=value('dBurst');extra=value('dExtra');
    $('dConfig').hidden=true;$('dScene').value='custom';run();
  };
  $('dStudy').onchange=showStudy;
  $('dBase').onchange=()=>{base=$('dBase').value;run();};
  $('dAlt').onchange=()=>{setAlt($('dAlt').value==='cap'?'cap'+$('dCap').value:$('dAlt').value);run();};
  $('dCap').oninput=()=>{setAlt('cap'+$('dCap').value);run();};
  $('dScene').onchange=()=>example($('dScene').value);
  $('dReset').onclick=()=>example(scene);
  $('dPlay').onclick=play;
  $('dBack').onclick=()=>seek(runs[0].events.findLast(e=>e.start<clock)?.start??start);
  $('dNext').onclick=()=>seek(runs[0].events.find(e=>e.start>clock)?.start??end);
  $('dMiss').onclick=()=>seek((runs[0].events.find(e=>e.broken&&e.start>clock)??runs[0].events.find(e=>e.broken)).start,true);
  $('dOther').onclick=()=>seek(runs[1].events.find(e=>e.broken).start,true);
  $('dSignal').onclick=()=>seek(warning.end,true);
  $('dZoom').onclick=()=>{zoom=!zoom;draw();};
  $('dTime').oninput=()=>seek(+$('dTime').value);
  $('dExport').onclick=()=>{
    const cols=['step','start','end','input','streams','waiting','pages','reserved','upper','z','delay','nominal','allowance','predicted','duration','limit','curve','observed','broken','late','pace','spent'];
    const rows=[['side','controller','seed','shape','traffic','bias_us','extra_burst_us','overhead_us',...cols]];
    runs.forEach((r,i)=>r.events.forEach(e=>rows.push([i?'B':'A',i?alt:base,seed,shape,minimal?'reduced':kind,bias,extraBurst,10+(i?extra:0),...cols.map(k=>e[k]??'')])));
    download('batch-window-drift.csv',rows.map(r=>r.join(',')).join('\n')+'\n','text/csv');
  };
  example('shock');
  const resize=new ResizeObserver(()=>{if(!el.hidden){draw();showStudy();}});
  resize.observe($('dChart'));resize.observe($('dPlot'));
  return ()=>{pause();tip();resize.disconnect();};
}
