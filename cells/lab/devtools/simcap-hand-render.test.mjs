import assert from 'node:assert/strict';
import {handMesh} from '../client/simcap/hand-render.mjs';
import {plant,rigDefaults} from '../client/simcap/physics.mjs';
import {handPose,synergy,LAYOUTS} from '../client/simcap/pose.mjs';
for(const q of [[0,0,0,0,0],[1,1,1,1,1],[.25,.8,.1,.9,.45]]){
  const p=plant(q,rigDefaults),before=JSON.stringify(p);
  const mesh=handMesh(p);assert(mesh.length>10000);assert(mesh.length%30===0);assert(mesh.every(Number.isFinite));assert.equal(JSON.stringify(p),before);
  for(const f of p.fingers)for(const sign of [-1,1]){
    const target=f.marker.centre.map((x,i)=>x+sign*.0015*f.marker.axis[i]);
    assert(mesh.some((_,i)=>i%10===0&&Math.hypot(mesh[i]-target[0],mesh[i+1]-target[1],mesh[i+2]-target[2])<1e-7),'disc end centre present');
  }
  const c={fingers:handPose(synergy(q),rigDefaults),sites:LAYOUTS.hex};
  assert(handMesh(c,{solved:true}).every(Number.isFinite));
}
console.log('anatomical renderer: finite geometry, marker alignment and immutable plant checks passed');
