// Generate paired synthetic SIMCAP trials. Binary rows are little-endian float32.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {rng,norm,sub} from '../client/simcap/model.js';
import {index,LAYOUTS,handPose} from '../client/simcap/pose.mjs';
import {cylinder,measure} from '../client/simcap/physics.mjs';
import {singleFrames,singleSession} from '../client/simcap/single.mjs';
import {distalMount} from './simcap-distal-mounts.mjs';
import {worn,wearSession} from '../client/simcap/wear.mjs';

const out=process.argv[2], hz=25, site=LAYOUTS.A[0];
mkdirSync(out,{recursive:true});
const dips=['index','middle','ring','little'].map(f=>index[f+'.dip']);
const layouts=['original','little','ring','both'];
const seeds={train:[103001,96],validation:[104001,24],test:[105001,48]};
const ease=t=>t*t*t*(10-15*t+6*t*t);
function distalMotion(seed,initial){
  const r=rng(seed);
  let start=1, a=initial,b=80*r(), duration=.45+r();
  return t=>{
    if(t<=start)return a;
    while(t>start+duration){start+=duration; a=b; b=80*r(); duration=.45+r()}
    return a+(b-a)*ease((t-start)/duration);
  };
}
function fields(pose,s,mounts,ambient){
  const geometry=m=>handPose(pose,{...s.rig,mounts:m});
  const base=geometry(mounts);
  // Keep the disc centre at least one disc radius inside each distal segment along its bone axis.
  const clipped=[false,false];
  const distal=mounts.map((m,j)=>{
    if(j<3)return m;
    const result=distalMount(m,base[j]);
    clipped[j-3]=result.atStop;
    return result.mount;
  });
  const ends=geometry(distal);
  const chosen=[...base,...ends.slice(3)];
  const gaps=chosen.map(f=>norm(sub(f.marker.centre,site)));
  assert.ok(Math.min(...gaps)>=.006,'pose outside finite magnet model');
  const mag=chosen.map(f=>cylinder(f.marker,site,s.rig.field));
  const vectors=[[3,4],[3,6],[5,4],[5,6]].map(([ring,little])=>
    ambient.map((v,j)=>(v+mag[0][j]+mag[1][j]+mag[2][j]+mag[ring][j]+mag[little][j])*s.sensors[0].gain[j]+s.sensors[0].offset[j]));
  return {vectors,clipped,tip:base.flatMap(f=>f.pts.at(-1).map(x=>1000*x))};
}
const meta={hz,layouts,seeds,splitBy:'virtual rig',formats:{rig:'[motion][frame][column] float32 little-endian',motions:['coupled','independent DIP'],columns:['time','gyro3','accel3','tips15_mm','ring_little_DIP2_deg','valid_all','stable_mag12_uT','slip_mag12_uT']}};
const sessionList=[];
for(const [split,[first,n]] of Object.entries(seeds)){
 for(let i=0;i<n;i++){
  const seed=first+i, coupling=['tight','natural','independent'][i%3];
  const s=singleSession(seed,{side:'dorsal',coupling});
  const fr=singleFrames(s,{seconds:16,hz});
  const chosen=3+i%2, random=rng(seed+801);
  const eventFrame=125+Math.floor(100*random()), events=wearSession(seed+90000);
  const quiet=events.map((e,j)=>j===chosen?{...e,slip:[0,0,0,0]}:e);
  const startMinutes=events[chosen].event-eventFrame/hz/60;
  // Other mounts keep their accumulated creep/slip but have no second event during this short replay.
  const otherMounts=worn(s.mounts,events,startMinutes);
  const motions=dips.map((j,k)=>distalMotion(seed*73+k*3203,fr[0].pose[j]));
  const samples=[], clipped=[0,0];let excluded=0, referenceChecked=false;
  for(let mode=0;mode<2;mode++){
    const noise=Array.from({length:8},()=>rng(seed+16261));
    for(let k=0;k<fr.length;k++){
      const f=fr[k],p=[...f.pose];
      if(mode)for(const [j,dip] of dips.entries())p[dip]=motions[j](f.t);
      const age=events[chosen].event+(k-eventFrame)/hz/60;
      const at=eventsForArm=>{
        const active=worn(s.mounts,eventsForArm,age)[chosen];
        return otherMounts.map((m,j)=>j===chosen?active:m);
      };
      const stable=fields(p,s,at(quiet),f.ambient);
      const slip=k<eventFrame?stable:fields(p,s,at(events),f.ambient);
      const signals=[...stable.vectors,...slip.vectors].map((b,j)=>measure([b],s.rig.noise,noise[j])[0]);
      if(k<eventFrame)assert.deepEqual(signals.slice(0,4),signals.slice(4));
      const good=signals.every(a=>!a.rail);
      if(!good)excluded++;
      if(k>=45)for(let j=0;j<2;j++)clipped[j]+=Number(stable.clipped[j]||slip.clipped[j]);
      if(!referenceChecked){
        const check=fields(f.pose,s,s.mounts,f.ambient);
        assert.ok(norm(sub(check.tip,f.tipMm))<1e-8);
        const exact=measure([check.vectors[0]],s.rig.noise,rng(s.seed*104729+13))[0];
        assert.deepEqual(exact.uT,f.reading);
        referenceChecked=true;
      }
      samples.push(f.t,...f.gyro,...f.accel,...stable.tip,p[dips[2]],p[dips[3]],+good,...signals.flatMap(a=>a.uT));
    }
  }
  assert.equal(samples.length,2*400*49);
  const buf=Buffer.alloc(samples.length*4);samples.forEach((v,j)=>buf.writeFloatLE(v,4*j));
  writeFileSync(out+'/'+seed+'.bin',buf);
  sessionList.push({seed,split,coupling,slipDigit:chosen,eventFrame,excluded,axialStop:clipped});
 }
}
writeFileSync(out+'/manifest.json',JSON.stringify({...meta,sessions:sessionList}));
