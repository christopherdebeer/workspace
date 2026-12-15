// Generate paired virtual repeat-pose checks from the lab's native hand and board model.
// Usage: node devtools/simcap-fit-check.mjs [indexed] > fit-check.ndjson
import assert from 'node:assert/strict';
import {add, sub, dot, mul, norm, rng, EARTH} from '../client/simcap/model.js';
import {measure, cylinder} from '../client/simcap/physics.mjs';
import {handPose, synergy, JOINTS, LAYOUTS} from '../client/simcap/pose.mjs';
import {session} from '../client/simcap/trajectory.mjs';
import {distalMount} from './simcap-distal-mounts.mjs';

const site = LAYOUTS.A[0];
const poses = [
  [.05,.05,.05,.05,.05], [.05,.05,.05,.05,.05], [.05,.05,.05,.05,.05],
  [.9,.9,.9,.9,.9], [.65,.05,.85,.85,.85]
].map(synergy);
const mode=process.argv[2]??'free';
assert.ok(['indexed','free'].includes(mode));
const indexed=mode==='indexed';
const splits = indexed ? {fit:[263001,512], threshold:[264001,384], test:[265001,512]} :
  {fit:[260001,512], threshold:[261001,384], test:[262001,512]};
const arms = {
  quiet:[0,0,false], small:[.5,1,false], translation:[2,0,false],
  rotation:[0,5,false], combined:[2,5,false], ring:[0,0,true]
};
const repeatability = indexed ? [.5,1,2] : [0,2,5];
const unit = v => mul(v,1/norm(v));
const gaussian = r => Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
const normalVector = (r,n) => Array.from({length:n},()=>gaussian(r));
function rotate(v,k,degrees) {
  const a=degrees*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  const cross=[k[1]*v[2]-k[2]*v[1],k[2]*v[0]-k[0]*v[2],k[0]*v[1]-k[1]*v[0]];
  return add(add(mul(v,c),mul(cross,s)),mul(k,dot(k,v)*(1-c)));
}
function generate(seed,split,jitter) {
  const r=rng(seed+300000), s=session(seed,{layout:'A',side:'dorsal'});
  const axis=unit(normalVector(r,3)), direction=unit(normalVector(r,3));
  const ambient=mul(unit(normalVector(r,3)),norm(EARTH));
  // A changed hand attitude rotates ambient in the palm frame, leaving ring fields in that frame alone.
  const wristRng=rng(seed+730001);
  const revisitAmbient=indexed?rotate(ambient,unit(normalVector(wristRng,3)),2):ambient;
  const digit=Math.floor(r()*5);
  const ringShift=[15,2,5].map(x=>x*(2*r()-1));
  const desired=s.mounts.map((m,i)=>i===digit?{...m,clock:m.clock+ringShift[0],
    slide:m.slide+ringShift[1],tilt:m.tilt+ringShift[2]}:m);
  // Each visit has a common error and each hold an independent error.
  // Half of each joint's marginal variance comes from each component, before joint limits.
  const visitBias=[normalVector(r,JOINTS.length),normalVector(r,JOINTS.length)];
  const needed=split==='test'?Object.keys(arms):['quiet'];
  const delta=Object.fromEntries(needed.map(a=>[a,[]]));
  let rails=0, closestMm=Infinity;
  for(const [hold,p] of poses.entries()) {
    const geometry=visit=>{
      const fresh=normalVector(r,JOINTS.length);
      const joint=p.map((v,j)=>Math.min(JOINTS[j].max,Math.max(JOINTS[j].min,
        v+jitter*(visitBias[visit][j]+fresh[j])/Math.SQRT2)));
      return mounts=>{
        const c={...s.rig,anatomy:'v2',mounts};
        const fingers=handPose(joint,c);
        const distal=distalMount(mounts[4],fingers[4]);
        const copy=mounts.slice();
        copy[4]=distal.mount;
        return handPose(joint,{...c,mounts:copy});
      };
    };
    const before=geometry(0)(s.mounts), post=geometry(1);
    const stable=post(s.mounts), slipped=split==='test'?post(desired):null;
    function reading(fingers,targetSite,turn,noiseSeed,background) {
      const mag=fingers.reduce((field,f)=>{
        closestMm=Math.min(closestMm,1000*norm(sub(targetSite,f.marker.centre)));
        return add(field,cylinder(f.marker,targetSite));
      },background);
      const b=rotate(mag,axis,-turn).map((x,j)=>x*s.sensors[0].gain[j]+s.sensors[0].offset[j]);
      const noise=rng(noiseSeed), avg=[0,0,0];
      for(let i=0;i<8;i++) {
        const sample=measure([b],s.rig.noise,noise)[0];
        rails+=Number(sample.rail);
        sample.uT.forEach((v,j)=>avg[j]+=v/8);
      }
      return avg;
    }
    const noiseSeed=seed*97+hold*2;
    const ref=reading(before,site,0,noiseSeed,ambient);
    for(const name of needed) {
      const [distance,turn,slip]=arms[name];
      const obs=reading(slip?slipped:stable,add(site,mul(direction,distance/1000)),turn,noiseSeed+1,revisitAmbient);
      delta[name].push(...sub(obs,ref));
    }
  }
  assert.ok(closestMm>=6 && rails===0,'out-of-domain trial: handle explicitly before scoring');
  return {seed,split,jitter,delta,closestMm,rails};
}
console.log(JSON.stringify({mode,wristRevisitDegrees:indexed?2:0,splits,repeatability,arms,holds:['open','open','open','closed','index extended'],
  noiseUT:.5,samplesPerHold:8,noiseAcrossArms:'paired',hand:'thumb-v2, dorsal mixed, distal little +2 mm with axial stop'}));
for(const [split,[start,count]] of Object.entries(splits))
  for(let seed=start;seed<start+count;seed++)
    for(const jitter of repeatability) console.log(JSON.stringify(generate(seed,split,jitter)));
