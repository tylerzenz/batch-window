import {sensitivity} from './sensitivity.mjs';
import {$,fmt,percent,icon,rect,text,line,svg} from './shared.mjs';
import {model,simulate} from '../src/engine.mjs';
import {fixed} from '../src/policies.mjs';

export function findingsPage(load) {
  const {rows,optimum}=evidence.benchmark.classic;
  const {five,hybrid,pack}=rows;
  const saved=five.late-hybrid.late;
  const {wait,dispatch,matches}=evidence.failures.classic;
  $('findings').innerHTML=`<div class="heading"><div><h1>Findings</h1><div class="context">Session 01<i></i>Scheduling under a 32 ms deadline</div></div>
    <a class="btn" href="original/Batch_Window_Experiment.html" target="_blank" rel="noopener">Original experiment ${icon('up')}</a></div>
    <div class="panel fork">
      <div class="bar"><h2>Six requests. Two futures.</h2><span class="tag">Interactive proof</span></div>
      <p>At 0 ms, six requests are ready. One more will arrive. Make the first decision, then see how it plays out on both traces.</p>
      <div class="switch" id="choice"><button class="active" data-wait="0">Send six now</button><button data-wait="1">Wait 1 ms</button></div>
      <div id="futures" class="split"></div>
      <p><b>No online policy can guarantee zero misses on both.</b> With the seventh request at 1 ms, sending now leaves it waiting until 26 ms. It finishes at 37 ms, four milliseconds late. With the seventh at 5 ms, starting at 0 ms leaves exactly enough time. Waiting even 1 ms costs a deadline.</p>
      <details><summary>What about sending fewer than six?</summary><p>Any two batches serving seven requests take at least 37 ms. A first batch smaller than six leaves one of the initial requests for a completion at or after 37 ms, beyond its 32 ms deadline. Sending all seven together at 5 ms finishes at 34 ms, also too late. The test suite enumerates every initial action and all subsequent partitions.</p></details>
    </div>
    <div class="split space">
      <div class="panel prose"><h2>Where the improvement came from</h2>
        <div class="figure">${percent(saved/five.late)}<small> fewer misses</small></div>
        <p>Hybrid saved <b>${fmt(saved)} deadlines</b> on ${fmt(five.n)} fresh requests from the original mix. Its paired 95% bootstrap interval was ${hybrid.interval.map(x=>percent(x)).join(' to ')} fewer misses.</p>
        <p>Queue plan alone saved ${fmt(five.late-pack.late)}. Adding the learned decisions saved another ${fmt(pack.late-hybrid.late)} in aggregate. The narrower five-request version of Queue plan still saved ${fmt(five.late-rows.pack5.late)}.</p>
        <button class="link" id="showWin">Replay the burst win ${icon('arrow')}</button></div>
      <div class="panel prose"><h2>Where Hybrid failed</h2>
        <div class="figure negative">+${hybrid.byKind[1]-five.byKind[1]}<small> misses on steady traffic</small></div>
        <p>Across the original mix, mean latency rose from ${five.mean.toFixed(2)} to ${hybrid.mean.toFixed(2)} ms. P95 rose from ${five.p95} to ${hybrid.p95} ms. Minimizing the miss count can make slow requests even slower.</p>
        <p>In the biggest loss, Hybrid fell behind 20–12. Dispatching just two jobs at 122 ms made four more misses inevitable even with perfect decisions afterward.</p>
        <button class="link" id="showLoss">Replay the steady loss ${icon('arrow')}</button></div>
    </div>
    <div class="split space">
      <div class="panel prose"><h2>What perfect foresight buys</h2><p>The exact FIFO minimum was ${fmt(optimum)} misses on the fresh original mix. Hybrid closed <b>${percent(saved/(five.late-optimum))} of the gap</b> from Fixed 5 and matched the minimum on ${fmt(matches)} of 2,048 traces.</p>
      <p>With hindsight, decisions to wait cost ${fmt(wait)} misses and dispatch choices cost ${fmt(dispatch)}. These counts measure lost opportunities at each step. The traces include many more dispatches than waits in some workloads, so they do not measure relative risk per decision.</p></div>
      <div class="panel prose"><h2>Audit of the original</h2><p>An independent Python implementation reproduced all 322 training configurations. The best grouped up to five with no intentional delay. It recorded 1,859 training misses against 2,330 for the guarded reference.</p>
      <p>Archived test misses fell from 9,157 to 7,348. The six-request counterexample first appeared at subset ${fmt(evidence.audit.subset.checked)} of trace 20750. The minimality claim applies within that trace.</p>
      <button class="link" id="showSix">Try the one-millisecond fix ${icon('arrow')}</button></div>
    </div>
    <div class="panel prose space" id="sensitivity"></div>
    <div class="panel prose space"><h2>Research notes</h2>
    <details><summary>Training, selection and blind evaluation</summary><p>2,048 training traces (seeds 100000–102047) and 1,024 validation traces (200000–201023) used the first eight families. Validation chose model settings by misses, then mean latency. No evaluation trace was used to fit a policy.</p>
    <p>Hybrid combines Queue plan with decision trees learned from counterfactual replays of a previous policy. Imitation learned from an offline teacher. Pulse used a 125-setting parameter search. The new fixed control used a 322-setting grid. Only the two tree methods use machine learning.</p>
    <p>Each new 48-request suite contains 2,048 traces. Long traces contain 192 requests. The unseen families were withheld completely during development. Trace examples were selected after evaluation. The archive is a known regression set.</p></details>
    <details><summary>Model and limits</summary><p>The main experiment assumes one worker with fixed per-batch overhead and equal job sizes, deterministic times, integer arrivals, no cancellations and free scheduling decisions. Every request is served FIFO. The offline lower bound knows the entire trace. All online policies receive past data only.</p>
    <p>The original queue experiment uses a synthetic service curve. Its results depend on the chosen traffic distributions and their weights. The separate Calibration tab uses recorded CPU timings for a small transformer block.</p></details>
    </div>`;
  function experiment(wait) {
    document.querySelectorAll('[data-wait]').forEach(btn=>btn.classList.toggle('active',+btn.dataset.wait===wait));
    $('futures').innerHTML=[1,5].map(gap=>{
      const a=[0,0,0,0,0,0,gap],r=simulate(a,fixed(8,wait),model,true);
      const w=430,h=117,x=t=>18+9.8*t;
      let plot='';
      for(let i=0;i<=40;i+=10) plot+=line(x(i),8,x(i),91,'#292f38')+text(x(i),108,i+' ms','middle');
      for(const b of r.batches) {
        const y=b.head?55:15;
        plot+=rect(x(b.start),y,x(b.end)-x(b.start),28,'#a69bff','rx="5"');
        plot+=text(x(b.start)+(x(b.end)-x(b.start))/2,y+18,b.size+(b.size===1?' job':' jobs'),'middle','fill="#14171e" font-weight="bold" font-size="12"');
      }
      plot+=line(x(gap+32),6,x(gap+32),90,'#ff907f','stroke-dasharray="4 3" stroke-width="1.6"');
      return `<div><div class="bar"><h3>Arrival at ${gap} ms</h3><span class="tag push ${r.late?'negative':'positive'}">${r.late?'1 miss':'All on time'}</span></div>
        ${svg(w,h,plot)}<p>Request 7 finishes at <b>${r.finish} ms</b>. Its deadline is ${gap+32} ms.</p><button class="link" data-gap="${gap}">Compare both choices ${icon('arrow')}</button></div>`;
    }).join('');
    document.querySelectorAll('[data-gap]').forEach(b=>b.onclick=()=>load({arrivals:[0,0,0,0,0,0,+b.dataset.gap],a:'eight',b:'custom',cap:8,wait:1}));
  }
  sensitivity();
  experiment(0);
  document.querySelectorAll('[data-wait]').forEach(btn=>btn.onclick=()=>experiment(+btn.dataset.wait));
  $('showWin').onclick=()=>load();
  $('showLoss').onclick=()=>load({kind:1,seed:300229});
  $('showSix').onclick=()=>load({arrivals:evidence.audit.subset.arrivals,b:'custom'});
}
