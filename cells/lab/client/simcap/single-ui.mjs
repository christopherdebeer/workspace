// SIMCAP single-sensor panel: one palm magnetometer + IMU, three synergy coordinates and the IMU heading followed
// by the filter in single.mjs. The session is generated and filtered when chosen, then played back.
import {COORDS, setHandPrior, singleSession, singleFrames, trackSingle, singleCalibrationFrames, calibrateSingle, nominalRig, toFingers} from './single.mjs';
import {handPose, synergy, LAYOUTS} from './pose.mjs';
import {earthFrom} from './imu.mjs';
import {renderHand} from './hand-render.mjs';

const HZ=50, PLAY=25;
export function startSingle(root){
  root.innerHTML=`<div class="layout"><div class="panel"><h3>One sensor · truth and estimated synergy hand</h3>
  <canvas id="stop" width="440" height="280" aria-label="Hand from the back, true and estimated"></canvas>
  <canvas id="strace" width="440" height="230" aria-label="Thumb, index and grasp coordinates over the last ten seconds, true and estimated"></canvas></div>
  <div class="panel"><div class="vcontrols">
   <label>Hand<select id="scoup"><option value="exact">exact synergy</option><option value="tight">tight</option><option value="natural" selected>natural</option><option value="independent">independent fingers</option><option value="measured">measured (daily activities)</option><option value="real">real poses (22 people, daily activities)</option></select></label>
   <label>Rings<select id="sside"><option value="dorsal" selected>back of finger</option><option value="palmar">palm side</option></select></label>
   <label>Rig<select id="srig"><option value="exact" selected>known exactly</option><option value="calibrated">12-pose routine</option><option value="nominal">nominal, uncalibrated</option></select></label>
   <label>Session<select id="sseed">${[101,102,103,104].map(s=>`<option>${s}</option>`).join('')}</select></label>
  </div><button id="splay">Pause</button>
  <table><thead><tr><th>coordinate</th><th>truth</th><th>estimate</th><th>error</th></tr></thead><tbody id="scoords"></tbody></table>
  <p id="sstats" class="readout"></p>
  <small>One magnetometer gives three numbers, so the hand is reduced to three coordinates: thumb, index, and the other three fingers together (0 open, 1 closed). The filter solves them with the IMU's heading error, which drifts because heading comes from the gyro alone. "Natural" and "independent" hands leave the three coordinates; that departure shows as error. Synthetic: authored mounts, couplings and IMU noise. <a href="/simcap/a/2026-12-13-single-sensor.md">Method and results</a></small></div></div>`;
  const $=id=>root.querySelector('#'+id);
  let s, fr, est, i=0, playing=true, note='', prior=null;
  const reset=()=>{
    $('sstats').textContent='generating and filtering a 40 s session…';
    setTimeout(async ()=>{
      if($('scoup').value==='real' && !prior) setHandPrior(prior=await (await fetch('/simcap/a/hand-prior-kinmus.json')).json());
      s=singleSession(+$('sseed').value,{side:$('sside').value, coupling:$('scoup').value}); fr=singleFrames(s,{seconds:40, hz:HZ}); i=0;
      let c={...s.rig,mounts:s.mounts}, offset=s.sensors[0].offset, gain=s.sensors[0].gain; note='';
      if($('srig').value==='calibrated'){ const t0=performance.now(), C=calibrateSingle(singleCalibrationFrames(s), nominalRig(s)); c={...nominalRig(s),mounts:C.mounts}; offset=C.offset; gain=C.gain; note=`routine solved in ${((performance.now()-t0)/1000).toFixed(1)} s (fit ${C.rms.toFixed(2)} µT) · `; }
      if($('srig').value==='nominal'){ c=nominalRig(s); offset=[0,0,0]; gain=[1,1,1]; }
      est=trackSingle(fr,c,{offset,gain,hz:HZ});
    },30);
  };
  ['scoup','sside','srig','sseed'].forEach(id=>$(id).onchange=reset);
  $('splay').onclick=()=>{ playing=!playing; $('splay').textContent=playing?'Pause':'Play'; };
  reset();
  function step(){
    if(!est) return;
    const k=i%fr.length, f=fr[k], e=est[k]; i+=HZ/PLAY;
    const err=e.q.map((v,j)=>Math.abs(v-f.coords[j]));
    $('scoords').innerHTML=COORDS.map((n,j)=>`<tr><td>${n}</td><td>${f.coords[j].toFixed(2)}</td><td>${e.q[j].toFixed(2)}</td><td class="${err[j]<.1?'good':'warn'}">${err[j].toFixed(2)}</td></tr>`).join('');
    const lo=Math.max(50,k-10*HZ), win=[]; for(let a=lo;a<=k;a++) if(fr[a].clearance>=.006 && !fr[a].rail) win.push(...est[a].q.map((v,j)=>Math.abs(v-fr[a].coords[j])));
    win.sort((a,b)=>a-b); const eE=earthFrom(f.R,e.heading), eErr=Math.hypot(...eE.map((v,j)=>v-f.ambient[j]));
    $('sstats').textContent=note+(win.length?`last 10 s: coordinate error median ${win[win.length>>1].toFixed(2)}, 90th percentile ${win[Math.floor(.9*win.length)].toFixed(2)} · `:'')+`Earth field predicted to ${eErr.toFixed(1)} µT`;
    drawHand(f, e); drawTrace(k);
  }
  function drawHand(f, e){
    const cv=$('stop'), c={...s.rig,mounts:s.mounts};
    if(renderHand(cv,{fingers:handPose(f.pose,c),sites:LAYOUTS.A},{compare:{fingers:handPose(synergy(toFingers(e.q)),c),sites:LAYOUTS.A},live:true}))return;
    const g=cv.getContext('2d'), w=cv.width, h=cv.height; g.clearRect(0,0,w,h);
    const P=v=>[w/2+v[0]*1900, h-30-v[1]*1650];
    const hand=(pose,col,wd)=>handPose(pose,c).forEach(fi=>{ g.strokeStyle=col; g.lineWidth=wd; g.lineCap='round'; g.beginPath(); fi.pts.forEach((p,k)=>k?g.lineTo(...P(p)):g.moveTo(...P(p))); g.stroke();
      g.fillStyle=col; g.beginPath(); g.arc(...P(fi.marker.centre),4,0,7); g.fill(); });
    hand(f.pose,'#7d8f8c',7); hand(synergy(toFingers(e.q)),'#eab777',2.5);
    g.fillStyle='#68bbc4'; g.beginPath(); g.arc(...P(LAYOUTS.A[0]),5,0,7); g.fill();
  }
  function drawTrace(k){
    const cv=$('strace'), g=cv.getContext('2d'), w=cv.width, h=cv.height; g.clearRect(0,0,w,h);
    const lo=Math.max(0,k-10*HZ), rowH=h/3, X=a=>8+(a-lo)/(10*HZ)*(w-16);
    COORDS.forEach((n,j)=>{
      const y0=j*rowH, Y=v=>y0+rowH-8-(rowH-20)*Math.max(0,Math.min(1,v));
      g.fillStyle='#a7b5b3'; g.font='11px ui-monospace,monospace'; g.fillText(n,10,y0+12);
      for(const [key,col,wd] of [['truth','#7d8f8c',4],['est','#eab777',1.5]]){
        g.strokeStyle=col; g.lineWidth=wd; g.beginPath();
        for(let a=lo;a<=k;a++){ const v=key==='truth'?fr[a].coords[j]:est[a].q[j]; a===lo?g.moveTo(X(a),Y(v)):g.lineTo(X(a),Y(v)); }
        g.stroke();
      }
    });
  }
  let last=0;
  const loop=t=>{ if(playing && t-last>1000/PLAY){ last=t; step(); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
