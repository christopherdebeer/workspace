// Five fingers from one palm sensor + IMU over time: do motion priors recover what one reading cannot?
// Hand behaviours (sparse1: one finger moves at a time; sparse2: two at a time; natural: synergy + spread;
// real: KIN-MUS poses, held-out half; independent: all five at random), with and without returns to the open hand.
// Trackers: b3 (3-coordinate IEKF, single.mjs) and rw5/syn5/imm5/imm5a (single5.mjs); controls: the prior mean, and a
// null path (two branches with identical readings). Rig exact or nominal; dorsal rings; fresh seeds.
// node devtools/simcap-five-track.mjs <scenario|null> [sessions=6] [seconds=30] [out.json]
import {writeFileSync, readFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {measure} from '../client/simcap/physics.mjs';
import {JOINTS, LAYOUTS, synergy, fieldAt, clearance} from '../client/simcap/pose.mjs';
import {COUPLING, setHandPrior, randomPose, fingerFlexion, singleSession, trackSingle, nominalRig, toFingers} from '../client/simcap/single.mjs';
import {imuTrack, attitudeFilter, earthFrom, rotation} from '../client/simcap/imu.mjs';
import {trackFive, flexionPrior, OPEN5, FINGERS} from '../client/simcap/single5.mjs';

const [SCEN='sparse1', NSs='6', SECs='30', OUT]=process.argv.slice(2), NS=+NSs, SEC=+SECs, HZ=25, SIDE='dorsal', MODEL=+(process.env.MODEL??5);
const all=JSON.parse(readFileSync(new URL('./data/hand-prior-kinmus.json', import.meta.url),'utf8')).poses;
const learn=all.filter((_,i)=>i%2===0), heldOut=all.filter((_,i)=>i%2===1);   // prior learnt on even samples; 'real' draws odd ones
const prior=flexionPrior(learn, fingerFlexion); setHandPrior(heldOut);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), ease=t=>t*t*t*(10-15*t+6*t*t);
// within-finger variation (MCP–PIP disagreement, abduction; thumb CMC/opposition) is a per-finger state that is
// redrawn only for the fingers that move, so fingers at rest stay exactly at rest. NOJIT=1 removes it.
const JIT={d:[0,0,0,0,0], e:[0,0,0,0,0]};
const jitter=(f,r,g,cp,moving=[0,1,2,3,4])=>{ if(process.env.NOJIT) cp={joint:0,abd:0};
  for(const i of moving){ JIT.d[i]=cp.joint*(i?1:.5)*g(); JIT.e[i]=(i?cp.abd:cp.joint*.5)*g(); }
  const p=synergy(f); for(let k=0;k<4;k++){ const o=3+4*k; p[o]+=JIT.d[k+1]; p[o+1]-=JIT.d[k+1]; p[o+3]=JIT.e[k+1]; } p[0]+=JIT.d[0]; p[1]+=JIT.e[0];
  return p.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max)); };

/** session frames with a chosen hand behaviour; openEvery>0 returns to the open hand about that often (seconds) */
function frames(s, scen, {seconds=SEC, hz=HZ, openEvery=0, openHold=1}={}){
  const r=rng(s.seed*7919+11), nr=rng(s.seed*104729+13), c={...s.rig, mounts:s.mounts}, nat=COUPLING.natural;
  const g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  let flex=[...OPEN5], moving=[], sinceOpen=0;
  const target=()=>{
    if(openEvery && sinceOpen>=openEvery*(.7+.6*r())){ sinceOpen=0; flex=[...OPEN5]; moving=[-1]; return jitter(flex,r,g,{joint:3,abd:2}); }  // open return: all fingers move
    if(scen==='sparse1'||scen==='sparse2'){ const k=scen==='sparse1'?1:2, pick=[]; while(pick.length<k){ const i=Math.floor(5*r()); if(!pick.includes(i)) pick.push(i); }
      pick.forEach(i=>{ let v; do v=r(); while(Math.abs(v-flex[i])<.25); flex[i]=v; }); moving=pick; return jitter(flex,r,g,nat,pick); }
    if(scen==='independent'){ flex=[r(),r(),r(),r(),r()]; moving=[0,1,2,3,4]; return jitter(flex,r,g,nat); }
    moving=[0,1,2,3,4]; return randomPose(scen==='real'?COUPLING.real:nat, r, g);
  };
  const open=synergy(OPEN5);
  let t0=openHold, from=open, to=target(), dur=.4+.8*r(), hold=r()<.3?.3+.5*r():.15, mov=moving;
  const Nf=Math.round(seconds*hz), att=[], poses=[], movingAt=[];
  for(let k=0;k<Nf;k++){
    const t=k/hz; att.push(s.wrist.map(w=>w.bias+w.amp*Math.sin(2*Math.PI*w.f*t+w.phase)));
    if(t<openHold){ poses.push(open); movingAt.push(null); continue; }
    while(t>t0+dur+hold){ sinceOpen+=dur+hold; t0+=dur+hold; from=to; to=target(); mov=moving; dur=.4+.8*r(); hold=r()<.3?.3+.5*r():.15; }
    const a=ease(Math.min(1,(t-t0)/dur)); poses.push(from.map((v,i)=>v+(to[i]-v)*a)); movingAt.push(t-t0<dur?mov:null);
  }
  return toFrames(s, poses, att, nr, r, movingAt);
}
function toFrames(s, poses, att, nr, r, movingAt=[]){
  const c={...s.rig, mounts:s.mounts}, ins=imuTrack(att, HZ, s.seed*31+5), h0=360*r()-180;
  const Rest=attitudeFilter(ins, HZ, [att[0][0]+h0, att[0][1], att[0][2]]);
  let lastOpen=0, wasOpen=true;
  return poses.map((pose,k)=>{
    const sample=fieldAt(pose,[LAYOUTS.A[0]],c,earthFrom(rotation(...att[k])));
    const field=sample.field[0].map((v,j)=>v*s.sensors[0].gain[j]+s.sensors[0].offset[j]), m=measure([field],s.rig.noise,nr)[0];
    const fl=fingerFlexion(pose), isOpen=Math.max(...fl.map(v=>Math.abs(v-.05)))<.08; if(isOpen) lastOpen=k/HZ;
    const cue=isOpen && !wasOpen && movingAt[k]==null; if(!isOpen) wasOpen=false; else if(movingAt[k]==null) wasOpen=true;
    return {t:k/HZ, pose, fingers:fl, cue, R:Rest[k], reading:m.uT, rail:m.rail, clearance:clearance(pose,[LAYOUTS.A[0]],c), moving:movingAt[k]??null, sinceOpen:k/HZ-lastOpen};
  });
}

const pct=(a,p)=>{ if(!a.length) return null; const s=a.slice().sort((x,y)=>x-y); return +s[Math.floor(p*(s.length-1))].toFixed(3); };
const TRACKERS=['prior','b3','rw5','syn5','imm5','imm5a','imm5c'];
function runTrackers(fr, c, offset, gain){
  const out={prior:fr.map(()=>({f:prior.mu, sd:prior.C.map((r,i)=>Math.sqrt(r[i]))}))};
  out.b3=trackSingle(fr, c, {offset, gain, hz:HZ, qStep:.07, openFrames:12}).map(e=>({f:toFingers(e.q), sd:null}));
  for(const k of ['rw5','syn5','imm5','imm5a','imm5c']) out[k]=trackFive(fr, c, prior, k, {offset, gain, hz:HZ, model:MODEL});
  return out;
}

if(SCEN==='null'){
  // Null path: a hand moves within the set of poses that give the same reading as a held pose (exact rig, synergy
  // hand, same wrist motion and noise draws). Branch A holds, branch B moves. No estimator can separate them; a good
  // one should report uncertainty that covers the gap.
  const rows=[];
  for(let si=0;si<NS;si++){
    const s=singleSession(126001+si,{side:SIDE, coupling:'natural'}), c={...s.rig,mounts:s.mounts}, cpt={...c, field:'point'};
    const B=f=>fieldAt(synergy(f),[LAYOUTS.A[0]],cpt,[0,0,0]).magnets[0];
    const f0=[.3,.5,.45,.35,.5], open=OPEN5, path=[];
    const T=Math.round(7*HZ); for(let k=0;k<T;k++){ const t=k/HZ; path.push(t<1?open:t<2?open.map((v,i)=>v+(f0[i]-v)*ease(t-1)):f0); }
    // branch B: from 3 s to 6 s push the ring finger along the null set, correcting back onto it with the others
    let f=f0.slice(); const target=B(f0), pathB=path.map(p=>p.slice());
    for(let k=3*HZ;k<T;k++){
      if(k<6*HZ){ f[3]=clamp(f[3]+.35/(3*HZ),0,1);
        for(let it=0;it<10;it++){ const y=B(f), res=target.map((v,j)=>v-y[j]); if(Math.hypot(...res)<1e-6) break;
          const J=[0,1,2,4].map(i=>{ const f2=f.slice(); f2[i]+=1e-4; return B(f2).map((v,j)=>(v-y[j])/1e-4); });
          const G=[0,1,2].map(a=>[0,1,2].map(b=>J.reduce((s,col)=>s+col[a]*col[b],a===b?1e-6:0))), u=solve3(G,res);
          [0,1,2,4].forEach((i,n)=>f[i]=clamp(f[i]+J[n].reduce((s,v,j)=>s+v*u[j],0),0,1)); } }
      pathB[k]=f.slice();
    }
    const resid=Math.hypot(...B(f).map((v,j)=>v-target[j]));
    const att=Array.from({length:T},(_,k)=>s.wrist.map(w=>w.bias+w.amp*Math.sin(2*Math.PI*w.f*k/HZ+w.phase)));
    const mk=p=>toFrames(s, p.map(q=>synergy(q)), att, rng(s.seed*104729+13), rng(s.seed*7919+11));
    const A=mk(path), Bf=mk(pathB);
    const maxReadingDiff=Math.max(...A.map((x,k)=>Math.hypot(...x.reading.map((v,j)=>v-Bf[k].reading[j]))));
    const ea=trackFive(A,c,prior,'imm5',{offset:s.sensors[0].offset, gain:s.sensors[0].gain, hz:HZ}), eb=trackFive(Bf,c,prior,'imm5',{offset:s.sensors[0].offset, gain:s.sensors[0].gain, hz:HZ});
    const k=T-1, gap=Bf[k].fingers.map((v,i)=>v-A[k].fingers[i]);
    rows.push({seed:s.seed, endResidual_uT:+resid.toExponential(2), maxReadingDiff_uT:+maxReadingDiff.toFixed(3), truthGap:gap.map(v=>+v.toFixed(3)),
      estimateGap:eb[k].f.map((v,i)=>+(v-ea[k].f[i]).toFixed(4)), errA:ea[k].f.map((v,i)=>+(v-A[k].fingers[i]).toFixed(3)), errB:eb[k].f.map((v,i)=>+(v-Bf[k].fingers[i]).toFixed(3)), sdB:eb[k].sd.map(v=>+v.toFixed(3))});
    console.log(JSON.stringify(rows.at(-1)));
  }
  if(OUT) writeFileSync(OUT, JSON.stringify({scenario:'null', hz:HZ, side:SIDE, rows}, null, 1));
  process.exit(0);
}
function solve3(A,b){ const [a,bb,c]=A[0],[d,e,f]=A[1],[g,h,i]=A[2], C0=e*i-f*h, C1=-(d*i-f*g), C2=d*h-e*g, det=a*C0+bb*C1+c*C2;
  const inv=[[C0,-(bb*i-c*h),bb*f-c*e],[C1,a*i-c*g,-(a*f-c*d)],[C2,-(a*h-bb*g),a*e-bb*d]]; return inv.map(r=>r.reduce((s,v,j)=>s+v*b[j],0)/det); }

if(process.env.DIAG){
  const s=singleSession(116000+(+process.env.DIAG),{side:SIDE, coupling:'natural'}), fr=frames(s, SCEN, {openEvery:+(process.env.OPEN??0)}), c={...s.rig,mounts:s.mounts};
  const e=trackFive(fr,c,prior,'imm5',{offset:s.sensors[0].offset, gain:s.sensors[0].gain, hz:HZ});
  fr.forEach((f,k)=>{ if(k%5) return; const m=e[k].modes, top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];
    console.log(f.t.toFixed(1), 'T', f.fingers.map(v=>v.toFixed(2)).join(' '), '| E', e[k].f.map(v=>v.toFixed(2)).join(' '), '| sd', e[k].sd.map(v=>v.toFixed(2)).join(' '), '|', top[0], top[1], 'mv', f.moving?.join(',')??'', 'h', e[k].heading.toFixed(1), 'cl', (f.clearance*1000).toFixed(0), f.rail?'RAIL':''); });
  process.exit(0);
}
const rows=[]; const t0=Date.now();
for(const openEvery of [0,5]) for(const rigKind of ['exact','nominal']){
  const acc=Object.fromEntries(TRACKERS.map(k=>[k,{err:FINGERS.map(()=>[]), spread:[], cover:[], drift:{}}]));
  const modeHits={n:0, right:0, confusion:{}}, anchors={events:0, falseEvents:0};
  for(let si=0;si<NS;si++){
    const s=singleSession(116001+si,{side:SIDE, coupling:'natural'}), fr=frames(s, SCEN, {openEvery});
    const [c,offset,gain]=rigKind==='exact'?[{...s.rig,mounts:s.mounts},s.sensors[0].offset,s.sensors[0].gain]:[nominalRig(s),[0,0,0],[1,1,1]];
    const est=runTrackers(fr, c, offset, gain);
    fr.forEach((f,k)=>{
      if(k<HZ || f.clearance<.006 || f.rail) return;
      const mT=(f.fingers[2]+f.fingers[3]+f.fingers[4])/3;
      for(const name of TRACKERS){ const e=est[name][k], A=acc[name]; if(!e?.f) continue;
        e.f.forEach((v,i)=>A.err[i].push(Math.abs(v-f.fingers[i])));
        const mE=(e.f[2]+e.f[3]+e.f[4])/3; [2,3,4].forEach(i=>A.spread.push(Math.abs((e.f[i]-mE)-(f.fingers[i]-mT))));
        if(e.sd) e.f.forEach((v,i)=>A.cover.push(Math.abs(v-f.fingers[i])<=2*e.sd[i]?1:0));
        const bin=f.sinceOpen<2?'0-2s':f.sinceOpen<4?'2-4s':f.sinceOpen<8?'4-8s':'8s+';
        (A.drift[bin]??=[]).push(e.f.reduce((s,v,i)=>s+Math.abs(v-f.fingers[i]),0)/5);
      }
      // which finger moved: during single-finger moves, the most probable single-finger mode of imm5
      const m=est.imm5[k].modes; if(SCEN==='sparse1' && f.moving?.length===1 && f.moving[0]>=0 && m){
        const best=FINGERS.reduce((b,n)=>m[n]>m[b]?n:b, FINGERS[0]), truth=FINGERS[f.moving[0]];
        if(m[best]>.3){ modeHits.n++; if(best===truth) modeHits.right++; modeHits.confusion[truth+'>'+best]=(modeHits.confusion[truth+'>'+best]??0)+1; } }
      if(est.imm5c[k].anchored) anchors.cued=(anchors.cued??0)+1;
      if(est.imm5a[k].anchored){ anchors.events++; if(Math.max(...f.fingers.map(v=>Math.abs(v-.05)))>.15) anchors.falseEvents++; }
    });
  }
  const sum=A=>({perFinger:A.err.map(a=>[pct(a,.5),pct(a,.9)]), median:pct(A.err.flat(),.5), p90:pct(A.err.flat(),.9), spreadMedian:pct(A.spread,.5), spreadP90:pct(A.spread,.9),
    coverage2sd:A.cover.length?+(A.cover.reduce((a,b)=>a+b,0)/A.cover.length).toFixed(3):null, driftMeanAbs:Object.fromEntries(Object.entries(A.drift).sort().map(([b,a])=>[b,{n:a.length, median:pct(a,.5)}]))});
  const row={scenario:SCEN, openEvery, rig:rigKind, trackers:Object.fromEntries(TRACKERS.map(k=>[k,sum(acc[k])])), whichFinger:SCEN==='sparse1'?{...modeHits, accuracy:modeHits.n?+(modeHits.right/modeHits.n).toFixed(3):null}:null, anchors};
  rows.push(row);
  console.log(`${SCEN} open=${openEvery} ${rigKind.padEnd(7)} `+TRACKERS.map(k=>`${k} ${row.trackers[k].median}/${row.trackers[k].p90} (spr ${row.trackers[k].spreadMedian})`).join('  ')+(row.whichFinger?`  which-finger ${row.whichFinger.accuracy} of ${modeHits.n}`:'')+`  anchors ${anchors.events}/${anchors.falseEvents} false  [${((Date.now()-t0)/1000).toFixed(0)}s]`);
}
if(OUT) writeFileSync(OUT, JSON.stringify({date:'2026-12-16', scenario:SCEN, modelNoise_uT:MODEL, noJitter:!!process.env.NOJIT, sessions:NS, seconds:SEC, hz:HZ, side:SIDE, seeds:[116001,116000+NS], prior:{source:'KIN-MUS even samples', mu:prior.mu, C:prior.C},
  units:'flexion 0 open … 1 closed; errors are absolute per finger, median/p90 pooled over fingers and frames; spread = error of middle/ring/little about their mean', rows}, null, 1));
