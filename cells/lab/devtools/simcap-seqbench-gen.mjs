// SIMCAP sequence benchmark v1: one palm magnetometer + 6-axis IMU, raw device streams against full ground truth.
// Writes float32 arrays for devtools/simcap-seqbench-train.py. One session = 60 s at 25 Hz, dorsal rings, every rig
// (ring mounts, sensor offset and gain, wrist motion, IMU bias and noise) new per session; splits use disjoint seeds.
// Motion families:
//   random      targets drawn at random: synergy couplings tight/natural/independent, or real KIN-MUS poses
//   sparse      one or two fingers move at a time, within-finger variation redrawn only for moving fingers
//   structured  a task grammar: a fixed vocabulary of hand shapes with fixed Markov transitions, varied per use
// node devtools/simcap-seqbench-gen.mjs <split: train|val|test|null> <first> <count> <out-dir> [seconds=60]
// Inputs per step (10): magnetometer µT (quantised, rail-clipped), gyro °/s, accelerometer m/s², rail flag.
// Targets per step (39): 5 finger flexions (0 open … 1 closed), 19 joint angles (°), 5 fingertips xyz (mm, palm frame).
// Test sessions also carry the physics filter (trackSingle, 3 coordinates → 5 fingers), rig nominal and exact.
// SIMCAP_RIG=built (2026-12-23): the device as built instead of the v1 rig: palmar magnets on raised cups, the thumb's
//   ring on its tip bone, a puck standing out of the palm that stops the fingers, the puck fixed at any rotation, loose
//   rings, and tens of µT of constant offset. Also writes <shard>.ref14.f32 [S,T,3]: a second magnetometer 14 mm away,
//   the most that fits in the 35 mm puck, for the trainer's SIMCAP_EXTRA=ref14, so one and two sensors train on the same sessions.
//   SIMCAP_POLARITY=random draws each ring's sign per session. No physics-filter baseline (it assumes a known mount).
//   SIMCAP_PUCK=real (2026-12-23, with SIMCAP_RIG=built): the puck of client/simcap/puck.mjs. Its case stops the fingers, the
//   chip sits 12 mm off its axis, the steel cell distorts the field before the sensor's limit applies, the reading is
//   then corrected with a turn-it-over calibration that is off by about 5 %, and all streams freeze for ~100 ms about once a second.
//   SIMCAP_PUCK=uncorrected: the same without the correction.
//   SIMCAP_SETUP=all or a comma list of earth,metal,place,flip,motion (2026-12-23, with SIMCAP_PUCK=real): what varies between
//   set-ups. All numbers are drawn whatever is on, so the same session differs only by what is named. Ranges are assumptions:
//     earth   a dipole Earth between 70° south and north, ±15 %, any heading (about 26 to 67 µT)
//     metal   up to 25 µT fixed in the room, plus up to 10 µT that wanders over about 5 s
//     place   the puck up to 8 mm further off, both ways across and along the palm (16 and 15 mm in all)
//     flip    half the sessions: puck upside down between palm and strap. It is told, not hidden: the streams are turned back
//             (gravity gives it away when a session starts palm up), so what changes is the chip's height and the steel's side
//     motion  60 % of the sessions: walking, with arm swing (.8–1.1 Hz, 5–30°), turning, and 1–3 m/s² of shaking
//   SIMCAP_WITHOUT=<some of steel,limit,stalls,offset,calibration> (with SIMCAP_PUCK=real): that property of the puck removed: no
//     distortion, no sensor limit, no stalls, the chip in the middle, a perfect correction. Same draws otherwise. For diagnosis.
//   SIMCAP_SEAT=pose (2026-12-23, with SIMCAP_PUCK=real): the hand's soft tissue nudges the puck as the fingers move, by the linear
//     maps of client/simcap/seat-maps.mjs (simcap-strap-fem.mjs; outside the strap, or under it when flipped), times .5–1.5 per
//     session. Magnetometer, gyro and accelerometer all move with it. SIMCAP_SEAT=unrelated: the control, the same movement taken
//     from the session's poses played backwards, so it tells nothing about the fingers now.
import {writeFileSync, readFileSync, mkdirSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {measure} from '../client/simcap/physics.mjs';
import {JOINTS, LAYOUTS, synergy, fieldAt, clearance, handPose} from '../client/simcap/pose.mjs';
import {COUPLING, setHandPrior, randomPose, fingerFlexion, singleSession, trackSingle, nominalRig, toFingers} from '../client/simcap/single.mjs';
import {builtRig, SETUPS, HZ, NIN, NOUT} from '../client/simcap/built.mjs';
import {SEAT_MAPS} from '../client/simcap/seat-maps.mjs';
export {HZ, NIN, NOUT};
import {imuTrack, attitudeFilter, earthFrom, rotation, apply} from '../client/simcap/imu.mjs';

export const FAMILIES=['random','sparse','structured'];
export const SEEDS={train:200000, val:210000, test:220000, null:230000};
/** training sessions past the first 10 000 jump to 300000, so they never reach the validation and test hands (2026-12-23) */
export const seedOf=(split,i)=>split==='train'&&i>=10000?300000+i-10000:SEEDS[split]+i;
// SIMCAP_POLARITY=aligned (2026-12-18): every ring's north axis the same way (trajectory.POLARITY; default 'current')
const POL=process.env.SIMCAP_POLARITY||'current', BUILT=process.env.SIMCAP_RIG==='built';
if(process.env.SIMCAP_RIG && !BUILT) throw Error('SIMCAP_RIG: built (or unset)');
const REAL=process.env.SIMCAP_PUCK||'';
if(REAL && !(BUILT && ['real','uncorrected'].includes(REAL))) throw Error('SIMCAP_PUCK: real or uncorrected, with SIMCAP_RIG=built');
const KINDS=SETUPS, SETUP=(e=>e==='all'?KINDS:e?e.split(','):[])(process.env.SIMCAP_SETUP||'');
if(SETUP.length && (REAL!=='real' || SETUP.some(k=>!KINDS.includes(k)))) throw Error(`SIMCAP_SETUP: all, or some of ${KINDS}, with SIMCAP_PUCK=real`);
const PARTS=['steel','limit','stalls','offset','calibration'], WITHOUT=(process.env.SIMCAP_WITHOUT||'').split(',').filter(Boolean);
if(WITHOUT.length && (REAL!=='real' || WITHOUT.some(k=>!PARTS.includes(k)))) throw Error(`SIMCAP_WITHOUT: some of ${PARTS}, with SIMCAP_PUCK=real`);
const SEAT=process.env.SIMCAP_SEAT||''; if(SEAT && !(REAL==='real' && ['pose','unrelated'].includes(SEAT))) throw Error('SIMCAP_SEAT: pose or unrelated, with SIMCAP_PUCK=real');
const SEATMAP=SEAT?SEAT_MAPS:null;
//   SIMCAP_POSES=wide (2026-12-23, built rig): every other session draws hands people make on purpose: each finger straight, fully
//     curled or anything between, its joints free of one another, the fingers spread or together, and the thumb away, over the palm
//     or across curled fingers. Not the scene's named poses (client/simcap/gestures.mjs): those are kept for testing.
//   SIMCAP_POSES=linked: the same, but each tip joint follows its middle joint, as tendons make it (no magnet sits past it, so an
//     unlinked tip cannot be read at all).
//   SIMCAP_FIT=worn (2026-12-23, built rig): how the owner remembers the rings: little turning, more shift along the finger, slow creep
//     (client/simcap/built.mjs).
//   SIMCAP_PACE=wide (2026-12-23): finger movements from .1 to 4 s, each session with its own tempo, and holds from under .1 to 6 s.
//   SIMCAP_PLACE=<one of PLACES in client/simcap/built.mjs> (2026-12-26, with SIMCAP_PUCK=real): the puck always at that place and turned that way, give or take a
//     little, in place of any turn within centimetres. Not with place or flip in SIMCAP_SETUP.  SIMCAP_HAND=any: a hand size of its own each session; own: also its own proportions.
//   SIMCAP_MOTION=<file> (2026-12-27, built rig): recorded hand motion in place of made-up movement: [R,T,19] float32 joint paths at 25 Hz from
//     simcap-kinmus-convert.py. Session i plays path i mod R on its own rig, hand and set-up; its family is 'recorded'.
const PLACE=process.env.SIMCAP_PLACE||'', HAND=process.env.SIMCAP_HAND||'';
if(PLACE && REAL!=='real') throw Error('SIMCAP_PLACE needs SIMCAP_PUCK=real'); if(HAND && !(['any','own'].includes(HAND) && BUILT)) throw Error('SIMCAP_HAND: any or own, with SIMCAP_RIG=built');
const POSES=process.env.SIMCAP_POSES||'', FIT=process.env.SIMCAP_FIT||'', PACE=process.env.SIMCAP_PACE||'';
if(POSES && (!['wide','linked'].includes(POSES) || !BUILT)) throw Error('SIMCAP_POSES: wide or linked, with SIMCAP_RIG=built');
if(FIT && !(FIT==='worn' && BUILT)) throw Error('SIMCAP_FIT: worn, with SIMCAP_RIG=built');
if(PACE && PACE!=='wide') throw Error('SIMCAP_PACE: wide');
const MOTION=process.env.SIMCAP_MOTION?(b=>new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)))(readFileSync(process.env.SIMCAP_MOTION)):null; if(MOTION && !BUILT) throw Error('SIMCAP_MOTION needs SIMCAP_RIG=built');
if(POL==='random' && !BUILT) throw Error('SIMCAP_POLARITY=random needs SIMCAP_RIG=built');
export const {builtSession, stopAtPuck, seatPath, renderBuilt}=builtRig({polarity:POL, puck:REAL, setup:SETUP, without:WITHOUT, seat:SEAT, seatMap:SEATMAP, fit:FIT, place:PLACE, hand:HAND||null});   // client/simcap/built.mjs
const [SPLIT='train', FIRSTs='0', COUNTs='4', OUT='/tmp/seqbench', SECs='60']=process.argv.slice(2);
const all=JSON.parse(readFileSync(new URL('./data/hand-prior-kinmus.json', import.meta.url),'utf8')).poses;
// KIN-MUS poses: even samples for train/val, odd for test (the same subjects; the poses themselves are disjoint)
setHandPrior(all.filter((_,i)=>i%2===(SPLIT==='test'?1:0)));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), ease=t=>t*t*t*(10-15*t+6*t*t);
const OPEN5=[.05,.05,.05,.05,.05];

// the task grammar's vocabulary (five flexions) and transitions: fixed for the benchmark, not per session
const VOCAB={open:[.05,.05,.05,.05,.05], fist:[.8,.95,.95,.95,.95], point:[.7,.05,.9,.9,.9], pinch:[.6,.55,.1,.1,.1],
  peace:[.8,.05,.05,.9,.9], thumbsUp:[.05,.95,.95,.95,.95], grasp:[.45,.5,.5,.5,.5], hook:[.1,.7,.7,.7,.7],
  three:[.05,.05,.05,.9,.9], tripod:[.55,.5,.5,.1,.1], callMe:[.05,.95,.95,.95,.05], rest:[.25,.3,.35,.4,.45]};
const VN=Object.keys(VOCAB);
const TRANS=(()=>{ const r=rng(4242); return VN.map((a,i)=>{ const w=VN.map((b,j)=>i===j?0:(r()<.35?1+4*r():.05)); const z=w.reduce((s,v)=>s+v,0); return w.map(v=>v/z); }); })();

/** one deliberate hand: 19 joint angles (SIMCAP_POSES=wide; linked: tip joints follow the middle ones) */
export function widePose(r, g, linked=false){
  const u=(a,b)=>a+(b-a)*r(), p=new Array(19).fill(0), spread=u(-1,1); let state='';
  for(let k=0;k<4;k++){ const o=3+4*k;
    if(!k || r()>.4){ const x=r(); state=x<.36?'out':x<.70?'in':'free'; }                       // else as its neighbour
    const j=state==='out'?[u(-6,12),u(0,12),u(0,8)]:state==='in'?[u(62,90),u(80,110),u(35,68)]:[u(-5,85),u(5,100),u(5,60)];
    if(linked) j[2]=clamp(.64*j[1]+4*g(),0,80);
    j.forEach((v,i)=>p[o+i]=v); p[o+3]=clamp((state==='in'?.2:1)*spread*[-9,-3,5,12][k]+3*g(),-15,15); }
  const x=r(), t=x<.3?[u(0,18),u(0,22),u(0,18)]:x<.5?[u(32,60),u(25,50),u(15,80)]:x<.75?[u(0,34),u(55,90),u(10,75)]:[u(0,60),u(0,90),u(0,80)];
  return [...t, ...p.slice(3)];
}
/** a session's true poses: per-family target sequence, minimum-jerk transitions, holds; starts with 1 s open */
function poses(s, family, seconds){
  const r=rng(s.seed*7919+11), g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  const coupling=['tight','natural','independent','real'][Math.floor(4*r())], nat=COUPLING.natural;
  const jit={d:[0,0,0,0,0], e:[0,0,0,0,0]};
  const shape=(f,cp,moving=[0,1,2,3,4])=>{ for(const i of moving){ jit.d[i]=cp.joint*(i?1:.5)*g(); jit.e[i]=(i?cp.abd:cp.joint*.5)*g(); }
    const p=synergy(f); for(let k=0;k<4;k++){ const o=3+4*k; p[o]+=jit.d[k+1]; p[o+1]-=jit.d[k+1]; p[o+3]=jit.e[k+1]; } p[0]+=jit.d[0]; p[1]+=jit.e[0];
    return p.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max)); };
  let flex=[...OPEN5], word=0;
  const target=()=>{
    if(family==='wide') return widePose(r, g, POSES==='linked');
    if(family==='random') return randomPose(COUPLING[coupling], r, g);
    if(family==='sparse'){ const k=r()<.7?1:2, pick=[]; while(pick.length<k){ const i=Math.floor(5*r()); if(!pick.includes(i)) pick.push(i); }
      pick.forEach(i=>{ let v; do v=r(); while(Math.abs(v-flex[i])<.25); flex[i]=v; }); return shape(flex,nat,pick); }
    let u=r(), j=0; while(j<VN.length-1 && (u-=TRANS[word][j])>0) j++; word=j;
    return shape(VOCAB[VN[j]].map(v=>clamp(v+.05*g(),0,1)), nat);
  };
  const held=family==='structured'||family==='wide', logu=(a,b)=>a*(b/a)**r(), tempo=PACE?logu(.15,2.5):0;
  const dur=()=>PACE?clamp(tempo*Math.exp(.5*g()),.1,4):held?.3+.5*r():.4+.8*r(), hold=()=>PACE?(r()<.4?logu(.3,6):logu(.08,.5)):held?.2+1.3*r():(r()<.3?.3+.5*r():.15);
  const open=synergy(OPEN5), N=Math.round(seconds*HZ), out=[];
  let t0=1, from=open, to=target(), d=dur(), h=hold();
  for(let k=0;k<N;k++){ const t=k/HZ; if(t<1){ out.push(open); continue; }
    while(t>t0+d+h){ t0+=d+h; from=to; to=target(); d=dur(); h=hold(); }
    const a=ease(Math.min(1,(t-t0)/d)); out.push(from.map((v,i)=>v+(to[i]-v)*a)); }
  return {poses:out, coupling: family==='random'?coupling:null};
}

/** recorded path i mod R, as poses */
function recorded(i, seconds){ const N=Math.round(seconds*HZ), R=MOTION.length/(N*19); if(!Number.isInteger(R)) throw Error('SIMCAP_MOTION: not whole paths of this length');
  const o=(i%R)*N*19; return Array.from({length:N},(_,k)=>Array.from(MOTION.subarray(o+k*19,o+(k+1)*19))); }

/** device streams and truth for given poses */
function render(s, P, {noiseSeed=s.seed*104729+13}={}){
  const c={...s.rig, mounts:s.mounts}, nr=rng(noiseSeed), N=P.length;
  const att=Array.from({length:N},(_,k)=>s.wrist.map(w=>w.bias+w.amp*Math.sin(2*Math.PI*w.f*k/HZ+w.phase)));
  const gait=s.built?.setup.gait;                             // yaw, pitch, roll in degrees
  if(gait) att.forEach((a,k)=>{ const w=Math.sin(2*Math.PI*gait.f*k/HZ+gait.phase); a[0]+=gait.yaw*w+gait.turn*Math.sin(2*Math.PI*gait.turnF*k/HZ+gait.phase); a[1]+=gait.pitch*w; a[2]+=gait.roll*w; });
  const ins=imuTrack(att, HZ, s.seed*31+5, gait?{linear:gait.linear}:{}), r=rng(s.seed*7919+17), h0=360*r()-180;
  if(BUILT) return renderBuilt(s, P, c, att, ins, nr);
  const Rest=attitudeFilter(ins, HZ, [att[0][0]+h0, att[0][1], att[0][2]]);
  const X=new Float32Array(N*NIN), Y=new Float32Array(N*NOUT), valid=new Uint8Array(N), frames=[];
  P.forEach((pose,k)=>{
    const sample=fieldAt(pose,[LAYOUTS.A[0]],c,earthFrom(rotation(...att[k])));
    const field=sample.field[0].map((v,j)=>v*s.sensors[0].gain[j]+s.sensors[0].offset[j]), m=measure([field],s.rig.noise,nr)[0];
    X.set([...m.uT, ...ins[k].gyro, ...ins[k].accel, m.rail?1:0], k*NIN);
    const tips=sample.fingers.flatMap(f=>f.pts.at(-1).map(v=>v*1000));
    Y.set([...fingerFlexion(pose), ...pose, ...tips], k*NOUT);
    valid[k]=!m.rail && clearance(pose,[LAYOUTS.A[0]],c)>=.006 ? 1 : 0;
    frames.push({t:k/HZ, R:Rest[k], reading:m.uT, rail:m.rail});
  });
  return {X, Y, valid, frames, c};
}

const b3=(frames, s, exact)=>{ const [c,o,g]=exact?[{...s.rig,mounts:s.mounts},s.sensors[0].offset,s.sensors[0].gain]:[nominalRig(s),[0,0,0],[1,1,1]];
  return trackSingle(frames, c, {offset:o, gain:g, hz:HZ, qStep:.07, openFrames:12}).map(e=>toFingers(e.q)); };

mkdirSync(OUT,{recursive:true});
const first=+FIRSTs, count=+COUNTs, SEC=+SECs, meta=[], Xs=[], Ys=[], Vs=[], Bn=[], Be=[], Rf=[];
const flat=a=>Float32Array.from(a.flat());
const t0=Date.now();
if(SPLIT==='null' && BUILT) throw Error('null paths are defined for the v1 rig only');
if(SPLIT==='null'){
  // Null paths: branch A holds a pose; branch B moves the ring finger 0.35 while the other fingers keep the palm
  // reading fixed (synergy hand, same wrist motion and noise draws). Any estimator must give the two the same output.
  for(let i=first;i<first+count;i++){
    const s=singleSession(SEEDS.null+i,{side:'dorsal', polarity:POL}), c={...s.rig,mounts:s.mounts,field:'point'};
    const B=f=>fieldAt(synergy(f),[LAYOUTS.A[0]],c,[0,0,0]).magnets[0];
    const f0=[.3,.5,.45,.35,.5], T=Math.round(8*HZ), A=[];
    for(let k=0;k<T;k++){ const t=k/HZ; A.push(t<1?OPEN5:t<2.5?OPEN5.map((v,j)=>v+(f0[j]-v)*ease((t-1)/1.5)):f0); }
    const Bp=A.map(p=>p.slice()); let f=f0.slice(); const target=B(f0);
    for(let k=4*HZ;k<T;k++){ if(k<7*HZ){ f[3]=clamp(f[3]+.35/(3*HZ),0,1);
      for(let it=0;it<10;it++){ const y=B(f), res=target.map((v,j)=>v-y[j]); if(Math.hypot(...res)<1e-6) break;
        const J=[0,1,2,4].map(q=>{ const f2=f.slice(); f2[q]+=1e-4; return B(f2).map((v,j)=>(v-y[j])/1e-4); });
        const G=[0,1,2].map(a=>[0,1,2].map(b=>J.reduce((acc,col)=>acc+col[a]*col[b],a===b?1e-6:0))), u=solve3(G,res);
        [0,1,2,4].forEach((q,n)=>f[q]=clamp(f[q]+J[n].reduce((acc,v,j)=>acc+v*u[j],0),0,1)); } }
      Bp[k]=f.slice(); }
    for(const [branch,path] of [['A',A],['B',Bp]]){ const R=render(s, path.map(q=>synergy(q))); Xs.push(R.X); Ys.push(R.Y); Vs.push(R.valid); meta.push({seed:s.seed, branch, T}); }
  }
} else {
  for(let i=first;i<first+count;i++){
    const family=MOTION?'recorded':POSES&&i%2?'wide':FAMILIES[i%3], s=BUILT?builtSession(seedOf(SPLIT,i)):singleSession(seedOf(SPLIT,i),{side:'dorsal', polarity:POL}), {poses:P0, coupling}=MOTION?{poses:recorded(i, SEC), coupling:null}:poses(s, family, SEC), P=BUILT?stopAtPuck(P0,s):P0, R=render(s,P);
    Xs.push(R.X); Ys.push(R.Y); Vs.push(R.valid); meta.push({seed:s.seed, family, coupling, T:P.length, ...(BUILT?{polarity:s.mounts.map(m=>m.sign), spin:+s.built.spin.toFixed(1), tilt:+s.built.tilt.toFixed(1), ...(SETUP.length?{setup:s.built.setup}:{})}:{})}); if(BUILT) Rf.push(R.ref);
    if(SPLIT==='test' && !BUILT){ Bn.push(flat(b3(R.frames,s,false))); Be.push(flat(b3(R.frames,s,true))); }
  }
}
function solve3(A,b){ const [a,bb,c]=A[0],[d,e,f]=A[1],[g,h,i]=A[2], C0=e*i-f*h, C1=-(d*i-f*g), C2=d*h-e*g, det=a*C0+bb*C1+c*C2;
  const inv=[[C0,-(bb*i-c*h),bb*f-c*e],[C1,a*i-c*g,-(a*f-c*d)],[C2,-(a*h-bb*g),a*e-bb*d]]; return inv.map(r=>r.reduce((s,v,j)=>s+v*b[j],0)/det); }
const cat=(arrs,T)=>{ const n=arrs.reduce((s,a)=>s+a.length,0), o=new (arrs[0].constructor)(n); let p=0; for(const a of arrs){ o.set(a,p); p+=a.length; } return Buffer.from(o.buffer); };
const tag=`${SPLIT}-${String(first).padStart(4,'0')}`;
writeFileSync(`${OUT}/${tag}.X.f32`, cat(Xs)); writeFileSync(`${OUT}/${tag}.Y.f32`, cat(Ys)); writeFileSync(`${OUT}/${tag}.valid.u8`, cat(Vs));
if(Rf.length) writeFileSync(`${OUT}/${tag}.ref14.f32`, cat(Rf));
if(Bn.length){ writeFileSync(`${OUT}/${tag}.b3nominal.f32`, cat(Bn)); writeFileSync(`${OUT}/${tag}.b3exact.f32`, cat(Be)); }
writeFileSync(`${OUT}/${tag}.json`, JSON.stringify({split:SPLIT, polarity:POL, ...(BUILT?{rig:'built'}:{}), ...(REAL?{puck:REAL}:{}), ...(SETUP.length?{setup:SETUP}:{}), ...(WITHOUT.length?{without:WITHOUT}:{}), ...(SEAT?{seat:SEAT}:{}), ...(PLACE?{place:PLACE}:{}), ...(HAND?{hand:HAND}:{}), ...(POSES?{poses:POSES}:{}), ...(FIT?{fit:FIT}:{}), ...(PACE?{pace:PACE}:{}), first, count, hz:HZ, nin:NIN, nout:NOUT, seconds:SEC, families:FAMILIES, vocab:VOCAB, sessions:meta, seconds_taken:(Date.now()-t0)/1000}));
console.log(tag, count, 'sessions', ((Date.now()-t0)/1000).toFixed(1)+'s');
