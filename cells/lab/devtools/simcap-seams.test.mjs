// Verify actual triangle incidence on the continuous stage skin in Float32.
// Optional argument is an earlier renderer file beside its other imports.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {handMesh} from '../client/simcap/hand-render.mjs';
import {handPose} from '../client/simcap/pose.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';

const previous=process.argv[2]?await import(pathToFileURL(process.argv[2])):null;
const examples=['four','two-together','horns'];
function inspect(mesh){
  const points=new Map(),edges=new Map();
  const corners=new Uint32Array(3);
  let faces=0,collapsed=0;
  for(let i=0;i<mesh.length;i+=30){
    if(mesh[i+9]!==0&&mesh[i+9]!==5)continue; // exclude nails and hardware
    faces++;
    for(let j=0;j<3;j++){
      const k=i+10*j,xyz=mesh[k]+','+mesh[k+1]+','+mesh[k+2];
      if(!points.has(xyz))points.set(xyz,points.size);
      corners[j]=points.get(xyz);
    }
    for(let j=0;j<3;j++){
      const a=corners[j],b=corners[(j+1)%3];
      if(a===b)collapsed++;
      const key=Math.min(a,b)*1000000+Math.max(a,b);
      let edge=edges.get(key);
      if(!edge){edge={count:0,sign:0};edges.set(key,edge);}
      edge.count++;
      edge.sign+=a<b?1:-1;
    }
  }
  let open=0,overused=0,reversed=0;
  for(const {count,sign} of edges.values()){
    if(count===1)open++;
    if(count>2)overused++;
    if(count===2&&sign!==0)reversed++;
  }
  return {vertices:points.size,edges:edges.size,faces,open,overused,reversed,collapsed,
    euler:points.size-edges.size+faces};
}
const rows=[];
for(const [key,,pose] of GESTURES){
  const plant={fingers:handPose(pose),sites:[[-.004,.045,.0262]]};
  for(const detail of [2,1,0]){
    const options={forearm:true,hardware:false,solved:detail===1,detail};
    const stats=inspect(handMesh(plant,options));
    const row={key,detail,...stats};
    if(previous&&detail===2&&examples.includes(key))row.previous=inspect(previous.handMesh(plant,options));
    assert.equal(stats.open+stats.overused+stats.reversed+stats.collapsed,0,JSON.stringify(row));
    assert.equal(stats.euler,2,JSON.stringify(row));
    rows.push(row);
  }
}
console.log(JSON.stringify(rows));
