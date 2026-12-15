import {icon} from './shared.mjs';
import {ruleLabels} from './stream-evidence.mjs';
import {trafficNames} from '../src/stream/traffic.mjs';

export function streamPanel() {
  const rules=Object.entries(ruleLabels).map(([id,name])=>`<option value="${id}">${name}</option>`).join('');
  return `<div class="heading">
    <div><h1>Decision lab</h1><div class="context" id="sContext"></div></div>
    <div class="tools">
    <select id="sCase" aria-label="Example">
      <option value="cliff">One token, four stalls</option>
      <option value="hidden">The score’s blind spot</option>
      <option value="mismatch">A timing error</option>
      <option value="victory">The fan-out win</option>
      <option value="failure">A late admission</option>
      <option value="minimal">Reduced counterexample</option>
      <option value="custom">Custom workload</option>
    </select>
    <button class="btn" id="sExport">${icon('download')}Export</button></div></div>
    <div class="s-controls">
      <div class="switch"><button id="sFork">${icon('fork')}One decision</button><button id="sCompare">Whole policy</button></div>
      <button class="textbtn" id="sSettings">${icon('sliders')}Workload &amp; targets</button>
      <button class="textbtn" id="sOpen">Open replay</button>
      <input type="file" accept=".json,application/json" id="sImport" hidden>
      <button class="textbtn" id="sReset">${icon('restart')}Reset</button>
    </div>
    <p id="sReplayNote" class="s-note" role="status" hidden></p>
    <div class="panel" id="sConfig" hidden>
      <div class="s-inputs">
      <label>Traffic<select id="sTraffic"><option value="-1">Edited requests</option>
        ${trafficNames.map((name,i)=>`<option value="${i}">${name}</option>`).join('')}</select></label>
      <label>Seed<input id="sSeed" type="number" min="0" max="4294967295" value="2300001"></label>
      <label>First target · ms<input id="sFirst" type="number" min="1" max="500" value="24"></label>
      <label>Gap target · µs<input id="sGap" type="number" min="800" max="5000" value="1800"></label>
      <label>Step overhead · µs<input id="sOver" type="number" min="0" max="500" value="10"></label>
      <label>Actual µs / input<input id="sPrice" type="number" min="5" max="15" value="9"></label>
      <label>KV pages<input id="sPages" type="number" min="80" max="320" value="160"></label>
      <label>Active slots<input id="sSlots" type="number" min="1" max="16" value="8"></label>
      </div>
      <p class="s-note">Generated traces contain 32 requests. The predictor always assumes 9 µs per input token. Changing the actual cost tests prediction error.</p>
      <label id="sManual">Arrival in µs, prompt tokens, output tokens · one request per line
        <textarea spellcheck="false" id="sJobs" maxlength="2000"></textarea>
        <span class="s-note">Up to 40 rows. Use sorted arrivals from 0 to 10,000,000, prompts from 1 to 1,100 and outputs from 1 to 128. Policies only see a limit of 128.</span></label>
      <div class="bar"><button class="btn lime" id="sApply">Apply changes</button>
      <button class="btn" id="sEdit">Edit current requests</button><span id="sError" role="alert" class="negative"></span></div>
    </div>
    <div class="s-main">
      <div class="panel s-stage">
        <div class="bar"><h2>Token timeline</h2><div class="s-legend push"><span>▰ Prompt</span><span>● Output</span><span class="negative">━ Late gap</span></div></div>
        <div id="sTotals"></div>
        <div id="sChart" role="img" aria-label="Each request has two tracks, A above B. Select a request or use the request menu."></div>
        <div class="bar s-live" id="sLive"></div>
        <div class="playback">
          <button class="play" id="sPlay" aria-label="Play both schedules">${icon('play')}</button>
          <button class="iconbtn" id="sRewind" aria-label="Replay from start" title="Replay from start">${icon('restart')}</button>
          <input type="range" min="0" max="1" value="0" aria-label="Stream clock" id="sTime">
          <output id="sClock"></output>
          <button id="sZoom" class="btn">Zoom out</button>
        </div>
      </div>
      <aside class="panel s-side">
        <div id="sForkPanel">
          <div class="bar"><h2>Edit one launch</h2><span id="sIteration" class="tag push"></span></div>
          <p class="s-note">Pick a bar to change the prompt budget at that step. The same scheduler takes over afterward.</p>
          <div class="bar"><button class="iconbtn" id="sPrev" aria-label="Previous prompt step">${icon('left')}</button>
          <div id="sStrip"></div><button class="iconbtn" id="sNext" aria-label="Next prompt step">${icon('right')}</button></div>
          <label class="s-lab">Original policy<select id="sRule">${rules}</select></label>
          <div class="s-slider"><label for="sBudget">Branch budget</label>
            <div class="bar"><button id="sLess" class="btn" aria-label="Decrease by one token">−1</button>
            <output id="sAmount"></output><button id="sMore" class="btn" aria-label="Increase by one token">+1</button></div>
            <input type="range" min="0" max="256" id="sBudget" aria-label="Branch budget in prompt tokens">
          </div>
          <div class="s-buttons"><button class="textbtn" id="sFit">Use guard</button><button class="textbtn" id="sUndo">Match A</button></div>
          <div id="sDelta"></div>
          <details class="s-charge"><summary>What took the time?</summary><div id="sCharge"></div></details>
          <button class="btn" id="sScan">Scan every budget</button>
          <div id="sLandscape" hidden></div>
        </div>
        <div id="sPolicyPanel" hidden>
          <h2>Race two policies</h2>
          <p class="s-note">Both start empty with the same jobs, GPU and memory. Select a policy to rerun the entire schedule.</p>
          <label class="s-lab a">A · Baseline<select id="sBase">${rules}</select></label>
          <p class="s-note" id="sBaseInfo"></p>
          <label class="s-lab b">B · Challenger<select id="sAlt">${rules}</select></label>
          <p class="s-note" id="sAltInfo"></p>
          <div id="sPolicyDelta"></div>
          <button id="sIntervene" class="btn">${icon('fork')}Edit a decision in A</button>
        </div>
      </aside>
    </div>
    <div class="panel s-focus">
      <div class="bar"><h2>Request inspector</h2><select id="sRequest" aria-label="Inspect a request"></select><span class="push s-note" id="sJobInfo"></span></div>
      <div id="sInspect"></div>
      <p class="s-copy" id="sFinding"></p>
    </div>
    <details class="panel s-detail"><summary>Model, service targets &amp; timeline key</summary>
    <p>Each request gets one row. Purple A is above green B. A dotted line marks queue time, a thick bar marks prompt processing, and the first large dot is the start of the reply. Red marks flag missed deadlines. Click a track to inspect a request. For crowded views up to nine rows are shown. The menu reaches every request.</p>
    <p>A pass requires the first output by the first target and every later gap at or below the gap target. Each ready sequence emits one token per step. Prompt work shares the step with decode. Output length is hidden until the last token. Each admission reserves enough 16-token pages for the prompt and the 128-token limit.</p>
    <p>One hypothetical GPU. Each step costs the controller overhead, 650 µs setup, the displayed cost per input, 55 µs per output and 2 µs per occupied page. The guard uses the same formula with 9 µs per input. Its recommendation can fail with an inaccurate model or an infeasible gap. Future arrivals and output lengths are visible only in retrospective replay. All displayed timings are simulations.</p></details>
    <div class="panel s-evidence" id="streamEvidence"></div>`;
}
