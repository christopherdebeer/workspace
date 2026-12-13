// More than one magnet per ring, one palm sensor (A), three synergy coordinates (thumb, index, grasp).
// One sensor still gives three numbers, so extra magnets cannot add coordinates; they change the field's shape:
// conditioning, sensitivity to the ring turning on the finger (clock), and the cost of the hand leaving the synergy.
// Each ring design is a list of magnets placed relative to the ring's mount (clock offset, tilt, polarity); every
// magnet of a ring moves with the ring's own mount error. node devtools/simcap-ring-magnets.mjs [out.json]
import {writeFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {JOINTS, synergy, fieldAt, LAYOUTS} from '../client/simcap/pose.mjs';
import {COUPLING, coordsOf, toFingers, singleSession} from '../client/simcap/single.mjs';
import {nominalRig} from '../client/simcap/trajectory.mjs';
import {eigSym} from '../client/simcap/estimate.mjs';
const out=process.argv[2];
// home: 0 = the dorsal mount's clock; magnets: [clock offset (deg), tilt (deg; 90 = along the finger), polarity]
const DESIGNS={
  'one dorsal':            [[0,0,1]],
  'one palmar':            [[180,0,1]],
  'dorsal + palmar, same field direction': [[0,0,1],[180,0,-1]],   // radial axes opposed → both point the same way
  'dorsal + palmar, opposed':              [[0,0,1],[180,0,1]],
  'four radial (90° apart)':               [[0,0,1],[90,0,1],[180,0,1],[270,0,1]],
  'six axial (ring along the finger)':     [0,60,120,180,240,300].map(c=>[c,90,1]),
  'two axial (dorsal + palmar)':           [[0,90,1],[180,90,1]],
};
const sites=[LAYOUTS.A[0]];
const rigsFor=(base, design)=>design.map(([dc,tilt,pol])=>({...base, mounts:base.mounts.map(m=>({...m, clock:m.clock+dc, tilt:m.tilt+tilt, sign:m.sign*pol}))}));
const field=(pose, rigs, point=false)=>{ const b=[0,0,0]; for(const c of rigs){ const v=fieldAt(pose,sites,point?{...c,field:'point'}:c,[0,0,0]).magnets[0]; b[0]+=v[0]; b[1]+=v[1]; b[2]+=v[2]; } return b; };
const pct=(a,p)=>{ const s=a.filter(Number.isFinite).sort((x,y)=>x-y); return s.length?+s[Math.floor(p*(s.length-1))].toFixed(3):null; };
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rows=[];
for(const [name, design] of Object.entries(DESIGNS)){
  const s0=singleSession(101,{side:'dorsal'}), nominal=nominalRig(s0), rigs=rigsFor(nominal, design);
  const r=rng(5), g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  const sig=[], smin=[], crlb=[], clock=[], merr=[], ratio=[], railFrac=[];
  for(let n=0;n<150;n++){
    const q=[.05+.9*r(),.05+.9*r(),.05+.9*r()], y=x=>field(synergy(toFingers(x)),rigs,true), h=1e-3;
    const J=[[],[],[]]; for(let j=0;j<3;j++){ const a=q.slice(), b=q.slice(); a[j]+=h; b[j]-=h; const ya=y(a), yb=y(b); for(let i=0;i<3;i++) J[i][j]=(ya[i]-yb[i])/(2*h); }
    const JtJ=[0,1,2].map(a=>[0,1,2].map(b=>J.reduce((s,row)=>s+row[a]*row[b],0))), {values,V}=eigSym(JtJ), lmin=Math.max(1e-12,Math.min(...values));
    smin.push(Math.sqrt(lmin)); let worst=0; for(let j=0;j<3;j++){ let v=0; values.forEach((l,m)=>v+=V[j][m]**2/Math.max(l,1e-12)); worst=Math.max(worst,.5*Math.sqrt(v)); } crlb.push(worst);
    const p=synergy(toFingers(q)), b0=field(p,rigs); sig.push(Math.hypot(...b0)); railFrac.push(Math.max(...b0.map(Math.abs))>3000?1:0);
    // every ring turned 10° on its finger (same direction): the reading change
    const turned=rigsFor({...nominal, mounts:nominal.mounts.map(m=>({...m, clock:m.clock+10}))}, design), b1=field(p,turned); clock.push(Math.hypot(...b1.map((v,i)=>v-b0[i])));
    // natural departure from the synergy, scored at the coordinates it projects to
    const cp=COUPLING.natural, f=[0,1,2].map(()=>clamp(q[2]+cp.finger*g(),0,1)), pn=synergy([q[0],q[1],...f]);
    for(let k=0;k<4;k++){ const o=3+4*k, d=cp.joint*g(); pn[o]+=d; pn[o+1]-=d; pn[o+3]=cp.abd*g(); }
    const pc=pn.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max)), bn=field(pc,rigs), bp=field(synergy(toFingers(coordsOf(pc))),rigs), me=Math.hypot(...bn.map((v,i)=>v-bp[i]));
    merr.push(me); ratio.push(me/Math.sqrt(lmin));
  }
  // learned reference: nearest neighbours on static readings, natural hand, trained on 30 rigs (mount errors incl. clock ±15°), tested on 10 others
  const cp=COUPLING.natural, pose=()=>{ const q=[r(),r(),r()], f=[0,1,2].map(()=>clamp(q[2]+cp.finger*g(),0,1)), p=synergy([q[0],q[1],...f]);
    for(let k=0;k<4;k++){ const o=3+4*k, d=cp.joint*g(); p[o]+=d; p[o+1]-=d; p[o+3]=cp.abd*g(); } return p.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max)); };
  const sessRigs=Array.from({length:40},(_,i)=>{ const s=singleSession(4000+i,{side:'dorsal'}); return rigsFor({...s.rig, mounts:s.mounts}, design); });
  const sample=rs=>{ const p=pose(); return {x:field(p,rs,true).map(v=>v+.5*g()), y:coordsOf(p)}; };
  const knn=(tr,te,k=10)=>{ const E=[]; for(const t of te){ const best=[]; for(const s of tr){ const d=(s.x[0]-t.x[0])**2+(s.x[1]-t.x[1])**2+(s.x[2]-t.x[2])**2; if(best.length<k||d<best[k-1][0]){ best.push([d,s]); best.sort((a,b)=>a[0]-b[0]); if(best.length>k) best.pop(); } }
    const m=[0,0,0]; best.forEach(([,s])=>s.y.forEach((v,a)=>m[a]+=v/k)); m.forEach((v,a)=>E.push(Math.abs(v-t.y[a]))); } return E; };
  const known=knn(Array.from({length:15000},()=>sample(sessRigs[0])), Array.from({length:500},()=>sample(sessRigs[0])));
  const unknown=knn(Array.from({length:15000},(_,i)=>sample(sessRigs[i%30])), Array.from({length:500},(_,i)=>sample(sessRigs[30+i%10])));
  const row={design:name, magnets:design.length*5, signal_uT:pct(sig,.5), sigmaMin_uTperUnit:{median:pct(smin,.5), p10:pct(smin,.1)}, crlbUnits:{median:pct(crlb,.5), p90:pct(crlb,.9)},
    clockTurn10deg_uT:pct(clock,.5), clockToSignal:+(pct(clock,.5)/pct(sig,.5)).toFixed(3), naturalModelError_uT:pct(merr,.5), modelErrorOverSigmaMin:{median:pct(ratio,.5), p90:pct(ratio,.9)},
    railedPoses:+(railFrac.reduce((a,b)=>a+b,0)/railFrac.length).toFixed(3), learnedRef:{rigKnown:{median:pct(known,.5), p90:pct(known,.9)}, rigUnknown:{median:pct(unknown,.5), p90:pct(unknown,.9)}}};
  rows.push(row);
  console.log(`${name.padEnd(40)} signal ${row.signal_uT} µT  σmin ${row.sigmaMin_uTperUnit.median} µT/unit  10° ring turn ${row.clockTurn10deg_uT} µT (${(100*row.clockToSignal).toFixed(0)}%)  model err ${row.naturalModelError_uT} µT → ${row.modelErrorOverSigmaMin.median} units | learned: rig known ${row.learnedRef.rigKnown.median}/${row.learnedRef.rigKnown.p90}  other rigs ${row.learnedRef.rigUnknown.median}/${row.learnedRef.rigUnknown.p90}`);
}
if(out) writeFileSync(out, JSON.stringify({date:new Date().toISOString().slice(0,10), sensor:'A only', coordinates:'thumb, index, grasp', hand:'natural coupling', designs:DESIGNS, rows}, null, 1));
