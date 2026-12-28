import {wearPanel} from './wear-ui.mjs';
import {renderHand} from './hand-render.mjs';
import {NAMES,rng} from './model.js';
import {rigDefaults,plant,measure,encode,closest,calibrate,openReference,rezero,sweep} from './physics.mjs';
const $=id=>document.getElementById(id);
const modes={A:'Palm A',diff:'A−B',AB:'Joint A+B'};
const pretty=m=>m===0?'Open':m===31?'Fist':NAMES.filter((_,i)=>m&(1<<i)).join(' + ');
const v3=v=>v.map(x=>x.toFixed(1)).join(' / ');
function drawHand(canvas,p,commands){
 if(renderHand(canvas,p))return;
 const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);ctx.lineCap='round';ctx.font='13px monospace';
 const project=([x,y,z])=>[w*.52+x*2300+z*870,h*.86-y*1600-z*780];
 const path=(vs,color,width)=>{ctx.beginPath();vs.map(project).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()};
 const pin=(v,color,r)=>{const [x,y]=project(v);ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()};
 path([[-.034,.01,0],[-.043,.043,0],[-.023,.06,0],[.03,.055,0],[.037,.014,0],[-.034,.01,0]],'#65797b',3);
 p.fingers.forEach(({pts,marker},i)=>{path(pts,commands[i]?'#d8c2a0':'#93aaa5',8);pin(marker.centre,'#f6bd71',4);
 path([marker.centre,marker.centre.map((x,i)=>x+.010*marker.axis[i])],'#f6bd71',2)});
 p.sites.forEach((s,i)=>{pin(s,i?'#65c2c5':'#edf3e7',5);const [x,y]=project(s);ctx.fillStyle='#dce9e5';ctx.fillText(i?'B':'A',x-3,y+19)});
}
import {sessionRows,header} from './corpus.mjs';
import {decode} from './decoder.mjs';
import {scenario,frameAt} from './timeline.mjs';
export function startBench(){
 const c={...rigDefaults}, commands=[0,0,0,0,0];let bank=calibrate(c), calText='Factory session · six poses', mode='A';
 const preview=new URLSearchParams(location.search).has('preview');document.body.classList.toggle('preview',preview);
 $('v2body').innerHTML=`<div class="layout"><div class="panel"><h3>Virtual hand</h3><canvas id="poseCanvas" width="440" height="320" aria-label="Hand, marker polarities and palm sensor positions"></canvas><div id="fingerInputs" class="full vcontrols"></div></div>
 <div class="panel full"><h3>Mount &amp; environment</h3><div id="rigInputs" class="vcontrols"></div><button id="geometryCase">Load capture-fit candidate</button></div></div>
 <section class="panel full"><h3>Frozen calibration</h3><div class="vcontrols"><label>Readout<select id="method2"><option value="A">Palm A</option><option value="diff">A−B differential</option><option value="AB">Joint A+B · six axes</option></select></label><label>Calibration state<output id="calState"></output></label></div>
 <p id="readout" class="readout"></p><button id="openRef">Re-zero with open hand</button><button id="fitSix">Capture six references</button><button id="restore">Restore default session</button>
 <p id="benchCaption"></p><table><thead><tr><th>Reading</th><th>Exact / 512</th><th>At rail</th></tr></thead><tbody id="sessionScores"></tbody></table></section>
 <section class="panel full"><h3>GAMBIT recording · 31 December 2025</h3><div id="capture">Loading capture…</div></section>`;
 function slider(parent,title,min,max,step,value,onChange){
   const l=document.createElement('label'),o=document.createElement('output'),s=document.createElement('input');l.append(title,o,s);s.type='range';Object.assign(s,{min,max,step,value});o.value=value;
   s.oninput=()=>{o.value=s.value;onChange(+s.value,false)};s.onchange=()=>onChange(+s.value,true);parent.append(l);return s;
 }
 function select(key,title,items){
   const l=document.createElement('label'),s=document.createElement('select');l.append(title,s);
   for(const [v,name] of items)s.add(new Option(name,v));s.value=String(c[key]);s.dataset.key=key;s.onchange=()=>{c[key]=key==='selected'?+s.value:s.value;update(true)};$('rigInputs').append(l);
 }
 const inputs={};
 for(let i=0;i<5;i++)slider($('fingerInputs'),NAMES[i]+' flexion (%)',0,100,1,0,v=>{commands[i]=v/100;update(false)});
 select('side','Disc mount',[['dorsal','Dorsal'],['palmar','Palmar']]);select('polarity','North axis',[['mixed','Mixed + + − + −'],['same','All toward palm']]);select('field','Magnet model',[['cylinder','Finite disc'],['point','Point dipole']]);select('selected','Adjust ring',NAMES.map((s,i)=>[i,s]));
 for(const [key,title,min,max,step] of [['remount','Ring displacement (mm)',-7,7,.5],['tilt','Ring tilt (°)',-90,90,1],['handRoll','Roll (°)',-180,180,1],['handPitch','Pitch (°)',-90,90,1],['handYaw','Yaw (°)',-180,180,1],['sensorY','Sensor distal offset (mm)',15,55,1],['sensorZ','Sensor palm height (mm)',4,24,1],['closure','Flexion amplitude',.8,1.2,.01],['baseline','A–B spacing (mm)',0,45,1],['coupling','Neighbour flexion fraction',0,.5,.01],['noise','Sensor noise σ (µT)',0,12,.5]]){
   inputs[key]=slider($('rigInputs'),title,min,max,step,c[key],(v,ended)=>{c[key]=v;update(ended)});
 }
 function update(run){
   try{
     const p=plant(commands,c);drawHand($('poseCanvas'),p,commands);
     if(preview)return;
     const observation=measure(p.field,c.noise,rng(c.seed+1107)), winners=bank[mode] && closest(encode(observation,mode),bank[mode]);
     const mixed=commands.some(x=>x!==0&&x!==1);
     $('readout').textContent=!winners?'Calibration unusable for this readout: a reference reached its sensor rail.':(mixed?'Intermediate pose':'Commanded '+pretty(commands.reduce((m,v,i)=>m+(v<<i),0)))+' · nearest '+pretty(winners[0].mask)+' ('+winners[0].distance.toFixed(1)+' µT), next '+pretty(winners[1].mask)+' ('+winners[1].distance.toFixed(1)+' µT). Palm A '+v3(observation[0].uT)+' µT. Closest sensor–magnet '+(1000*p.minDistance).toFixed(1)+' mm.';
     $('calState').value=calText;
     if(run){
       const rows=sweep(c,bank);$('sessionScores').innerHTML=Object.entries(rows).map(([m,r])=>'<tr><td>'+modes[m]+'</td><td>'+(r.n?r.correct:'Reference at rail')+'</td><td>'+(r.n?r.rails:'—')+'</td></tr>').join('');
       $('benchCaption').textContent='32 endpoint chords × 16 noise draws at this mount and attitude. Replay seed '+(c.seed+1009)+'. Intermediate poses display the nearest endpoint.';
     }
   }catch(e){$('readout').textContent=e.message;$('sessionScores').replaceChildren();$('benchCaption').textContent='Outside the evaluated domain.'}
 }
 $('geometryCase').onclick=async()=>{
   try{
     const r=await fetch($('v2').dataset.assets+'2026-12-12-geometry-grid.json');if(!r.ok)throw Error('Candidate unavailable');
     const cfg=(await r.json()).best.config;Object.assign(c,cfg);
     for(const [k,el] of Object.entries(inputs)){el.value=c[k];el.previousElementSibling.value=c[k]}
     for(const el of $('rigInputs').querySelectorAll('select'))el.value=c[el.dataset.key];
     update(true);
   }catch(e){$('readout').textContent=e.message}
 };
 $('method2').onchange=e=>{mode=e.target.value;update(false)};
 $('fitSix').onclick=()=>{try{const next=calibrate(c,503);bank=next;calText='Six poses captured at current settings';update(true)}catch(e){$('readout').textContent=e.message}};
 $('openRef').onclick=()=>{try{bank=rezero(bank,openReference(c,503));calText='Open re-zero · finger changes frozen';update(true)}catch(e){$('readout').textContent=e.message}};
 $('restore').onclick=()=>location.reload();
 if(preview){commands[1]=.68;commands[2]=.25;commands[3]=.85;update(false);return}
 update(true);
 const timeline=document.createElement('section');timeline.className='panel full';
 timeline.innerHTML='<h3>Virtual timeline</h3><label>Scenario seed <input type="number" value="301" min="0" max="4294967295" step="1"></label><label>Simulation tick <input type="range" min="0" max="3839" value="0"></label><output></output><p><a href="/simcap/notes/2026-12-13-virtual-clock">Sampling-rate study</a></p>';
 $('v2body').prepend(timeline);
 wearPanel($('v2body'),drawHand,$('v2').dataset.assets);
 const [seedInput,tickInput]=timeline.querySelectorAll('input'), report=timeline.querySelector('output');
 function seek(){
   const seed=seedInput.valueAsNumber;if(!Number.isInteger(seed)||seed<0||seed>4294967295){report.value='Enter an unsigned integer seed';return}
   const tick=Number(tickInput.value),frame=frameAt(scenario(seed),tick);
   report.value=(tick/120).toFixed(3)+' virtual s · '+pretty(frame.truth.target)+' · '+(frame.truth.moving?'in motion':'settled')+' · flexion '+frame.truth.flex.map(v=>Math.round(100*v)+'%').join(' / ')+' · palm A '+v3(frame.observation.readings[0].uT)+' µT';
 }
 const trainButton=document.createElement('button'), sampleButton=document.createElement('button'), diagnostic=document.createElement('output');
 trainButton.textContent='Run trained models on this seed';sampleButton.textContent='Download seed CSV';sampleButton.hidden=true;
 timeline.append(trainButton,sampleButton,diagnostic);
 let exported=null,weights=null;
 trainButton.onclick=async()=>{
   const seed=seedInput.valueAsNumber;if(!Number.isInteger(seed)||seed<0||seed>4294967295)return;
   trainButton.disabled=true;sampleButton.hidden=true;diagnostic.value='Generating virtual observations…';
   try{
     if(!weights){
       const response=await fetch($('v2').dataset.assets+'2026-12-13-decoder.json');
       if(!response.ok)throw Error('Weights unavailable');weights=await response.json();
     }
     const rows=sessionRows(seed,true,2), settled=rows.filter(row=>row[10]===1);
     const scores=['A','diff','joint'].map(mode=>{
       const correct=settled.filter(r=>decode([r.slice(2,5),r.slice(5,8)],mode,weights)===r[9]).length;
       return mode+' '+correct+'/'+settled.length;
     });
     exported={seed,text:[header,...rows.map(r=>r.join(','))].join('\n')+'\n'};
     diagnostic.value='Seed '+seed+' · settled chords · '+scores.join(' · ');sampleButton.hidden=false;
   }catch(e){diagnostic.value=e.message}finally{trainButton.disabled=false}
 };
 sampleButton.onclick=()=>{
   if(!exported)return;
   const url=URL.createObjectURL(new Blob([exported.text],{type:'text/csv'})),link=document.createElement('a');
   link.href=url;link.download='simcap-seed-'+exported.seed+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 seedInput.oninput=tickInput.oninput=seek;seek();loadCapture($('v2').dataset.assets).catch(e=>{$('capture').textContent='Recording unavailable. '+e.message});
}
async function loadCapture(base){
 const get=async name=>{const r=await fetch(base+name);if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
 const [report,trace]=await Promise.all(['2026-12-12-gambit-replay.json','2026-12-12-gambit-trace.json'].map(get));
 if(report.sha256!==trace.sha256||report.frames!==trace.counts.length)throw Error('Capture and analysis differ');
 const box=$('capture');
 box.innerHTML=`<p>Recorded board-frame field and the six-reference prediction. Each compound hold was excluded from calibration.</p><label>Jump to recorded hold <select id="hold"></select></label>
 <canvas id="signal" width="800" height="180" aria-label="Observed X, Y and Z magnetic field across the capture"></canvas>
 <label>Sample <input id="sample" type="range" min="0" step="1"></label><output id="measurement"></output>
 <table><thead><tr><th>Held-out chord</th><th>Median error</th><th>Within-hold scatter</th><th>Rank / 32</th></tr></thead><tbody id="realErrors"></tbody></table>`;
 const rows=report.held_out_compounds;
 $('realErrors').innerHTML=rows.map(r=>'<tr><td>'+pretty(r.mask)+'</td><td>'+r.residual_uT.toFixed(0)+' µT</td><td>'+r.within_hold_p50_uT.toFixed(0)+' µT</td><td>'+r.rank+'</td></tr>').join('');
 const input=$('sample'),sel=$('hold'),canvas=$('signal'),ctx=canvas.getContext('2d');
 sel.add(new Option('Unlabelled',''));for(const b of report.blocks)sel.add(new Option(pretty(b.mask)+' · '+b.start+'–'+b.end,b.start));
 input.max=trace.counts.length-1;input.value=String(report.blocks.find(b=>b.mask===31).start);
 function show(){
   const i=+input.value,b=report.blocks.find(b=>b.start<=i&&i<=b.end),v=trace.counts[i].map(x=>x*trace.uT_per_count);
   sel.value=b?String(b.start):'';
   const guess=closest(v,report.templates_uT)[0];$('measurement').value='Sample '+i+' · '+(b?pretty(b.mask):'unlabelled')+' · X/Y/Z '+v3(v)+' µT'+(b?' · additive prediction '+v3(report.templates_uT[b.mask])+' µT':'')+' · nearest chord '+pretty(guess.mask);
   const {width:w,height:h}=canvas;ctx.clearRect(0,0,w,h);
   if(b){ctx.fillStyle='#2c4246';ctx.fillRect(w*b.start/trace.counts.length,0,w*(b.end-b.start+1)/trace.counts.length,h)}
   const colors=['#edb779','#82cec4','#a4a9ee'];colors.forEach((col,k)=>{
     ctx.strokeStyle=col;ctx.beginPath();trace.counts.forEach((v,j)=>{const x=j*w/trace.counts.length,y=h/2-v[k]*h/68000;if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke();
     ctx.fillStyle=col;ctx.fillText('XYZ'[k],8+14*k,13);
   });
   ctx.strokeStyle='#fff';ctx.beginPath();ctx.moveTo(i*w/trace.counts.length,0);ctx.lineTo(i*w/trace.counts.length,h);ctx.stroke();
 }
 sel.onchange=()=>{input.value=sel.value||0;show()};input.oninput=show;show();
}
