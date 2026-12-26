// SIMCAP single sensor: one palm magnetometer plus a 6-axis IMU, a hand reduced to three synergy coordinates
// (thumb, index, and middle+ring+little together), and an estimator that solves those three and the IMU's heading
// error together, frame by frame. One sensor gives three numbers, so five independent fingers are out of reach
// (2026-12-13 continuous-pose note); three coordinates are not. Real hands leave this subspace: sessions control how
// far (`coupling`), and that departure is reported as error, not hidden. Units: µT, degrees, flexion 0 open … 1 closed.
import {rng} from './model.js';
import {measure} from './physics.mjs';
import {JOINTS, LAYOUTS, THUMB, synergy, fieldAt, clearance} from './pose.mjs';
import {session as baseSession, nominalRig} from './trajectory.mjs';
import {imuTrack, attitudeFilter, earthFrom, yawWorld, rotation} from './imu.mjs';
import {solveLinear, mountsFrom} from './estimate.mjs';

export const COORDS=['thumb','index','grasp'];
export const toFingers=q=>[q[0],q[1],q[2],q[2],q[2]];
/** each finger's flexion (0…1) read from a full pose: thumb from CMC, fingers from the mean of MCP and PIP. A thumb laid across
 *  curled fingers (thumb.opp past 50, pose.mjs) counts toward closed by how far it is laid, whatever its CMC. */
export function fingerFlexion(p){
  const t=(p[0]-12)/45, w=Math.max(0,p[1]-THUMB.wrap.from)/(THUMB.wrap.max-THUMB.wrap.from);
  return [w?t+w*(1-t):t, ...[0,1,2,3].map(f=>((p[3+4*f]-4)/66+(p[4+4*f]-5)/76)/2)];
}
/** the three coordinates a full pose projects to: thumb, index, mean of the other three */
export const coordsOf=p=>{ const f=fingerFlexion(p); return [f[0],f[1],(f[2]+f[3]+f[4])/3]; };

/** how far a session's hand leaves the synergy subspace: per-finger spread of middle/ring/little about the grasp
 *  coordinate, MCP–PIP disagreement within a finger (degrees), abduction (degrees). 'independent' draws the three
 *  fingers independently: the case this design cannot follow. */
export const COUPLING={
  exact:{finger:0, joint:0, abd:0},
  tight:{finger:.05, joint:3, abd:2},
  natural:{finger:.15, joint:8, abd:5},
  independent:{finger:null, joint:10, abd:8},
  // fitted to 565 000 samples of 22 people doing 26 daily activities (KIN-MUS UJI, Jarque-Bou et al. 2019, CC BY
  // 4.0; 2026-12-13 hand-data note): middle/ring/little about their mean σ 0.076, MCP–PIP disagreement σ 12.5°,
  // relative abduction σ 6–9° (≈ 5° per finger)
  measured:{finger:.076, joint:12.5, abd:5},
  // targets drawn from real poses (setHandPrior: 4 000 KIN-MUS poses of subjects 1–16, devtools/data/hand-prior-kinmus.json; dev tools only);
  // the spreads are used only where a routine asks for a pose near a reference (calibration)
  real:{finger:.076, joint:12.5, abd:5, prior:'kinmus'},
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function poseFrom(q3, r, gauss, cp){
  const g=q3[2], f=cp.finger==null ? [r(),r(),r()] : [0,1,2].map(()=>clamp(g+cp.finger*gauss(),0,1));
  const p=synergy([q3[0],q3[1],...f]);
  for(let k=0;k<4;k++){ const o=3+4*k, d=cp.joint*gauss(); p[o]+=d; p[o+1]-=d; p[o+3]=cp.abd*gauss(); }
  p[0]+=cp.joint*.5*gauss(); p[1]+=cp.joint*.5*gauss();
  return p.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max));
}

let PRIOR=null;
/** load the real-pose prior used by couplings with `prior` (an array of 19-joint poses, or the asset's {poses}) */
export function setHandPrior(x){ PRIOR=Array.isArray(x)?x:x.poses; }
/** a target pose: from the real-pose prior, or the synergy plus this coupling's departures */
export function randomPose(cp, r, gauss){
  if(cp.prior){ if(!PRIOR) throw new Error('real-pose prior not loaded (setHandPrior)'); return PRIOR[Math.floor(r()*PRIOR.length)].slice(); }
  const q=[r(),r(),r()]; return poseFrom(q, r, gauss, cp);
}

/** a session: base conditions (ring mounts, sensor offset and gain, wrist motion) from trajectory.session with the
 *  single sensor A, plus the hand's coupling and the IMU's seed */
export function singleSession(seed, {side='palmar', coupling='natural', polarity='current'}={}){
  return {...baseSession(seed,{layout:'A', side, polarity}), coupling, polarity};
}

const rotationOf=a=>rotation(...a);
const ease=t=>t*t*t*(10-15*t+6*t*t);
/** a session's samples: true pose (19 joints), true coordinates, wrist attitude, IMU readings, the attitude the IMU
 *  filter reports (started with a heading error), and the magnetometer reading. Starts with `openHold` seconds of
 *  open hand (the estimator uses it to find the heading). */
/** seconds a scripted session gives each pose */
export const VISIT=2;
/** the hand and wrist of a session: poses and wrist attitudes per frame (and the generator, for what is drawn next) */
export function singleMotion(s, {seconds=30, hz=50, openHold=1}={}){
  const r=rng(s.seed*7919+11), cp=COUPLING[s.coupling];
  const gauss=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  const target=()=>randomPose(cp, r, gauss);
  const open=synergy([.05,.05,.05,.05,.05]);
  if(s.script){                                               // named poses in turn: .7 s to reach one, 1.3 s held (gestures.mjs)
    const N=Math.round(seconds*hz), att=[], poses=[];
    for(let k=0;k<N;k++){ const t=k/hz, u=Math.max(0,t-openHold), n=Math.floor(u/VISIT), at=j=>j<0?open:s.script[j%s.script.length], a=ease(Math.min(1,(u-n*VISIT)/.7));
      att.push(s.wrist.map(w=>w.bias+w.amp*Math.sin(2*Math.PI*w.f*t+w.phase))); poses.push(t<openHold?open:at(n-1).map((v,i)=>v+(at(n)[i]-v)*a)); }
    return {att, poses, r};
  }
  let t0=openHold, from=open, to=target(), dur=.4+.8*r(), hold=r()<.3?.3+.5*r():0;
  const N=Math.round(seconds*hz), att=[], poses=[];
  for(let k=0;k<N;k++){
    const t=k/hz; att.push(s.wrist.map(w=>w.bias+w.amp*Math.sin(2*Math.PI*w.f*t+w.phase)));
    if(t<openHold){ poses.push(open); continue; }
    while(t>t0+dur+hold){ t0+=dur+hold; from=to; to=target(); dur=.4+.8*r(); hold=r()<.3?.3+.5*r():0; }
    const a=ease(Math.min(1,(t-t0)/dur)); poses.push(from.map((v,i)=>v+(to[i]-v)*a));
  }
  return {att, poses, r};
}
export function singleFrames(s, {seconds=30, hz=50, openHold=1, headingError=null, imu={}}={}){
  const {att, poses, r}=singleMotion(s, {seconds, hz, openHold}), nr=rng(s.seed*104729+13), c={...s.rig, mounts:s.mounts};
  const ins=imuTrack(att, hz, s.seed*31+5, imu);
  const h0=headingError ?? (360*r()-180), start=[att[0][0]+h0, att[0][1], att[0][2]];
  const Rest=attitudeFilter(ins, hz, start);
  return poses.map((pose,k)=>{
    const ambient=earthFrom(rotationOf(att[k]));
    const sample=fieldAt(pose,[LAYOUTS.A[0]],c,ambient);
    const thumb=sample.fingers[0], thumbContact=thumb.contact??0;
    // The five-angle thumb target belongs to anatomy v2. Archived legacy rigs have no equivalent basis.
    const achievedAngles=thumb.anglesDeg ? [...thumb.anglesDeg,...pose.slice(3)] : null;
    const tipMm=sample.fingers.flatMap(f=>f.pts.at(-1).map(v=>v*1000));
    const field=sample.field[0].map((v,j)=>v*s.sensors[0].gain[j]+s.sensors[0].offset[j]);
    const m=measure([field],s.rig.noise,nr)[0];
    return {t:k/hz, pose, achievedAngles, tipMm, thumbContact, coords:coordsOf(pose), fingers:fingerFlexion(pose), attitude:att[k], gyro:ins[k].gyro, accel:ins[k].accel,
      R:Rest[k], ambient, reading:m.uT, rail:m.rail, clearance:clearance(pose,[LAYOUTS.A[0]],c)};
  });
}

// ---------------------------------------------------------------------------------------------------------------
/** the reading predicted for coordinates q, heading correction d, with the rig c and the sensor's offset and gain */
export function predictSingle(q, d, R, c, offset=[0,0,0], gain=[1,1,1]){
  const b=fieldAt(synergy(toFingers(q)),[LAYOUTS.A[0]],c,[0,0,0]).magnets[0], e=earthFrom(R,d);
  return b.map((v,j)=>(v+e[j])*gain[j]+offset[j]);
}

/** heading correction from frames of open hand: the reading minus the open hand's predicted magnet field leaves
 *  Earth's field, whose direction about the vertical gives the heading. Grid then refine. */
export function headingFromOpen(frames, c, offset=[0,0,0], gain=[1,1,1]){
  const qo=[.05,.05,.05], cost=d=>frames.reduce((s,f)=>{ const p=predictSingle(qo,d,f.R,c,offset,gain); return s+p.reduce((a,v,j)=>a+(v-f.reading[j])**2,0); },0);
  let best=0, bc=Infinity; for(let d=-180;d<180;d+=5){ const v=cost(d); if(v<bc){ bc=v; best=d; } }
  for(let h=2.5;h>.05;h/=2){ for(const d of [best-h,best+h]){ const v=cost(d); if(v<bc){ bc=v; best=d; } } }
  return best;
}

/** iterated extended Kalman filter over [thumb, index, grasp, heading]. Coordinates follow a random walk of
 *  qStep per sample (units), heading one of headingStep (degrees); the measurement noise includes `model` µT for
 *  hands that leave the subspace. Returns per-frame estimates. */
export function trackSingle(frames, c, {offset=[0,0,0], gain=[1,1,1], hz=50, qStep=.05, headingStep=.03, model=10, noise=.5, iterations=3, heading=null, openFrames=25, reinit=25}={}){
  const cpt={...c, field:'point'};
  const d0=heading ?? headingFromOpen(frames.slice(0,openFrames), c, offset, gain);
  let x=[.05,.05,.05,d0], P=[[.01,0,0,0],[0,.01,0,0],[0,0,.01,0],[0,0,0,4]], lost=0, table=null;
  // the three coordinates do not map one-to-one onto readings everywhere: when the filter's innovation stays far
  // outside its own expectation it has taken a wrong branch, and is restarted from the best node of a coarse grid
  const regrid=(f)=>{ table??=gridTable(cpt); const e=earthFrom(f.R,x[3]); let best=null, bc=Infinity;
    for(const n of table){ let v=0; for(let j=0;j<3;j++) v+=((n.b[j]+e[j])*gain[j]+offset[j]-f.reading[j])**2; v+=Rm*((n.q[0]-x[0])**2+(n.q[1]-x[1])**2+(n.q[2]-x[2])**2)/.25; if(v<bc){ bc=v; best=n.q; } }
    x=[...best, x[3]]; P=P.map((r,i)=>r.map((v,j)=>i<3||j<3 ? (i===j?.02:0) : v)); };
  const Qd=[qStep**2,qStep**2,qStep**2,headingStep**2], Rm=noise**2+model**2, out=[];
  for(const f of frames){
    P=P.map((r,i)=>r.map((v,j)=>v+(i===j?Qd[i]:0)));
    if(f.rail){ out.push({q:x.slice(0,3), heading:x[3], skipped:true}); continue; }
    let xi=x.slice();
    for(let it=0;it<iterations;it++){
      const h=predictSingle(xi.slice(0,3),xi[3],f.R,c,offset,gain), H=[[],[],[]];
      const hp=predictSingle(xi.slice(0,3),xi[3],f.R,cpt,offset,gain);
      for(let j=0;j<4;j++){ const e=j<3?1e-3:.05, x2=xi.slice(); x2[j]+=e; const p=predictSingle(x2.slice(0,3),x2[3],f.R,cpt,offset,gain); for(let i=0;i<3;i++) H[i][j]=(p[i]-hp[i])/e; }
      // IEKF: x_{i+1} = x + K (y − h(x_i) − H (x − x_i))
      const S=[0,1,2].map(i=>[0,1,2].map(k=>{ let v=i===k?Rm:0; for(let a=0;a<4;a++) for(let b=0;b<4;b++) v+=H[i][a]*P[a][b]*H[k][b]; return v; }));
      const PHt=[0,1,2,3].map(a=>[0,1,2].map(i=>{ let v=0; for(let b=0;b<4;b++) v+=P[a][b]*H[i][b]; return v; }));
      const innov=[0,1,2].map(i=>f.reading[i]-h[i]-H[i].reduce((s,v,j)=>s+v*(x[j]-xi[j]),0));
      if(it===0){ const Si0=inv3(S), nis=innov.reduce((a,v,i)=>a+v*innov.reduce((b,w,k)=>b+Si0[i][k]*w,0),0); lost=nis>reinit?lost+1:0; if(lost>=5){ regrid(f); lost=0; xi=x.slice(); it=-1; continue; } }
      const Si=inv3(S), K=PHt.map(row=>[0,1,2].map(i=>row.reduce((s,v,k)=>s+v*Si[k][i],0)));
      xi=x.map((v,a)=>v+K[a].reduce((s,k,i)=>s+k*innov[i],0));
      for(let j=0;j<3;j++) xi[j]=clamp(xi[j],-.05,1.05);
      if(it===iterations-1){
        const KH=[0,1,2,3].map(a=>[0,1,2,3].map(b=>K[a].reduce((s,k,i)=>s+k*H[i][b],0)));
        P=[0,1,2,3].map(a=>[0,1,2,3].map(b=>{ let v=0; for(let k=0;k<4;k++) v+=((a===k?1:0)-KH[a][k])*P[k][b]; return v; }));
        P=P.map((r,a)=>r.map((v,b)=>(v+P[b][a])/2));
      }
    }
    x=xi; out.push({q:x.slice(0,3), heading:x[3]});
  }
  return out;
}
/** magnet field at sensor A over a grid of the three coordinates (point dipoles) */
function gridTable(c, n=13){
  const out=[]; for(let a=0;a<n;a++) for(let b=0;b<n;b++) for(let d=0;d<n;d++){ const q=[a/(n-1),b/(n-1),d/(n-1)]; out.push({q, b:fieldAt(synergy(toFingers(q)),[LAYOUTS.A[0]],c,[0,0,0]).magnets[0]}); }
  return out;
}
function inv3(m){
  const [a,b,c]=m[0],[d,e,f]=m[1],[g,h,i]=m[2], A=e*i-f*h, B=-(d*i-f*g), C=d*h-e*g, det=a*A+b*B+c*C;
  return [[A,-(b*i-c*h),b*f-c*e],[B,a*i-c*g,-(a*f-c*d)],[C,-(a*h-b*g),a*e-b*d]].map(r=>r.map(v=>v/det));
}

// ---------------------------------------------------------------------------------------------------------------
/** the single-sensor calibration routine: poses in the three coordinates, each held while the wrist turns */
export function singlePoses(){
  return [[.05,.05,.05],[1,1,1],[.5,.5,.5],[1,.05,.05],[.05,1,.05],[.05,.05,1],[1,1,.05],[.05,1,1],[1,.05,1],[.6,.6,.05],[.05,.05,.5],[.5,.05,.05]];
}
/** a wearer going through it: each asked pose held roughly (joint noise and the session's coupling), through `turns`
 *  wrist attitudes, `average` readings each; heading from the IMU filter with an unknown offset that drifts slowly */
export function singleCalibrationFrames(s, asked=singlePoses(), {turns=4, average=8, poseSigma=6, seed=s.seed+9000, drift=.15}={}){
  const r=rng(seed), nr=rng(seed+1), cp=COUPLING[s.coupling], c={...s.rig, mounts:s.mounts};
  const gauss=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  const h0=360*r()-180, out=[]; let t=0;
  asked.forEach((q,group)=>{
    const actual=poseFrom(q, r, gauss, {...cp, finger:cp.finger??.3}).map((v,i)=>clamp(v+poseSigma*gauss(),JOINTS[i].min,JOINTS[i].max));
    for(let k=0;k<turns;k++){
      const att=[360*r()-180, 120*r()-60, 90*r()-45]; t+=1.5;
      const R=rotationOf(att), d=h0+drift*t;                 // the filter's heading is off by d
      const Rest=apply2(R, yawWorld(-d));                    // so that earthFrom(Rest, d) is the true Earth
      const field=fieldAt(actual,[LAYOUTS.A[0]],c,earthFrom(R)).field[0].map((v,j)=>v*s.sensors[0].gain[j]+s.sensors[0].offset[j]);
      const y=[0,0,0], use=[1,1,1];
      for(let a=0;a<average;a++){ const m=measure([field],s.rig.noise,nr)[0]; m.uT.forEach((v,j)=>{ y[j]+=v/average; if(Math.abs(v)>=3199.9) use[j]=0; }); }
      out.push({y, use, R:Rest, asked:q, actual, group, t, truthHeading:d});
    }
  });
  return out;
}
const apply2=(A,B)=>A.map(r=>[0,1,2].map(j=>r[0]*B[0][j]+r[1]*B[1][j]+r[2]*B[2][j]));

const MOUNT_SIGMA=[20,15,4,1.5];
/** bundle adjustment for the single sensor: 20 ring-mount deltas, the sensor's offset and gain (6), a heading offset
 *  and drift (2), and each held pose's three coordinates. Priors: mounts as in estimate.calibrate, offset 30 µT,
 *  gain 4 %, poses ±qSigma about the asked ones. Heading is started from a grid search. Staged: poses held to a
 *  third of their prior first, then released. Returns the learnt rig and the fit rms. */
export function calibrateSingle(frames, base, {qSigma=.12, iterations=30, noise=.5}={}){
  const Q=Math.max(...frames.map(f=>f.group))+1, G=20+6+2, n=G+3*Q, K=frames.length;
  const T0=frames[0].t;
  const unpack=x=>({c:{...base, mounts:mountsFrom(base,x)}, offset:x.slice(20,23), gain:x.slice(23,26), h:x[26], hd:x[27]});
  const pred=(x,k,cc)=>{ const f=frames[k], u=unpack(x); return predictSingle(x.slice(G+3*f.group,G+3*f.group+3), u.h+u.hd*(f.t-T0), f.R, cc??u.c, u.offset, u.gain); };
  let x=new Array(n).fill(0); x[23]=x[24]=x[25]=1; frames.forEach(f=>f.asked.forEach((v,j)=>x[G+3*f.group+j]=v));
  // heading start: grid with nominal everything
  { let best=0, bc=Infinity; for(let d=-180;d<180;d+=5){ x[26]=d; const v=frames.reduce((s,f,k)=>s+pred(x,k).reduce((a,p,j)=>a+(f.use[j]?(p-f.y[j])**2:0),0),0); if(v<bc){bc=v;best=d;} } x[26]=best; }
  const mean=x.slice();
  const run=(scale, its)=>{
    const w=[...[0,1,2,3,4].flatMap(()=>MOUNT_SIGMA.map(s=>noise/s)), 1/60,1/60,1/60, noise/.04,noise/.04,noise/.04, 0, noise/1, ...new Array(3*Q).fill(noise/(qSigma*scale))];
    const resid=x=>{ const r=[]; frames.forEach((f,k)=>{ const p=pred(x,k); for(let j=0;j<3;j++) r.push(f.use[j]?f.y[j]-p[j]:0); }); x.forEach((v,j)=>r.push(w[j]*(mean[j]-v))); return r; };
    const cost=r=>r.reduce((s,v)=>s+v*v,0);
    let r=resid(x), e=cost(r), lambda=1e-2;
    for(let it=0;it<its;it++){
      const J=Array.from({length:r.length},()=>new Float64Array(n)), cpt=(xx)=>({...unpack(xx).c, field:'point'});
      const p0=frames.map((_,k)=>pred(x,k,cpt(x)));
      for(let j=0;j<n;j++){
        const hstep=j<20?(j%4<2?.05:.02):j<26?1e-3:j<28?.05:1e-3, x2=x.slice(); x2[j]+=hstep; const c2=cpt(x2);
        frames.forEach((f,k)=>{ if(j>=G && (((j-G)/3)|0)!==f.group) return; const p=pred(x2,k,c2); for(let i=0;i<3;i++) J[3*k+i][j]=f.use[i]?-(p[i]-p0[k][i])/hstep:0; });
      }
      for(let j=0;j<n;j++) J[3*K+j][j]=-w[j];
      const JtJ=Array.from({length:n},()=>new Float64Array(n)), g=new Float64Array(n);
      for(let a=0;a<r.length;a++){ const row=J[a]; for(let i=0;i<n;i++){ const v=row[i]; if(!v) continue; g[i]-=v*r[a]; for(let j=0;j<n;j++) if(row[j]) JtJ[i][j]+=v*row[j]; } }
      let ok=false;
      for(let t=0;t<8;t++){
        const A=Array.from(JtJ,(row,i)=>Array.from(row,(v,j)=>v+(i===j?lambda*(v+1e-9):0)));
        const st=solveLinear(A,Array.from(g)), x2=x.map((v,j)=>v+st[j]);
        for(let j=G;j<n;j++) x2[j]=clamp(x2[j],-.05,1.05);
        const r2=resid(x2), e2=cost(r2); if(e2<e){ x=x2; r=r2; e=e2; lambda=Math.max(1e-7,lambda/3); ok=true; break; } lambda*=4;
      }
      if(!ok) break;
    }
    return r;
  };
  run(1/3, Math.ceil(iterations/2)); const r=run(1, iterations);
  const used=frames.reduce((s,f)=>s+f.use.reduce((a,b)=>a+b,0),0), rms=Math.sqrt(r.slice(0,3*K).reduce((s,v)=>s+v*v,0)/used);
  const u=unpack(x); return {mounts:u.c.mounts, offset:u.offset, gain:u.gain, heading:u.h, drift:u.hd, poses:Array.from({length:Q},(_,g)=>x.slice(G+3*g,G+3*g+3)), rms, x};
}
export {nominalRig};
