import {$,fmt} from './shared.mjs';
import {windowsOf} from '../src/windows.mjs';

// Frozen two-worker comparison. Clicking an interval restores the documented
// resources and supplies only the selected workload to the live lab.
export function windowPanel(load) {
  const sample=windowsOf(evidence.azure,evidence.following);
  const all={jobs:sample.jobs,span:sample.jobs.at(-1).arrival,
    input:sample.windows.reduce((n,w)=>n+w.input,0),output:sample.windows.reduce((n,w)=>n+w.output,0)};
  const {pairs,tally,pooled,combined}=evidence.windows;
  const max=Math.max(...pairs.map(p=>Math.abs(p.speedChange)));
  const change=v=>Math.abs(v)<.005?'0%':(v>0?'+':'')+v.toFixed(2)+'%';
  const el=$('traceWindows');
  el.innerHTML=`<div class="bar"><div><div class="s-kicker">Azure · Fixed two-GPU comparison</div>
    <h2>Does the last request change the result?</h2></div>
    <button class="btn push" id="fullTrace">Replay all ${fmt(all.jobs.length)} requests ${iconArrow()}</button></div>
    <p class="s-copy">Continuous admission improves output throughput in ${tally.faster} windows, ties in ${tally.equal} and loses in ${tally.slower}. It improves p95 first-token time in ${tally.first}. Each column starts empty with the next 128 requests.</p>
    <div class="window-bars">${pairs.map((p,i)=>{
      const c=p.slower?'var(--red)':p.faster?'var(--b)':'var(--muted)';
      return `<button data-window="${i}" style="--tone:${c}" title="Window ${i+1} · ${change(p.speedChange)} throughput" aria-label="Replay window ${i+1}, ${change(p.speedChange)} throughput">
        <b>${change(p.speedChange)}</b>
        <span><i style="height:${Math.max(2,49*Math.abs(p.speedChange)/max)}%;${p.slower?'top':'bottom'}:50%"></i></span>
        <em>${i+1}</em></button>`;
    }).join('')}</div>
    <p class="s-copy"><b>${change(pooled)} across 12 separate runs · ${change(combined.speedChange)} over one uninterrupted run.</b> Resetting the workers between windows changes the result. When all requests run together, p95 first-token time goes from ${fmt(combined.rows[0].p95First)} to ${fmt(combined.rows[1].p95First)} ms.</p>
    <p class="s-note">Select any column to restore the two-worker settings and replay that window. The chart uses 1,024 pages, eight slots and 128 prompt tokens per step. It stays fixed when you change the cluster above. This short sample is descriptive.</p>`;
  function iconArrow(){return '<span aria-hidden="true">↑</span>';}
  const buttons=el.querySelectorAll('[data-window]');
  for(const button of buttons)button.onclick=()=>load(button.dataset.window);
  $('fullTrace').onclick=()=>load('all');
  return index=>{
    for(const button of buttons)button.classList.toggle('active',button.dataset.window===index);
    return index==='all'?all:sample.windows[Number(index)];
  };
}
