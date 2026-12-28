// SIMCAP continuous hand panel: a generated session plays; the solver tracks every joint from the readings alone.
import {session, frames, rigOf, nominalRig, calibrationFrames} from './trajectory.mjs';
import {SETS, project, expand, solve, calibrateRobust, calibrationPoses} from './estimate.mjs';
import {handPose, LAYOUTS} from './pose.mjs';
import {renderHand} from './hand-render.mjs';

const set='F14', names=SETS[set].names, HZ=25;
export function startContinuous(root){
  root.innerHTML=`<div class="layout"><div class="panel"><h3>Continuous hand · truth and estimated anatomy</h3>
  <canvas id="ctop" width="440" height="300" aria-label="Hand from the back, true and solved"></canvas>
  <canvas id="cside" width="440" height="170" aria-label="Hand from the side, true and solved"></canvas></div>
  <div class="panel"><div class="vcontrols">
   <label>Sensors<select id="clayout"><option value="hex" selected>six palm sensors</option><option value="quad">four palm sensors</option><option value="AB">A + B (two)</option></select></label>
   <label>Rings<select id="cside2"><option value="palmar" selected>palm side</option><option value="dorsal">back of finger</option></select></label>
   <label>Calibration<select id="ccal"><option value="routine" selected>16-pose routine</option><option value="routine4">16 poses × 4 wrist turns (about 10 s)</option><option value="calibrated">rig known exactly</option><option value="sensors">sensors only (rings nominal)</option><option value="none">none</option></select></label>
   <label>Session<select id="cseed">${[101,102,103,104].map(s=>`<option>${s}</option>`).join('')}</select></label>
  </div><button id="cplay">Pause</button>
  <table><thead><tr><th>joint</th><th>truth</th><th>solved</th><th>error</th></tr></thead><tbody id="cjoints"></tbody></table>
  <p id="cstats" class="readout"></p>
  <small>14 joint angles solved from one reading per frame (thumb CMC and opposition; MCP, PIP and abduction of each finger), starting from the last answer. DIP and thumb IP carry no magnet here, so no reading can tell them; they follow fixed rules. Synthetic: authored mounts, noise 0.5 µT. <a href="/simcap/notes/2026-12-13-continuous-pose">Method and results</a></small></div></div>`;
  const $=id=>root.querySelector('#'+id);
  let s, fr, i=0, prev=null, prev2=null, playing=true, errs=[], learnt=null, busy=false;
  const reset=()=>{
    s=session(+$('cseed').value,{layout:$('clayout').value, side:$('cside2').value});
    fr=frames(s,{seconds:40,hz:HZ}); i=0; prev=prev2=null; errs=[]; learnt=null;
    if($('ccal').value.startsWith('routine')){
      const turns=$('ccal').value==='routine4'?4:1;
      // (the wearer's 16 rough poses, then the rig solved from them: a couple of seconds, so paint the message first)
      busy=true; $('cstats').textContent=`calibrating: 16 roughly held poses${turns>1?`, each through ${turns} wrist turns`:''} → ring mounts, sensor offsets and gains…`;
      setTimeout(()=>{ const t0=performance.now(); learnt=calibrateRobust(calibrationFrames(s, calibrationPoses(), {turns}), s.sites, nominalRig(s), {seed:s.seed});
        learnt.ms=performance.now()-t0; busy=false; },30);
    }
  };
  ['clayout','cside2','ccal','cseed'].forEach(id=>$(id).onchange=reset);
  $('cplay').onclick=()=>{playing=!playing; $('cplay').textContent=playing?'Pause':'Play';};
  reset();
  function step(){
    const f=fr[i%fr.length]; i++;
    if(i%fr.length===0){ prev=prev2=null; }
    const cal=$('ccal').value;
    if(busy) return;
    const c= cal.startsWith('routine') ? {...nominalRig(s), mounts:learnt.mounts} : rigOf(s, cal==='calibrated');
    const y= cal.startsWith('routine') ? f.reading.flat().map((x,k)=>(x-learnt.offset[k])/learnt.gain[k])
      : f.reading.flatMap((v,k)=>v.map((x,j)=>cal==='none'?x:(x-s.sensors[k].offset[j])/s.sensors[k].gain[j]));
    const opt={c, ambient:f.ambient};
    let sol;
    if(prev){ const mean=prev2?prev.map((v,j)=>v+(v-prev2[j])):prev;
      sol=solve(set,y,s.sites,{...opt,starts:[mean],prior:{mean,sigma:names.map(()=>6)},iterations:12});
      if(sol.rms>3*s.rig.noise) sol=solve(set,y,s.sites,opt);
    } else sol=solve(set,y,s.sites,opt);
    prev2=prev; prev=sol.theta;
    const truth=project(set,f.pose), e=names.map((_,j)=>Math.abs(sol.theta[j]-truth[j]));
    errs.push(...e); if(errs.length>names.length*HZ*10) errs.splice(0,names.length);
    draw(f.pose, expand(set,sol.theta), rigOf(s,true), c);
    $('cjoints').innerHTML=names.map((n,j)=>`<tr><td>${n}</td><td>${truth[j].toFixed(1)}°</td><td>${sol.theta[j].toFixed(1)}°</td><td class="${e[j]<5?'good':'warn'}">${e[j].toFixed(1)}°</td></tr>`).join('');
    const sorted=errs.slice().sort((a,b)=>a-b);
    $('cstats').textContent=(learnt?`calibrated in ${(learnt.ms/1000).toFixed(1)} s (fit ${learnt.rms.toFixed(2)} µT) · `:'')+`last 10 s: joint error median ${sorted[sorted.length>>1].toFixed(1)}°, 90th percentile ${sorted[Math.floor(.9*sorted.length)].toFixed(1)}° · fit ${sol.rms.toFixed(2)} µT rms`;
  }
  function draw(truthPose, solvedPose, cTrue, cSolved){
    const actual={fingers:handPose(truthPose,cTrue),sites:s.sites}, estimated={fingers:handPose(solvedPose,cSolved),sites:s.sites};
    const rendered=renderHand($('ctop'),actual,{compare:estimated,live:true});
    for(const [id,view] of [['ctop',0],['cside',1]]){
      if(id==='ctop'&&rendered)continue;
      const cv=$(id), g=cv.getContext('2d'), w=cv.width, h=cv.height; g.clearRect(0,0,w,h);
      const P=view===0 ? v=>[w/2+v[0]*1900, h-30-v[1]*1650] : v=>[60+v[1]*1500, 25+v[2]*1050];
      const hand=(pose,c,col,wd)=>handPose(pose,c).forEach(f=>{ g.strokeStyle=col; g.lineWidth=wd; g.lineCap='round'; g.beginPath(); f.pts.forEach((p,k)=>k?g.lineTo(...P(p)):g.moveTo(...P(p))); g.stroke();
        g.fillStyle=col; g.beginPath(); g.arc(...P(f.marker.centre),4,0,7); g.fill(); });
      hand(truthPose,cTrue,'#7d8f8c',7); hand(solvedPose,cSolved,'#eab777',2.5);
      g.fillStyle='#68bbc4'; s.sites.forEach(p=>{ g.beginPath(); g.arc(...P(p),4,0,7); g.fill(); });
    }
  }
  let last=0;
  const loop=t=>{ if(playing && t-last>1000/HZ){ last=t; step(); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
