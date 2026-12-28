// Can the built-device simulator reach the labelled session's field changes, the little finger's ~3 300 µT above all?
// Each rig: 40 flexed poses per finger that keep magnet and finger outside the puck. 2026-12-23 little-finger note.
// for p in 0 1 2 3; do node --no-warnings little-finger.mjs $p 300 OUT & done; wait; python3 -I little-finger.py OUT
import {writeFileSync, mkdirSync} from 'node:fs';
const [,,part,N,out]=process.argv; mkdirSync(out,{recursive:true}); process.env.SIMCAP_RIG='built';process.env.SIMCAP_POLARITY='aligned';process.argv.splice(2,9,'train','0','1',out+'/none'+part,'2');
const L=new URL('../../',import.meta.url).href,{builtSession,stopAtPuck}=await import(L+'devtools/simcap-seqbench-gen.mjs'),{synergy,fieldAt,handPose,clearance}=await import(L+'client/simcap/pose.mjs'),{rng}=await import(L+'client/simcap/model.js');
const off=(s,r,k=.008)=>{const a=2*Math.PI*r(),d=k*Math.sqrt(r());return s.built.sites[0].map((v,j)=>v+d*[Math.cos(a),Math.sin(a),0][j]);};
const V={'any puck position':(s,r)=>{s.built.sites[0]=[-.02+.055*r(),.020+.045*r(),.015+.023*r()];return off(s,r);},
 'chip centred':(s,r)=>s.built.sites[0],'chip off-centre ≤8 mm':(s,r)=>off(s,r)};
const R={};
for(const [n,f] of Object.entries(V)){ R[n]=[];
 for(let i=0;i<+N;i++){ const seed=500000+ +part*100000+i,s=builtSession(seed),r=rng(seed*31+7),u=a=>(2*r()-1)*a; s.built={...s.built,sites:s.built.sites.map(v=>[...v])};
  const sen=f(s,r,u),c={...s.rig,mounts:s.mounts,field:'point'},p=s.built.sites[0];
  const B=q=>fieldAt(q,[sen],c,[0,0,0]).magnets[0], open=synergy([.05,.05,.05,.05,.05]),b0=B(open);
  const inP=(m,g)=>m[2]<p[2]+.009+g&&(m[0]-p[0])**2+(m[1]-p[1])**2<(.0175+g)**2, W=[];
  for(let k=0;k<5;k++){let t=0,got=0;while(got<40&&t++<400){const x=[.05,.05,.05,.05,.05];let q;if(!k){x[0]=.3+.7*r();q=synergy(x);}
    else{q=synergy(x);const o=3+4*(k-1);q[o]=10+75*r();q[o+1]=15+85*r();q[o+2]=.6*q[o+1];q[o+3]=u(12);if(q[o]+q[o+1]<60)continue;}
    const h=handPose(q,c)[k];if(inP(h.marker.centre,.003))continue;
    if(k&&h.pts.slice(1).some((e,j)=>[0,.25,.5,.75,1].some(w=>inP(h.pts[j].map((v,l)=>v+(e[l]-v)*w),.005))))continue;   // the finger itself (5 mm to its skin) stays out of the puck
    const m=B(q);W.push([k,Math.hypot(...m.map((v,j)=>v-b0[j]))]);got++;}}
  R[n].push({p:[...p,...sen.map((v,j)=>v-p[j])].map(v=>+(v*1000).toFixed(1)),d:[0,1,2,3,4].map(k=>W.filter(w=>w[0]===k).map(w=>Math.round(w[1])))}); } }
writeFileSync(`${out}/${part}.json`,JSON.stringify(R));
