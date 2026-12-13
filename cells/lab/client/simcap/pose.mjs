// SIMCAP continuous hand: every joint angle free, any sensor layout. Lengths in metres, angles in degrees, field in µT.
// Hand frame as physics.mjs: +x little-finger side, +y distal, +z palmar. At the synergy (one flexion number per
// finger) this reproduces physics.hand exactly (devtools/simcap-pose.test.mjs); physics.mjs itself is left as archived.
import {add, sub, mul, dot, norm, rng} from './model.js';
import {cylinder, measure, earthInHand, rigDefaults} from './physics.mjs';
const rad = d => d*Math.PI/180;
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = v => mul(v,1/norm(v));
// (the same constants as physics.mjs)
const roots = [[-.035,.022,0],[-.024,.058,0],[-.006,.064,0],[.012,.061,0],[.028,.052,0]];
const lengths = [[.033,.024],[.040,.024,.017],[.044,.028,.019],[.041,.025,.018],[.032,.020,.015]];
const spread = [-55,-8,-2,6,14];
const polarities = [1,1,-1,1,-1];

/** the joints, in pose-vector order: thumb CMC flexion, thumb opposition (yaw), thumb IP; then for each finger MCP,
 *  PIP, DIP flexion and abduction (positive toward the little finger). Ranges are plausible active ranges, not
 *  measured on a wearer. */
export const JOINTS = [
  {name:'thumb.cmc', min:0, max:60}, {name:'thumb.opp', min:0, max:50}, {name:'thumb.ip', min:0, max:80},
  ...['index','middle','ring','little'].flatMap(f=>[
    {name:f+'.mcp', min:-10, max:90}, {name:f+'.pip', min:0, max:110}, {name:f+'.dip', min:0, max:80}, {name:f+'.abd', min:-15, max:15}])
];
export const index = Object.fromEntries(JOINTS.map((j,i)=>[j.name,i]));

/** one flexion number per finger (0 open … 1 closed) as joint angles: physics.mjs's mapping */
export function synergy(q){
  const p = new Array(JOINTS.length).fill(0);
  p[0]=12+45*q[0]; p[1]=35*q[0]; p[2]=5+58*q[0];
  for(let f=1;f<5;f++){ const o=3+4*(f-1); p[o]=4+66*q[f]; p[o+1]=5+76*q[f]; p[o+2]=5+47*q[f]; p[o+3]=0; }
  return p;
}

/** segment points and the ring magnet of each finger, for a pose (degrees) and a rig (physics.mjs rigDefaults: side,
 *  polarity, remount, tilt, selected, mounts) */
export function handPose(pose, c=rigDefaults){
  return [0,1,2,3,4].map(i=>{
    let yaw, angles;
    if(i===0){ yaw=rad(spread[0]+pose[1]); angles=[pose[0], pose[0]+pose[2]]; }
    else { const o=3+4*(i-1); yaw=rad(spread[i]+pose[o+3]); angles=[pose[o], pose[o]+pose[o+1], pose[o]+pose[o+1]+pose[o+2]]; }
    const lateral=[Math.cos(yaw),-Math.sin(yaw),0], pts=[roots[i]];
    let marker;
    for(let j=0;j<angles.length;j++){
      const a=rad(angles[j]), tangent=[Math.sin(yaw)*Math.cos(a),Math.cos(yaw)*Math.cos(a),Math.sin(a)];
      const normal=unit(cross(lateral,tangent)), start=pts[j], len=lengths[i][j];
      pts.push(add(start,mul(tangent,len)));
      if(j===(i===0?0:1)){
        const shift=i===c.selected?(c.remount||0)/1000:0, tilt=rad(i===c.selected?(c.tilt||0):0);
        marker={centre:add(add(start,mul(tangent,len/2+shift)),mul(normal,c.side==='dorsal'?-.007:.007)),
          axis:mul(add(mul(normal,Math.cos(tilt)),mul(tangent,Math.sin(tilt))),c.polarity==='mixed'?polarities[i]:1), lateral};
        const mount=c.mounts?.[i];
        if(mount){
          const angle=rad(mount.clock), incline=rad(mount.tilt);
          const radial=add(mul(normal,Math.cos(angle)),mul(lateral,Math.sin(angle)));
          const transverse=sub(mul(lateral,Math.cos(angle)),mul(normal,Math.sin(angle)));
          marker={centre:add(add(start,mul(tangent,len/2+mount.slide/1000)),mul(radial,-mount.radius/1000)),
            axis:mul(add(mul(radial,Math.cos(incline)),mul(tangent,Math.sin(incline))),mount.sign), lateral:transverse};
        }
      }
    }
    return {pts, marker};
  });
}

/** sensor layouts (metres, hand frame). A and B are physics.mjs's sites at its defaults (palm, 10 mm palmar of the
 *  bones); the arrays add sites on the same palm plane. Authored candidates, not a built device. */
export const LAYOUTS = {
  A: [[0,.033,.010]],
  AB: [[0,.033,.010],[.028,.033,.010]],
  quad: [[-.018,.020,.010],[.018,.020,.010],[-.018,.046,.010],[.018,.046,.010]],
  hex: [[-.024,.018,.010],[0,.018,.010],[.024,.018,.010],[-.024,.046,.010],[0,.046,.010],[.024,.046,.010]],
};

/** the magnets' field at each site, without and with the ambient field (µT) */
export function fieldAt(pose, sites, c=rigDefaults, ambient=earthInHand(c)){
  const fingers=handPose(pose,c);
  const magnets=sites.map(s=>fingers.reduce((v,f)=>add(v,cylinder(f.marker,s,c.field||'cylinder')),[0,0,0]));
  return {fingers, magnets, field:magnets.map(v=>add(v,ambient))};
}

/** nearest a magnet comes to any site (m): below 6 mm the field model is outside its validated domain */
export function clearance(pose, sites, c=rigDefaults){
  const f=handPose(pose,c); return Math.min(...sites.flatMap(s=>f.map(g=>norm(sub(s,g.marker.centre)))));
}

/** a random pose: each finger's joints drawn about the synergy (so poses stay hand-like), and freely within range
 *  with probability `free` (0 … 1) */
export function randomPose(random, free=.5){
  const q=[0,1,2,3,4].map(()=>random()), p=synergy(q);
  JOINTS.forEach((j,i)=>{
    const t = random()<free ? j.min+(j.max-j.min)*random() : p[i]+(j.max-j.min)*.15*(random()*2-1);
    p[i]=Math.max(j.min,Math.min(j.max,t));
  });
  return p;
}

export {measure, rng, dot};
