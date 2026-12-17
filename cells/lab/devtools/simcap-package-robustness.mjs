// Reproduce package robustness screen: node devtools/simcap-package-robustness.mjs > result.json
import {add,sub,mul,dot,norm,rng} from '../client/simcap/model.js';
import {rigDefaults,cylinder} from '../client/simcap/physics.mjs';
import {handPose,synergy} from '../client/simcap/pose.mjs';
const A=[0,.033,.010];
const sites=[['A',A],['radial',[-.018,.033,.010]],['ulnar',[.018,.033,.010]],['proximal',[0,.017,.010]],['distal',[0,.049,.010]],['raised',[0,.033,.018]]];
const layouts=[...sites.map(([name,site])=>({name,sites:[site],mode:'joint'})),{name:'AB',sites:[A,[.028,.033,.010]],mode:'joint'},{name:'ABdiff',sites:[A,[.028,.033,.010]],mode:'diff'}];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const rotate=(v,axis,a)=>add(add(mul(v,Math.cos(a)),mul(cross(axis,v),Math.sin(a))),mul(axis,dot(axis,v)*(1-Math.cos(a))));
const unit=v=>mul(v,1/Math.max(1e-12,norm(v))),to5=q=>[q[0],q[1],q[2],q[2],q[2]],sign=[1,1,-1,1,-1];
const modes=['quiet','package','ring','combined'];
const qtile=(v,q)=>{const a=v.slice().sort((x,y)=>x-y);return a[Math.floor(q*(a.length-1))]??null};
const score=v=>({n:v.length,median:qtile(v,.5),p90:qtile(v,.9),mean:v.reduce((a,b)=>a+b,0)/Math.max(1,v.length)});
function invSolve(A,b){
 const a=A.map((r,i)=>[...r,b[i]]);
 for(let j=0;j<3;j++){
  let k=j;for(let i=j+1;i<3;i++)if(Math.abs(a[i][j])>Math.abs(a[k][j]))k=i;
  [a[j],a[k]]=[a[k],a[j]];const v=a[j][j];if(Math.abs(v)<1e-12)return [0,0,0];for(let l=j;l<4;l++)a[j][l]/=v;
  for(let i=0;i<3;i++)if(i!==j){const w=a[i][j];for(let l=j;l<4;l++)a[i][l]-=w*a[j][l];}
 }return a.map(r=>r[3]);
}
function estimate(J,y){const H=Array.from({length:3},(_,i)=>Array.from({length:3},(_,j)=>J.reduce((s,r)=>s+r[i]*r[j],0)+(i===j?25:0)));return invSolve(H,Array.from({length:3},(_,i)=>J.reduce((s,r,k)=>s+r[i]*y[k],0)));}
function trial(seed,side,layoutName){
 const r=rng(seed),u=a=>(2*r()-1)*a,gauss=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
 const q=Array.from({length:3},()=>.15+.7*r()),delta=Array.from({length:3},()=>u(.10)),goal=add(q,delta),home=side==='palmar'?180:0;
 const mounts=sign.map((s,i)=>({clock:home+u(15),tilt:u(12),slide:u(2),radius:7+u(1),sign:s*(side==='palmar'?-1:1),segment:i===4&&layoutName==='little'?2:1}));
 if(layoutName==='little')mounts[4].slide=clamp(mounts[4].slide+2,-4.5,4.5);
 const cfg={...rigDefaults,side,anatomy:'v2',mounts};
 const digit=Math.floor(r()*5),slipped=mounts.map((m,i)=>i===digit?{...m,clock:m.clock+u(15),tilt:m.tilt+u(5),slide:clamp(m.slide+u(2),-4.5,4.5),radius:clamp(m.radius+u(.5),5,9)}:{...m});
 const f0=handPose(synergy(to5(q)),cfg),f1=handPose(synergy(to5(goal)),cfg),fSlip=handPose(synergy(to5(goal)),{...cfg,mounts:slipped});
 const fp=q.map((_,j)=>{const p=q.slice();p[j]+=.001;return handPose(synergy(to5(p)),cfg);});
 const fm=q.map((_,j)=>{const p=q.slice();p[j]-=.001;return handPose(synergy(to5(p)),cfg);});
 const amb=mul(unit([gauss(),gauss(),gauss()]),50),axis=unit([gauss(),gauss(),gauss()]),trans=unit([gauss(),gauss(),gauss()]),angle=5*Math.PI/180;
 const noise=Array.from({length:7},()=>Array.from({length:3},()=>gauss()*.5));
 const cache=new Map();
 function field(f,s){return f.reduce((b,g)=>add(b,cylinder(g.marker,s)),[0,0,0]);}
 function reading(f,s,move){
  const pos=move?add(add(A,rotate(sub(s,A),axis,angle)),mul(trans,.002)):s;
  const b=add(field(f,pos),amb);
  return move?rotate(b,axis,-angle):b;
 }
 function at(s){
  const key=s.join(',');if(cache.has(key))return cache.get(key);
  const b=reading(f0,s,false),J=q.map((_,j)=>mul(sub(reading(fp[j],s,false),reading(fm[j],s,false)),500));
  const n=noise[cache.size]||noise[0];
  const entries={J:[0,1,2].map(k=>J.map(v=>v[k])),base:b,valid:true};
  for(const mode of modes){const move=mode==='package'||mode==='combined',slip=mode==='ring'||mode==='combined';
   const v=reading(slip?fSlip:f1,s,move),quant=x=>Math.round(x/(100/1024))*(100/1024);
   if(v.some(x=>Math.abs(x)>=3199))entries.valid=false;
   entries[mode]=sub(v.map((x,k)=>quant(x+n[k])),b.map(quant));
  }
  cache.set(key,entries);return entries;
 }
 return layouts.map(l=>{
  try{
   const a=l.sites.map(at),J=l.mode==='diff'?a[0].J.map((row,i)=>sub(row,a[1].J[i])):a.flatMap(v=>v.J);
   if(a.some(v=>!v.valid))return {name:l.name,invalid:true};
   const error={};for(const mode of modes){
    const y=l.mode==='diff'?sub(a[0][mode],a[1][mode]):a.flatMap(v=>v[mode]),dq=estimate(J,y),pred=q.map((x,j)=>clamp(x+dq[j],0,1));
    error[mode]=pred.map((x,j)=>Math.abs(x-goal[j]));
   }
   return {name:l.name,error};
  }catch(e){if(!(e instanceof RangeError))throw e;return {name:l.name,invalid:true};}
 });
}
function run(){
 const result={protocol:{screenSeeds:[140001,32],testSeeds:[141001,64],packageTranslationMm:2,packageRotationDeg:5,ringClockDeg:15,ringTiltDeg:5,ringSlideMm:2,ringRadiusMm:.5,noiseUT:.5,stepMax:.1,regularization:25,layoutCandidates:layouts,modes},groups:{}};
 for(const side of ['dorsal','palmar'])for(const placement of ['original','little']){
  const group={};for(const [split,start,n] of [['screen',140001,32],['test',141001,64]]){
   const rows=Array.from({length:n},(_,i)=>({seed:start+i,layouts:trial(start+i,side,placement)}));
   const summaries=Object.fromEntries(layouts.map(l=>{
    const good=rows.map(r=>r.layouts.find(x=>x.name===l.name)).filter(x=>!x.invalid);
    return [l.name,{valid:good.length,invalid:n-good.length,modes:Object.fromEntries(modes.map(mode=>[mode,{...score(good.flatMap(x=>x.error[mode])),worstTrial:Math.max(0,...good.map(x=>Math.max(...x.error[mode]))),perCoordinate:[0,1,2].map(j=>score(good.map(x=>x.error[mode][j])))}]))}];
   }));group[split]={summaries,rows};
  }const candidates=sites.map(x=>x[0]).filter(name=>group.screen.summaries[name].invalid===0).sort((a,b)=>group.screen.summaries[a].modes.combined.p90-group.screen.summaries[b].modes.combined.p90);
  group.selected=candidates[0]||null;result.groups[side+'-'+placement]=group;
 }return result;
}
console.log(JSON.stringify(run()));
