// One palm sensor (A), known background: which reduced hand coordinates are observable? Noise-only Cramér–Rao bound (σ 0.5 µT),
// nominal mounts; 1 flexion unit ≈ 70° of MCP. node devtools/simcap-one-sensor.mjs
import {session, nominalRig} from '../client/simcap/trajectory.mjs';
import {synergy, fieldAt, LAYOUTS, rng} from '../client/simcap/pose.mjs';
import {eigSym} from '../client/simcap/estimate.mjs';
const sets={ 'S5 (5 fingers)':q=>q, 'P3 thumb|index|M+R+L':q=>[q[0],q[1],q[2],q[2],q[2]], 'P3 thumb|I+M|R+L':q=>[q[0],q[1],q[1],q[2],q[2]], 'P2 thumb|4 fingers':q=>[q[0],q[1],q[1],q[1],q[1]] };
const dims={'S5 (5 fingers)':5,'P3 thumb|index|M+R+L':3,'P3 thumb|I+M|R+L':3,'P2 thumb|4 fingers':2};
for(const side of ['dorsal','palmar']){
  const c=nominalRig(session(1,{layout:'A',side})), sites=LAYOUTS.A;
  const y=q=>fieldAt(synergy(q),sites,c,[0,0,0]).field.flat();
  for(const [name,map] of Object.entries(sets)){
    const k=dims[name], r=rng(7), bounds=[], small=[];
    for(let n=0;n<200;n++){
      const q=Array.from({length:k},()=>.05+.9*r()), h=1e-4;
      const J=[0,1,2].map(()=>new Array(k).fill(0));
      for(let j=0;j<k;j++){ const a=q.slice(), b=q.slice(); a[j]+=h; b[j]-=h; const ya=y(map(a)), yb=y(map(b)); for(let i=0;i<3;i++) J[i][j]=(ya[i]-yb[i])/(2*h); }
      const JtJ=Array.from({length:k},(_,a)=>Array.from({length:k},(_,b)=>J.reduce((s,row)=>s+row[a]*row[b],0)));
      const {values,V:vectors}=eigSym(JtJ); const lmin=Math.min(...values); small.push(Math.sqrt(Math.max(0,lmin)));
      // CRLB worst param, sigma .5uT, in flexion units -> convert to degrees of MCP-ish (x ~70 deg per unit)
      if(lmin<=1e-9*Math.max(...values)) { bounds.push(Infinity); continue; }
      let worst=0; for(let j=0;j<k;j++){ let v=0; values.forEach((l,m)=>v+=vectors[j][m]**2/l); worst=Math.max(worst,.5*Math.sqrt(v)); } bounds.push(worst);
    }
    const s=a=>a.slice().sort((x,y)=>x-y), med=a=>s(a)[a.length>>1], p90=a=>s(a)[Math.floor(.9*a.length)];
    console.log(side.padEnd(7), name.padEnd(22), 'σmin med', med(small).toFixed(1),'µT/unit  worst-param CRLB median', (med(bounds)*70).toFixed(1)+'°', 'p90', (p90(bounds)*70).toFixed(1)+'°');
  }
}
