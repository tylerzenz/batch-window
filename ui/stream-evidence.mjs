import {$,fmt,percent,svg,text,line,rect} from './shared.mjs';
import {probePanel} from './stream-probe.mjs';

export const ruleLabels={
  cliff:'Fixed 99',closed:'Closed 128',continuous:'Continuous 128',fixed:'Tuned 48',
  strong:'Shortest 48',guard:'Guard · shared',serial:'Guard · FIFO',
  ablation:'Eligible · shared',adaptive:'Eligible · shortest',strict:'Guard · shortest',reserve:'Guard + 125 µs'
};
const points=x=>(x>0?'+':'')+x.toFixed(2);
export function studyPanel(compare) {
  const {suites,sweep}=evidence.study;
  const root=$('streamEvidence');
  root.innerHTML=`<div class="s-kicker">Frozen evidence &nbsp;/&nbsp; Study 02</div>
    <div class="bar s-evidence-head"><h2>When a passing score hides a stall</h2>
      <div class="switch push"><button id="sPrimary">Primary</button><button id="sShift">Family shift</button></div></div>
    <p class="s-copy" id="sText"></p><div class="scrolltable" id="sTable"></div>
    <p class="s-note" id="sInterval"></p>
    <div class="s-studies"><div><div class="s-kicker">Cost sensitivity</div>
    <h3>How long can the scheduler think?</h3>
    <p class="s-copy">Extra time per adaptive decision. The fixed rule stays at 10 µs. Positive bars favor the adaptive rule.</p>
    <div id="sCost"></div><p id="sCostInfo" class="s-note"></p></div>
    <div><div class="s-kicker">Feedback &nbsp;/&nbsp; Study 03a</div>
    <h3>Yesterday’s price can be wrong</h3>
    <p class="s-copy">Each controller sees eight successive workloads. Should it keep 125 µs in reserve or use only the previous workload to decide?</p>
    <div id="sFeedback"></div><p class="s-note">Difference in joint success, last workload minus constant reserve. 96 paired episodes per setting. Each window drains before the next one begins.</p></div></div>`;
  function table(key){
    const {metrics,comparisons}=suites[key],primary=key==='primary';
    const {strict,reserve}=evidence.diagnostics.data[key];
    const rows=Object.entries({...metrics,strict,reserve}).sort((a,b)=>b[1].good-a[1].good);
    const {adaptive:a}=metrics;
    $('sPrimary').classList.toggle('active',primary);
    $('sShift').classList.toggle('active',!primary);
    $('sText').innerHTML=`Across <b>${fmt(a.n)}</b> requests, protecting only streams still able to pass both targets earned <b>${a.good-strict.good} extra passes</b> over protecting everyone. But <b>${fmt(a.stalled)} streams</b> suffered a long gap. Click a rule to race it against Tuned 48 on your current workload.`;
    $('sTable').innerHTML=`<table><thead><tr><th>Policy</th><th>Both targets</th><th>Late starts</th><th>Stalled</th><th>TTFT p95</th><th>Gap p95</th><th>Outputs/s</th><th>Passes/s</th></tr></thead><tbody>${rows.map(([id,row])=>
      `<tr data-rule="${id}"><td><button>${ruleLabels[id]} ↗</button></td>
      <td><div class="s-attain"><i style="--pct:${percent(row.share)}"></i>${percent(row.share,2)}</div></td>
      <td>${fmt(row.slow)}</td><td class="${row.stalled?'negative':'positive'}">${fmt(row.stalled)}</td>
      <td>${row.p95First.toFixed(1)} ms</td><td>${row.p95Gap.toFixed(3)} ms</td>
      <td>${fmt(Math.round(row.throughput))}</td><td>${fmt(row.goodput)}</td></tr>`).join('')}</tbody></table>`;
    for(const row of $('sTable').querySelectorAll('[data-rule]')) row.onclick=()=>compare(row.dataset.rule);
    const d=comparisons.fixed;
    $('sInterval').textContent=`${primary?'Primary comparison':'Exploratory comparison'} · Eligible shortest vs Tuned 48 · ${points(d.points)} percentage points (95% paired interval ${d.interval.map(points).join(' to ')}). ${d.win} wins, ${d.tie} ties, ${d.loss} losses by trace. Fixed study settings · 24 ms to start, 1.8 ms per gap. P95s are averages across traces. The table stays fixed as you edit.`;
  }
  $('sPrimary').onclick=()=>table('primary');
  $('sShift').onclick=()=>table('shift');
  table('primary');
  const costs=sweep.filter(x=>x.axis==='extraCost');
  const baseline=72;
  const graph=costs.map(({value,points:p},i)=>{
    const x=22+i*49,width=31,height=Math.abs(p)*3.6;
    return rect(x-width/2,p>=0?baseline-height:baseline,width,height,p>0?'#b7e88a':'#ff907f','rx="3"')+
      text(x,134,value,'middle')+text(x,p>0?baseline-height-6:baseline+height+12,(p>0?'+':'')+p.toFixed(1),'middle','fill="#edf1f8"');
  }).join('');
  $('sCost').innerHTML=svg(342,144,line(1,baseline,341,baseline,'#485360')+graph);
  $('sCostInfo').textContent='µs added per step → change in joint passes in percentage points. First 128 primary traces. The ranking reverses between the tested 200 and 400 µs charges.';
  $('sFeedback').innerHTML=Object.entries({constant:'Constant price',persistent:'Switching price',shock:'Single shock'}).map(([k,name])=>{
    const row=evidence.feedback.out[k];
    return `<div><span>${name}</span><b class="${row.points>0?'positive':'negative'}">${points(row.points)} pp</b></div>`;
  }).join('');
  probePanel(root);
}
