import {$,icon,range,fmt,download} from './shared.mjs';
import {models,cost,kind,pairs} from '../src/calibration/service.mjs';
import {replayCPU,workloadCPU,groups,names,policies} from '../src/calibration/replay.mjs';
import {timelineCPU,parity,uncertaintyPlot,histogram} from './calibration-charts.mjs';

import {intervalSection,intervalExplorer} from './intervals.mjs';

const labels={additive:'Additive',attention:'Attention',tile:'Four-row tiles',grid:'Grid interpolation'};
const rules={...names,margin:'9 µs margin'};
const opts=(list,fn)=>list.map(x=>`<option value="${x}">${fn(x)}</option>`).join('');
const pair=(label,a,b)=>`<div><span>${label}</span><strong><i>${a}</i> → <b>${b}</b></strong></div>`;
function markup(cpu) {
  const seeds=Object.keys(evidence.calibration.details);
  return `<div class="heading">
    <div><h1>Timing calibration</h1>
      <div class="context">${icon('cpu')} ${cpu.identity.cpu} <i></i> One FP32 transformer block <i></i> Simulated queue</div>
    </div>
    <div class="tools"><button class="btn" id="cExport">${icon('download')} Step CSV</button>
      <button class="btn lime" id="cFeatured">${icon('restart')} Featured miss</button></div>
  </div>
  <div class="c-controls">
    <label>Workload · 24 requests<select id="cSeed">${opts(seeds,x=>x.slice(-2)+' · '+groups[x%4])}</select></label>
    <label>Scheduler<select id="cRule">${opts(policies,x=>names[x])}</select></label>
    <label>Forecast model<select id="cModel">${opts(models,x=>labels[x])}</select></label>
    <label><span class="bar">Rescore gap limit <output class="push" id="cGapOut"></output></span>
      <input id="cGap" type="range" min="65" max="140" step="1" value="95"></label>
  </div>
  <div id="cModelNote" class="subtle"></div>
  <div class="c-grid">
    <div class="panel c-stage">
      <div class="bar">
        <h2>Launch time</h2>
        <div class="legend"><span><b style="--color:var(--a)"></b>Forecast</span><span><b style="--color:var(--b)"></b>CPU replay</span><span><em></em>Late gap</span></div>
      </div>
      <div id="cChart" class="c-svg" role="img" aria-label="Step duration in microseconds by CPU replay launch, with forecasts for each same shape"></div>
      <div class="bar c-stepbar">
        <button class="iconbtn" id="cBack" aria-label="Previous launch">${icon('left')}</button>
        <input type="range" id="cStep" min="0" aria-label="Inspect launch">
        <button class="iconbtn" id="cNext" aria-label="Next launch">${icon('right')}</button>
        <button class="textbtn" id="cZoom"></button>
        <button class="btn" id="cLate">Next late gap ${icon('arrow')}</button>
      </div>
      <p class="c-small">Each column uses the work actually scheduled in the CPU replay. Both times include 3 µs of simulated dispatch. Red bars mark launches with a late gap.</p>
    </div>
    <aside class="panel c-inspector">
      <div class="bar"><h2 id="cIndex"></h2><span class="push mono" id="cClock"></span></div>
      <div id="cFocus" aria-live="polite"></div>
    </aside>
  </div>
  <section class="panel c-overview">
    <div class="bar"><h2>Two complete runs</h2><span class="push subtle" id="cRunInfo"></span></div>
    <div id="cRun" class="c-stats"></div>
    <div id="cJobs"></div>
    <p id="cStory" class="c-small"></p>
  </section>
  <section class="panel c-evidence">
    <div class="bar"><span class="c-kicker">04b</span><h2>Which model picks the better scheduler?</h2></div>
    <p class="c-lead" id="cLead"></p>
    <div class="c-split">
      <div>
        <div id="cPairs" class="c-svg" role="img" aria-label="Observed and predicted microseconds for 152 unseen CPU launch shapes"></div>
        <div class="bar c-select"><span class="mono" id="cShape"></span><button class="textbtn push" id="cWorst">Largest error ${icon('arrow')}</button></div>
        <div class="c-small" id="cSamples"></div>
      </div>
      <div>
        <div class="c-table"><table><thead><tr><th>Model</th><th>Time error</th><th>Rank error</th><th>Reversed</th></tr></thead><tbody id="cFit"></tbody></table></div>
        <div class="c-small" id="cFitInfo"></div>
        <p class="c-small">Select a model to update both plots. Points show <b class="lime">prompt</b>, <b class="violet">mixed</b> and <b class="sky">decode</b> launches. The diagonal is perfect agreement.</p>
        <p class="c-small">Rank error averages disagreements per workload over pairs with unequal CPU replay scores. A forecast tie costs half a reversal. Schedulers keep their original decision rules.</p>
      </div>
    </div>
  </section>
  <section class="panel c-risk">
    <div class="bar"><span class="c-kicker">04c</span><h2>What if timing varies?</h2>
      <select id="cRisk" class="push" aria-label="Forecast policy">${opts(['point','upper','margin','small'],k=>rules[k])}</select></div>
    <p class="c-lead" id="cRiskLead"></p>
    <div class="c-split c-noise">
      <div>
        <div class="bar c-small"><strong>Stalled requests · 64 fresh workloads</strong></div>
        <div class="c-svg" id="cIntervals" role="img" aria-label="Stalled requests and simulated 90 percent ranges across 64 workloads"></div>
        <input id="cEpisode" type="range" min="0" max="63" value="6" aria-label="Inspect fresh workload">
        <p class="c-small"><b class="violet">Violet</b> shows the central 90% of 48 simulated outcomes and their mean. A CPU replay inside the range is <b class="lime">green</b>, and one outside is <b class="coral">red</b>.</p>
      </div>
      <div class="c-card">
        <div class="bar"><h3 id="cRiskTitle"></h3><span class="mono push" id="cBand"></span></div>
        <div id="cHist" class="c-svg" role="img" aria-label="Frequency of simulated stall counts for the selected workload"></div>
        <div id="cRiskStory"></div>
      </div>
    </div>
    <div class="c-table"><table><thead><tr><th>Scheduler</th><th>Passes / 1,536</th><th>Stalled</th><th>First token</th><th>Point error</th><th>48-run error</th></tr></thead><tbody id="cCompare"></tbody></table></div>
    <p class="c-small">Errors are mean absolute differences in the number of stalled requests per workload. First token is the mean simulated delay using CPU timings. The 04b measurements supplied the timing errors for these predictions. All 04c predictions were frozen before the new CPU runs.</p>
  </section>
  ${intervalSection()}
  <details class="panel c-method"><summary>How the measurements work</summary>
    <p>We measured one C block with random weights and synthetic inputs, including four attention heads, cached keys and values, and a feed-forward layer. The browser replays stored timings. It runs no native code. No GPU, trained language model, network or end-to-end service was measured.</p>
    <p>Each simulated worker has eight slots and 96 reserved pages. One launch decodes every ready stream and processes part of the first pending prompt. Generation length stays hidden until completion. CPU replay advances by the median of three measured forward calls plus an assumed 3 µs. Changing the score limit keeps the original 95 µs scheduling decisions. A pass requires a start within 3 ms and every subsequent gap within the scoring limit.</p>
    <p>Cap policies allow a fixed amount of prompt work. Point guard fits work against a single estimate. Upper guard scales estimates by a multiplier from a separate calibration set. The margin rule leaves 9 µs for mistakes. The interactive trace was chosen for an unusually large ranking reversal. The studies below it always use their original deadlines.</p>
    <p>504 shapes for fitting, 320 for choosing a model, 312 for the margin multiplier, 152 held out. These results apply to one machine and one session. New hardware needs new measurements.</p>
  </details>`;
}

function outcomes(run,gap) {
  const status=run.done.map(j=>({late:j.worst>gap,slow:j.first-j.arrival>3000}));
  return {good:status.filter(s=>!s.late&&!s.slow).length,stalled:status.filter(s=>s.late).length,status};
}
function firstLate(r,e,gap) {
  return e.ids.filter(id=>r.done[id].first<e.end&&e.end-e.start>gap);
}
function ms(x){return (x/1000).toFixed(2)+' ms';}
const error=x=>x.toFixed(2)+'%';

import {transferPanel} from './pressure.mjs';

export function calibrationPage() {
  const cpu=evidence.cpu,{fits,plots,details}=evidence.calibration,noise=evidence.noise;
  const host=$('calibration');
  host.innerHTML=markup(cpu)+transferPanel();
  let observed,forecast,rows,seed,rule,key,index=0,zoom=true,gap=95,sample=0,scatter=[];
  const graph=()=>timelineCPU($('cChart'),rows,index,gap,zoom,inspect);

  function inspect(i){
    index=Math.min(rows.length-1,Math.max(0,i));
    const {event:e,pred,real,late}=rows[index],s=e.launch;
    $('cStep').value=index;range($('cStep'));
    $('cBack').disabled=!index;
    $('cNext').disabled=index===rows.length-1;
    $('cZoom').innerHTML=zoom?'All steps':'Zoom in';
    $('cIndex').textContent='Launch '+(index+1)+' / '+rows.length;
    $('cClock').textContent=ms(e.start);
    const delta=real-pred;
    const marked=firstLate(observed,e,gap);
    const phrase=!e.streaming?'No reply was waiting for its next token.':late?
      `${marked.length} late gap${marked.length===1?'':'s'} · ${real-gap} µs over${pred<=gap?' despite a forecast inside the limit':''}.`:
      `${gap-real} µs to spare. Every ongoing reply stayed inside the limit.`;
    $('cFocus').innerHTML=`<div class="c-numbers">
      <div><span>Forecast</span><strong class="violet">${pred}<small> µs</small></strong></div>
      <div><span>CPU replay</span><strong class="${late?'coral':'lime'}">${real}<small> µs</small></strong></div></div>
      <div class="c-flag ${late?'fail':''}">${phrase}</div>
      <div class="c-fact"><span>Actual − forecast</span><b>${delta>0?'+':''}${delta} µs</b></div>
      <div class="c-fact"><span>Prompt / decode rows</span><b>${s.prompt} / ${s.past.length}</b></div>
      <div class="c-fact"><span>Attention pairs</span><b>${fmt(pairs(s))}</b></div>
      <div class="c-fact"><span>Queued requests / pages held</span><b>${e.waiting} / ${e.reservedBefore}</b></div>
      <p class="c-small">${late?'Interrupted requests '+marked.map(id=>'#'+(id+1)).join(', ')+'.':s.prompt?'Processing request #'+(e.promptId+1)+' with '+s.prior+' cached tokens.':'Only active replies decoded.'}</p>`;
    graph();
  }
  function rescore(reset) {
    gap=+$('cGap').value;
    range($('cGap'));$('cGapOut').textContent=gap+' µs';
    rows=observed.events.map(e=>({event:e,pred:cost(fits[key],e.launch)+3,real:e.observed+3,late:e.streaming&&e.observed+3>gap}));
    const m=outcomes(observed,gap),f=outcomes(forecast,gap);
    $('cRunInfo').textContent=names[rule]+' · '+seed+' · '+gap+' µs score limit';
    $('cRun').innerHTML=pair('Requests passing',f.good+'/24',m.good+'/24')+pair('Stalled replies',f.stalled,m.stalled)
      +pair('First token · p95',ms(forecast.metrics.p95First),ms(observed.metrics.p95First))
      +pair('Entire run',ms(forecast.duration),ms(observed.duration));
    $('cJobs').innerHTML=[f,m].map((v,j)=>`<div class="c-strip"><span>${j?'CPU replay':'Forecast'}</span>${v.status.map((s,i)=>
      `<button aria-label="Inspect request ${i+1} in CPU replay" title="Request ${i+1} · ${s.late?'Stalled':s.slow?'Late start':'Passed'}" data-job="${i}" class="${s.late?'stall':s.slow?'slow':''}">${i+1}</button>`).join('')}</div>`).join('');
    $('cStory').textContent='Each square is a request. Red means interrupted, amber means late start only. Select a square to inspect that request in the CPU replay. The two runs advance on separate clocks. The forecast uses the recorded workload with estimated step times.';
    $('cLate').disabled=!rows.some(r=>r.late);
    inspect(reset?Math.max(0,rows.findIndex(r=>r.late)):index);
  }
  function compare(){
    const {timing,compare}=cpu;
    $('cFit').innerHTML=models.map(k=>`<tr class="${k===key?'on':''}"><td><button data-fit="${k}">${labels[k]}</button></td>
      <td>${error(timing[k].all.mape)}</td><td>${error(compare[k].error[0])}</td>
      <td>${compare[k].wrong} / ${compare[k].strict}</td></tr>`).join('');
    const t=timing[key].all;
    $('cFitInfo').textContent=`${labels[key]} missed by ${t.mae.toFixed(2)} µs on average. Its 95th percentile absolute percentage error was ${error(t.p95)}. The upper estimate covered ${t.covered} of ${t.n} shape medians.`;
    $('cLead').textContent=`Four-row tiles gave the smallest average timing error on unseen shapes. Grid interpolation made fewer scheduling mistakes. Time error covers 152 shapes. Rank error covers 64 workloads.`;
    scatter=plots.map(v=>({...v,pred:cost(fits[key],v.s)}));
    worst();
  }
  function chooseShape(i){
    sample=i;
    const {ns,s,us,pred}=scatter[i];
    $('cShape').textContent=`${s.prompt} in · ${s.past.length} out · ${pred} → ${us} µs`;
    $('cSamples').textContent='Seven CPU calls in µs, excluding dispatch · '+ns.map(t=>fmt(t/1000)).join(' · ');
    parity($('cPairs'),scatter,sample,chooseShape);
  }
  function worst(){
    const err=scatter.map(r=>Math.abs(r.us-r.pred));
    chooseShape(err.indexOf(Math.max(...err)));
  }
  function run() {
    seed=+$('cSeed').value;rule=$('cRule').value;key=$('cModel').value;
    const jobs=workloadCPU(seed),guard=fits[cpu.selected];
    observed=replayCPU(jobs,rule,guard,(_,i)=>details[seed][rule][i]);
    forecast=replayCPU(jobs,rule,guard,s=>cost(fits[key],s));
    $('cStep').max=observed.count-1;
    $('cModelNote').textContent=(seed===cpu.examples[0].seed?'Selected extreme case. ':'')+
      (rule==='point'||rule==='upper'?'The guard uses the frozen four-row model. ':'')+
      'Rescoring only changes which gaps count as late. The scheduling target stays at 95 µs.';
    rescore(true);compare();
  }
  function featured(){
    $('cSeed').value=cpu.examples[0].seed;
    $('cRule').value='point';$('cModel').value=cpu.selected;
    $('cGap').value=95;zoom=true;run();
  }
  function risk(){
    const k=$('cRisk').value,series=evidence.forecasts.map(t=>t.byRule[k]);
    const i=+$('cEpisode').value,t=series[i],a=noise.summary[k];
    range($('cEpisode'));
    $('cRiskLead').textContent=`${rules[k]} · Adding timing variation ${a.ensembleMAE<a.pointMAE?'reduced':'increased'} the average stall-count error from ${a.pointMAE.toFixed(2)} to ${a.ensembleMAE.toFixed(2)} requests. The 90% range contained ${a.covered} of 64 outcomes.`;
    $('cRiskTitle').textContent='Workload '+(i+1);
    $('cBand').textContent='90% range · '+t.interval.join('–');
    $('cRiskStory').innerHTML=`<div class="c-fact"><span>Single prediction</span><b>${t.deterministic} stalled</b></div>
      <div class="c-fact"><span>48-run mean</span><b class="violet">${t.expected.toFixed(2)} stalled</b></div>
      <div class="c-fact"><span>CPU replay${t.again!=null?' / repeat':''}</span><b class="lime">${t.actual}${t.again!=null?' / '+t.again:''} stalled</b></div>`;
    $('cCompare').innerHTML=Object.entries(noise.summary).map(([id,r])=>`<tr class="${id===k?'on':''}">
      <td><button data-risk="${id}">${rules[id]}</button></td><td>${r.measured.good}</td><td>${r.measured.stalled}</td>
      <td>${r.measured.meanFirst.toFixed(3)} ms</td><td>${r.pointMAE.toFixed(2)}</td><td>${r.ensembleMAE.toFixed(2)}</td></tr>`).join('');
    uncertaintyPlot($('cIntervals'),series,i,j=>{$('cEpisode').value=j;risk();});
    histogram($('cHist'),t);
  }
  $('cBack').onclick=()=>inspect(index-1);
  $('cNext').onclick=()=>inspect(index+1);
  $('cStep').oninput=e=>inspect(+e.target.value);
  $('cLate').onclick=()=>{const next=rows.findIndex((r,i)=>r.late&&i>index);inspect(next<0?rows.findIndex(r=>r.late):next);};
  $('cZoom').onclick=()=>{zoom=!zoom;inspect(index);};
  $('cFeatured').onclick=featured;
  $('cSeed').onchange=$('cRule').onchange=$('cModel').onchange=run;
  $('cGap').oninput=()=>rescore(false);
  $('cWorst').onclick=worst;
  $('cFit').onclick=e=>{if(e.target.dataset.fit){$('cModel').value=e.target.dataset.fit;run();}};
  $('cCompare').onclick=e=>{if(e.target.dataset.risk){$('cRisk').value=e.target.dataset.risk;risk();}};
  $('cJobs').onclick=e=>{
    const id=+e.target.dataset.job;
    if(!Number.isInteger(id))return;
    const first=rows.findIndex(r=>firstLate(observed,r.event,gap).includes(id));
    zoom=true;inspect(first<0?rows.findIndex(r=>r.event.ids.includes(id)):first);
  };
  $('cEpisode').oninput=$('cRisk').onchange=risk;
  $('cExport').onclick=()=>{
    const csv=['workload,rule,model,step,start_us,prompt,decodes,pairs,predicted_us,cpu_replay_us,dispatch_us,score_limit_us,late_gaps'];
    rows.forEach(({event:e,pred,real},i)=>csv.push([seed,rule,key,i+1,e.start,e.launch.prompt,e.launch.past.length,
      pairs(e.launch),pred,real,3,gap,firstLate(observed,e,gap).length].join(',')));
    download('calibration-'+seed+'-'+rule+'.csv',csv.join('\n')+'\n','text/csv');
  };
  featured();risk();
  const cleanIntervals=intervalExplorer(evidence.ranges);
  const resize=new ResizeObserver(()=>{if(!host.hidden){graph();chooseShape(sample);risk();}});
  for(const id of ['cChart','cPairs','cIntervals','cHist'])resize.observe($(id));
  return ()=>{resize.disconnect();cleanIntervals();};
}
