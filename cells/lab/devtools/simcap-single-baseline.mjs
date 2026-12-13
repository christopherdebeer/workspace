// The physics filter on the held-out sessions simcap-single-train.py tests on (seed % 10 in 0-1, from
// simcap-single-data.mjs with the same side, first seed and coupling mix), for a like-for-like comparison.
// node devtools/simcap-single-baseline.mjs [sessions=90] [seconds=60] [side=dorsal] [first-seed=5000] [out.json] [coupling=mix]
// (SIMCAP_PRIOR=file for coupling 'real', as simcap-single-data.mjs)
import {writeFileSync, readFileSync} from 'node:fs';
import {setHandPrior, singleSession, singleFrames, trackSingle, nominalRig} from '../client/simcap/single.mjs';
const [NS='90', SEC='60', side='dorsal', FIRST='5000', out, COUP='mix']=process.argv.slice(2), mix=['tight','natural','independent'];
const PRIOR_FILE=process.env.SIMCAP_PRIOR ?? new URL('../static/simcap/hand-prior-kinmus.json', import.meta.url);
setHandPrior(JSON.parse(readFileSync(PRIOR_FILE,'utf8')));  // used only by couplings with a real-pose prior ('real')

const by={exact:{}, nominal:{}};
for(let k=0;k<+NS;k++){
  const seed=+FIRST+k; if(seed%10>1) continue;
  const coupling=COUP==='mix'?mix[k%3]:COUP, s=singleSession(seed,{side, coupling}), fr=singleFrames(s,{seconds:+SEC});
  for(const [name,c,offset,gain] of [['exact',{...s.rig,mounts:s.mounts},s.sensors[0].offset,s.sensors[0].gain],['nominal',nominalRig(s),[0,0,0],[1,1,1]]]){
    const est=trackSingle(fr,c,{offset,gain}), E=(by[name][coupling]??=[]);
    fr.forEach((f,i)=>{ if(i<45 || f.rail || f.clearance<.006) return; est[i].q.forEach((v,j)=>E.push(Math.abs(v-f.coords[j]))); });
  }
}
const pct=(a,p)=>{ const s=a.slice().sort((x,y)=>x-y); return +s[Math.floor(p*(s.length-1))].toFixed(3); };
const res=Object.fromEntries(Object.entries(by).map(([n,c])=>[n,Object.fromEntries(Object.entries(c).map(([k,E])=>[k,{median:pct(E,.5),p90:pct(E,.9)}]))]));
for(const [n,c] of Object.entries(res)) console.log(('filter, rig '+n).padEnd(20), Object.entries(c).map(([k,v])=>`${k}: ${v.median}/${v.p90}`).join(' '));
if(out) writeFileSync(out, JSON.stringify(res,null,1));
