import {rng} from './model.js';
export const neutral=()=>[1,1,-1,1,-1].map(sign=>({slide:0,clock:0,tilt:0,radius:7,sign}));
// Virtual minutes, angular values in degrees, lengths in mm. No wall-clock state.
export function wearSession(seed){
  const r=rng(seed),sym=()=>2*r()-1;
  return Array.from({length:5},()=>({
    drift:[2*sym(),22*sym(),12*sym(),.7*sym()],
    slip:[2.5*sym(),28*sym(),15*sym(),.8*sym()],
    event:15+55*r(),settle:3+12*r(),retained:.15+.45*r()
  }));
}
export function worn(mounts,session,minutes,options={}){
  return mounts.map((m,i)=>{
    const e=session[i],age=minutes-e.event;
    const retained=options.retained??e.retained;
    const transient=age<0?0:retained+(1-retained)*Math.exp(-age/(e.settle*(options.settleScale??1)));
    const creep=1-Math.exp(-minutes/45), result={...m};
    ['slide','clock','tilt','radius'].forEach((key,j)=>{
      result[key]+=(options.drift??1)*e.drift[j]*creep+(options.slip??1)*e.slip[j]*transient;
    });
    return result;
  });
}
