// The device as built, simulated: rings on raised cups on the palm side, the thumb's on its tip bone, and the Puck.js in the
// strap (puck.mjs) with its steel cell, sensor limit and calibration. One copy for the training data
// (devtools/simcap-seqbench-gen.mjs, where the options are described) and for the lab's One sensor scene (2026-12-23).
import {rng} from './model.js';
import {measure, scale} from './physics.mjs';
import {fieldAt, clearance, handPose} from './pose.mjs';
import {fingerFlexion, singleSession, singleMotion, coordsOf} from './single.mjs';
import {PUCK_V21, STEEL, mulMV, inv3} from './puck.mjs';
import {SEAT_MAPS} from './seat-maps.mjs';
import {earthFrom, rotation, apply, imuTrack, attitudeFilter} from './imu.mjs';

export const HZ=25, NIN=10, NOUT=39, RAIL=32767*scale;                 // RAIL: the most one axis can say, uT
export const SETUPS=['earth','metal','place','flip','motion'];
// A fixed place for the owner's puck on its strap, cover out: its middle (x, y mm on the usual hand) and which way the chip lies from the middle, in degrees
// from the little finger's side towards the fingertips. The strap climbs 24° towards the thumb, so 155.8 is along the strap to the thumb. A chip on the
// strap's own line also suits the other hand: the strap put on end for end brings it to the thumb's side again (2026-12-26).
// strap: the one to train on (bet 14), 4 mm towards the thumb and held only as well as the look-up needs, to 4 mm and 20°.
export const PLACES={strap:{x:-4, y:45, chip:155.8, mm:4, turn:20}, thumbward:{x:0, y:45, chip:155.8}, thumbward8:{x:-8, y:45, chip:155.8}, littleward:{x:0, y:45, chip:-24.2}, wristward:{x:0, y:45, chip:245.8}};
/** how far a fixed place still varies, unless it says otherwise: ± mm along the palm, ± ° of turn, up to ° of tilt, and 0 to 2 mm off the palm */
export const PLACE_SLOP={mm:2, turn:10, tilt:5, lift:.002};
/** options: polarity 'current'|'aligned'|'random'; puck ''|'real'|'uncorrected'; setup, without: lists; seat ''|'pose'|'unrelated'
 *  with seatMap, SEAT_MAPS of seat-maps.mjs; fit ''|'worn': rings turned 15° at most (not 45), up to 8 mm either way along the
 *  finger (not 4), and creeping up to 2 mm more over a minute, as the owner remembers them (2026-12-23); hand: {palm, fingers}, times
 *  the usual hand, or 'any' for a size of its own each session: .87 to 1.13, about a small woman's to a large man's, with fingers up
 *  to 5 % long or short for the palm; or 'own': any size, and measurements of its own (ownHand below) (2026-12-26). The device sits
 *  at the same place on the hand; puck and magnets keep their size (2026-12-25);
 *  place: one of PLACES, the puck always there, within PLACE_SLOP, in place of any turn and centre (2026-12-26) */
export function builtRig({polarity:POL='current', puck:REAL='', setup:SETUP=[], without:WITHOUT=[], seat:SEAT='', seatMap:SEATMAP=null, fit:FIT='', hand:HAND=null, place:PLACE=''}={}){
const WORN=FIT==='worn'; if(FIT && !WORN) throw Error('fit: worn');
if(PLACE && !(PLACES[PLACE] && REAL && !SETUP.includes('place') && !SETUP.includes('flip'))) throw Error(`place: one of ${Object.keys(PLACES)}, with a real puck and no place or flip in setup`);
const no=k=>WITHOUT.includes(k), CELL=no('steel')?[[1,0,0],[0,1,0],[0,0,1]]:STEEL;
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
function handOf(seed){ const q=rng(seed*122949823+15), palm=.87+.26*q(); return {palm, fingers:palm*(.95+.1*q())}; }
/** a hand with its own measurements, the same size as handOf's: palm up to 8 % broad or narrow and 12 % deep or shallow for its length, each
 *  digit up to 6 % and each bone up to 4 % long or short, each digit fanned up to 4° its own way (2026-12-26) */
function ownHand(seed){ const q=rng(seed*160481183+17), u=a=>(2*q()-1)*a;
  return {...handOf(seed), wide:1+u(.08), thick:1+u(.12), digits:[0,1,2,3,4].map(()=>{ const d=1+u(.06); return [0,1,2].map(()=>d*(1+u(.04))); }), fan:[0,1,2,3,4].map(()=>u(4))}; }
/** a session worn as built. Ranges: the 19 Dec photos and the 23 Dec real-fit note; the spreads are assumptions. */
function builtSession(seed){
  const s=singleSession(seed,{side:'palmar', polarity:POL==='random'?'current':POL}), r=rng(seed*15485863+7), u=a=>(2*r()-1)*a;
  s.mounts=s.mounts.map(m=>({clock:180+u(WORN?15:45), tilt:u(15), slide:u(WORN?8:4), radius:9+u(2), sign:[m.sign,r()<.5?-1:1][+(POL==='random')]}));   // always drawn, so polarities share every other draw
  s.rig={...s.rig, thumbRing:'distal'};
  const site=[u(.008), .045+u(.007), .030+u(.006)];
  const setup=setupOf(seed); site[0]+=setup.place[0]; site[1]+=setup.place[1];
  const spot=PLACE&&{...PLACE_SLOP,...PLACES[PLACE]}, fixed=spot&&(q=>({u:[0,1,2].map(()=>2*q()-1), tilt:q(), lift:q()}))(rng(seed*141650939+21));      // its own draws: hand, rings and motion match the loose rig's
  if(fixed){ site[0]=(spot.x+spot.mm*fixed.u[0])/1000; site[1]=(spot.y+spot.mm*fixed.u[1])/1000; }
  const hand=HAND==='any'?handOf(seed):HAND==='own'?ownHand(seed):HAND, big=hand?.palm??1, deep=big*(hand?.thick??1);
  if(hand){ s.rig.hand=hand; s.mounts=s.mounts.map(m=>({...m, radius:m.radius*hand.fingers})); site.forEach((v,j)=>{ site[j]=v*big; }); }
  // device-from-hand: any spin about the palm's normal, up to 20° of tilt
  let spin=2*Math.PI*r(), az=2*Math.PI*r(), til=20*Math.PI/180*Math.sqrt(r());
  if(fixed){ spin=((spot.chip+spot.turn*fixed.u[2])*Math.PI/180-Math.atan2(PUCK_V21.chip.at[1],PUCK_V21.chip.at[0])+2*Math.PI)%(2*Math.PI); til=spot.tilt*Math.PI/180*Math.sqrt(fixed.tilt); }
  const c=Math.cos(til), q=Math.sin(til), x=Math.cos(az), y=Math.sin(az);
  const T=[[c+x*x*(1-c),x*y*(1-c),y*q],[x*y*(1-c),c+y*y*(1-c),-x*q],[-y*q,x*q,c]], S=[[Math.cos(spin),Math.sin(spin),0],[-Math.sin(spin),Math.cos(spin),0],[0,0,1]];
  const D=S.map(a=>[0,1,2].map(j=>a[0]*T[0][j]+a[1]*T[1][j]+a[2]*T[2][j]));
  let extra={};
  if(REAL){                                                   // its own draws, so the hand, rings and rotation match the plain built rig
    const q=rng(seed*32452843+5), n=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,q())))*Math.cos(2*Math.PI*q()), [cx,cy]=no('offset')?[0,0]:PUCK_V21.chip.at;
    const e=[0,1,2].map(i=>[0,1,2].map(j=>(i===j)+(no('calibration')?0:.05)*n())), back=inv3(CELL);
    const K=PUCK_V21, lift=fixed?(q(),spot.lift*fixed.lift):.004*q(), z=setup.flip?PALM*deep+K.height-K.chip.z:.0185*deep+K.chip.z;
    extra={centre:[site[0],site[1],z+lift], top:setup.flip?K.chip.z+STRAP:PUCK.top, fix:e.map(row=>[0,1,2].map(j=>row[0]*back[0][j]+row[1]*back[1][j]+row[2]*back[2][j]))};
    extra.centre.forEach((v,j)=>{ site[j]=v+D[0][j]*cx+(setup.flip?-1:1)*D[1][j]*cy; });
  }
  // the second sensor is 14 mm along the device's own x; on the real board, 14 mm from the chip towards the middle
  const far=REAL?(l=>[-PUCK_V21.chip.at[0]/l,-PUCK_V21.chip.at[1]/l])(Math.hypot(...PUCK_V21.chip.at)):[1,0];
  const sites=[site, site.map((v,j)=>v+.014*(far[1]?far[0]*D[0][j]+(setup.flip?-1:1)*far[1]*D[1][j]:D[0][j]))];
  const sensors=sites.map(()=>({offset:[u(60),u(60),u(60)], gain:[1+u(.02),1+u(.02),1+u(.02)]}));
  if(WORN){ const q=rng(seed*179424673+3); s.creep=s.mounts.map(()=>2*(2*q()-1)); }   // mm a minute along the finger
  return {...s, built:{D, sites, spin:spin*180/Math.PI, tilt:til*180/Math.PI, setup, ...extra}, sensors};
}
/** fingers stop where their magnet first meets the puck on the way from open; returns the poses the hand can reach */
function stopAtPuck(P, s){
  const c={...s.rig, mounts:s.mounts}, p0=s.built.centre||s.built.sites[0], R2=(PUCK.radius+PUCK.magnet)**2, zTop=p0[2]+(s.built.top??PUCK.top)+PUCK.magnet;
  const hits=q=>handPose(q,c).map(f=>{ const m=f.marker.centre; return m[2]<zTop && (m[0]-p0[0])**2+(m[1]-p0[1])**2<R2; });
  const at=(q,l)=>q.map((v,i)=>i<3?v*l[0]:(i-3)%4===3?v:v*l[1+((i-3)>>2)]), N=12;
  return P.map(q=>{ const l=[1,1,1,1,1], done=[0,0,0,0,0];
    for(let n=0;n<=N&&!done.every(Boolean);n++){ const h=hits(at(q,[0,1,2,3,4].map(()=>n/N))); for(let i=0;i<5;i++) if(!done[i]&&h[i]){ done[i]=1; l[i]=Math.max(0,n-1)/N; } }
    if(done.some(Boolean)) for(let d=.5/N;d>.004;d/=2){ const h=hits(at(q,l.map((v,i)=>done[i]?Math.min(1,v+d):v))); for(let i=0;i<5;i++) if(done[i]&&!h[i]) l[i]=Math.min(1,l[i]+d); }
    return at(q,l); });
}

/** per frame, how the puck sits against its fitted place: shift (m), R (puck's turn, hand frame), rate (its own turning, °/s) */
function seatPath(P, s, mode=SEAT){
  const {joints,open}=SEATMAP, {perDegree}=SEATMAP[s.built.setup.flip?'under':'outside'], amp=.5+rng(s.seed*141650963+11)(), Q=mode==='unrelated'?P.slice().reverse():P;
  const mm=(A,B)=>A.map(a=>[0,1,2].map(j=>a[0]*B[0][j]+a[1]*B[1][j]+a[2]*B[2][j])), T=A=>[0,1,2].map(i=>A.map(a=>a[i]));
  const out=Q.map(q=>{ const v=perDegree.map(w=>amp*w.reduce((t,c,j)=>t+c*((joints[j]===1?Math.min(50,q[1]):q[joints[j]])-open[j]),0)), [a,b,g]=v.slice(3).map(d=>d*Math.PI/180);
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
  const c0=c, creep=s.creep;
  P.forEach((pose,k)=>{
    const c=creep?{...c0, mounts:c0.mounts.map((m,i)=>({...m, slide:m.slide+creep[i]*k/(60*HZ)}))}:c0;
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

/** what the sensor reads of a still hand from the magnets alone, uT along its own axes: no noise, Earth or offset, at most the sensor's limit */
function still(s, pose){
  const c={...s.rig, mounts:s.mounts}, b=s.built, m=SEAT?seatPath([pose],s)[0]:null, D=m?b.D.map(row=>mv(m.R,row)):b.D, p=b.sites[0];
  const site=m?mv(m.R,p.map((v,j)=>v-b.centre[j])).map((v,j)=>v+b.centre[j]+m.shift[j]):p, raw=mulMV(CELL,mv(D,fieldAt(pose,[site],c,[0,0,0]).field[0]));
  return raw.map((v,j)=>Math.max(-RAIL,Math.min(RAIL,v*s.sensors[0].gain[j])));
}

return {builtSession, stopAtPuck, seatPath, renderBuilt, still};
}

/** a session as the lab shows it: the device as built, worn one way, no data stalls. `nudge`: the fingers
 *  move the puck. `script`: poses to visit (gestures.mjs) in place of random movement. Frames as singleFrames gives them, `per` of
 *  them for each 25 Hz sample the puck sends. */
const labRig=({polarity='aligned', nudge=true, fit='', hand=null, place=''}={})=>builtRig({polarity, puck:'real', without:['stalls'], fit, hand, place, ...(nudge?{seat:'pose', seatMap:SEAT_MAPS}:{})});
/** the same session's device, for one still hand at a time: read(pose) its reading, reach(poses) where the puck stops them */
export function wornStill(seed, options){ const rig=labRig(options), s=rig.builtSession(seed); return {read:(pose)=>rig.still(s,pose), reach:(poses)=>rig.stopAtPuck(poses,s)}; }
export function wornSession(seed, {coupling='natural', polarity='aligned', seconds=40, per=2, nudge=true, script=null, fit='', hand=null, place=''}={}){
  const rig=labRig({polarity, nudge, fit, hand, place}), s=rig.builtSession(seed); s.coupling=coupling; s.script=script;
  const {att, poses, r}=singleMotion(s, {seconds, hz:HZ}), P=rig.stopAtPuck(poses, s), ins=imuTrack(att, HZ, s.seed*31+5), c={...s.rig, mounts:s.mounts};
  const {X, valid}=rig.renderBuilt(s, P, c, att, ins, rng(s.seed*104729+13)), seat=nudge?rig.seatPath(P,s):null, R=attitudeFilter(ins, HZ, [att[0][0]+360*r()-180, att[0][1], att[0][2]]);
  const fr=P.flatMap((pose,k)=>{ const x=Array.from(X.subarray(k*NIN,(k+1)*NIN));
    const f={pose, coords:coordsOf(pose), fingers:fingerFlexion(pose), attitude:att[k], R:R[k], ambient:earthFrom(rotation(...att[k])), reading:x.slice(0,3), gyro:x.slice(3,6), accel:x.slice(6,9), rail:!!x[9], clearance:valid[k]?1:0, ...(seat?{seat:{shift:seat[k].shift, R:seat[k].R}}:{})};
    return Array.from({length:per},(_,j)=>({...f, t:(k+j/per)/HZ})); });
  return {s:{seed, rig:s.rig, mounts:s.mounts, sensors:s.sensors, wrist:s.wrist, coupling, worn:{site:s.built.sites[0], puck:{centre:s.built.centre.slice(0,2), spin:s.built.spin, pivot:s.built.centre}}}, fr};
}
