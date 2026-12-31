// Run with node devtools/simcap-artec-fit.test.mjs. Optional first argument
// points to the pre-fit hand-render.mjs next to the other client modules.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {handMesh,handCapsules} from '../client/simcap/hand-render.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {fieldAt,synergy,randomPose,rng} from '../client/simcap/pose.mjs';
import {rigDefaults,cylinder} from '../client/simcap/physics.mjs';
const baseline=process.argv[2]?await import(pathToFileURL(process.argv[2])):null;
const seed=1231,random=rng(seed);
const poses=[...GESTURES.map(([key,,pose])=>[key,pose]),['little-curl',synergy([0,0,0,0,1])],
  ...Array.from({length:24},(_,i)=>['random-'+i,randomPose(random)])];
const rig={...rigDefaults,anatomy:'v2',mounts:Array.from({length:5},()=>({clock:180,radius:9,sign:-1,tilt:0,slide:0}))};
const sites=[[-.004,.045,.0262]];
const buffer=new Float32Array(1400000),surface=new Float32Array(560000);
const rows=[];
for(const [key,pose] of poses){
  const plant={...fieldAt(pose,sites,rig),sites},before=JSON.stringify(plant);
  const row={key,triangles:[]};
  for(const [detail,hardware,solved,open] of [[2,false,false,false],[2,true,false,false],[2,true,false,true],[1,false,true,false],[2,false,true,false]]){
    const options={detail,hardware,solved,forearm:true,open};
    const mesh=handMesh(plant,{...options,buffer,surface});
    assert.equal(mesh.length%30,0);
    assert(mesh.length>0 && mesh.length<=buffer.length && mesh.every(Number.isFinite),key);
    const uv=surface.subarray(0,mesh.length*.4);
    assert(uv.every(Number.isFinite),key);
    row.triangles.push(mesh.length/30);
    if(hardware){
      const ends=plant.fingers.flatMap(f=>[-1,1].map(sign=>f.marker.centre.map((v,i)=>v+.0015*sign*f.marker.axis[i])));
      let maxError=0;
      for(const [x,y,z] of ends){
        let err=Infinity;
        for(let i=0;i<mesh.length;i+=10){
          if(mesh[i+9]!==4)continue;
          const dx=mesh[i]-x,dy=mesh[i+1]-y,dz=mesh[i+2]-z;
          err=Math.min(err,dx*dx+dy*dy+dz*dz);
        }
        maxError=Math.max(maxError,Math.sqrt(err));
      }
      assert(maxError<1e-7,key+' magnet end centres');
      row.maxEndErrorNm=Math.max(row.maxEndErrorNm||0,Math.round(maxError*1e9));
    }
    if(baseline && detail===2 && !hardware && !solved){
      const old=baseline.handMesh(plant,options);
      assert.equal(mesh.length,old.length);
      assert.deepEqual(handCapsules(plant,options),baseline.handCapsules(plant,options));
      const delta=[];
      for(let i=0;i<mesh.length;i+=10){
        if(mesh[i+9]===0||mesh[i+9]===5)
          delta.push(Math.hypot(...[0,1,2].map(j=>old[i+j]-mesh[i+j]))*1000);
      }
      delta.sort((a,b)=>a-b);
      row.displacementMm=[.5,.95,1].map(p=>+delta[Math.floor((delta.length-1)*p)].toFixed(4));
      assert(row.displacementMm[1]>0 && row.displacementMm[2]<4,key+' skin delta');
    }
  }
  assert.equal(JSON.stringify(plant),before,key);
  const after=sites.map(s=>plant.fingers.reduce((v,f)=>{
    const b=cylinder(f.marker,s,rig.field||'cylinder');
    return v.map((x,i)=>x+b[i]);
  },[0,0,0]));
  assert.deepEqual(after,plant.magnets,key);
  row.magnetsUT=after[0];
  rows.push(row);
}
console.log(JSON.stringify({seed,named:GESTURES.length,poses:poses.length,meshes:poses.length*5,baseline:!!baseline,rows}));
