// SIMCAP single sensor, five fingers over time. One palm reading fixes three numbers, so each reading leaves a 2-D set
// of five-finger poses that fit it (single.mjs, 2026-12-13 single-sensor note). Time does not remove that set; priors
// on how hands move can choose within it. These filters track all five finger flexions plus the IMU heading error,
// with different motion priors, and report their own uncertainty:
//   rw5     one extended Kalman filter, isotropic random walk (continuity only: the smallest change that fits)
//   syn5    one filter whose motion and mean reversion follow a learned covariance of real finger flexion
//   imm5    interacting multiple models: still, each single finger moving, synergy motion, free motion. A move by
//           one finger is identifiable from three numbers when its field direction differs from the others'
//   imm5a   imm5 plus open-hand anchors: when the reading fits the open hand for a while, snap to it
//   imm5c   imm5 plus cued anchors: the wearer signals "hand open now" (frame.cue), e.g. by a gesture; snap to it
// Units: µT, degrees, flexion 0 open … 1 closed. Study: devtools/simcap-five-track.mjs.
import {synergy, fieldAt, LAYOUTS} from './pose.mjs';
import {earthFrom} from './imu.mjs';
import {headingFromOpen} from './single.mjs';

export const FINGERS=['thumb','index','middle','ring','little'];
export const OPEN5=[.05,.05,.05,.05,.05];
const N=6, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/** reading predicted for five finger flexions f and heading correction d */
export function predictFive(f, d, R, c, offset=[0,0,0], gain=[1,1,1]){
  const b=fieldAt(synergy(f),[LAYOUTS.A[0]],c,[0,0,0]).magnets[0], e=earthFrom(R,d);
  return b.map((v,j)=>(v+e[j])*gain[j]+offset[j]);
}

/** mean and covariance of the five finger flexions over a set of 19-joint poses (the learned prior) */
export function flexionPrior(poses, flexion){
  const F=poses.map(flexion), n=F.length, mu=[0,1,2,3,4].map(j=>F.reduce((s,f)=>s+f[j],0)/n);
  const C=mu.map((_,a)=>mu.map((__,b)=>F.reduce((s,f)=>s+(f[a]-mu[a])*(f[b]-mu[b]),0)/(n-1)));
  return {mu, C};
}

// --- small dense algebra -----------------------------------------------------------------------------------------
const zeros=(r,c)=>Array.from({length:r},()=>new Array(c).fill(0));
const eye=(n,s=1)=>Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?s:0));
const add=(A,B)=>A.map((r,i)=>r.map((v,j)=>v+B[i][j]));
function inv3(m){
  const [a,b,c]=m[0],[d,e,f]=m[1],[g,h,i]=m[2], A=e*i-f*h, B=-(d*i-f*g), C=d*h-e*g, det=a*A+b*B+c*C;
  return {inv:[[A,-(b*i-c*h),b*f-c*e],[B,a*i-c*g,-(a*f-c*d)],[C,-(a*h-b*g),a*e-b*d]].map(r=>r.map(v=>v/det)), det};
}

/** one mode: process covariance Q (6×6) and optional mean reversion toward mu with factor a per sample */
function mode(name, Qf, {headingStep=.03, mu=null, a=1}={}){
  const Q=zeros(N,N); for(let i=0;i<5;i++) for(let j=0;j<5;j++) Q[i][j]=Qf[i][j]; Q[5][5]=headingStep**2;
  return {name, Q, mu, a};
}
const outer=(v,s)=>v.map(x=>v.map(y=>x*y*s));

/** predict + iterated EKF update of one Gaussian under mode m. Returns the new mean and covariance and the
 *  measurement log-likelihood of the reading. */
function step(x, P, m, frame, c, cpt, o){
  // predict
  let xp=x.slice(), Pp=P.map(r=>r.slice());
  if(m.mu){ for(let i=0;i<5;i++) xp[i]=m.mu[i]+m.a*(x[i]-m.mu[i]); for(let i=0;i<5;i++) for(let j=0;j<N;j++){ Pp[i][j]*=m.a; Pp[j][i]*=m.a; } }
  Pp=add(Pp,m.Q);
  const Rm=o.noise**2+o.model**2;
  let xi=xp.slice(), ll=0, K=null, H=null;
  for(let it=0;it<o.iterations;it++){
    const h=predictFive(xi.slice(0,5),xi[5],frame.R,c,o.offset,o.gain), hp=predictFive(xi.slice(0,5),xi[5],frame.R,cpt,o.offset,o.gain);
    H=[[],[],[]];
    for(let j=0;j<N;j++){ const e=j<5?1e-3:.05, x2=xi.slice(); x2[j]+=e; const p=predictFive(x2.slice(0,5),x2[5],frame.R,cpt,o.offset,o.gain); for(let i=0;i<3;i++) H[i][j]=(p[i]-hp[i])/e; }
    const S=[0,1,2].map(i=>[0,1,2].map(k=>{ let v=i===k?Rm:0; for(let a=0;a<N;a++){ const ha=H[i][a]; if(!ha) continue; for(let b=0;b<N;b++) v+=ha*Pp[a][b]*H[k][b]; } return v; }));
    const PHt=Pp.map(row=>[0,1,2].map(i=>row.reduce((s,v,b)=>s+v*H[i][b],0)));
    const innov=[0,1,2].map(i=>frame.reading[i]-h[i]-H[i].reduce((s,v,j)=>s+v*(xp[j]-xi[j]),0));
    const {inv:Si, det}=inv3(S);
    if(it===0){ const nis=innov.reduce((a,v,i)=>a+v*innov.reduce((b,w,k)=>b+Si[i][k]*w,0),0); ll=-.5*(nis+Math.log(Math.max(det,1e-300))+3*Math.log(2*Math.PI)); }
    K=PHt.map(row=>[0,1,2].map(i=>row.reduce((s,v,k)=>s+v*Si[k][i],0)));
    xi=xp.map((v,a)=>v+K[a].reduce((s,k,i)=>s+k*innov[i],0));
    for(let j=0;j<5;j++) xi[j]=clamp(xi[j],-.05,1.05);
  }
  const KH=K.map(row=>[0,1,2,3,4,5].map(b=>row.reduce((s,k,i)=>s+k*H[i][b],0)));
  let Pn=[0,1,2,3,4,5].map(a=>[0,1,2,3,4,5].map(b=>{ let v=0; for(let k=0;k<N;k++) v+=((a===k?1:0)-KH[a][k])*Pp[k][b]; return v; }));
  Pn=Pn.map((r,a)=>r.map((v,b)=>(v+Pn[b][a])/2));
  return {x:xi, P:Pn, ll};
}

/** the mode set for a tracker kind. `prior` = {mu, C} from flexionPrior. Step sizes are per sample. */
export function modesFor(kind, prior, {hz=25}={}){
  const s=Math.sqrt(50/hz);                       // per-sample motion scaled from a 50 Hz design
  const iso=q=>eye(5,q*q), Csc=q=>{ const tr=prior.C.reduce((t,r,i)=>t+r[i],0); return prior.C.map(r=>r.map(v=>v*q*q*5/tr)); };
  if(kind==='rw5') return [mode('free', iso(.04*s))];
  if(kind==='syn5') return [mode('synergy', add(Csc(.04*s), iso(.008*s)), {mu:prior.mu, a:1-.002*s})];
  const out=[mode('still', iso(.003*s))];
  FINGERS.forEach((n,k)=>{ const e=[0,0,0,0,0]; e[k]=1; out.push(mode(n, add(outer(e,(.07*s)**2), iso(.004*s)))); });
  out.push(mode('synergy', add(Csc(.05*s), iso(.006*s))));
  out.push(mode('free', iso(.05*s)));
  return out;
}

/** track five fingers. kind: rw5 | syn5 | imm5 | imm5a | imm5c. Returns per frame {f, sd, heading, modes?, anchored?}. */
export function trackFive(frames, c, prior, kind='imm5', {offset=[0,0,0], gain=[1,1,1], hz=25, model=5, noise=.5, iterations=2, heading=null, openFrames=12, stay=.9,
  anchorNis=7.8, anchorFrames=8, anchorAway=.1}={}){
  const cpt={...c, field:'point'}, o={offset, gain, model, noise, iterations};
  const d0=heading ?? headingFromOpen(frames.slice(0,openFrames), c, offset, gain);
  const modes=modesFor(kind.startsWith('imm5')?'imm5':kind, prior, {hz}), M=modes.length;
  const P0=eye(N,.01**2); P0[5][5]=4;
  let X=modes.map(()=>[...OPEN5, d0]), P=modes.map(()=>P0.map(r=>r.slice())), mu=modes.map(()=>1/M);
  const Pi=modes.map((_,i)=>modes.map((__,j)=>M===1?1:(i===j?stay:(1-stay)/(M-1))));
  const out=[]; let openRun=0;
  for(const f of frames){
    if(f.rail){ const xc=combine(X,P,mu).x; out.push({f:xc.slice(0,5), sd:null, heading:xc[5], skipped:true}); continue; }
    // IMM mixing
    const cj=modes.map((_,j)=>mu.reduce((s,m,i)=>s+Pi[i][j]*m,0));
    const X0=[], P0m=[];
    for(let j=0;j<M;j++){
      const w=mu.map((m,i)=>Pi[i][j]*m/cj[j]);
      const x0=new Array(N).fill(0); w.forEach((wi,i)=>X[i].forEach((v,a)=>x0[a]+=wi*v));
      let p0=zeros(N,N); w.forEach((wi,i)=>{ const d=X[i].map((v,a)=>v-x0[a]); for(let a=0;a<N;a++) for(let b=0;b<N;b++) p0[a][b]+=wi*(P[i][a][b]+d[a]*d[b]); });
      X0.push(x0); P0m.push(p0);
    }
    const res=modes.map((m,j)=>step(X0[j],P0m[j],m,f,c,cpt,o));
    const lw=res.map((r,j)=>r.ll+Math.log(Math.max(cj[j],1e-300))), mx=Math.max(...lw), ew=lw.map(v=>Math.exp(v-mx)), z=ew.reduce((a,b)=>a+b,0);
    mu=ew.map(v=>Math.max(v/z,1e-6)); const zz=mu.reduce((a,b)=>a+b,0); mu=mu.map(v=>v/zz);
    X=res.map(r=>r.x); P=res.map(r=>r.P);
    let anchored=false;
    const snap=()=>{ X=X.map(x=>[...OPEN5, x[5]]); P=P.map(p=>{ const q=eye(N,.02**2); q[5][5]=p[5][5]; return q; }); anchored=true; };
    if(kind==='imm5c' && f.cue) snap();
    if(kind==='imm5a'){
      // open-hand anchor: the reading fits the open hand (at the current heading) for anchorFrames in a row while the
      // estimate is away from it. A different pose that gives the same reading triggers it falsely; counted by the study.
      const xc=combine(X,P,mu).x, h=predictFive(OPEN5,xc[5],f.R,c,offset,gain), Rm=noise**2+model**2;
      const nis=h.reduce((s,v,i)=>s+(f.reading[i]-v)**2,0)/Rm;
      openRun=nis<anchorNis?openRun+1:0;
      if(openRun>=anchorFrames && Math.max(...xc.slice(0,5).map(v=>Math.abs(v-.05)))>anchorAway) snap();
    }
    const {x:xc, P:Pc}=combine(X,P,mu);
    out.push({f:xc.slice(0,5), sd:[0,1,2,3,4].map(i=>Math.sqrt(Math.max(0,Pc[i][i]))), heading:xc[5], modes:M>1?Object.fromEntries(modes.map((m,j)=>[m.name,+mu[j].toFixed(3)])):null, anchored});
  }
  return out;
}
function combine(X,P,mu){
  const x=new Array(N).fill(0); mu.forEach((m,i)=>X[i].forEach((v,a)=>x[a]+=m*v));
  const Pc=zeros(N,N); mu.forEach((m,i)=>{ const d=X[i].map((v,a)=>v-x[a]); for(let a=0;a<N;a++) for(let b=0;b<N;b++) Pc[a][b]+=m*(P[i][a][b]+d[a]*d[b]); });
  return {x, P:Pc};
}
