import {$,range} from './shared.mjs';
import {uncertaintyPlot} from './calibration-charts.mjs';

export function intervalSection(){
  return `<section class="panel c-interval">
    <div class="bar"><span class="c-kicker">04d</span><h2>How wide should the forecast be?</h2></div>
    <p class="c-lead">The point guard’s first range missed too often on the low side. I used those misses to widen each end separately, then tested on another 64 workloads. Compare the frozen choices or adjust the limits yourself.</p>
    <div id="cBands" class="bar" role="group" aria-label="Stall interval correction">
      <button class="btn" data-band="raw">Original</button>
      <button class="btn" data-band="fixed">Fixed</button>
      <button class="btn" data-band="symmetric">Equal padding</button>
      <button class="btn" data-band="separate">Separate padding</button>
    </div>
    <div class="c-split c-noise">
      <div>
        <div class="bar c-small"><strong>Stalled requests · point guard</strong><span id="cProbe" class="push mono"></span></div>
        <div class="c-svg" id="cCoverage" role="img" aria-label="Interval coverage for a third, independent set of 64 workloads"></div>
        <input id="cTrial" type="range" min="0" max="63" value="0" aria-label="Inspect interval">
      </div>
      <div class="c-card">
        <div id="cPads">
          <label><span class="bar">Extend below <output class="push" id="cLeftLabel"></output></span><input type="range" id="cBelow" min="0" max="24"></label>
          <label><span class="bar">Extend above <output class="push" id="cRightLabel"></output></span><input type="range" id="cAbove" min="0" max="24"></label>
        </div>
        <p hidden class="c-small" id="cFixed">Every workload receives the same range from the 64 previous outcomes.</p>
        <div id="cScores" aria-live="polite"></div>
      </div>
    </div>
    <p class="c-small" id="cLimits"></p>
    <p class="c-small">Lower scores are better. Each extra unit of width costs 1. Each stalled request outside the range costs 20. Green dots fall inside, red dots fall outside. All four presets were saved before the CPU runs. Slider edits are exploratory.</p>
  </section>`;
}

export function intervalExplorer(data) {
  let selected='separate';
  function plot(){
    const i=+$('cTrial').value,low=+$('cBelow').value,high=+$('cAbove').value;
    for(const id of ['cBelow','cAbove','cTrial'])range($(id));
    $('cLeftLabel').textContent=low;
    $('cRightLabel').textContent=high;
    $('cPads').hidden=selected==='fixed';
    $('cFixed').hidden=selected!=='fixed';
    for(const b of $('cBands').children)b.setAttribute('aria-pressed',b.dataset.band===selected);
    let width=0,inside=0,miss=0;
    const rows=data.cases.map(({actual,bands})=>{
      const [l,u]=selected?bands[selected]:[Math.max(0,bands.raw[0]-low),Math.min(24,bands.raw[1]+high)];
      inside+=Number(l<=actual&&u>=actual);
      width+=u-l;miss+=Math.max(0,l-actual,actual-u);
      return {actual,interval:[l,u]};
    });
    const score=(width+20*miss)/rows.length,r=rows[i];
    $('cProbe').textContent=`#${i+1} · ${r.interval.join('–')} predicted · ${r.actual} observed`;
    $('cScores').innerHTML=`<div class="c-fact"><span>Covered</span><b>${inside} / ${rows.length}</b></div>
      <div class="c-fact"><span>Mean width</span><b>${(width/rows.length).toFixed(2)}</b></div>
      <div class="c-fact"><span>Interval score</span><b class="lime">${score.toFixed(2)}</b></div>`;
    const [difference,lo,hi]=data.effect;
    $('cLimits').textContent=`Separate padding lowered the score by ${difference.toFixed(2)} versus the fixed range. The paired 95% interval for this improvement was ${lo.toFixed(2)} to ${hi.toFixed(2)} points. Results cover one CPU session.`;
    uncertaintyPlot($('cCoverage'),rows,i,j=>{$('cTrial').value=j;plot();});
  }
  function preset(k) {
    selected=k;
    $('cBelow').value=k==='separate'?data.left:k==='symmetric'?data.symmetric:0;
    $('cAbove').value=k==='separate'?data.right:k==='symmetric'?data.symmetric:0;
    plot();
  }
  $('cTrial').oninput=plot;
  $('cBelow').oninput=$('cAbove').oninput=()=>{selected=null;plot();};
  $('cBands').onclick=e=>{if(e.target.dataset.band)preset(e.target.dataset.band);};
  preset('separate');
  const observer=new ResizeObserver(plot);
  observer.observe($('cCoverage'));
  return ()=>observer.disconnect();
}
