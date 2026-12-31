// Display-only checks. Supply a saved earlier hand-render.mjs as an optional
// argument for the same measurements on the earlier geometry.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {handPose,synergy} from '../client/simcap/pose.mjs';
import * as live from '../client/simcap/hand-render.mjs';
const before=process.argv[2]?await import(pathToFileURL(process.argv[2])):null;
const named=key=>GESTURES.find(g=>g[0]===key)[2];
const open=named('spread'),across=named('four');
const grip=synergy([.53,.58,.64,.68,.76]);
const poses={open,opposition:[...across.slice(0,3),...open.slice(3)],
  curl:grip,little:synergy([0,0,0,0,1]),fist:named('fist')};
function sample(lib,pose){
  const plant={fingers:handPose(pose),sites:[]},ranges={};
  const mesh=lib.handMesh(plant,{detail:2,forearm:true,hardware:false,ranges});
  return {mesh,ranges};
}
// Intersect a ray from the palmar side with the palm and the thumb root
// only. Exclude nails, distal thumb and curled fingertips above the palm.
function height({mesh:m,ranges},x,y){
  let peak=-Infinity;
  for(let i=0;i<ranges[0][1];i+=30){
    if(m[i+9]!==5 && (m[i+9]!==0||m[i+1]>.036))continue;
    const ax=m[i]*1000,ay=m[i+1]*1000;
    const bx=m[i+10]*1000-ax,by=m[i+11]*1000-ay,cx=m[i+20]*1000-ax,cy=m[i+21]*1000-ay;
    const det=bx*cy-by*cx;
    if(Math.abs(det)<1e-8)continue;
    const b=((x-ax)*cy-(y-ay)*cx)/det,c=((y-ay)*bx-(x-ax)*by)/det;
    if(b>=0&&c>=0&&b+c<=1)peak=Math.max(peak,m[i+2]*(1-b-c)+m[i+12]*b+m[i+22]*c);
  }
  assert(Number.isFinite(peak));
  return +(peak*1000).toFixed(3);
}
const probes=[[-19,11],[23,13],[3,20]];
function study(lib){
  const mm={};
  for(const [key,p] of Object.entries(poses)){
    const frame=sample(lib,p);
    mm[key]=probes.map(([x,y])=>height(frame,x,y));
  }
  const sweep={};
  for(const [key,end] of [['opposition',poses.opposition],['curl',grip],['fist',poses.fist],['loose',named('loose-fist')]]){
    let last=sample(lib,open).mesh;
    const changes=[];
    for(let j=1;j<=32;j++){
      const {mesh,ranges}=sample(lib,open.map((v,i)=>v+(end[i]-v)*j/32));
      const [start,stop]=ranges[0];
      assert.equal(last.length,mesh.length);
      let max=0;
      for(let k=start;k<stop;k+=10){
        if(mesh[k+9]!==0||Math.max(mesh[k+1],last[k+1])>.036)continue;
        const d=Math.hypot(mesh[k]-last[k],mesh[k+1]-last[k+1],mesh[k+2]-last[k+2]);
        max=Math.max(max,d);
      }
      changes.push(+(max*1000).toFixed(4));last=mesh;
    }
    sweep[key]=changes;
  }
  return {mm,sweep};
}
const first=sample(live,open).mesh;
const current=study(live),previous=before?study(before):undefined;
console.log(JSON.stringify({probes,poses,current,previous}));
assert(current.mm.opposition[0]>current.mm.open[0]+2);
assert(current.mm.curl[1]>current.mm.open[1]+3);
assert(current.mm.curl[2]<current.mm.open[2]);
assert.deepEqual(sample(live,open).mesh,first);
for(const key of ['opposition','curl','loose'])assert(Math.max(...current.sweep[key])<2.5,key+' thumb-root step');
