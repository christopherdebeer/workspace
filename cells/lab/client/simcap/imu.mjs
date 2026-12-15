// SIMCAP inertial model: what a palm-worn 6-axis IMU (gyro + accelerometer) reports, and the attitude a small filter
// recovers from it. The magnetometer cannot help with heading here: the finger magnets swamp Earth's field. So
// heading comes from integrating the gyro alone and drifts; pitch and roll are held by gravity. Rotation convention
// as physics.earthInHand (yaw about world z, then pitch, then roll; hand-from-world). Angles in degrees, rates in °/s,
// acceleration in m/s². Noise and bias figures are typical of a consumer MEMS part, authored, not measured.
import {rng} from './model.js';
import {EARTH} from './model.js';
const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI, G=9.81;

/** a world vector expressed in the hand frame at attitude (yaw, pitch, roll): physics.earthInHand for any vector */
export function toHand([x,y,z], yaw, pitch, roll){
  const a=rad(yaw), b=rad(pitch), g=rad(roll);
  const x1=x*Math.cos(a)+y*Math.sin(a), y1=-x*Math.sin(a)+y*Math.cos(a);
  const x2=x1*Math.cos(b)-z*Math.sin(b), z2=x1*Math.sin(b)+z*Math.cos(b);
  return [x2, y1*Math.cos(g)+z2*Math.sin(g), -y1*Math.sin(g)+z2*Math.cos(g)];
}
/** hand-from-world rotation matrix (rows: hand axes) */
export function rotation(yaw, pitch, roll){
  const c=[[1,0,0],[0,1,0],[0,0,1]].map(e=>toHand(e,yaw,pitch,roll));
  return [0,1,2].map(i=>[c[0][i],c[1][i],c[2][i]]);
}
export const apply=(R,v)=>R.map(r=>r[0]*v[0]+r[1]*v[1]+r[2]*v[2]);
const mm=(A,B)=>A.map(r=>[0,1,2].map(j=>r[0]*B[0][j]+r[1]*B[1][j]+r[2]*B[2][j]));
const tr=A=>[0,1,2].map(i=>[A[0][i],A[1][i],A[2][i]]);
function orthonormalise(R){
  const n=v=>{ const l=Math.hypot(...v); return v.map(x=>x/l); }, d=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const x=n(R[0]), y0=R[1].map((v,i)=>v-d(R[1],x)*x[i]), y=n(y0);
  return [x, y, [x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]]];
}
/** exp(−[ω]× dt): the hand-from-world rotation's change over one sample at body rate ω (rad/s) */
function step(w,dt){
  const th=Math.hypot(...w)*dt; if(th<1e-12) return [[1,0,0],[0,1,0],[0,0,1]];
  const k=w.map(v=>v*dt/th), K=[[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]], s=Math.sin(th), c=1-Math.cos(th);
  const K2=mm(K,K); return [0,1,2].map(i=>[0,1,2].map(j=>(i===j?1:0)-s*K[i][j]+c*K2[i][j]));
}
/** rotation about the world vertical by d degrees (applied to world vectors before the hand rotation) */
export const yawWorld=d=>{ const a=rad(d); return [[Math.cos(a),Math.sin(a),0],[-Math.sin(a),Math.cos(a),0],[0,0,1]]; };

export const IMU_DEFAULTS={gyroNoise:.07, gyroBias:.3, gyroWalk:.004, accelNoise:.03, linear:.4, linearTau:.3};

/** gyro and accelerometer for a sampled attitude track [[yaw,pitch,roll],…] at `hz`. Body rate from consecutive
 *  rotations; gyro = rate + bias (a residual after at-rest bias capture, then a random walk) + white noise; accel =
 *  specific force: gravity seen in the hand frame plus low-passed linear acceleration of the hand, plus noise. */
export function imuTrack(attitudes, hz, seed, o={}){
  const p={...IMU_DEFAULTS, ...o}, r=rng(seed), dt=1/hz;
  const gauss=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  let bias=[0,1,2].map(()=>p.gyroBias*gauss()), lin=[0,0,0];
  const Rs=attitudes.map(a=>rotation(...a)), out=[];
  for(let k=0;k<Rs.length;k++){
    const R0=Rs[k===0?0:k-1], R1=Rs[k===0?1:k];
    const D=mm(R1,tr(R0));                          // = exp(−[ω]× dt): the rate between the previous sample and this one
    const th=Math.acos(Math.max(-1,Math.min(1,(D[0][0]+D[1][1]+D[2][2]-1)/2))), f=th<1e-9?1/(2*dt):th/(2*Math.sin(th)*dt);
    const w=[(D[1][2]-D[2][1])*f, (D[2][0]-D[0][2])*f, (D[0][1]-D[1][0])*f].map(deg);
    bias=bias.map(b=>b+p.gyroWalk*Math.sqrt(dt)*gauss());
    const a=Math.exp(-dt/p.linearTau); lin=lin.map(v=>a*v+Math.sqrt(1-a*a)*p.linear*gauss());
    const grav=apply(Rs[k],[0,0,G]);
    out.push({gyro:w.map((v,i)=>v+bias[i]+p.gyroNoise*gauss()), accel:grav.map((v,i)=>v+lin[i]+p.accelNoise*gauss()), rate:w, bias:bias.slice()});
  }
  return out;
}

/** attitude filter (Mahony-style complementary filter): integrate the gyro, pull the estimated gravity direction
 *  toward the accelerometer's with gain kp (1/s). Heading is only integrated, so it drifts with the vertical part of
 *  the gyro bias. `start` is the attitude the filter is initialised with (heading usually wrong). Returns
 *  hand-from-world rotation estimates, one per sample. */
export function attitudeFilter(imu, hz, start, {kp=1.5}={}){
  const dt=1/hz; let R=rotation(...start); const out=[];
  for(let k=0;k<imu.length;k++){ const s=imu[k];
    if(k>0) R=orthonormalise(mm(step(s.gyro.map(rad),dt),R));          // integrate the gyro
    const g=apply(R,[0,0,1]), n=Math.hypot(...s.accel), a=s.accel.map(v=>v/n);
    const e=[a[1]*g[2]-a[2]*g[1], a[2]*g[0]-a[0]*g[2], a[0]*g[1]-a[1]*g[0]];   // a × g; v̇ = v × ω, so ω ∝ a × g turns g toward a
    if(k>0) R=orthonormalise(mm(step(e.map(v=>kp*v),dt),R));
    out.push(R);
  }
  return out;
}

/** Earth's field in the hand frame predicted from an estimated attitude R and a heading correction d (degrees) */
export const earthFrom=(R, d=0, earth=EARTH)=>apply(R, apply(yawWorld(d), earth));
/** attitude error of an estimate against truth: tilt (gravity direction, degrees) and heading (about vertical) */
export function attitudeError(Rest, att){
  const R=rotation(...att), g=apply(R,[0,0,1]), ge=apply(Rest,[0,0,1]);
  const tilt=deg(Math.acos(Math.max(-1,Math.min(1,g[0]*ge[0]+g[1]*ge[1]+g[2]*ge[2]))));
  const M=mm(tr(R),Rest), heading=deg(Math.atan2(M[0][1]-M[1][0], M[0][0]+M[1][1]));
  return {tilt, heading};
}
