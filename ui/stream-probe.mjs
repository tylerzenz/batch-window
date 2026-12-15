import {$,range,svg,text,line,rect,fmt} from './shared.mjs';
import {firstReserve} from '../src/stream/probe.mjs';

export function probePanel(root) {
  const {totals,points}=evidence.probe.out.primary;
  const el=document.createElement('section');
  el.id='sProbe';el.className='s-studies';
  el.innerHTML=`<div><div class="s-kicker">First launch &nbsp;/&nbsp; Study 03b</div>
    <h3>How much can you trust one reading?</h3>
    <p class="s-copy">The first prompt starts on an empty GPU. Before anyone starts streaming, its timing gives us a clue about the cost of each input token. The bands show possible readings with ±64 µs of error. Move the white marker with the timer control.</p>
    <div class="s-inputs">
      <label>Prompt tokens <output id="pInputs"></output><input type="range" id="pSize" min="1" max="256" value="64"></label>
      <label>Timer error <output id="pOffset"></output><input type="range" id="pError" min="-160" max="96" value="-40"></label>
      <label>Actual cost<select id="pPrice"><option value="9">9 µs / token</option><option value="10" selected>10 µs / token</option></select></label>
    </div><div id="sMeter"></div>
    <p class="s-note" id="pReading"></p></div>
    <div><h3>Keep 108 µs in reserve or release it?</h3>
    <p class="s-copy">The midpoint rule picks the closer price. The interval rule releases only when the observed time is too low for the slower price. The scheduler sees the measured prompt cost after subtracting known overhead.</p>
    <div id="sDecide"></div>
    <p class="s-copy" id="pResult"></p>
    <p class="s-note">Frozen results · ${fmt(totals.constant.n)} simulated requests across two prices. The interval rule added ${totals.interval_bounded.good-totals.constant.good} passes (+${points.toFixed(2)} pp) over a constant reserve with zero stalls under bounded noise. The midpoint rule stalled ${fmt(totals.midpoint_bounded.stalled)} requests. With a biased timer, ${fmt(totals.interval_biased.stalled)} stalled under the interval rule. Prices stay constant during each run.</p></div>`;
  root.append(el);
  function draw(){
    const input=+$('pSize').value,error=+$('pError').value,price=+$('pPrice').value;
    const residual=price*input+error;
    $('pInputs').textContent=input;$('pOffset').textContent=error+' µs';
    range($('pSize'));range($('pError'));
    const pos=t=>87+(t-9*input+160)*300/(256+input);
    const mark=pos(residual);
    let body='';
    for(const [p,y,color] of [[9,26,'#a69bff'],[10,58,'#c0f475']]){
      body+=text(0,y+4,p+' µs / token','start',`fill="${color}"`)+
        rect(pos(p*input-64),y-8,pos(p*input+64)-pos(p*input-64),16,color,'rx="3" opacity=".5"')+
        line(pos(p*input),y-8,pos(p*input),y+8,color,'stroke-width="2"');
    }
    $('sMeter').innerHTML=svg(395,82,body+line(mark,4,mark,77,'white','stroke-width="2"'));
    $('pReading').textContent='Measured prompt cost '+fmt(residual)+' µs · true cost '+fmt(price*input)+' µs';
    const decisions=['midpoint','interval'].map(mode=>firstReserve({input,residual},mode));
    $('sDecide').innerHTML=decisions.map((r,i)=>`<div>${i?'Interval':'Midpoint'}<b class="${!r&&price===10?'negative':'positive'}">${r?'Keep 108 µs':price===10?'Released too early':'Release 108 µs'}</b></div>`).join('');
    $('pResult').textContent=Math.abs(error)>64?'The timer error is outside the assumed bound. The interval guarantee no longer holds.':
      decisions[1]?'This reading is compatible with the slower price. The interval rule keeps the margin.':
      'Even with 64 µs of error, this reading rules out the slower price.';
  }
  for(const id of ['pSize','pError','pPrice']) $(id).oninput=draw;
  draw();
}
