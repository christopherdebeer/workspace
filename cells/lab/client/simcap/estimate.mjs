// SIMCAP continuous estimation: which joint angles a sensor layout can determine (Jacobian, Cramér–Rao bound), and a
// bounded Levenberg–Marquardt solve for them from one reading. Units: degrees, µT.
import {JOINTS, index, synergy, fieldAt} from './pose.mjs';
import {rigDefaults} from './physics.mjs';

const I = index;
const F10 = ['thumb.cmc','thumb.opp', ...['index','middle','ring','little'].flatMap(f=>[f+'.mcp',f+'.pip'])];
const F14 = [...F10, ...['index','middle','ring','little'].map(f=>f+'.abd')];
/** what is solved for. S5: one flexion number per finger (the synergy). F10: thumb CMC and opposition, MCP and PIP of
 *  each finger. F14: F10 and abduction. Joints not solved for follow a fixed rule: DIP = 0.62 PIP and thumb IP from CMC
 *  (both carry no magnet in this rig, so no reading can tell them), abduction 0 where unsolved. */
export const SETS = {
  S5: {names:['thumb.q','index.q','middle.q','ring.q','little.q'], min:[0,0,0,0,0], max:[1,1,1,1,1], unit:'q'},
  F10: {names:F10, min:F10.map(n=>JOINTS[I[n]].min), max:F10.map(n=>JOINTS[I[n]].max), unit:'deg'},
  F14: {names:F14, min:F14.map(n=>JOINTS[I[n]].min), max:F14.map(n=>JOINTS[I[n]].max), unit:'deg'},
};

/** the full pose for a parameter vector of a set */
export function expand(set, theta){
  if(set==='S5') return synergy(theta);
  const p = synergy([0,0,0,0,0]), names = SETS[set].names;
  names.forEach((n,k)=>p[I[n]]=theta[k]);
  for(const f of ['index','middle','ring','little']) p[I[f+'.dip']] = .62*p[I[f+'.pip']];
  p[I['thumb.ip']] = Math.max(0, 5+58*(p[I['thumb.cmc']]-12)/45);
  if(set==='F10') for(const f of ['index','middle','ring','little']) p[I[f+'.abd']] = 0;
  return p;
}
/** a set's parameters read off a full pose (the inverse of expand where it is defined) */
export function project(set, pose){
  if(set==='S5') return [(pose[0]-12)/45, ...[1,2,3,4].map(f=>(pose[3+4*(f-1)]-4)/66)];
  return SETS[set].names.map(n=>pose[I[n]]);
}

/** the readings a parameter vector predicts: all sites' three axes, plus a uniform background b if solved for */
export function predict(set, theta, sites, c=rigDefaults, ambient=[0,0,0], background=false){
  const n = SETS[set].names.length, b = background ? theta.slice(n, n+3) : [0,0,0];
  const {magnets} = fieldAt(expand(set, theta.slice(0,n)), sites, c, [0,0,0]);
  return magnets.flatMap(v=>v.map((x,k)=>x+ambient[k]+b[k]));
}

/** ∂readings/∂parameters (central differences; µT per degree, or per unit q) */
export function jacobian(set, theta, sites, c=rigDefaults, background=false){
  const n = theta.length, cols = [];
  for(let k=0;k<n;k++){
    const h = k>=SETS[set].names.length ? 1 : SETS[set].unit==='q' ? 1e-3 : .05;
    const a=theta.slice(), b=theta.slice(); a[k]+=h; b[k]-=h;
    const ya=predict(set,a,sites,c,[0,0,0],background), yb=predict(set,b,sites,c,[0,0,0],background);
    cols.push(ya.map((v,i)=>(v-yb[i])/(2*h)));
  }
  return cols[0].map((_,i)=>cols.map(col=>col[i]));   // rows: readings, columns: parameters
}

/** eigen-decomposition of a small symmetric matrix (cyclic Jacobi): values and vectors (columns of V) */
export function eigSym(A){
  const n=A.length, a=A.map(r=>r.slice()), V=a.map((_,i)=>a.map((_,j)=>+(i===j)));
  for(let sweep=0;sweep<100;sweep++){
    let off=0; for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) off+=a[i][j]**2;
    if(off<1e-22*Math.max(1e-300,a.reduce((s,r,i)=>s+r[i]**2,0))) break;
    for(let p=0;p<n;p++) for(let q=p+1;q<n;q++){
      if(Math.abs(a[p][q])<1e-300) continue;
      const th=(a[q][q]-a[p][p])/(2*a[p][q]), t=Math.sign(th||1)/(Math.abs(th)+Math.sqrt(th*th+1)), cs=1/Math.sqrt(t*t+1), sn=t*cs;
      for(let k=0;k<n;k++){ const x=a[k][p], y=a[k][q]; a[k][p]=cs*x-sn*y; a[k][q]=sn*x+cs*y; }
      for(let k=0;k<n;k++){ const x=a[p][k], y=a[q][k]; a[p][k]=cs*x-sn*y; a[q][k]=sn*x+cs*y; }
      for(let k=0;k<n;k++){ const x=V[k][p], y=V[k][q]; V[k][p]=cs*x-sn*y; V[k][q]=sn*x+cs*y; }
    }
  }
  return {values:a.map((r,i)=>r[i]), V};
}
const gram = J => J[0].map((_,i)=>J[0].map((_,j)=>J.reduce((s,r)=>s+r[i]*r[j],0)));

/** what one reading can tell at a pose: rank, condition, and the Cramér–Rao bound (the smallest standard deviation any
 *  unbiased estimator can reach) of each parameter for per-axis noise sigma (µT). A parameter in a null direction gets
 *  Infinity. `relTol` sets what counts as zero: singular values below it times the largest. */
export function observability(set, theta, sites, c=rigDefaults, sigma=.5, background=false, relTol=1e-6){
  const J = jacobian(set, theta, sites, c, background), m=J.length, n=J[0].length;
  const {values, V} = eigSym(gram(J)), top=Math.max(...values);
  const keep = values.map(v=>v>top*relTol*relTol);
  const rank = keep.filter(Boolean).length;
  const crlb = [...Array(n)].map((_,k)=>{
    let s=0; for(let j=0;j<n;j++){ if(!keep[j]){ if(Math.abs(V[k][j])>1e-6) return Infinity; continue; } s+=V[k][j]**2/values[j]; }
    return sigma*Math.sqrt(s);
  });
  const sv = values.map(v=>Math.sqrt(Math.max(0,v))).sort((a,b)=>b-a);
  return {readings:m, parameters:n, rank, condition: sv[n-1]>0 ? sv[0]/sv[n-1] : Infinity, singular:sv, crlb};
}

/** solve one reading: bounded Levenberg–Marquardt from several starts; returns the lowest-residual solution */
/** prior: {mean, sigma} per parameter (a Gaussian belief, e.g. the last frame's answer with how far a joint can move
 *  in one frame): adds (mean − θ)·noise/sigma to the residual, so the solve is the most probable pose, not merely the
 *  best fit. Without it a reading the field cannot tell apart may land on any of its equally good poses. */
export function solve(set, y, sites, {c=rigDefaults, ambient=[0,0,0], background=false, starts=null, iterations=60, prior=null}={}){
  const S=SETS[set], n=S.names.length+(background?3:0);
  // (the Jacobian from point dipoles: a fraction of the cost, and the residual, which decides the answer, stays exact)
  const cj={...c, field:'point'};
  const lo=[...S.min, ...(background?[-1e4,-1e4,-1e4]:[])], hi=[...S.max, ...(background?[1e4,1e4,1e4]:[])];
  const clamp = t => t.map((v,k)=>Math.max(lo[k],Math.min(hi[k],v)));
  const w = prior ? prior.sigma.map(v=>(c.noise||.5)/v) : null;
  const resid = t => { const p=predict(set,t,sites,c,ambient,background), r=y.map((v,i)=>v-p[i]);
    if(prior) prior.mean.forEach((m,k)=>r.push(w[k]*(m-t[k]))); return r; };
  const jac = t => { const J=jacobian(set,t,sites,cj,background); if(prior) prior.mean.forEach((_,k)=>J.push(t.map((_,j)=>j===k?w[k]:0))); return J; };
  const cost = r => r.reduce((s,v)=>s+v*v,0);
  if(!starts){
    starts=[.15,.5,.85].map(q=>{ const t=project(set, synergy([q,q,q,q,q])); return background?[...t,0,0,0]:t; });
    // (coarse to fine: one flexion number per finger first, its answer the start for the joints; the many-joint
    //  residual has local minima the coarse one mostly does not)
    if(set!=='S5' && !prior){ const coarse=solve('S5', y, sites, {c, ambient, background, iterations}); const t=project(set, coarse.pose);
      starts.unshift(background?[...t,...coarse.background]:t); }
  }
  let best=null;
  for(const s0 of starts){
    let t=clamp(s0.slice()), r=resid(t), e=cost(r), lambda=1e-2, it=0;
    for(;it<iterations;it++){
      const J=jac(t), JtJ=gram(J), g=J[0].map((_,k)=>J.reduce((s,row,i)=>s+row[k]*r[i],0));
      let improved=false;
      for(let tries=0;tries<8;tries++){
        const A=JtJ.map((row,i)=>row.map((v,j)=>v+(i===j?lambda*(v+1e-9):0)));
        const step=solveLinear(A,g), t2=clamp(t.map((v,k)=>v+step[k])), r2=resid(t2), e2=cost(r2);
        if(e2<e){ const moved=Math.max(...t2.map((v,k)=>Math.abs(v-t[k]))); t=t2; r=r2; e=e2; lambda=Math.max(1e-7,lambda/3); improved=true;
          if(moved<1e-6) it=iterations; break; }
        lambda*=4;
      }
      if(!improved) break;
    }
    if(!best || e<best.cost) best={theta:t, cost:e, iterations:it};
  }
  const fit=resid(best.theta).slice(0,y.length).reduce((a,v)=>a+v*v,0);
  return {...best, rms: Math.sqrt(fit/y.length), pose: expand(set, best.theta.slice(0,S.names.length)), background: background?best.theta.slice(-3):null};
}

export function solveLinear(A,b){
  const n=b.length, M=A.map((r,i)=>[...r,b[i]]);
  for(let i=0;i<n;i++){
    let p=i; for(let k=i+1;k<n;k++) if(Math.abs(M[k][i])>Math.abs(M[p][i])) p=k;
    [M[i],M[p]]=[M[p],M[i]];
    const d=M[i][i]||1e-300;
    for(let k=i+1;k<n;k++){ const f=M[k][i]/d; for(let j=i;j<=n;j++) M[k][j]-=f*M[i][j]; }
  }
  const x=new Array(n).fill(0);
  for(let i=n-1;i>=0;i--){ let s=M[i][n]; for(let j=i+1;j<n;j++) s-=M[i][j]*x[j]; x[i]=s/(M[i][i]||1e-300); }
  return x;
}

// ── calibration: ring mounts, sensor offsets and gains, from a few roughly held poses ──────────────────────────────
// Unknowns: per ring Δclock, Δtilt (deg), Δslide, Δradius (mm) about the nominal mount; per sensor axis an offset (µT)
// and a gain; and each frame's pose (F14). Each frame's pose has a prior: the pose asked for, ±poseSigma, since a
// wearer holds it only roughly. Weak priors keep the mounts, offsets and gains near nominal unless the readings say
// otherwise. All solved together by Levenberg–Marquardt (a small bundle adjustment).
const MOUNT_SIGMA=[20,15,4,1.5], OFFSET_SIGMA=30, GAIN_SIGMA=.04;
export function mountsFrom(base, d){ return base.mounts.map((m,i)=>({...m, clock:m.clock+d[4*i], tilt:m.tilt+d[4*i+1], slide:m.slide+d[4*i+2], radius:m.radius+d[4*i+3]})); }
/** frames: [{y (raw readings, sites×3), ambient (µT, hand frame), asked (full pose), group (frames holding one pose), use (0 for a railed axis)}]; base: rig with nominal mounts */
export function calibrate(frames, sites, base, {poseSigma=8, iterations=25, mountScale=1, x0=null}={}){
  const S=sites.length*3, G=20+2*S, P=SETS.F14.names.length, K=frames.length, grp=frames.map((f,k)=>f.group??k), Q=Math.max(...grp)+1, n=G+Q*P, noise=base.noise||.5;
  const lo=SETS.F14.min, hi=SETS.F14.max;
  let x=new Array(n).fill(0); for(let j=0;j<S;j++) x[20+S+j]=1;                  // gains start at 1
  frames.forEach((f,k)=>project('F14',f.asked).forEach((v,j)=>x[G+grp[k]*P+j]=v));
  const priorMean=x.slice(); if(x0) x=x0.slice();
  const wPrior=[...[0,1,2,3,4].flatMap(()=>MOUNT_SIGMA.map(s=>mountScale*noise/s)), ...new Array(S).fill(noise/OFFSET_SIGMA), ...new Array(S).fill(noise/GAIN_SIGMA), ...new Array(Q*P).fill(noise/poseSigma)];
  const model=(x,k,c)=>{ const th=x.slice(G+grp[k]*P,G+(grp[k]+1)*P), p=predict('F14',th,sites,c,frames[k].ambient);
    return p.map((v,i)=>v*x[20+S+i]+x[20+i]); };
  const resid=x=>{ const c={...base, mounts:mountsFrom(base,x)}, r=[];
    frames.forEach((f,k)=>{ const p=model(x,k,c), u=f.use; f.y.forEach((v,i)=>r.push(u&&!u[i]?0:v-p[i])); });
    x.forEach((v,j)=>r.push(wPrior[j]*(priorMean[j]-v))); return r; };
  const cost=r=>r.reduce((s,v)=>s+v*v,0);
  let r=resid(x), e=cost(r), lambda=1e-2;
  for(let it=0;it<iterations;it++){
    // Jacobian (dense; rows: readings then priors). Point dipoles for speed.
    const cpt={...base, field:'point'}, rows=K*S+n, J=Array.from({length:rows},()=>new Float64Array(n));
    const cBase={...cpt, mounts:mountsFrom(base,x)}, base0=frames.map((_,k)=>model(x,k,cBase));
    for(let j=0;j<20;j++){ const h=j%4<2?.05:.02, x2=x.slice(); x2[j]+=h; const c2={...cpt, mounts:mountsFrom(base,x2)};
      frames.forEach((_,k)=>{ const p=model(x2,k,c2); p.forEach((v,i)=>J[k*S+i][j]=(v-base0[k][i])/h); }); }
    frames.forEach((f,k)=>{
      for(let i=0;i<S;i++){ J[k*S+i][20+i]=1; J[k*S+i][20+S+i]=(base0[k][i]-x[20+i])/x[20+S+i]; }
      const th=x.slice(G+grp[k]*P,G+(grp[k]+1)*P), Jt=jacobian('F14',th,sites,cBase,false);
      for(let i=0;i<S;i++) for(let j=0;j<P;j++) J[k*S+i][G+grp[k]*P+j]=Jt[i][j]*x[20+S+i];
    });
    frames.forEach((f,k)=>{ if(f.use) f.use.forEach((u,i)=>{ if(!u) J[k*S+i].fill(0); }); });   // railed axes carry no information
    for(let j=0;j<n;j++) J[K*S+j][j]=wPrior[j];
    const JtJ=Array.from({length:n},()=>new Float64Array(n)), g=new Float64Array(n);
    for(let a=0;a<rows;a++){ const row=J[a], ra=r[a]; for(let i=0;i<n;i++){ const v=row[i]; if(!v) continue; g[i]+=v*ra; for(let j=0;j<n;j++) if(row[j]) JtJ[i][j]+=v*row[j]; } }
    let improved=false;
    for(let tries=0;tries<8;tries++){
      const A=Array.from(JtJ,(row,i)=>Array.from(row,(v,j)=>v+(i===j?lambda*(v+1e-9):0)));
      const step=solveLinear(A,Array.from(g)), x2=x.map((v,j)=>v+step[j]);
      for(let k=0;k<Q;k++) for(let j=0;j<P;j++){ const o=G+k*P+j; x2[o]=Math.max(lo[j],Math.min(hi[j],x2[o])); }
      const r2=resid(x2), e2=cost(r2);
      if(e2<e){ x=x2; r=r2; e=e2; lambda=Math.max(1e-7,lambda/3); improved=true; break; }
      lambda*=4;
    }
    if(!improved) break;
  }
  const used=frames.reduce((n,f)=>n+(f.use?f.use.reduce((a,b)=>a+b,0):S),0), fit=Math.sqrt(r.slice(0,K*S).reduce((s,v)=>s+v*v,0)/used);
  return {mounts:mountsFrom(base,x), offset:x.slice(20,20+S), gain:x.slice(20+S,20+2*S), poses:Array.from({length:Q},(_,k)=>x.slice(G+k*P,G+(k+1)*P)), rms:fit, x};
}

/** calibration with continuation and a residual gate. Solving straight away with the full ±8° pose prior lands in a
 *  wrong minimum on some sessions (one in three in the first study, fit 3 µT against 0.13 µT from the true start).
 *  Holding the poses near the asked ones first (±3°) and then releasing them halves every session's residual and
 *  rescues most failures; a fit still above `gate` µT is retried from perturbed mount starts and the lowest residual
 *  wins. The gate's default is about twice the noise of an 8-reading average. */
export function calibrateRobust(frames, sites, base, {gate=.35, starts=6, seed=1, poseSigma=8, ...opts}={}){
  const tried=[], run=(x0, how)=>{ const a=calibrate(frames, sites, base, {...opts, poseSigma:3, iterations:12, x0});
    const r=calibrate(frames, sites, base, {...opts, poseSigma, x0:a.x}); tried.push({how, rms:+r.rms.toFixed(3)}); return r; };
  let best=run(null, 'staged'); if(best.rms<=gate) return {...best, tried};
  if(frames.some(f=>f.group!=null) && new Set(frames.map(f=>f.group)).size<frames.length){
    // a pose held through several wrist turns: solve on one frame per pose first (smaller, rougher problem) and start from that
    const seen=new Set(), one=frames.filter(f=>!seen.has(f.group) && seen.add(f.group));
    const a=calibrate(one, sites, base, {...opts, poseSigma:3, iterations:12}), b=calibrate(one, sites, base, {...opts, poseSigma, x0:a.x});
    const r=calibrate(frames, sites, base, {...opts, poseSigma, x0:b.x}); tried.push({how:'from one turn', rms:+r.rms.toFixed(3)});
    if(r.rms<best.rms) best=r; if(best.rms<=gate) return {...best, tried};
  }
  let s=seed>>>0||1; const rnd=()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296*2-1; };
  for(let t=0;t<starts && best.rms>gate;t++){
    const x0=best.x.slice(); for(let j=0;j<20;j++) x0[j]+=MOUNT_SIGMA[j%4]*rnd()*.6;
    const r=run(x0, 'restart '+(t+1)); if(r.rms<best.rms) best=r;
  }
  return {...best, tried};
}

/** the calibration routine a wearer is asked to hold: open, half, fist, each finger alone, spread, thumb across, and a
 *  few mixed poses (full joint vectors) */
export function calibrationPoses(){
  const q=(...v)=>synergy(v), out=[q(.05,.05,.05,.05,.05), q(.5,.5,.5,.5,.5), q(1,1,1,1,1)];
  for(let f=0;f<5;f++){ const v=[.05,.05,.05,.05,.05]; v[f]=.9; out.push(q(...v)); }
  const spread=q(.05,.05,.05,.05,.05); spread[I['index.abd']]=-12; spread[I['ring.abd']]=10; spread[I['little.abd']]=15; out.push(spread);
  const across=q(.9,.05,.05,.05,.05); across[I['thumb.opp']]=50; out.push(across);
  out.push(q(.1,.9,.9,.1,.1), q(.1,.1,.9,.9,.1), q(.9,.1,.1,.9,.9), q(.5,.1,.5,.1,.5));
  const hook=q(.05,.05,.05,.05,.05); for(const f of ['index','middle','ring','little']){ hook[I[f+'.mcp']]=0; hook[I[f+'.pip']]=95; hook[I[f+'.dip']]=60; } out.push(hook);
  const table=q(.05,.05,.05,.05,.05); for(const f of ['index','middle','ring','little']){ table[I[f+'.mcp']]=85; table[I[f+'.pip']]=5; } out.push(table);
  return out;
}
