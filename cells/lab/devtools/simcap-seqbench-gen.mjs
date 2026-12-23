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
//     maps of data/simcap-seat-maps.json (simcap-strap-fem.mjs; outside the strap, or under it when flipped), times .5–1.5 per
//     session. Magnetometer, gyro and accelerometer all move with it. SIMCAP_SEAT=unrelated: the control, the same movement taken
//     from the session's poses played backwards, so it tells nothing about the fingers now.
import {writeFileSync, readFileSync, mkdirSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {measure} from '../client/simcap/physics.mjs';
import {JOINTS, LAYOUTS, synergy, fieldAt, clearance, handPose} from '../client/simcap/pose.mjs';
import {COUPLING, setHandPrior, randomPose, fingerFlexion, singleSession, trackSingle, nominalRig, toFingers} from '../client/simcap/single.mjs';
import {PUCK_V21, STEEL, mulMV, inv3} from '../client/simcap/puck.mjs';
import {imuTrack, attitudeFilter, earthFrom, rotation, apply} from '../client/simcap/imu.mjs';

export const HZ=25, NIN=10, NOUT=39, FAMILIES=['random','sparse','structured'];
export const SEEDS={train:200000, val:210000, test:220000, null:230000};
/** training sessions past the first 10 000 jump to 300000, so they never reach the validation and test hands (2026-12-23) */
export const seedOf=(split,i)=>split==='train'&&i>=10000?300000+i-10000:SEEDS[split]+i;
// SIMCAP_POLARITY=aligned (2026-12-18): every ring's north axis the same way (trajectory.POLARITY; default 'current')
const POL=process.env.SIMCAP_POLARITY||'current', BUILT=process.env.SIMCAP_RIG==='built';
if(process.env.SIMCAP_RIG && !BUILT) throw Error('SIMCAP_RIG: built (or unset)');
const REAL=process.env.SIMCAP_PUCK||'';
if(REAL && !(BUILT && ['real','uncorrected'].includes(REAL))) throw Error('SIMCAP_PUCK: real or uncorrected, with SIMCAP_RIG=built');
const KINDS=['earth','metal','place','flip','motion'], SETUP=(e=>e==='all'?KINDS:e?e.split(','):[])(process.env.SIMCAP_SETUP||'');
if(SETUP.length && (REAL!=='real' || SETUP.some(k=>!KINDS.includes(k)))) throw Error(`SIMCAP_SETUP: all, or some of ${KINDS}, with SIMCAP_PUCK=real`);
const PARTS=['steel','limit','stalls','offset','calibration'], WITHOUT=(process.env.SIMCAP_WITHOUT||'').split(',').filter(Boolean), no=k=>WITHOUT.includes(k);
if(WITHOUT.length && (REAL!=='real' || WITHOUT.some(k=>!PARTS.includes(k)))) throw Error(`SIMCAP_WITHOUT: some of ${PARTS}, with SIMCAP_PUCK=real`);
const SEAT=process.env.SIMCAP_SEAT||''; if(SEAT && !(REAL==='real' && ['pose','unrelated'].includes(SEAT))) throw Error('SIMCAP_SEAT: pose or unrelated, with SIMCAP_PUCK=real');
const SEATMAP=SEAT?JSON.parse(readFileSync(new URL('./data/simcap-seat-maps.json', import.meta.url),'utf8')):null;
const CELL=no('steel')?[[1,0,0],[0,1,0],[0,0,1]]:STEEL;
if(POL==='random' && !BUILT) throw Error('SIMCAP_POLARITY=random needs SIMCAP_RIG=built');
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
    if(family==='random') return randomPose(COUPLING[coupling], r, g);
    if(family==='sparse'){ const k=r()<.7?1:2, pick=[]; while(pick.length<k){ const i=Math.floor(5*r()); if(!pick.includes(i)) pick.push(i); }
      pick.forEach(i=>{ let v; do v=r(); while(Math.abs(v-flex[i])<.25); flex[i]=v; }); return shape(flex,nat,pick); }
    let u=r(), j=0; while(j<VN.length-1 && (u-=TRANS[word][j])>0) j++; word=j;
    return shape(VOCAB[VN[j]].map(v=>clamp(v+.05*g(),0,1)), nat);
  };
  const dur=()=>family==='structured'?.3+.5*r():.4+.8*r(), hold=()=>family==='structured'?.2+1.3*r():(r()<.3?.3+.5*r():.15);
  const open=synergy(OPEN5), N=Math.round(seconds*HZ), out=[];
  let t0=1, from=open, to=target(), d=dur(), h=hold();
  for(let k=0;k<N;k++){ const t=k/HZ; if(t<1){ out.push(open); continue; }
    while(t>t0+d+h){ t0+=d+h; from=to; to=target(); d=dur(); h=hold(); }
    const a=ease(Math.min(1,(t-t0)/d)); out.push(from.map((v,i)=>v+(to[i]-v)*a)); }
  return {poses:out, coupling: family==='random'?coupling:null};
}

// ---- the built device -------------------------------------------------------------------------------------------------
const PUCK=REAL?{radius:PUCK_V21.radius, magnet:.003, top:PUCK_V21.height-PUCK_V21.chip.z}:{radius:.0175, magnet:.003, top:.009}, mv=(M,v)=>M.map(q=>q[0]*v[0]+q[1]*v[1]+q[2]*v[2]);
// Upside down, the cover lies on the palm (taken 2 mm under the strap's top) and the strap (2 mm) runs over the base.
const FLIP=[1,-1,-1], PALM=.0165, STRAP=.002;
/** what this session's set-up adds; every number is drawn whatever SETUP says */
function setupOf(seed){
  const q=rng(seed*86028121+9), u=a=>(2*q()-1)*a, on=k=>SETUP.includes(k), rad=Math.PI/180;
  const lat=u(70)*rad, B=31*Math.sqrt(1+3*Math.sin(lat)**2)*(1+u(.15)), dip=Math.atan(2*Math.tan(lat)), az=u(Math.PI);
  const mz=u(1), ma=u(Math.PI), mm=25*q(), h=Math.sqrt(1-mz*mz), wander=10*q(), place=[u(.008),u(.008)], flip=q()<.5;
  const walk=q()<.6, gait={f:.8+.3*q(), pitch:5+25*q(), roll:u(12), yaw:u(10), phase:u(Math.PI), turn:10+50*q(), turnF:.05+.1*q(), linear:1+2*q()};
  return {earth:on('earth')?[B*Math.cos(dip)*Math.cos(az),B*Math.cos(dip)*Math.sin(az),-B*Math.sin(dip)]:null, metal:on('metal')?{fixed:[mm*h*Math.cos(ma),mm*h*Math.sin(ma),mm*mz],wander}:null,
    place:on('place')?place:[0,0], flip:on('flip')&&flip, gait:on('motion')&&walk?gait:null};
}
/** a session worn as built. Ranges: the 19 Dec photos and the 23 Dec real-fit note; the spreads are assumptions. */
export function builtSession(seed){
  const s=singleSession(seed,{side:'palmar', polarity:POL==='random'?'current':POL}), r=rng(seed*15485863+7), u=a=>(2*r()-1)*a;
  s.mounts=s.mounts.map(m=>({clock:180+u(45), tilt:u(15), slide:u(4), radius:9+u(2), sign:[m.sign,r()<.5?-1:1][+(POL==='random')]}));   // always drawn, so polarities share every other draw
  s.rig={...s.rig, thumbRing:'distal'};
  const site=[u(.008), .045+u(.007), .030+u(.006)];
  const setup=setupOf(seed); site[0]+=setup.place[0]; site[1]+=setup.place[1];
  // device-from-hand: any spin about the palm's normal, up to 20° of tilt
  const spin=2*Math.PI*r(), az=2*Math.PI*r(), til=20*Math.PI/180*Math.sqrt(r()), c=Math.cos(til), q=Math.sin(til), x=Math.cos(az), y=Math.sin(az);
  const T=[[c+x*x*(1-c),x*y*(1-c),y*q],[x*y*(1-c),c+y*y*(1-c),-x*q],[-y*q,x*q,c]], S=[[Math.cos(spin),Math.sin(spin),0],[-Math.sin(spin),Math.cos(spin),0],[0,0,1]];
  const D=S.map(a=>[0,1,2].map(j=>a[0]*T[0][j]+a[1]*T[1][j]+a[2]*T[2][j]));
  let extra={};
  if(REAL){                                                   // its own draws, so the hand, rings and rotation match the plain built rig
    const q=rng(seed*32452843+5), n=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,q())))*Math.cos(2*Math.PI*q()), [cx,cy]=no('offset')?[0,0]:PUCK_V21.chip.at;
    const e=[0,1,2].map(i=>[0,1,2].map(j=>(i===j)+(no('calibration')?0:.05)*n())), back=inv3(CELL);
    const K=PUCK_V21, lift=.004*q(), z=setup.flip?PALM+K.height-K.chip.z:.0185+K.chip.z;
    extra={centre:[site[0],site[1],z+lift], top:setup.flip?K.chip.z+STRAP:PUCK.top, fix:e.map(row=>[0,1,2].map(j=>row[0]*back[0][j]+row[1]*back[1][j]+row[2]*back[2][j]))};
    extra.centre.forEach((v,j)=>{ site[j]=v+D[0][j]*cx+(setup.flip?-1:1)*D[1][j]*cy; });
  }
  // the second sensor is 14 mm along the device's own x; on the real board, 14 mm from the chip towards the middle
  const far=REAL?(l=>[-PUCK_V21.chip.at[0]/l,-PUCK_V21.chip.at[1]/l])(Math.hypot(...PUCK_V21.chip.at)):[1,0];
  const sites=[site, site.map((v,j)=>v+.014*(far[1]?far[0]*D[0][j]+(setup.flip?-1:1)*far[1]*D[1][j]:D[0][j]))];
  const sensors=sites.map(()=>({offset:[u(60),u(60),u(60)], gain:[1+u(.02),1+u(.02),1+u(.02)]}));
  return {...s, built:{D, sites, spin:spin*180/Math.PI, tilt:til*180/Math.PI, setup, ...extra}, sensors};
}
/** fingers stop where their magnet first meets the puck on the way from open; returns the poses the hand can reach */
export function stopAtPuck(P, s){
  const c={...s.rig, mounts:s.mounts}, p0=s.built.centre||s.built.sites[0], R2=(PUCK.radius+PUCK.magnet)**2, zTop=p0[2]+(s.built.top??PUCK.top)+PUCK.magnet;
  const hits=q=>handPose(q,c).map(f=>{ const m=f.marker.centre; return m[2]<zTop && (m[0]-p0[0])**2+(m[1]-p0[1])**2<R2; });
  const at=(q,l)=>q.map((v,i)=>i<3?v*l[0]:(i-3)%4===3?v:v*l[1+((i-3)>>2)]), N=12;
  return P.map(q=>{ const l=[1,1,1,1,1], done=[0,0,0,0,0];
    for(let n=0;n<=N;n++){ const h=hits(at(q,[0,1,2,3,4].map(()=>n/N))); for(let i=0;i<5;i++) if(!done[i]&&h[i]){ done[i]=1; l[i]=Math.max(0,n-1)/N; } }
    if(done.some(Boolean)) for(let d=.5/N;d>.004;d/=2){ const h=hits(at(q,l.map((v,i)=>done[i]?Math.min(1,v+d):v))); for(let i=0;i<5;i++) if(done[i]&&!h[i]) l[i]=Math.min(1,l[i]+d); }
    return at(q,l); });
}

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

/** per frame, how the puck sits against its fitted place: shift (m), R (puck's turn, hand frame), rate (its own turning, °/s) */
export function seatPath(P, s, mode=SEAT){
  const {joints,open}=SEATMAP, {perDegree}=SEATMAP[s.built.setup.flip?'under':'outside'], amp=.5+rng(s.seed*141650963+11)(), Q=mode==='unrelated'?P.slice().reverse():P;
  const mm=(A,B)=>A.map(a=>[0,1,2].map(j=>a[0]*B[0][j]+a[1]*B[1][j]+a[2]*B[2][j])), T=A=>[0,1,2].map(i=>A.map(a=>a[i]));
  const out=Q.map(q=>{ const v=perDegree.map(w=>amp*w.reduce((t,c,j)=>t+c*(q[joints[j]]-open[j]),0)), [a,b,g]=v.slice(3).map(d=>d*Math.PI/180);
    const X=[[1,0,0],[0,Math.cos(a),-Math.sin(a)],[0,Math.sin(a),Math.cos(a)]], Y=[[Math.cos(b),0,Math.sin(b)],[0,1,0],[-Math.sin(b),0,Math.cos(b)]], Z=[[Math.cos(g),-Math.sin(g),0],[Math.sin(g),Math.cos(g),0],[0,0,1]];
    return {shift:v.slice(0,3).map(x=>x/1000), R:mm(Z,mm(Y,X)), rate:[0,0,0]}; });
  for(let k=1;k<out.length;k++){ const M=mm(T(out[k].R),out[k-1].R), f=HZ/2*180/Math.PI; out[k].rate=[(M[1][2]-M[2][1])*f,(M[2][0]-M[0][2])*f,(M[0][1]-M[1][0])*f]; }   // imu.mjs's convention
  return out;
}
function renderBuilt(s, P, c, att, ins, nr){
  const N=P.length, X=new Float32Array(N*NIN), Y=new Float32Array(N*NOUT), valid=new Uint8Array(N), ref=new Float32Array(N*3), fixed=s.built, seat=SEAT?seatPath(P,s):null;
  let last=fixed.sites.map(()=>[0,0,0]);
  const {earth,metal,flip}=s.built.setup, F=v=>flip?v.map((x,j)=>x*FLIP[j]):v;
  const w=rng(s.seed*67867967+1), g1=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,w())))*Math.cos(2*Math.PI*w()), hold=Math.exp(-1/(HZ*5)); let stray=[0,1,2].map(g1);
  const ambient=k=>{ const R=rotation(...att[k]), e=earth?earthFrom(R,0,earth):earthFrom(R); if(!metal) return e;
    if(k) stray=stray.map(v=>hold*v+Math.sqrt(1-hold*hold)*g1()); const m=apply(R,metal.fixed.map((v,j)=>v+metal.wander*stray[j])); return e.map((v,j)=>v+m[j]); };
  P.forEach((pose,k)=>{
    const m0=seat?.[k];
    const D=m0?fixed.D.map(row=>mv(m0.R,row)):fixed.D;                                        // device from hand: D·Rᵀ
    const sites=m0?fixed.sites.map(p=>mv(m0.R,p.map((v,j)=>v-fixed.centre[j])).map((v,j)=>v+fixed.centre[j]+m0.shift[j])):fixed.sites;
    const gyro=m0?mv(D,ins[k].gyro).map((v,j)=>v+mv(fixed.D,m0.rate)[j]):mv(D,ins[k].gyro);
    const gap=clearance(pose,sites,c), near=gap<.007;            // too close for the disc model: use the point field, frame not scored
    // under 6 mm no field model applies (seen once in some thousands of sessions): the last reading is held, also not scored
    const sample=gap<=.00601?{fingers:handPose(pose,c), field:last}:fieldAt(pose,sites,near?{...c,field:'point'}:c,ambient(k));
    last=sample.field;
    const sense=(B,noise,q)=>no('limit')?measure(B.map(()=>[0,0,0]),noise,q).map((e,i)=>({uT:e.uT.map((v,j)=>v+B[i][j]),rail:false})):measure(B,noise,q);
    const m=sense(sample.field.map((f,i)=>(REAL?mulMV(CELL,F(mv(D,f))):mv(D,f)).map((v,j)=>v*s.sensors[i].gain[j]+s.sensors[i].offset[j])),s.rig.noise,nr);
    if(REAL==='real') for(const x of m) x.uT=F(mulMV(s.built.fix,x.uT));
    X.set([...m[0].uT, ...gyro, ...mv(D,ins[k].accel), m[0].rail?1:0], k*NIN); ref.set(m[1].uT, k*3);
    Y.set([...fingerFlexion(pose), ...pose, ...sample.fingers.flatMap(f=>f.pts.at(-1).map(v=>v*1000))], k*NOUT);
    valid[k]=near?0:1;          // a railed axis is what the device sees when worn: kept, and flagged in the input
  });
  if(REAL && !no('stalls')){ const g=rng(s.seed*49979687+3);                  // the stream stalls: the last sample repeats for 2–4 frames
    for(let k=1;k<N;k++) if(g()<.04){ const n=2+Math.floor(3*g()); for(let j=0;j<n&&k+j<N;j++){ X.copyWithin((k+j)*NIN,(k-1)*NIN,k*NIN); ref.copyWithin((k+j)*3,(k-1)*3,k*3); } k+=n; } }
  return {X, Y, valid, ref, frames:[], c};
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
    const family=FAMILIES[i%3], s=BUILT?builtSession(seedOf(SPLIT,i)):singleSession(seedOf(SPLIT,i),{side:'dorsal', polarity:POL}), {poses:P0, coupling}=poses(s, family, SEC), P=BUILT?stopAtPuck(P0,s):P0, R=render(s,P);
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
writeFileSync(`${OUT}/${tag}.json`, JSON.stringify({split:SPLIT, polarity:POL, ...(BUILT?{rig:'built'}:{}), ...(REAL?{puck:REAL}:{}), ...(SETUP.length?{setup:SETUP}:{}), ...(WITHOUT.length?{without:WITHOUT}:{}), ...(SEAT?{seat:SEAT}:{}), first, count, hz:HZ, nin:NIN, nout:NOUT, seconds:SEC, families:FAMILIES, vocab:VOCAB, sessions:meta, seconds_taken:(Date.now()-t0)/1000}));
console.log(tag, count, 'sessions', ((Date.now()-t0)/1000).toFixed(1)+'s');
