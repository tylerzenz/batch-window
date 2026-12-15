import {$,fmt,percent} from './shared.mjs';

export function sensitivity() {
  const {cells,setups,deadlines,unique}=evidence.robustness;
  $('sensitivity').innerHTML=`<div class="bar"><h2>When does a scheduling win disappear?</h2>
    <div class="switch push" id="compareGrid"><button class="active" data-grid="hybrid">Hybrid</button><button data-grid="pack">Queue plan</button></div></div>
    <p>Miss reduction against Fixed 5 on 1,024 more traces. Each row changes the fixed cost of starting a batch. Columns change the deadline. Select a cell for counts and latency.</p>
    <div class="scrolltable"><div id="heat"></div></div><div id="readCell"></div>
    <p>Hybrid lost to Fixed 5 at a 20 ms deadline for every setup cost tested. A policy trained at 32 ms can make poor choices under tighter constraints. Relative changes can look large when few requests are late.</p>
    <details><summary>Data independence and sensitivity checks</summary>
      <p>This exploratory sweep used seeds 900000–901023 across the eight development families, 48 requests each, with no retraining. Each cell uses the same arrivals. Per-request service stays at 3 ms.</p>
      <p>Distinct seeds can yield identical arrivals. We compared complete arrival arrays against both original sets, training and validation. The fresh original mix, unseen families and long traces had zero overlap. ${unique.extended.overlap} extended traces matched prior data. After excluding those and deduplicating the rest, ${fmt(unique.extended.distinct)} remained. Misses fell from ${fmt(unique.extended.before)} to ${fmt(unique.extended.after)} (${percent(unique.extended.reduction)}).</p>
    </details>`;
  let selected=19,policy='hybrid';
  function choose(i) {
    selected=i;
    const {setup,deadline,five}=cells[i],r=cells[i][policy];
    $('heat').querySelectorAll('button').forEach((el,j)=>el.classList.toggle('picked',j===i));
    $('readCell').innerHTML=`<b>${setup} ms setup · ${deadline} ms deadline</b><span>Misses &nbsp;${fmt(five.late)} → ${fmt(r.late)}</span><span>Mean &nbsp;${fmt(five.mean)} → ${fmt(r.mean)} ms</span><span>P95 &nbsp;${five.p95} → ${r.p95} ms</span>`;
  }
  function paint() {
    let body='<span>Setup</span>'+deadlines.map(x=>`<span>${x} ms</span>`).join('');
    for(const [i,setup] of setups.entries()) {
      body+=`<span>${setup} ms</span>`;
      for (let j=0;j<deadlines.length;j++) {
        const k=i*deadlines.length+j,cell=cells[k];
        const v=1-cell[policy].late/cell.five.late;
        const hue=v<0?'255,132,115':'182,242,113';
        const alpha=.09+Math.min(.5,Math.abs(v)*(v<0?3:.6));
        body+=`<button style="background:rgba(${hue},${alpha})" aria-label="${setup} ms setup, ${cell.deadline} ms deadline, ${percent(v)} reduction">${percent(v)}</button>`;
      }
    }
    $('heat').innerHTML=body;
    $('heat').querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>choose(i));
    choose(selected);
  }
  const buttons=$('compareGrid').querySelectorAll('button');
  buttons.forEach(btn=>btn.onclick=()=>{
    policy=btn.dataset.grid;
    buttons.forEach(b=>b.classList.toggle('active',btn===b));
    paint();
  });
  paint();
}
