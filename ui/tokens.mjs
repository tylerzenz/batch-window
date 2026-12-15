import {tokenTraffic,tokenSim} from '../src/tokens.mjs';
import {parseTrace,tracePages} from '../src/trace.mjs';
import {windowPanel} from './windows.mjs';
import {$,fmt,percent,icon,svg,text,line,rect,palette,range,tip,bounded,value,randomSeed} from './shared.mjs';

const labels=['Closed batches','Continuous'];
const slider=(id,title,min,max,step,v)=>`<label class="slider"><span>${title}<output id="${id}Out"></output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
export function tokenPage() {
  $('tokens').innerHTML=`<div class="heading"><div><h1>Token lab</h1><div class="context"><span id="tokenCount"></span><i></i>Chunked prefill<i></i>Paged KV cache<i></i>Simulated GPU</div></div>
    <div class="tools trace-tools"><select id="tokenSource" aria-label="Traffic source"><option value="synthetic">Synthetic traffic</option><option value="azure">Azure · Code</option><option value="local" disabled>Local trace</option></select>
    <select id="traceChoice" aria-label="Azure replay length" hidden>${Array.from({length:12},(_,i)=>`<option value="${i}">Window ${i+1} · 128</option>`).join('')}<option value="all">All 1,536 requests</option></select>
    <input type="file" accept=".csv,text/csv" id="traceFile" hidden>
    <button class="btn" id="traceOpen">Import CSV</button>
    <button class="btn" id="again">${icon('dice')}New traffic</button></div></div>
    <div id="traceWarning" role="alert" class="negative" hidden></div>
    <div id="traceInfo" hidden></div>
    <div class="layout"><div class="panel tokenView">
    <div class="bar"><h2>Worker activity</h2><div class="switch push" id="mode"><button class="active" data-mode="active">Sequences</button><button data-mode="pages">KV pages</button></div></div>
    <div id="gpuTracks"></div>
    <div class="playback"><button id="gpuPlay" class="play" aria-label="Play GPU timeline">${icon('play')}</button>
      <input type="range" id="gpuProgress" aria-label="GPU time" min="0" max="100" value="0"><span class="mono" id="gpuTime"></span></div>
    </div>
    <aside class="panel controls"><div class="bar"><h2>${icon('cpu')}Cluster</h2><button class="textbtn" id="resetGpu">${icon('restart')}Reset</button></div>
      <div class="pair"><label>Seed<input id="tokenSeed" type="number" min="0" max="4294967295" value="700000"></label>
      <label>GPUs<select id="gpus"><option>1</option><option selected>2</option><option>3</option><option>4</option></select></label></div>
      ${slider('spacing','Mean arrival gap',1,32,1,4)}
      ${slider('slots','Slots per GPU',1,16,1,8)}
      ${slider('pages','KV pages per GPU',40,320,8,160)}
      <label>Prefill tokens per iteration<select id="chunk"><option>32</option><option>64</option><option selected>128</option><option>256</option><option>512</option></select></label>
      <p class="mini">Each page stores 16 tokens. Every request reserves enough space for its prompt and up to <span id="tokenLimit"></span> output tokens.</p>
    </aside></div>
    <div class="panel"><div class="bar"><h2>Token performance</h2><span class="tag" id="gpuVerdict"></span></div>
    <div id="gpuStats" class="stats"></div><p id="traceLast" class="s-copy" hidden></p></div>
    <section class="panel space" id="traceWindows" hidden></section>
    <details class="panel s-detail space"><summary>CSV format, limits &amp; Azure trace credit</summary>
    <p>Import numeric metadata only, with header <code>ArrivalUs,ContextTokens,GeneratedTokens</code>. The Azure UTC timestamp schema also works. Use 1–128 sorted rows over at most one hour, 1–8,192 inputs and 1–2,048 outputs each. Maximum 524,288 total inputs and 32,768 outputs. Files stay in this tab and are discarded when you leave Token lab.</p>
    <p>The sample contains the first 1,536 requests from Microsoft’s Azure LLM inference trace 2024, code workload. Line endings normalized, first timestamp shifted to zero on replay. The sample has no GPU timings. The common 2,048-token output reservation is an experiment setting. The original service limits are unknown.</p>
    <p>Jovan Stojkovic, Chaojie Zhang, Íñigo Goiri, Josep Torrellas and Esha Choukse, DynamoLLM, HPCA 2025 · arxiv.org/abs/2408.00741. Source github.com/Azure/AzurePublicDataset, AzureLLMInferenceDataset2024.md · CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/</p></details>
    <div class="split space"><div class="panel prose">
    <h2>How to read the tracks</h2>
    <p><b>Closed batches</b> admit new requests only when every sequence in that group has finished. <b>Continuous batching</b> fills vacant slots at the next iteration. Both draw from one FIFO queue and use identical jobs.</p>
    <p>Choose KV pages to see pages occupied during each iteration. A dotted line shows reserved capacity. Hover for per-iteration details. TTFT measures time from arrival to the first generated token.</p>
    <p>These timings are assumptions. An iteration takes 650 μs plus 9 μs per input token processed, 55 μs per generated token and 2 μs per occupied page. No hardware was profiled.</p></div>
    <div id="gpuSweep" class="panel prose"></div></div>`;
  let cfg,runs,duration,t,mode='active',frame,playing=false,local=null,closed=false;
  const stop=()=>{
    playing=false;cancelAnimationFrame(frame);
    $('gpuPlay').innerHTML=icon('play');
    $('gpuPlay').setAttribute('aria-label','Play GPU timeline');
  };
  function update() {
    $('gpuTime').textContent=`${fmt(Math.round(t/1000))} / ${fmt(Math.round(duration/1000))} ms`;
    $('gpuProgress').value=Math.round(t);
    range($('gpuProgress'));
    for(let i=0;i<2;i++){
      const n=runs[i].done.filter(j=>j.end<=t).length;
      $('complete'+i).textContent=n+' / '+runs[i].done.length+' completed';
      const w=$('track'+i).clientWidth;
      $('marker'+i).setAttribute('transform',`translate(${54+(w-64)*t/duration} 0)`);
    }
  }
  function draw() {
    const max=mode==='active'?cfg.slots:cfg.pages;
    $('gpuTracks').innerHTML=labels.map((name,i)=>`<div class="bar"><h3 style="color:${palette[i]}">${name}</h3><span class="mono push" id="complete${i}"></span></div>
      <div class="track" id="track${i}"></div>`).join('');
    runs.forEach(({gpus},id)=>{
      const el=$('track'+id),w=el.clientWidth,h=el.clientHeight,L=54,R=w-10;
      const row=(h-24)/gpus.length;
      const x=ms=>+(L+ms/duration*(R-L)).toFixed(2);
      const c=palette[id];
      let code='';
      const n=w<500?3:6;
      for(let k=0;k<=n;k++) {
        const px=x(duration*k/n);
        code+=line(px,0,px,h-21,'#2c3340');
        code+=text(px,h-5,Math.round(duration*k/n/1000)+' ms',k===n?'end':k===0?'start':'middle');
      }
      gpus.forEach(({ticks},j)=>{
        const bot=row*(j+1)-5;
        const y=v=>+(bot-v*(row-10)/max).toFixed(2);
        code+=rect(L,y(max),R-L,row-10,'#1c212b','rx="3"');
        code+=text(0,bot-row/2+7,'GPU '+j);
        function curve(field) {
          let d='M'+L+','+bot,prev=0,old=0;
          for (const tick of ticks) {
            if(tick.start!==prev) d+='H'+x(prev)+'V'+bot;
            if(tick[field]!==old || tick.start!==prev) d+='H'+x(tick.start)+'V'+y(tick[field]);
            prev=tick.end;old=tick[field];
          }
          return d+'H'+x(prev)+'V'+bot;
        }
        code+=`<path d="${curve(mode)}" fill="${c}" fill-opacity=".32" stroke="${c}" stroke-width="1.25" stroke-linejoin="round"/>`;
        if(mode==='pages') code+=`<path d="${curve('reserved')}" stroke="${c}" stroke-dasharray="3 3" stroke-opacity=".8" fill="none"/>`;
      });
      code+=`<g id="marker${id}">${line(0,0,0,h-21,'white')}<path d="M-4 0h8l-4 5z" fill="white"/></g>`;
      el.innerHTML=svg(w,h,code);
      const clock=e=>bounded((e.clientX-el.getBoundingClientRect().left-L)/(R-L)*duration,duration);
      el.onpointermove=e=>{
        const k=bounded(Math.floor((e.clientY-el.getBoundingClientRect().top)/row),gpus.length-1);
        const at=clock(e);
        const tick=gpus[k].ticks.find(z=>z.start<=at && z.end>at);
        tip(e,`GPU ${k} · ${fmt(at/1000)} ms`+(tick?`<div>Running <b>${tick.active} / ${cfg.slots}</b></div>
          <div>Prefill / decode <b>${tick.prefill} / ${tick.decode}</b></div><div>KV used <b>${tick.pages} / ${cfg.pages}</b></div>
          <div>Reserved <b>${tick.reserved}</b></div>`:'<div>Idle</div>'));
      };
      el.onpointerleave=()=>tip();
      el.onclick=e=>{stop();t=clock(e);update();};
    });
    update();
  }
  function compute() {
    stop();
    for(const id of ['pages','slots','spacing']) {
      $(id+'Out').textContent=$(id).value+(id==='spacing'?' ms':'');range($(id));
    }
    cfg={pages:+$('pages').value,slots:+$('slots').value,chunk:+$('chunk').value,gpus:+$('gpus').value};
    const source=$('tokenSource').value;
    const trace=source==='azure'?chooseWindow($('traceChoice').value):source==='local'?local:null;
    const jobs=trace?trace.jobs:tokenTraffic(value('tokenSeed'),96,+$('spacing').value);
    $('tokenCount').textContent=fmt(jobs.length)+' requests';
    $('tokenLimit').textContent=fmt(jobs[0].limit);
    $('traceInfo').hidden=$('traceLast').hidden=!trace;
    if(trace) $('traceInfo').textContent=`${source==='azure'?'Azure · Code · May 10, 2024':'Local CSV · '+trace.schema}  ·  ${(trace.span/1e6).toFixed(3)} s of traffic  ·  ${fmt(trace.input)} input and ${fmt(trace.output)} output tokens  ·  Simulated service times`;
    runs=[false,true].map(open=>tokenSim(jobs,cfg,open));
    if(trace){
      const [a,b]=runs.map(r=>r.done.at(-1));
      $('traceLast').textContent=`The last request to finish sets the throughput denominator. Closed batches finish with #${a.id+1} at ${fmt(a.end/1000)} ms. Continuous admission finishes with #${b.id+1} at ${fmt(b.end/1000)} ms. Both produce ${fmt(trace.output)} tokens.`;
    }
    duration=Math.max(...runs.map(r=>r.duration));
    t=0;
    $('gpuProgress').max=duration;
    const delta=runs[1].tokensPerSec/runs[0].tokensPerSec-1;
    $('gpuVerdict').textContent=`${delta>0?'+':''}${percent(delta)} output throughput`;
    $('gpuVerdict').className='tag '+(delta>0?'positive':delta<0?'negative':'');
    $('gpuStats').innerHTML=[['Output tokens / s',r=>fmt(Math.round(r.tokensPerSec))],['P95 TTFT · ms',r=>fmt(r.p95First)],
      ['P95 completion · ms',r=>fmt(r.p95)],['GPU busy fraction',r=>percent(r.utilization)]].map(([name,get])=>
        `<div class="stat"><div class="subtle">${name}</div><div class="big">${runs.map(r=>'<strong>'+get(r)+'</strong>').join(icon('arrow'))}</div></div>`).join('');
    draw();
  }
  $('gpuSweep').innerHTML=`<h2>Synthetic load sensitivity</h2><p>Mean output tokens per second over 64 matched traces per setting, with eight slots, 160 pages and 128 prefill tokens. These results stay fixed as you explore.</p>
    <div class="scrolltable"><table><thead><tr><th>Gap</th><th>GPUs</th><th>Closed</th><th>Continuous</th><th>Gain</th></tr></thead>
      <tbody>${evidence.tokens.map(r=>`<tr><td>${r.spacing} ms</td><td>${r.gpus}</td><td>${fmt(Math.round(r.closed.speed))}</td><td>${fmt(Math.round(r.continuous.speed))}</td><td class="positive">${percent(r.continuous.speed/r.closed.speed-1)}</td></tr>`).join('')}</tbody></table></div>`;
  $('gpuPlay').onclick=()=>{
    if(playing) return stop();
    if(t>=duration) t=0;
    playing=true;
    $('gpuPlay').innerHTML=icon('pause');
    $('gpuPlay').setAttribute('aria-label','Pause GPU timeline');
    let prev=performance.now();
    const tick=now=>{
      t=Math.min(duration,t+duration*(now-prev)/10000);prev=now;update();
      if(t<duration) frame=requestAnimationFrame(tick);else stop();
    };
    frame=requestAnimationFrame(tick);
  };
  $('gpuProgress').oninput=()=>{stop();t=+$('gpuProgress').value;update();};
  $('mode').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
    mode=btn.dataset.mode;
    $('mode').querySelectorAll('button').forEach(b=>b.classList.toggle('active',btn===b));
    draw();
  });
  $('again').onclick=()=>{$('tokenSeed').value=randomSeed();compute();};
  function setSource(){
    const external=$('tokenSource').value!=='synthetic';
    $('traceWindows').hidden=$('traceChoice').hidden=$('tokenSource').value!=='azure';
    $('again').hidden=$('tokenSeed').disabled=$('spacing').disabled=external;
    $('tokenSeed').closest('label').hidden=$('spacing').closest('label').hidden=external;
    $('traceWarning').hidden=true;
    const pages=$('pages');
    pages.min=external?640:40;pages.max=external?4096:320;
    pages.step=external?64:8;pages.value=external?tracePages:160;
    compute();
  }
  const chooseWindow=windowPanel(index=>{
    $('traceChoice').value=index;
    $('gpus').value=2;$('chunk').value=128;$('slots').value=8;
    setSource();window.scrollTo(0,0);
  });
  $('traceChoice').onchange=compute;
  $('tokenSource').onchange=setSource;
  $('traceOpen').onclick=()=>{stop();$('traceFile').click();};
  $('traceFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';
    if(!f)return;
    try{
      if(f.size>65536)throw Error('Limit each file to 64 KiB.');
      const next=parseTrace(await f.text());
      if(closed)return;
      local=next;
      $('tokenSource').querySelector('[value=local]').disabled=false;
      $('tokenSource').value='local';setSource();
    }catch(error){
      if(closed)return;
      $('traceWarning').textContent=error.message+' Keeping the previous run.';
      $('traceWarning').hidden=false;
    }
  };
  $('resetGpu').onclick=()=>{
    for(const [id,v] of Object.entries({tokenSeed:700000,chunk:128,gpus:2,slots:8,spacing:4})) $(id).value=v;
    setSource();
  };
  for(const id of ['chunk','gpus','tokenSeed']) $(id).onchange=compute;
  for(const id of ['pages','slots','spacing']) $(id).oninput=compute;
  compute();
  const observer=new ResizeObserver(draw);
  observer.observe($('gpuTracks'));
  return ()=>{closed=true;stop();observer.disconnect();local=null;$('tokens').replaceChildren();};
}
