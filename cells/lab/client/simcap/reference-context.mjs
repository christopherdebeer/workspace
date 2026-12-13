// A held hand has one unknown constant finger field per axis. Demeaning
// within each hold removes it and the sensor offset from the calibration fit.
import {earthFrom} from './imu.mjs';
export function referenceContext(frames){
  const groups=Array.from({length:Math.max(...frames.map(f=>f.group))+1},(_,i)=>frames.filter(f=>f.group===i));
  function fit(heading,drift){
    const xx=[0,0,0],xy=[0,0,0],yy=[0,0,0];
    for(const group of groups){
      const earth=group.map(f=>earthFrom(f.R,heading+drift*f.t));
      for(let j=0;j<3;j++){
        const valid=group.map((f,k)=>f.use[j]?k:-1).filter(k=>k>=0);
        if(valid.length<2)continue;
        const avg=(fn)=>valid.reduce((s,k)=>s+fn(k),0)/valid.length;
        const a=avg(k=>earth[k][j]),b=avg(k=>group[k].y[j]);
        for(const k of valid){const x=earth[k][j]-a,y=group[k].y[j]-b;xx[j]+=x*x;xy[j]+=x*y;yy[j]+=y*y}
      }
    }
    const gain=xx.map((v,j)=>v>1e-6?Math.min(1.25,Math.max(.75,xy[j]/v)):1);
    const loss=gain.reduce((s,g,j)=>s+yy[j]-2*g*xy[j]+g*g*xx[j],0);
    return {heading,drift,gain,loss};
  }
  let best=fit(0,0);
  for(let h=-180;h<180;h+=5){const v=fit(h,0);if(v.loss<best.loss)best=v}
  const centre=best.heading;
  for(let h=centre-6;h<=centre+6;h+=.5)for(const drift of [-.3,-.15,0,.15,.3]){const v=fit(h,drift);if(v.loss<best.loss)best=v}
  const raw=groups.flatMap(g=>g[0].y);
  const estimated=groups.flatMap(g=>{const f=g[0],e=earthFrom(f.R,best.heading+best.drift*f.t);return f.y.map((v,j)=>v-e[j]*best.gain[j])});
  return {raw,estimated,...best};
}
