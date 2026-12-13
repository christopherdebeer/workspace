// Calibrate a session's rig from 16 roughly held poses, then track its free motion with what was learnt.
// node devtools/simcap-calibrate.mjs [sessions=3] [seconds=6] [out.json] [turns=1,4]
// turns: how many wrist attitudes each pose is held through (1 = the plain 16-pose routine).
// Calibration is staged (poses held to ±3°, then released to ±8°) and retried from perturbed mount starts while the fit is above 0.35 µT.
import {writeFileSync} from 'node:fs';
import {session, frames, rigOf, nominalRig, calibrationFrames} from '../client/simcap/trajectory.mjs';
import {SETS, project, solve, calibrateRobust, calibrationPoses} from '../client/simcap/estimate.mjs';
const NS=Number(process.argv[2]??3), SEC=Number(process.argv[3]??6), out=process.argv[4], TURNS=(process.argv[5]??'1,4').split(',').map(Number), set='F14', names=SETS[set].names;
const pct=(a,p)=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
function track(s, fr, c, correct){
  const err=[]; let gross=0, n=0, prev=null, prev2=null;
  for(const f of fr){
    if(f.clearance<.006 || f.rail){ prev=prev2=null; continue; }
    const y=correct(f.reading.flat()), opt={c, ambient:f.ambient};
    let sol;
    if(prev){ const mean=prev2?prev.map((v,j)=>v+(v-prev2[j])):prev;
      sol=solve(set,y,s.sites,{...opt,starts:[mean],prior:{mean,sigma:names.map(()=>4)},iterations:20});
      if(sol.rms>3*s.rig.noise) sol=solve(set,y,s.sites,opt);
    } else sol=solve(set,y,s.sites,opt);
    prev2=prev; prev=sol.theta;
    const t=project(set,f.pose), e=names.map((_,j)=>Math.abs(sol.theta[j]-t[j])); err.push(...e); gross+=Math.max(...e)>15; n++;
  }
  return {median:+pct(err,.5).toFixed(2), p90:+pct(err,.9).toFixed(2), p99:+pct(err,.99).toFixed(2), grossFrames:+(gross/n).toFixed(3), frames:n};
}
const rows=[];
for(let si=0;si<NS;si++){
  const s=session(101+si), truthRig=rigOf(s,true);
  const fr=frames(s,{seconds:SEC,hz:50});
  const exact=track(s,fr,truthRig,y=>y.map((v,i)=>(v-s.sensors[i/3|0].offset[i%3])/s.sensors[i/3|0].gain[i%3]));
  const row={seed:s.seed, exact, routines:[]};
  console.log(`session ${s.seed}   tracking, exact rig:   median ${exact.median}° p90 ${exact.p90}° p99 ${exact.p99}°  frames with a joint >15° ${(100*exact.grossFrames).toFixed(1)}%`);
  for(const turns of TURNS){
    const cal=calibrationFrames(s, calibrationPoses(), {turns});
    const t0=performance.now(), C=calibrateRobust(cal, s.sites, nominalRig(s), {seed:s.seed}), calMs=performance.now()-t0;
    const mountErr=C.mounts.map((m,i)=>({clock:+(m.clock-s.mounts[i].clock).toFixed(1), tilt:+(m.tilt-s.mounts[i].tilt).toFixed(1), slide:+(m.slide-s.mounts[i].slide).toFixed(2), radius:+(m.radius-s.mounts[i].radius).toFixed(2)}));
    const learnt=track(s,fr,{...nominalRig(s),mounts:C.mounts},y=>y.map((v,i)=>(v-C.offset[i])/C.gain[i]));
    const r={turns, calibration:{rmsFit_uT:+C.rms.toFixed(3), attempts:C.tried, seconds:+(calMs/1000).toFixed(1), mountError:mountErr,
      offsetErrorMax_uT:+Math.max(...C.offset.map((v,i)=>Math.abs(v-s.sensors[i/3|0].offset[i%3]))).toFixed(2),
      gainErrorMax:+Math.max(...C.gain.map((v,i)=>Math.abs(v-s.sensors[i/3|0].gain[i%3]))).toFixed(4)}, learnt};
    row.routines.push(r);
    console.log(`  ${turns} turn(s): fit ${C.rms.toFixed(3)} µT in ${(calMs/1000).toFixed(1)} s (${C.tried.length} attempt(s)); worst ring error clock ${Math.max(...mountErr.map(m=>Math.abs(m.clock)))}° tilt ${Math.max(...mountErr.map(m=>Math.abs(m.tilt)))}° slide ${Math.max(...mountErr.map(m=>Math.abs(m.slide)))} mm radius ${Math.max(...mountErr.map(m=>Math.abs(m.radius)))} mm; offsets ±${r.calibration.offsetErrorMax_uT} µT, gains ±${r.calibration.gainErrorMax}`);
    console.log(`     tracking, calibrated:  median ${learnt.median}° p90 ${learnt.p90}° p99 ${learnt.p99}°  frames with a joint >15° ${(100*learnt.grossFrames).toFixed(1)}%`);
  }
  rows.push(row);
}
if(out) writeFileSync(out, JSON.stringify({date:new Date().toISOString().slice(0,10), set, layout:'hex', side:'palmar', hz:50, seconds:SEC, poseSigmaDeg:8, readingsPerFrame:8, turns:TURNS, gate_uT:.35, rows}, null, 1));
