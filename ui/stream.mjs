import {$,fmt,icon,download,range,value,tip,bounded} from './shared.mjs';
import {stream} from '../src/stream/engine.mjs';
import {validateReplay,timeline} from '../src/stream/replay.mjs';
import {cliffJobs,streamTraffic,trafficNames} from '../src/stream/traffic.mjs';
import {outcome,score} from '../src/stream/metrics.mjs';
import {streamDefaults} from '../src/stream/policy.mjs';
import {choicesAt,headroom,intervention,branchScore,parseWorkload} from '../src/stream/fork.mjs';
import {frameAt,strip,lanes} from './stream-chart.mjs';
import {ruleLabels,studyPanel} from './stream-evidence.mjs';
import {streamPanel} from './stream-panel.mjs';

const rules={...evidence.study.rules,...evidence.diagnostics.rules,cliff:{order:'share',cap:99}};
const examples={
  cliff:{mode:'fork',a:'cliff',b:'strict',id:0},
  hidden:{kind:3,seed:2300003,a:'adaptive',b:'strict'},
  mismatch:{kind:3,seed:2300003,a:'strict',b:'reserve',price:10},
  victory:{kind:1,seed:2300021,a:'fixed',b:'adaptive'},
  failure:{kind:0,seed:2300404,a:'fixed',b:'adaptive',id:18},
  minimal:{a:'fixed',b:'adaptive'}
};
const ms=t=>(t/1000).toFixed(3)+' ms';
function description(id) {
  const rule=rules[id];
  const ordering={share:'Share work in one FIFO pass.',fifo:'Finish the oldest prompt first.',short:'Process the shortest remaining prompt first.'};
  const safety=rule.scope==='eligible'?'Protect only streams still able to pass.':
    rule.scope==='all'?'Protect every stream.'+(rule.reserve?' Hold back 125 µs.':''):
    'Fixed budget of '+rule.cap+'.';
  return (rule.closed?'Wait for the group to finish. ':'')+safety+' '+ordering[rule.order];
}

export function decisionPage(){
  const root=$('decisions');
  root.innerHTML=streamPanel();
  let jobs,config,price,mode,base,alt,runs=[],stats=[],options=[],index=0,selected=0;
  let clock=0,start=0,end=0,zoom=true,playing=false,frame,scanFrame,cursor,view,preview=true;
  let cache=[],scenario,kind,seed,closed=false;
  const fork=()=>mode==='fork';
  const event=()=>options[index];
  const budget=()=>+$('sBudget').value;
  const guard=()=>headroom(runs[0],event(),rules[base]);
  function pause(){
    playing=false;cancelAnimationFrame(frame);
    $('sPlay').innerHTML=icon('play');$('sPlay').setAttribute('aria-label','Play both schedules');
  }
  function stopScan(){
    cancelAnimationFrame(scanFrame);
    $('sScan').disabled=false;
    $('sScan').textContent='Scan every budget';
    $('sLandscape').hidden=true;
    cache=[];
  }
  function draw(center=clock) {
    const span=zoom?Math.min(34000,end-start):end-start;
    const lo=Math.min(end-span,Math.max(start,center-span*.36));
    view=[lo,lo+span];
    $('sZoom').hidden=end-start<=34000;
    $('sZoom').textContent=zoom?'Zoom out':'Focus';
    cursor=lanes($('sChart'),runs,jobs,selected,fork()?event():null,view,id=>{
      selected=id;inspect();
    },t=>{seek(t);draw(t);});
    if(fork())strip($('sStrip'),options,index,choose);
    cursor?.(preview?null:clock);
  }
  function update(){
    $('sTime').value=clock;range($('sTime'));
    $('sClock').textContent=ms(clock);
    if(clock<view[0]||clock>view[1])draw();
    cursor?.(preview?null:clock);
    $('sLive').innerHTML=runs.map((run,i)=>{
      const step=frameAt(run,clock);
      const status=step?`${step.active.length} active · ${step.waiting} queued · ${step.pages}/${step.reserved} KV`:clock>=run.events.at(-1).end?'Complete':'Idle';
      return `<span class="${i?'b':'a'}"><b>${i?'B':'A'}</b> ${status}</span>`;
    }).join('');
  }
  function seek(t){
    pause();preview=false;clock=t;update();
  }
  function play(){
    if(playing)return pause();
    if(preview||clock>=end)clock=fork()?Math.max(start,event().start-1500):start;
    preview=false;playing=true;
    $('sPlay').innerHTML=icon('pause');$('sPlay').setAttribute('aria-label','Pause both schedules');
    const since=performance.now(),from=clock;
    const tick=time=>{
      if(!playing)return;
      clock=Math.min(end,Math.round(from+Math.max(0,time-since)*(end-start)/11500));
      update();
      if(clock<end)frame=requestAnimationFrame(tick);else pause();
    };
    frame=requestAnimationFrame(tick);
  }
  function inspect(){
    const j=jobs[selected], pair=runs.map(r=>r.done[selected]);
    $('sRequest').value=selected;
    $('sJobInfo').textContent=`Arrived ${ms(j.arrival)} · ${j.prompt} input · ${j.length} output (replay)`;
    const measures=[
      ['Admission delay',x=>x.start-j.arrival],['First token',x=>x.first-j.arrival,config.firstTarget],
      ['Longest gap',x=>x.worst,config.gapTarget],['Completion',x=>x.last-j.arrival]
    ];
    $('sInspect').innerHTML=measures.map(([label,get,limit])=>`<div><small>${label}</small>${pair.map((v,i)=>
      `<span class="${i?'b':'a'}"><b>${i?'B':'A'}</b><strong class="${limit&&get(v)>limit?'negative':''}">${ms(get(v))}</strong></span>`).join('')}</div>`).join('');
    const [a,b]=stats, delta=b.good-a.good;
    const equality=runs[0].done.every((x,i)=>x.first===runs[1].done[i].first&&x.last===runs[1].done[i].last);
    const line=delta?(Math.abs(delta)+(delta>0?' more':' fewer')+' pass'+(Math.abs(delta)===1?'':'es')+' with B.'):'Equal pass counts.';
    const detail=equality?'Every request has identical first-token and completion times in both schedules.':
      a.duration===b.duration?'Both schedules finish at the same time.':
      `B finishes ${ms(Math.abs(b.duration-a.duration))} ${b.duration<a.duration?'earlier':'later'}.`;
    $('sFinding').innerHTML=`<b>${line}</b> ${detail} ${a.missedGaps===b.missedGaps?'':`Late gaps change from ${a.missedGaps} to ${b.missedGaps}.`}`;
  }
  function render(){
    const [a,b]=stats=runs.map(score);
    start=jobs[0].arrival;
    end=start+Math.max(a.duration,b.duration);
    $('sTime').min=start;$('sTime').max=end;
    const titles=[ruleLabels[base],fork()?'One edit':ruleLabels[alt]];
    $('sTotals').innerHTML=stats.map((s,i)=>`<div class="${i?'b':'a'}">
      <span><b>${i?'B':'A'} · ${titles[i]}</b></span><strong>${s.good}<small> / ${s.n} pass</small></strong>
      <span>${s.slow} late starts · <em class="${s.stalled?'negative':''}">${s.stalled} stalled</em></span>
    </div>`).join('');
    if(fork()){
      const e=event(),v=runs[1].events[e.step];
      const f=guard();
      $('sFit').textContent='Guard · '+f+' tokens';
      $('sAmount').textContent=budget()+' tokens';
      $('sLess').disabled=budget()<=+$('sBudget').min;
      $('sMore').disabled=budget()>=config.maxChunk;
      $('sIteration').textContent='Step '+(e.step+1);
      $('sPrev').disabled=index===0;$('sNext').disabled=index===options.length-1;
      $('sDelta').innerHTML=`<div class="s-kicker">At ${ms(e.start)} · ${e.ready} decoding</div>
      <div class="s-key">${e.input} → ${v.input} <small>prompt tokens used</small></div>
      <div class="s-key">${ms(e.end-e.start)} → ${ms(v.end-v.start)}</div>
      <p class="s-note">${e.broken} → ${v.broken} late gaps on this step. ${v.input!==budget()?'Only '+v.input+' tokens could be used.':''}</p>`;
      const active=e.active.filter(j=>j.output>0).length;
      const charges=[
        ['Schedule + launch',()=>config.overhead+650],['Decode',x=>55*x.ready],
        ['Prompt',x=>price*x.input],['KV pages',x=>2*x.pages],['Total',x=>x.end-x.start]
      ];
      if(active)charges.push(['Gap headroom',x=>config.gapTarget-(x.end-x.start)]);
      $('sCharge').innerHTML=charges.map(([label,get])=>
        `<div>${label}<b>${get(e)} → ${get(v)} µs</b></div>`).join('')+
        `<p class="s-note">${active?active+' streams already emitting. Negative headroom means a late gap.':'No stream has emitted a token yet in this group.'}${price===9?'':' The guard predicts 9 µs per input.'}</p>`;
      range($('sBudget'));
    }else{
      $('sBaseInfo').textContent=description(base);$('sAltInfo').textContent=description(alt);
      $('sPolicyDelta').innerHTML=`<div class="s-kicker">Output tokens / s</div><div class="s-key">${Math.round(1e6*a.tokens/a.duration)} → ${Math.round(1e6*b.tokens/b.duration)}</div>
      <p class="s-note">P95 first token<br>${ms(a.p95First)} → ${ms(b.p95First)}</p>`;
    }
    inspect();draw();update();
  }
  function adjust(n){
    pause();
    const e=event();
    $('sBudget').value=n;
    runs[1]=intervention(jobs,rules[base],config,price,e,budget());
    clock=e.start;preview=true;
    render();
  }
  function choose(i){
    stopScan();
    index=bounded(i,options.length-1);
    const e=event();
    $('sBudget').min=e.ready?0:1;
    $('sBudget').max=config.maxChunk;
    selected=e.active.find(j=>j.output)?.id??e.active[0].id;
    const f=guard();
    adjust(e.plan===f?Math.max(e.ready?0:1,f-1):f);
  }
  function recalc(prefer){
    tip();pause();stopScan();preview=true;zoom=true;
    $('sForkPanel').hidden=!fork();$('sPolicyPanel').hidden=fork();
    $('sFork').classList.toggle('active',fork());$('sCompare').classList.toggle('active',!fork());
    $('sBase').value=$('sRule').value=base;$('sAlt').value=alt;
    $('sReplayNote').hidden=true;
    $('sContext').innerHTML=`${jobs.length} request${jobs.length===1?'':'s'}<i></i>${kind>=0?trafficNames[kind]+' · '+seed:'Custom trace'}<i></i>${fmt(config.firstTarget/1000)} ms first · ${config.gapTarget} µs gap<i></i>${price} µs / input · simulated`;
    $('sRequest').innerHTML=jobs.map(j=>`<option value="${j.id}">Request ${j.id+1}</option>`).join('');
    runs=[stream(jobs,rules[base],config,{record:true,actualPrice:price})];
    options=choicesAt(runs[0]);
    if(fork()) {
      let i=options.findIndex(e=>e.broken);
      if(i<0)i=options.findIndex(e=>e.active.some(j=>j.output));
      if(prefer!=null) i=options.reduce((best,t,k)=>Math.abs(t.start-prefer)<Math.abs(options[best].start-prefer)?k:best,0);
      choose(Math.max(0,i));
    }else{
      runs.push(stream(jobs,rules[alt],config,{record:true,actualPrice:price}));
      const changed=jobs.findIndex((j,t)=>outcome(runs[0].done[t],config).ok!==outcome(runs[1].done[t],config).ok);
      const stall=jobs.findIndex((j,t)=>outcome(runs[0].done[t],config).stall!==outcome(runs[1].done[t],config).stall);
      selected=prefer??(stall>=0?stall:Math.max(0,changed));
      const late=runs[0].events.find(e=>e.broken&&e.active.some(j=>j.id===selected&&j.output));
      clock=late?.start??runs[0].done[selected].first;
      render();
    }
  }

  function showOptions(){
    $('sTraffic').value=kind;$('sSeed').value=seed;
    $('sManual').hidden=kind>=0;
    $('sSeed').disabled=kind<0;
    $('sJobs').value=jobs.map(j=>[j.arrival,j.prompt,j.length].join(', ')).join('\n');
    for(const [key,v] of Object.entries({First:config.firstTarget/1000,Gap:config.gapTarget,Over:config.overhead,
        Price:price,Pages:config.pages,Slots:config.slots})) $('s'+key).value=v;
    $('sError').textContent='';
  }
  function example(key){
    if(key==='custom') {
      pause();showOptions();$('sConfig').hidden=false;$('sEdit').click();
      return;
    }
    scenario=key;
    const spec=examples[key];
    mode=spec.mode??'compare';base=spec.a;alt=spec.b;price=spec.price??9;
    config={...streamDefaults};kind=spec.kind??-1;seed=spec.seed??2300001;
    jobs=kind>=0?streamTraffic(kind,seed):key==='cliff'?cliffJobs():evidence.cases.examples.primary.jobs;
    $('sCase').value=key;$('sConfig').hidden=true;
    showOptions();recalc(spec.id===0?undefined:spec.id);
  }
  function scan(){
    stopScan();pause();
    const step=event();
    let next=+$('sBudget').min;
    $('sScan').disabled=true;
    function batch(){
      const until=performance.now()+13;
      do {
        cache.push(branchScore(jobs,rules[base],config,price,step,next++));
      }while(next<=config.maxChunk&&performance.now()<until);
      $('sScan').textContent=`Tested ${cache.length} budgets`;
      if(next<=config.maxChunk){scanFrame=requestAnimationFrame(batch);return;}
      const best=Math.max(...cache.map(r=>r.good));
      const winners=cache.filter(r=>r.good===best).sort((a,b)=>a.stalls-b.stalls||a.duration-b.duration||a.budget-b.budget);
      const el=$('sLandscape');
      const rangeText=winners.length===Math.max(...winners.map(x=>x.budget))-Math.min(...winners.map(x=>x.budget))+1?
        `Budgets ${Math.min(...winners.map(x=>x.budget))}–${Math.max(...winners.map(x=>x.budget))}`:winners.length+' budgets';
      el.innerHTML=`<div class="s-spectrum" title="Select a budget to replay it">${cache.map(r=>`<i style="height:${Math.max(6,100*r.good/jobs.length)}%;background:${r.good===best?'var(--b)':'var(--a)'}"></i>`).join('')}</div>
      <div class="s-buttons"><span>${cache[0].budget}</span><span>${config.maxChunk}</span></div>
      <p class="s-note">${rangeText} maximize passes (${best}/${jobs.length}). Hindsight only.</p>
      <button class="textbtn">Try ${winners[0].budget} tokens →</button>`;
      el.hidden=false;
      el.querySelector('button').onclick=()=>adjust(winners[0].budget);
      el.querySelector('.s-spectrum').onclick=e=>{
        const box=e.currentTarget.getBoundingClientRect();
        adjust(cache[bounded(Math.floor((e.clientX-box.left)*cache.length/box.width),cache.length-1)].budget);
      };
      $('sScan').disabled=false;
    }
    scanFrame=requestAnimationFrame(batch);
  }
  $('sTraffic').onchange=()=>{
    const manual=+$('sTraffic').value===-1;
    $('sManual').hidden=!manual;$('sSeed').disabled=manual;
  };
  $('sEdit').onclick=()=>{$('sTraffic').value=-1;$('sTraffic').onchange();$('sJobs').focus();};
  $('sApply').onclick=()=>{
    try{
      const k=+$('sTraffic').value,n=value('sSeed');
      const edited=k<0?parseWorkload($('sJobs').value):streamTraffic(k,n);
      kind=k;seed=n;jobs=edited;price=value('sPrice');
      config={...streamDefaults,firstTarget:value('sFirst')*1000,gapTarget:value('sGap'),
        overhead:value('sOver'),pages:value('sPages'),slots:value('sSlots')};
      $('sCase').value='custom';$('sConfig').hidden=true;
      showOptions();recalc();
    }catch(err){$('sError').textContent=err.message;}
  };
  $('sSettings').onclick=()=>{
    pause();if($('sConfig').hidden)showOptions();
    $('sConfig').hidden=!$('sConfig').hidden;
  };
  $('sCase').onchange=()=>example($('sCase').value);
  $('sReset').onclick=()=>example(scenario);
  $('sRule').onchange=()=>{base=$('sRule').value;recalc();};
  $('sFork').onclick=()=>{if(!fork()){mode='fork';recalc();}};
  $('sIntervene').onclick=()=>{mode='fork';recalc(clock);};
  $('sCompare').onclick=()=>{if(fork()){mode='compare';recalc();}};
  $('sBase').onchange=$('sAlt').onchange=()=>{base=$('sBase').value;alt=$('sAlt').value;recalc();};
  $('sLess').onclick=()=>adjust(budget()-1);
  $('sMore').onclick=()=>adjust(budget()+1);
  $('sFit').onclick=()=>adjust(guard());
  $('sUndo').onclick=()=>adjust(event().plan);
  $('sPrev').onclick=()=>choose(index-1);
  $('sNext').onclick=()=>choose(index+1);
  $('sBudget').oninput=()=>adjust(budget());
  $('sPlay').onclick=play;
  $('sTime').oninput=()=>seek(+$('sTime').value);
  $('sRewind').onclick=()=>seek(start);
  $('sZoom').onclick=()=>{zoom=!zoom;draw();};
  $('sRequest').onchange=()=>{
    selected=+$('sRequest').value;
    inspect();seek(runs[0].done[selected].first);draw();
  };
  $('sScan').onclick=scan;
  $('sExport').onclick=()=>{
    const payload={version:2,model:'synthetic',timeUnit:'microseconds',mode,config,actualPrice:price,jobs,
      rules:fork()?[rules[base],rules[base]]:[rules[base],rules[alt]],
      edit:fork()?{step:event().step,budget:budget()}:null,stats,
      timelines:runs.map(timeline),
      retrospectiveScan:cache};
    download('batch-window-decisions.json',JSON.stringify(payload));
  };
  $('sOpen').onclick=()=>{pause();$('sImport').click();};
  $('sImport').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    e.target.value='';
    const note=$('sReplayNote');
    try{
      if(file.size>4000000) throw Error('Replay files must be smaller than 4 MB.');
      const restored=validateReplay(JSON.parse(await file.text()),rules);
      if(closed)return;
      ({mode,base,alt,config,price,jobs}=restored);
      kind=-1;seed=2300001;
      $('sCase').value='custom';$('sConfig').hidden=true;
      showOptions();recalc(restored.at??undefined);
      if(restored.edit)adjust(restored.edit.budget);
      note.textContent='Opened replay. Both scores, launch records and all output times match the export. Run a new scan to explore other budgets.';
      note.classList.remove('negative');
    }catch(error){
      note.textContent=error instanceof SyntaxError?'Choose a Decision lab JSON export.':error.message;
      note.classList.add('negative');
    }
    note.hidden=false;
  };
  studyPanel(id=>{
    mode='compare';base='fixed';alt=id;recalc();root.scrollIntoView({block:'start'});
  });
  example('cliff');
  const obs=new ResizeObserver(()=>{if(!root.hidden)draw();});
  obs.observe($('sChart'));
  return ()=>{closed=true;pause();stopScan();obs.disconnect();tip();};
}
