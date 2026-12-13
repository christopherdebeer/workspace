// Continuous pose over time: per-frame solves vs tracking (start and prior from the last frames), on generated sessions.
// node devtools/simcap-track.mjs [sessions=3] [seconds=8] [out.json]
import {writeFileSync} from 'node:fs';
import {session, frames, rigOf} from '../client/simcap/trajectory.mjs';
import {SETS, project, solve} from '../client/simcap/estimate.mjs';
const NS=Number(process.argv[2]??3), SEC=Number(process.argv[3]??8), out=process.argv[4], HZ=50, set='F14', names=SETS[set].names;
const pct=(a,p)=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
// calibrated: the solver knows the session's ring mounts and each sensor's offset and gain (a perfect calibration);
// sensors only: offsets and gains known, ring mounts nominal; none: nominal mounts, raw readings
const conditions={calibrated:{mounts:true,sensors:true}, 'sensors only':{mounts:false,sensors:true}, none:{mounts:false,sensors:false}};
const rows=[];
for(const [cond,k] of Object.entries(conditions)) for(const mode of ['per-frame','tracking']){
  if(cond!=='calibrated' && mode==='per-frame') continue;
  const err=[], gross=[]; let n=0, fallbacks=0, t0=performance.now();
  for(let si=0;si<NS;si++){
    const s=session(101+si), fr=frames(s,{seconds:SEC,hz:HZ}), c=rigOf(s,k.mounts);
    let prev=null, prev2=null;
    for(const f of fr){
      if(f.clearance<.006 || f.rail) { prev=prev2=null; continue; }
      const y=f.reading.flatMap((v,i)=>v.map((x,j)=>k.sensors ? (x-s.sensors[i].offset[j])/s.sensors[i].gain[j] : x));
      const opt={c, ambient:f.ambient};
      let sol;
      if(mode==='tracking' && prev){
        const mean=prev2 ? prev.map((v,j)=>v+(v-prev2[j])) : prev;
        sol=solve(set,y,s.sites,{...opt, starts:[mean], prior:{mean, sigma:names.map(()=>4)}, iterations:20});
        if(sol.rms>3*s.rig.noise){ sol=solve(set,y,s.sites,opt); fallbacks++; }
      } else sol=solve(set,y,s.sites,opt);
      prev2=prev; prev=sol.theta;
      const truth=project(set,f.pose), e=names.map((_,j)=>Math.abs(sol.theta[j]-truth[j]));
      err.push(...e); gross.push(Math.max(...e)>15); n++;
    }
  }
  const ms=(performance.now()-t0)/n;
  const row={condition:cond, mode, frames:n, medianErrDeg:+pct(err,.5).toFixed(2), p90ErrDeg:+pct(err,.9).toFixed(2), p99ErrDeg:+pct(err,.99).toFixed(2),
    framesWithAJointOver15deg:+(gross.filter(Boolean).length/n).toFixed(3), fallbacks, msPerFrame:+ms.toFixed(1)};
  rows.push(row);
  console.log(`${cond.padEnd(12)} ${mode.padEnd(9)} frames ${n}  joint error median ${row.medianErrDeg}° p90 ${row.p90ErrDeg}° p99 ${row.p99ErrDeg}°  frames with a joint >15°: ${(100*row.framesWithAJointOver15deg).toFixed(1)}%  ${mode==='tracking'?'fallbacks '+fallbacks+'  ':''}${row.msPerFrame} ms/frame`);
}
if(out) writeFileSync(out, JSON.stringify({date:new Date().toISOString().slice(0,10), set, hz:HZ, seconds:SEC, sessions:NS, seeds:[...Array(NS)].map((_,i)=>101+i), layout:'hex', side:'palmar', rows}, null, 1));
