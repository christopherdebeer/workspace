import assert from 'node:assert/strict';
import {singleFrames,singleSession} from '../client/simcap/single.mjs';
import {fieldAt,JOINTS,LAYOUTS,synergy,THUMB} from '../client/simcap/pose.mjs';
import {wearSession,worn} from '../client/simcap/wear.mjs';
const radians=a=>a*Math.PI/180;
const norm=v=>Math.hypot(...v);
const unit=v=>v.map(x=>x/norm(v));
const delta=(a,b)=>norm(a.map((v,i)=>v-b[i]));
function thumbTip(angles){
  const [s,a,p,mcp,ip]=angles.map(radians);
  const m=[-Math.sin(s)*Math.cos(a),Math.cos(s)*Math.cos(a),Math.sin(a)];
  const vertical=unit([-m[0]*m[2],-m[1]*m[2],1-m[2]**2]);
  let side=unit([-m[1],m[0],0]);
  if(side[0]<0)side=side.map(x=>-x);
  const n=vertical.map((v,i)=>v*Math.cos(p)+side[i]*Math.sin(p));
  return THUMB.cmc.map((v,j)=>1000*(v+[0,mcp,mcp+ip].reduce((acc,t,i)=>
    acc+THUMB.lengths[i]*(m[j]*Math.cos(t)+n[j]*Math.sin(t)),0)));
}
let maxMm=0,contact=0,frames=0;
for(let seed=91501;seed<=91510;seed++){
  const rig=singleSession(seed,{side:'dorsal',coupling:'independent'});
  for(const f of singleFrames(rig,{seconds:8,hz:25})){
    maxMm=Math.max(maxMm,delta(thumbTip(f.achievedAngles.slice(0,5)),f.tipMm.slice(0,3)));
    assert.deepEqual(f.achievedAngles.slice(5),f.pose.slice(3));
    assert.ok(f.tipMm.length===15&&f.tipMm.every(Number.isFinite));
    contact+=Number(f.thumbContact>0);frames++;
  }
}
assert.ok(maxMm<1e-8 && contact>0 && contact<frames);
const witness=[];
for(const minutes of [0,30,120]){
  const rig=singleSession(91511,{side:'dorsal'});
  const c={...rig.rig,mounts:worn(rig.mounts,wearSession(91512),minutes)};
  const fields=[];
  let tipGapMm=0;
  // Matched wrist and mounts. Independently flex just the little DIP through 0–80 degrees.
  for(let d=0;d<=80;d++){
    const pose=synergy([.05,.05,.05,.05,.05]);
    pose[JOINTS.findIndex(j=>j.name==='little.dip')]=d;
    const f=fieldAt(pose,LAYOUTS.A,c);
    fields.push({b:f.field[0],tip:f.fingers[4].pts.at(-1)});
    tipGapMm=1000*delta(fields[0].tip,fields.at(-1).tip);
  }
  const maxFieldDifferenceUT=Math.max(...fields.map(f=>delta(f.b,fields[0].b)));
  assert.ok(maxFieldDifferenceUT<1e-9 && tipGapMm>19);
  witness.push({minutes,tipGapMm,maxFieldDifferenceUT});
}
console.log(JSON.stringify({frames,contact,maxThumbReconstructionMm:maxMm,littleDipWitness:witness},null,1));
