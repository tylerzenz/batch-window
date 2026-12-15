import {memorySim} from '../src/memory/engine.mjs';
import {regimes,memoryTraffic} from '../src/memory/traffic.mjs';
import {$,icon,range,download,randomSeed,fmt,tip} from './shared.mjs';
import {pressurePanel} from './pressure.mjs';

const names={reserve:'Full reserve',eager:'Next token',fixed:'Fixed 48',feedback:'Feedback',prefix:'Shared reserve',shared:'Shared feedback'};
const ms=x=>(x/1000).toFixed(2)+' ms';
const label=i=>'#'+(i+1);
const color=i=>['#ae9bff','#79d5ff','#ffb783','#bdee75','#f696c7','#79e0c9','#8ba4ff','#f5db75'][i%8];
const paramOptions=Object.entries(names).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
const panes=['A','B'];
function markup(){
  return `<div class="heading">
    <div><h1>KV cache replay</h1>
      <div class="context"><b>Synthetic worker</b><i></i>8 slots<i></i>36 ms first token<i></i>2 ms between tokens</div></div>
    <div class="tools"><select id="mCase" aria-label="Replay example">
      <option value="page">One page too many</option><option value="branch">Choose the eviction</option>
      <option value="reuse">The shared prompt</option><option value="shift">A change in traffic</option><option value="custom">Custom workload</option></select>
      <button class="btn" id="mExport">${icon('download')}Export CSV</button></div>
  </div>
  <div id="mStory" class="panel"></div>
  <div class="m-duel">${panes.map(k=>`<button id="mRun${k}" data-run="${k}" class="panel"></button>`).join('')}</div>
  <div class="m-grid">
    <div class="panel m-stage">
      <div class="bar"><h2>Physical pages</h2><div class="mono" id="mCount"></div>
        <div class="m-key push"><span><i class="m-live"></i>Active</span><span><i class="m-multi"></i>Shared</span><span><i class="m-idle"></i>Cached</span><span><i></i>Free</span></div>
      </div>
      <div id="mMap" role="group" aria-label="Physical KV cache at end of launch, before release"></div>
      <div id="mPageNote" class="subtle"></div><div id="mActive"></div>
      <div class="bar m-timeline"><h3>Pages in use</h3><div class="m-key"><span><i class="m-marker"></i>Eviction</span><span><i class="m-restore"></i>Rebuild</span></div><span id="mTime" class="push mono"></span></div>
      <div id="mPlot"></div>
      <div class="bar m-scrub">
        <button class="play" id="mPlay" aria-label="Play launches"></button>
        <button class="iconbtn" id="mRestart" title="First launch" aria-label="First launch">${icon('restart')}</button>
        <button class="iconbtn" id="mPrev" aria-label="Previous launch">${icon('left')}</button>
        <button class="iconbtn" id="mNext" aria-label="Next launch">${icon('right')}</button>
        <input id="mStep" type="range" min="0" aria-label="Launch number"><span class="mono" id="mNumber"></span>
        <select id="mSpeed" aria-label="Playback speed"><option value="460">0.5×</option><option value="230" selected>1×</option><option value="55">4×</option></select>
      </div>
      <div class="bar m-jumps"><span>Jump to</span><button id="mFault">Eviction</button><button id="mRecovery">Rebuild</button><button id="mGap">Late gap</button><button id="mReuse">Prefix hit</button></div>
    </div>
    <aside class="panel m-side"><div class="bar"><h2>Launch inspector</h2><span class="mono push" id="mClock"></span></div>
      <div id="mEvent"></div><div id="mBranch"></div><div class="separator"></div>
      <div class="bar"><h3>Configuration</h3><button class="textbtn push" id="mReset">${icon('restart')} Reset</button></div>
      ${panes.map(k=>`<div class="m-config"><label>Policy ${k}<select id="mPolicy${k}">${paramOptions}</select></label>
        <label class="slider"><span>Pages <output id="mOut${k}"></output></span><input aria-label="Pages ${k}" type="range" id="mPages${k}" min="22" max="128"></label></div>`).join('')}
      <div class="pair"><label>Tokens per page<select id="mSize"><option>8</option><option selected>16</option><option>32</option></select></label>
      <label>Rebuild cost<select id="mCost"><option value="1">1×</option><option value="3">3×</option><option value="6">6×</option></select></label></div>
      <details id="mInputs"><summary>Workload &amp; cache settings</summary>
        <label>Traffic<select id="mRegime"><option value="-1">Reduced example · 12 requests</option>${regimes.map((v,i)=>`<option value="${i}">${v}</option>`).join('')}</select></label>
        <label>Seed<span class="field"><input type="number" id="mSeed" required min="0" max="4294967295">
          <button class="iconbtn" id="mRandom" aria-label="Random workload">${icon('dice')}</button></span></label>
        <label class="check"><input type="checkbox" id="mKeep" checked>Keep unused prefixes until needed</label>
        <p class="m-copy">The minimum capacity fits the largest declared prompt and output limit. Changing the page size can raise this minimum.</p>
      </details>
    </aside>
  </div>
  <div class="panel m-requests"><div class="bar"><h2>Follow one reply</h2><select class="push" id="mJob" aria-label="Inspect reply"></select></div>
    <div id="mTrack"></div><div id="mDetail" class="m-copy"></div>
    <details><summary>How the replay works</summary><p class="m-copy">Each page holds part of the key and value state needed to produce the next token. The map shows physical slots after this launch writes its tokens, before finished requests release their pages. A number is a request ID. Stripes mark pages read by several requests. Click any page to see its readers or choose a request to outline its pages.</p>
      <p class="m-copy">Full reserve promises the public maximum of 128 output tokens. Next token and Fixed 48 promise smaller amounts. Feedback starts with four lengths of 32 and uses the median of up to 16 completed replies. It increases the allowance after eviction. The shared variants can reuse complete prefix pages with matching keys. An evicted request rebuilds missing context before continuing, with every deadline still running.</p>
      <p class="m-copy">The curves, final scores and reply timelines use the complete recording. Policies observe only arrivals so far, public limits and emitted tokens. This is a simulated cache with synthetic costs. No model runs on your machine.</p>
    </details>
  </div><div id="mEvidence" class="panel"></div>`;
}

export function memoryPage(){
  const host=$('memory'),cases=evidence.memoryCases;
  host.innerHTML=markup();
  pressurePanel(replayExample);
  let runs,settings,jobs,view='B',pos=0,selected=null,focus=null,edit=null,timer=null,initial='';
  const run=()=>runs[view],event=()=>run().events[pos];
  const jumps={mFault:e=>e.faults.length,mRecovery:e=>e.extra,mGap:e=>e.late.length,mReuse:e=>e.hits};
  const put=(k,v)=>{$(k).value=v;};
  function preset(key){
    const f=cases.fork;
    const [seed,r,a,b,p,q]=({
      page:[cases.full.seed,-1,'shared','shared',40,41],
      branch:[f.seed,f.regime,'eager','eager',48,48],
      reuse:[cases.win,cases.win%4,'feedback','shared',64,64],
      shift:[18400002,6,'reserve','shared',128,64],
      custom:[23000001,1,'reserve','feedback',64,64]
    })[key];
    initial=key;
    put('mCase',key);put('mSeed',seed);put('mRegime',r);
    put('mPolicyA',a);put('mPolicyB',b);
    put('mSize',16);put('mCost',1);$('mKeep').checked=true;
    for(const k of panes){$('mPages'+k).min=1;put('mPages'+k,k==='A'?p:q);}
    view='B';edit=null;
    $('mInputs').open=key==='custom';
    refresh(key);
  }
  function replayExample({seed,regime,index},outcome){
    initial=()=>replayExample({seed,regime,index},outcome);
    put('mPolicyA','reserve');put('mPolicyB','shared');put('mSize',16);
    put('mPagesA',128);put('mPagesB',64);put('mCost',1);
    $('mKeep').checked=true;$('mInputs').open=false;view='B';
    put('mSeed',seed);put('mRegime',regime);change();
    focus=index;
    const l=runs.A.done[index],r=runs.B.done[index];
    const step=run().events.findIndex(e=>outcome==='gain'?e.admitted===index:e.faults.some(f=>f.id===index));
    if(step<0)throw Error('Missing paired outcome');
    seek(step);track();
    $('mStory').innerHTML=`${icon('layers')}<div><strong>${label(index)} ${outcome==='gain'?'gained':'lost'} a pass.</strong> From A to B, first token ${ms(l.first-l.arrival)} → ${ms(r.first-r.arrival)}. Worst gap ${ms(l.worst)} → ${ms(r.worst)}. Selected from the half-cache study, seed ${seed}.</div>`;
    window.scrollTo(0,0);
  }
  function pause(){
    clearInterval(timer);timer=null;
    $('mPlay').innerHTML=icon('play');$('mPlay').setAttribute('aria-label','Play launches');
  }
  function refresh(key){
    pause();tip();selected=null;
    const size=+$('mSize').value,regime=+$('mRegime').value;
    $('mSeed').disabled=regime<0;
    jobs=regime<0?cases.reduced.jobs:memoryTraffic(+$('mSeed').value,regime);
    const min=Math.ceil(Math.max(...jobs.map(j=>j.prompt+j.limit))/size);
    settings={};runs={};
    for(const k of panes){
      const slider=$('mPages'+k);
      slider.min=min;
      const pages=+slider.value;
      range(slider);$('mOut'+k).textContent=pages;
      const name=$('mPolicy'+k).value,{rule,sharing}=evidence.memoryRules[name];
      const config={pages,size,recovery:+$('mCost').value,sharing,retain:$('mKeep').checked};
      settings[k]={name,...config};
      runs[k]=memorySim(jobs,rule,config,{record:true,edit:k==='B'?edit:null});
      if(runs[k].status!=='ok')throw Error('Page slider below public limit');
    }
    const events=run().events;
    let at=events.findIndex(jumps.mFault);
    if(key==='reuse')at=events.reduce((best,e)=>e.shared>events[best].shared?e.step:best,0);
    if(key==='branch')at=cases.fork.step;
    if(edit)at=events.findIndex(e=>e.faults.some(f=>f.index===edit.fault));
    if(at<0)at=events.reduce((best,e)=>e.pinned>events[best].pinned?e.step:best,0);
    pos=at;
    focus=events[at].faults[0]?.id??events[at].active.at(-1).id;
    $('mJob').innerHTML=jobs.map(j=>`<option value="${j.id}">Request ${label(j.id)}</option>`).join('');
    compare(key);switchView(view,pos);
  }
  function compare(key){
    const a=runs.A.metrics,b=runs.B.metrics;
    const lead={
      page:['One more page cost a deadline.','With 41 pages, #12 started 17.15 ms earlier. Eviction then opened an 11.11 ms gap. At 40 pages, all twelve replies passed. This is a selected, reduced example.'],
      branch:['Which reply should give up its pages?','Both runs start identical. At launch 114, choose #17 instead of #21 for B and see who benefits. Earlier launches stay fixed.'],
      reuse:['Many readers, one prefix.','Compare the same feedback rule with and without sharing. Striped pages serve several replies at once. This example was selected for a large win.'],
      shift:['When reuse dries up.','Half the cache now competes against longer replies and changing prefixes. Check the stall count alongside passes.']
    }[key];
    const delta=b.good-a.good;
    const title=edit?'One eviction changed.':lead?.[0]??'Same requests, two runs.';
    const story=edit||!lead?`B ${delta===0?'matches A on passes':'has '+Math.abs(delta)+(delta>0?' more':' fewer')+' pass'+(Math.abs(delta)===1?'':'es')+' than A'} and stalls ${b.stalled} of ${b.n} replies. ${edit?'The alternate choice is active in B.':'Select a run to inspect it.'}`:lead[1];
    $('mStory').innerHTML=`${icon('layers')}<div><strong>${title}</strong> ${story}</div>`;
    for(const k of panes){
      const s=settings[k],m=runs[k].metrics;
      const entry=(v,t)=>`<span><b>${v}</b><small>${t}</small></span>`;
      $('mRun'+k).innerHTML=`<strong>${k}</strong><span class="m-name"><b>${names[s.name]}</b><small>${s.pages} pages${k==='B'&&edit?' · edited':''}</small></span>${entry(m.good+'/'+m.n,'Passed')}${entry(m.stalled,'Stalled')}${entry(m.evictions,'Evicted')}${entry(fmt(m.hits*s.size),'Reused tokens')}`;
    }
  }
  function switchView(k,index){
    pause();view=k;pos=index;selected=null;
    for(const key of panes)$('mRun'+key).setAttribute('aria-pressed',key===k);
    $('mStep').max=run().events.length-1;
    const events=run().events,end=events.at(-1).end,start=events[0].start,span=end-start;
    const x=t=>1000*(t-start)/span,y=e=>95-89*e.pinned/settings[k].pages;
    const path=events.map(e=>`H${x(e.start)}V${y(e)}H${x(e.end)}V95`).join('');
    const edge=events.map((e,i)=>`${i&&events[i-1].end!==e.start?'V95':''}H${x(e.start)}V${y(e)}H${x(e.end)}`).join('');
    const markers=events.map(e=>e.faults.length||e.extra?`<path d="M${x(e.start)} 0v98" stroke="${e.faults.length?'var(--red)':'#79d5ff'}" stroke-width="2" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`:'').join('');
    $('mPlot').innerHTML=`<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 6H1000M0 50H1000M0 95H1000" stroke="#363d49" stroke-dasharray="4 4"/>
      <path fill="var(--${k.toLowerCase()})" opacity=".16" d="M0 95${path}Z"/>
      <path fill="none" stroke="var(--${k.toLowerCase()})" stroke-width="1.7" vector-effect="non-scaling-stroke" d="M0 95${edge}"/>
      ${markers}</svg><i id="mCursor"></i>`;
    $('mPlot').onclick=e=>{
      const box=$('mPlot').getBoundingClientRect();
      seek(clockIndex(start+span*(e.clientX-box.left)/box.width,k));
    };
    for(const [id,f] of Object.entries(jumps))$(id).disabled=!events.some(f);
    draw();track();
  }
  function clockIndex(t,k){
    const step=runs[k].events.findIndex(e=>e.end>t);
    return step<0?runs[k].events.length-1:step;
  }
  function seek(index,auto=false){
    if(!auto)pause();
    tip();
    selected=null;pos=Math.max(0,Math.min(index,run().events.length-1));
    draw();
  }
  function draw(){
    const e=event(),s=settings[view],events=run().events;
    put('mStep',pos);range($('mStep'));
    $('mNumber').textContent=(pos+1)+' / '+events.length;
    $('mPrev').disabled=!pos;$('mNext').disabled=pos===events.length-1;
    $('mTime').textContent=ms(e.start)+' → '+ms(e.end);
    $('mCursor').style.left=100*(e.start-events[0].start)/(events.at(-1).end-events[0].start)+'%';
    $('mCount').textContent=view+' · '+e.pinned+' / '+s.pages+' active';
    $('mClock').textContent='Step '+(pos+1);
    map(e,s);
    const f=e.faults[0],emit=e.late.length;
    const reason={commitment:'Short by '+e.denied+' committed pages',prompt:'Prompt still running',slots:'All slots occupied',drain:'Waiting for a completion'};
    const title=f?'Evicted '+e.faults.map(x=>label(x.id)).join(', '):emit?'Late gap for '+e.late.map(label).join(', '):e.extra?'Rebuilding '+label(e.admitted):e.admitted!==null?'Admitted '+label(e.admitted):reason[e.reason]||'Streaming tokens';
    const body=f?`The launch needed ${f.short} more page${f.short===1?'':'s'}. ${label(f.anchor)} is protected. ${label(f.id)} gave up ${f.context} tokens of context. The map shows the result.`:
      emit?'A gap exceeded 2 ms. Follow the affected request below.':
      `${e.part} input tokens · ${e.decode} outputs · ${e.hits} prefix hits · ${e.extra} rebuilt tokens`;
    $('mEvent').innerHTML=`<h3 class="${f||emit?'m-bad':'m-ok'}">${title}</h3><p>${body}</p>
      <div class="m-trio"><span>${e.queue.length}<small>Waiting</small></span><span>${e.shared}<small>Copies saved</small></span><span>${e.slack}<small>Unused tokens</small></span></div>`;
    const options=view==='B'&&!edit?e.faults.map(f=>`<div class="m-choice"><span>Evict in B</span>${f.candidates.map(v=>`<button data-evict="${v.id}" data-fault="${f.index}" title="${v.owned} exclusive pages" ${v.id===f.id?'disabled':''}>${label(v.id)}</button>`).join('')}</div>`).join(''):'';
    $('mBranch').innerHTML=edit?`<div class="bar"><span>B evicts ${label(edit.id)} at choice ${edit.fault+1}</span><button class="textbtn push" id="mUndo">Undo</button></div>`:options||`<span>${f?'Select B to edit its eviction.':'Output allowance · '+e.allowance+' tokens'}</span>`;
  }
  function map(e,s){
    const desc=(p,i)=>`Page ${i+1} · ${p.used}/${s.size} tokens · ${p.refs.length?p.refs.map(label).join(' + '):p.used?'cached for reuse':'free'}${p.key!==null?' · prefix '+p.key:''}`;
    const grid=$('mMap');
    grid.style.setProperty('--cols',s.pages<=50?9:s.pages<=84?12:16);
    grid.style.setProperty('--phone',s.pages<=50?7:10);
    grid.innerHTML=e.pages.map((p,i)=>{
      const n=p.refs.length,c=n?color(p.refs[0]):'#8693a7',many=n>1;
      const className=many?'m-multi':n?'m-single':p.used?'m-idle':'';
      return `<button data-page-id="${i}" aria-label="${desc(p,i)}" class="${className}${i===selected?' picked':''}${p.refs.includes(focus)?' tracked':''}" style="--fill:${p.used*100/s.size}%;--hue:${c}"><span>${many?'×'+n:n?label(p.refs[0]):p.used?'C':'·'}</span></button>`;
    }).join('');
    $('mPageNote').textContent=selected===null?`${e.cold} cached · ${s.pages-e.pinned-e.cold} free · ${e.held} pages promised but unused. Select a page for details.`:desc(e.pages[selected],selected);
    $('mActive').innerHTML=e.active.map(j=>`<button data-reply="${j.id}" style="--hue:${color(j.id)}" aria-pressed="${focus===j.id}">${label(j.id)} <span>${j.table.length}p</span></button>`).join('');
  }
  function track(){
    put('mJob',focus);
    const job=jobs[focus],end=Math.max(...panes.map(k=>runs[k].events.at(-1).end));
    const pct=t=>100*(t-job.arrival)/(end-job.arrival);
    $('mTrack').innerHTML=panes.map(k=>{
      const d=runs[k].done[focus],stamps=runs[k].outputs[focus];
      const gaps=stamps.map((t,i)=>i&&t-stamps[i-1]>2000?`<i style="left:${pct(stamps[i-1])}%;width:${pct(t)-pct(stamps[i-1])}%"></i>`:'').join('');
      const first=d.first-job.arrival;
      return `<button data-follow="${k}" style="--hue:var(--${k.toLowerCase()})" title="Jump to first admission in ${k}"><b>${k}</b>
        <span class="m-line"><em style="width:${pct(d.first)}%"></em><strong style="left:${pct(d.first)}%;width:${pct(d.last)-pct(d.first)}%"></strong>${gaps}</span>
        <span class="${first>36000?'m-bad':''}">First ${ms(first)}</span><span class="${d.worst>2000?'m-bad':''}">Gap ${ms(d.worst)}</span></button>`;
    }).join('');
    const d=runs.B.done[focus];
    $('mDetail').textContent=`From arrival at ${ms(job.arrival)}, gray shows the wait for the first token. Red marks gaps over 2 ms. Select a row to jump to admission. In B, ${label(focus)} generated ${d.output} tokens and rebuilt ${d.rebuild} after eviction.`;
  }
  function play(){
    if(timer){pause();return;}
    if(pos===run().events.length-1)seek(0);
    $('mPlay').innerHTML=icon('pause');$('mPlay').setAttribute('aria-label','Pause launches');
    timer=setInterval(()=>{
      seek(pos+1,true);
      if(pos===run().events.length-1)pause();
    },+$('mSpeed').value);
  }
  $('mPlay').onclick=play;
  $('mSpeed').onchange=()=>{if(timer){pause();play();}};
  $('mStep').oninput=e=>seek(+e.target.value);
  $('mPrev').onclick=()=>seek(pos-1);$('mNext').onclick=()=>seek(pos+1);$('mRestart').onclick=()=>seek(0);
  for(const [id,f] of Object.entries(jumps))$(id).onclick=()=>{
    const a=run().events;
    const i=a.findIndex(e=>e.step>pos&&f(e));
    seek(i<0?a.findIndex(f):i);
    const e=event();
    focus=e.faults[0]?.id??e.late[0]??e.admitted??focus;
    map(e,settings[view]);track();
  };
  for(const k of panes)$('mRun'+k).onclick=()=>switchView(k,clockIndex(event().start,k));
  $('mCase').onchange=e=>preset(e.target.value);
  $('mReset').onclick=()=>typeof initial==='function'?initial():preset(initial);
  function change(){
    put('mCase','custom');edit=null;
    if(!Number.isInteger(+$('mSeed').value)||+$('mSeed').value<0||+$('mSeed').value>4294967295||!$('mSeed').value)put('mSeed',23000001);
    refresh('custom');
  }
  for(const id of ['mPolicyA','mPolicyB','mCost','mKeep','mSize','mRegime','mSeed'])$(id).onchange=change;
  for(const k of panes)$('mPages'+k).oninput=()=>{view=k;change();};
  $('mRandom').onclick=()=>{if($('mRegime').value==='-1')put('mRegime',0);put('mSeed',randomSeed());change();};
  $('mBranch').onclick=e=>{
    const b=e.target.closest('[data-evict]');
    if(!b&&!e.target.closest('#mUndo'))return;
    edit=b?{fault:+b.dataset.fault,id:+b.dataset.evict}:null;
    view='B';refresh($('mCase').value);
  };
  $('mMap').onclick=e=>{
    const b=e.target.closest('[data-page-id]');if(!b)return;
    pause();tip();selected=+b.dataset.pageId;
    focus=event().pages[selected].refs[0]??focus;
    map(event(),settings[view]);track();
    $('mMap').children[selected].focus({preventScroll:true});
  };
  $('mMap').onpointermove=e=>{
    const b=e.target.closest('[data-page-id]');
    if(b&&e.pointerType==='mouse')tip(e,b.getAttribute('aria-label'));else tip();
  };
  $('mMap').onpointerleave=()=>tip();
  $('mActive').onclick=e=>{
    const b=e.target.closest('[data-reply]');if(!b)return;
    focus=+b.dataset.reply;selected=null;map(event(),settings[view]);track();
  };
  $('mJob').onchange=e=>{focus=+e.target.value;selected=null;map(event(),settings[view]);track();};
  $('mTrack').onclick=e=>{
    const k=e.target.closest('[data-follow]')?.dataset.follow;
    if(k)switchView(k,runs[k].events.findIndex(e=>e.admitted===focus));
  };
  $('mExport').onclick=()=>{
    const csv=['run,policy,pages,page_tokens,rebuild_cost,retain,regime,seed,edited_eviction,edited_request,launch,start_us,end_us,pinned,cached,shared_saved,slack_tokens,held,active,queued,admitted,evicted,recomputed,hits,late'];
    const ids=a=>a.map(x=>x+1).join('|');
    for(const k of panes){
      const s=settings[k],alt=k==='B'&&edit;
      for(const e of runs[k].events)csv.push([k,s.name,s.pages,s.size,s.recovery,+s.retain,$('mRegime').value,$('mSeed').value,
        alt?alt.fault+1:'',alt?alt.id+1:'',e.step+1,e.start,e.end,e.pinned,e.cold,e.shared,e.slack,e.held,
        ids(e.active.map(x=>x.id)),ids(e.queue),e.admitted===null?'':e.admitted+1,ids(e.faults.map(x=>x.id)),e.extra,e.hits,ids(e.late)].join(','));
    }
    download('kv-replay.csv',csv.join('\n')+'\n','text/csv');
  };
  preset('page');
  return ()=>{pause();tip();};
}
