import {$,fmt,percent} from './shared.mjs';

const signed=x=>(x>0?'+':'')+x.toFixed(2);
const interval=([,lo,hi])=>signed(lo)+' to '+signed(hi)+' pp';

export function pressurePanel(openExample){
  $('mEvidence').innerHTML=`<div class="bar">
      <div><div class="m-kicker">05b &nbsp; / &nbsp; Frozen experiment</div><h2>How much cache is enough?</h2></div>
      <label class="push">Traffic mix<select id="mMix"><option value="primary">Standard</option><option value="shift">Long or changing</option></select></label>
    </div>
    <p class="m-copy">Compare shared feedback at each capacity with private reservation at 128 pages. Each cell shows the percentage of requests that met both deadlines. Columns show pages. The rows change how many eligible prefix keys can still be reused.</p>
    <div class="m-benchmark"><div>
      <div id="mHeat"></div>
      <div class="m-key"><span><i class="yes"></i>Meets all limits</span><span><i class="no"></i>Misses a limit</span><span>16 tokens per page</span></div>
      <p id="mMin" class="m-copy"></p>
    </div><div id="mTest" aria-live="polite"></div></div>
    <div class="m-impact">
      <div class="bar"><h3>Who gained and who lost?</h3><span class="mono push">64 vs 128 pages · 100% keys</span></div>
      <div id="mImpact"></div>
      <div class="bar"><button id="mGain" class="btn">Replay a gain</button><button id="mLoss" class="btn">Replay a loss</button></div>
    </div>
    <details><summary>How to read the comparison</summary>
      <p class="m-copy">These archived pairs are independent of the live controls above. Each comparison uses identical arrivals, lengths, eight slots and synthetic timing. A pass requires a first token within 36 ms and no later gap over 2 ms. A stalled reply has at least one late gap. Each trial runs to completion.</p>
      <p class="m-copy">For the 64-page test with all eligible prefixes, we required a pass difference no worse than −2 percentage points at the lower 95% bound, a stall increase of at most 2 points at the upper bound and at least 98% of baseline output rate. The bounds use 4,000 paired resamples of entire episodes within four strata. Other cells are descriptive. A green cell can still have more interrupted replies. The percentages on the left are retained keys, not measured cache hit rates.</p>
    </details>`;
  let row=2,col=2;
  function draw(){
    const mix=$('mMix').value;
    const {all:tot,long,short,examples}=evidence.memoryImpact[mix];
    const categories=[['both','Passed both','#8095c0'],['gain','Gained a pass','var(--b)'],['loss','Lost a pass','var(--red)'],['neither','Missed both','#626c7e']];
    $('mImpact').innerHTML=`<div class="m-outcomes" aria-hidden="true">${categories.map(([k,,color])=>`<i style="background:${color};width:${100*tot[k]/tot.n}%"></i>`).join('')}</div>
      <div class="m-key">${categories.map(([k,n,color])=>`<span><i style="background:${color}"></i>${n} · ${fmt(tot[k])}</span>`).join('')}</div>
      <p class="m-copy">In the ${mix==='primary'?'standard':'long or changing'} half-cache comparison, <b>${long.stalled} of ${tot.stalled} stalls</b> affected long replies. That’s ${percent(long.stalled/long.n)} of replies with 64 or more tokens and ${percent(short.stalled/short.n)} of shorter ones. We grouped replies by final length after the run. The scheduler never knew these lengths in advance.</p>`;
    for(const id of ['gain','loss']){
      const button=$(id==='gain'?'mGain':'mLoss');
      button.textContent='Replay a '+id+' · #'+(examples[id].index+1);
      button.onclick=()=>openExample(examples[id],id);
    }
    const {levels,baseline:b}=evidence.memoryPressure[$('mMix').value];
    const {rate,curve}=levels[row],v=curve[col],s=v.stats,t=v.test;
    $('mHeat').innerHTML=`<span>Keys</span>${curve.map(x=>`<span>${x.pages}<small> p</small></span>`).join('')}`+
      levels.map((l,i)=>`<strong>${l.rate}%</strong>${l.curve.map((x,j)=>{
        const score=percent(x.stats.good/b.n);
        const info=`${l.rate}% keys, ${x.pages} pages, ${score} passing, ${x.pass?'within':'outside'} limits`;
        return `<button class="${x.pass?'yes':'no'}" data-cell="${i}-${j}" aria-pressed="${i===row&&j===col}" title="${info}" aria-label="${info}">${score.replace('%','')}<small>%</small></button>`;
      }).join('')}`).join('');
    $('mMin').innerHTML=`At ${rate}% key retention, <b>${levels[row].first??'no tested number of'} pages</b> met all three limits first. Each cell covers ${fmt(b.n)} requests in ${b.n/32} independent episodes.`;
    const delta=(label,num,ok,line)=>`<div><span>${label}</span><strong class="${ok?'m-ok':'m-bad'}">${num}</strong><small>${line}</small></div>`;
    $('mTest').innerHTML=`<div class="bar"><h3>${v.pages} pages · ${rate}% keys</h3><b class="push ${v.pass?'m-ok':'m-bad'}">${v.pass?'Within limits':'Outside limits'}</b></div>
      ${delta('Passes',signed(t.good[0])+' pp',t.good[1]>=-2,`${fmt(s.good)} vs ${fmt(b.good)} · 95% CI ${interval(t.good)}`)}
      ${delta('Stalled replies',signed(t.stall[0])+' pp',t.stall[2]<=2,`${s.stalled} vs ${b.stalled} · 95% CI ${interval(t.stall)}`)}
      ${delta('Output rate',signed((v.ratio-1)*100)+'%',v.ratio>=.98,`${fmt(s.throughput)} vs ${fmt(b.throughput)} tokens/s`)}`;
  }
  $('mMix').onchange=draw;
  $('mHeat').onclick=e=>{
    const cell=e.target.closest('[data-cell]');
    if(!cell)return;
    [row,col]=cell.dataset.cell.split('-').map(Number);
    draw();
    $('mHeat').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  };
  draw();
}

export function transferPanel(){
  const profiles=evidence.transfer;
  const rows=profiles.map(x=>`<tr><td>${x.width}</td><td>${x.originalMAPE.toFixed(2)}%</td><td>${x.scaledMAPE.toFixed(2)}%</td>
    <td>${x.study.point.point[1]} → ${x.study.point.observed[1]}</td><td>${x.study.upper.observed[0]} / ${x.study.small.observed[0]}</td></tr>`);
  return `<article class="panel m-transfer">
    <div class="m-kicker">04e &nbsp; / &nbsp; Same-day transfer pilot</div><h2>What happens when the block gets wider?</h2>
    <p class="m-copy">We doubled the hidden width of the feed-forward layer in one single-thread CPU block. We kept both guards frozen and measured new launches on an Apple M1 Pro. Only the narrow block met the 5% mean absolute percentage error target.</p>
    <div class="m-scroll"><table><thead><tr><th>Width</th><th>Original error</th><th>Rescaled error</th><th>Point stalls · forecast → replay</th><th>Passes · Upper / Cap 4</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>
    <p class="m-copy">For each width, 32 shapes set one scale factor and 64 separate shapes tested it. The last columns use eight fresh simulated queues with 192 requests in total per policy. The point forecast uses the original model. Replaying measured forward times changed which policy won. This small pilot leaves day-to-day variation and GPU transfer open.</p>
  </article>`;
}
