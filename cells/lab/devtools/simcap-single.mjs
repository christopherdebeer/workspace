// One palm sensor + 6-axis IMU, three synergy coordinates (thumb, index, middle+ring+little): how well can they be
// followed, and how much does the hand leaving the synergy cost? Physics filter (IEKF over the coordinates and the IMU
// heading error) with the rig exact, calibrated by the single-sensor routine, or nominal; and a nearest-neighbour
// regressor on static readings as an estimate of what a learned model could reach (rig known / unknown).
// node devtools/simcap-single.mjs [sessions=4] [seconds=20] [out.json]
import {writeFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {JOINTS, synergy, fieldAt, LAYOUTS} from '../client/simcap/pose.mjs';
import {COUPLING, coordsOf, singleSession, singleFrames, trackSingle, singleCalibrationFrames, calibrateSingle, nominalRig} from '../client/simcap/single.mjs';
import {earthFrom} from '../client/simcap/imu.mjs';
const NS=+(process.argv[2]??4), SEC=+(process.argv[3]??20), out=process.argv[4];
const pct=(a,p)=>{ if(!a.length) return null; const s=a.slice().sort((x,y)=>x-y); return +s[Math.floor(p*(s.length-1))].toFixed(3); };
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const summary=E=>({median:E.map(a=>pct(a,.5)), p90:E.map(a=>pct(a,.9)), pooledMedian:pct(E.flat(),.5), pooledP90:pct(E.flat(),.9)});
const rows=[];
for(const side of ['palmar','dorsal']) for(const coupling of Object.keys(COUPLING)){
  const cond={exact:[[],[],[]], calibrated:[[],[],[]], nominal:[[],[],[]]}, earthErr=[], cal=[];
  for(let si=0;si<NS;si++){
    const s=singleSession(101+si,{side, coupling}), fr=singleFrames(s,{seconds:SEC});
    const cf=singleCalibrationFrames(s), C=calibrateSingle(cf, nominalRig(s));
    cal.push({seed:s.seed, rms_uT:+C.rms.toFixed(2), headingError:+(C.heading-cf[0].truthHeading).toFixed(2)});
    const runs={exact:[{...s.rig,mounts:s.mounts},s.sensors[0].offset,s.sensors[0].gain], calibrated:[{...nominalRig(s),mounts:C.mounts},C.offset,C.gain], nominal:[nominalRig(s),[0,0,0],[1,1,1]]};
    for(const [name,[c,offset,gain]] of Object.entries(runs)){
      const est=trackSingle(fr,c,{offset,gain});
      fr.forEach((f,k)=>{ if(k<50 || f.clearance<.006 || f.rail) return; est[k].q.forEach((v,j)=>cond[name][j].push(Math.abs(v-f.coords[j])));
        if(name==='exact'){ const e=earthFrom(f.R,est[k].heading); earthErr.push(Math.hypot(...e.map((v,j)=>v-f.ambient[j]))); } });
    }
  }
  // learned-model reference: k nearest neighbours on static magnet readings (Earth removed exactly), 20 000 training poses
  const r=rng(11), g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r()), cp=COUPLING[coupling];
  const pose=()=>{ const q=[r(),r(),r()], f=cp.finger==null?[r(),r(),r()]:[0,1,2].map(()=>clamp(q[2]+cp.finger*g(),0,1)), p=synergy([q[0],q[1],...f]);
    for(let k=0;k<4;k++){ const o=3+4*k, d=cp.joint*g(); p[o]+=d; p[o+1]-=d; p[o+3]=cp.abd*g(); } p[0]+=cp.joint*.5*g(); p[1]+=cp.joint*.5*g(); return p.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max)); };
  const rigs=Array.from({length:40},(_,i)=>{ const s=singleSession(3000+i,{side,coupling}); return {...s.rig,mounts:s.mounts,field:'point'}; });
  const sample=c=>{ const p=pose(); return {x:fieldAt(p,[LAYOUTS.A[0]],c,[0,0,0]).magnets[0].map(v=>v+.5*g()), y:coordsOf(p)}; };
  const knn=(tr,te,k=10)=>{ const E=[[],[],[]]; for(const t of te){ const best=[]; for(const s of tr){ const d=(s.x[0]-t.x[0])**2+(s.x[1]-t.x[1])**2+(s.x[2]-t.x[2])**2; if(best.length<k||d<best[k-1][0]){ best.push([d,s]); best.sort((a,b)=>a[0]-b[0]); if(best.length>k) best.pop(); } }
    const m=[0,0,0]; best.forEach(([,s])=>s.y.forEach((v,a)=>m[a]+=v/k)); m.forEach((v,a)=>E[a].push(Math.abs(v-t.y[a]))); } return E; };
  const known=knn(Array.from({length:20000},()=>sample(rigs[0])), Array.from({length:600},()=>sample(rigs[0])));
  const unknown=knn(Array.from({length:20000},(_,i)=>sample(rigs[i%30])), Array.from({length:600},(_,i)=>sample(rigs[30+i%10])));
  const row={side, coupling, filter:Object.fromEntries(Object.entries(cond).map(([k,E])=>[k,summary(E)])), learnedReference:{rigKnown:summary(known), rigUnknown:summary(unknown)},
    earthPredictionError_uT:{median:pct(earthErr,.5), p90:pct(earthErr,.9)}, calibration:cal};
  rows.push(row);
  const f=x=>`${x.pooledMedian}/${x.pooledP90}`;
  console.log(`${side.padEnd(7)} ${coupling.padEnd(12)} filter: exact ${f(row.filter.exact)}  calibrated ${f(row.filter.calibrated)}  nominal ${f(row.filter.nominal)} | learned ref: rig known ${f(row.learnedReference.rigKnown)}  unknown ${f(row.learnedReference.rigUnknown)} | Earth error ${row.earthPredictionError_uT.median} µT`);
}
if(out) writeFileSync(out, JSON.stringify({date:new Date().toISOString().slice(0,10), units:'flexion 0 open … 1 closed (coordinate error, median/p90 pooled over thumb, index, grasp)', sessions:NS, seconds:SEC, hz:50, coupling:COUPLING, rows}, null, 1));
