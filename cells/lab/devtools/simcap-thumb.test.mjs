// Focused surface checks for the first web and thenar eminence. Units in mm.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {handMesh} from '../client/simcap/hand-render.mjs';
import {GESTURES} from '../client/simcap/gestures.mjs';
import {handPose,randomPose,rng} from '../client/simcap/pose.mjs';
const previous=process.argv[2]?await import(pathToFileURL(process.argv[2])):null;
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Strict interior intersections only. Excludes coplanar and edge contact.
function through(a,b,{p,u,v,n}){
  const d=sub(b,a),det=-dot(d,n);
  if(Math.abs(det)<1e-9)return false;
  const w=sub(a,p[0]),t=dot(w,n)/det;
  if(t<=1e-6||t>=1-1e-6)return false;
  const h=cross(w,d),s=dot(h,v)/det,r=-dot(h,u)/det;
  return s>1e-6&&r>1e-6&&s+r<1-1e-6;
}
function hits(a,b){
  return a.p.some((p,i)=>through(p,a.p[(i+1)%3],b))||b.p.some((p,i)=>through(p,b.p[(i+1)%3],a));
}
function inspect(render,pose,detail=2){
  const ranges={},surface=new Float32Array(560000);
  const mesh=render({fingers:handPose(pose),sites:[]},{detail,forearm:true,hardware:false,ranges,surface});
  const triangles=[];
  for(let i=0;i<ranges[0][1];i+=30){
    const root=i>=ranges[0][0];
    if(root&&surface[i*.4+2]>-90)continue;
    const p=[i,i+10,i+20].map(j=>[1000*mesh[j],1000*mesh[j+1],1000*mesh[j+2]]);
    const lo=[0,1,2].map(j=>Math.min(...p.map(a=>a[j])));
    const hi=[0,1,2].map(j=>Math.max(...p.map(a=>a[j])));
    if(!root&&(hi[1]<-18||lo[0]>4))continue;
    const u=sub(p[1],p[0]),v=sub(p[2],p[0]),n=cross(u,v);
    triangles.push({root,p,lo,hi,u,v,n});
  }
  triangles.sort((a,b)=>a.lo[0]-b.lo[0]);
  let crossings=0;
  for(let i=0;i<triangles.length;i++){
    const a=triangles[i];
    for(let j=i+1;j<triangles.length;j++){
      const b=triangles[j];
      if(b.lo[0]>a.hi[0])break;
      if(!(a.root||b.root)||a.lo[1]>b.hi[1]||a.hi[1]<b.lo[1]||a.lo[2]>b.hi[2]||a.hi[2]<b.lo[2])continue;
      if(hits(a,b))crossings++;
    }
  }
  return crossings;
}
const named=k=>GESTURES.find(g=>g[0]===k)[2];
const seed=178,random=rng(seed),rows=[];
function check(key,pose,detail=2){
  const crossings=inspect(handMesh,pose,detail);
  const row={key,detail,crossings};
  if(previous&&detail===2&&!key.includes('/'))row.previous=inspect(previous.handMesh,pose,detail);
  rows.push(row);
}
for(const [key,,pose] of GESTURES)for(const detail of [2,1,0])check(key,pose,detail);
const tour=['spread','four','horns','two','fist','thumb-up','pinch','spread'];
for(let i=1;i<tour.length;i++){
  const a=tour[i-1],b=tour[i],start=named(a),end=named(b);
  for(let j=1;j<16;j++)check([a,b,j].join('/'),start.map((v,k)=>v+(end[k]-v)*j/16));
}
for(let j=0;j<96;j++)check('random/'+j,randomPose(random));
console.log(JSON.stringify({seed,rows}));
assert.deepEqual(rows.filter(row=>row.crossings),[]);
