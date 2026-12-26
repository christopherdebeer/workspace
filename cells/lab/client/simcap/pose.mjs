// SIMCAP continuous hand: every joint angle free, any sensor layout. Lengths in metres, angles in degrees, field in µT.
// Hand frame as physics.mjs: +x little-finger side, +y distal, +z palmar. At the synergy (one flexion number per
// finger) and anatomy 'legacy' this reproduces physics.hand exactly (devtools/simcap-pose.test.mjs); physics.mjs itself is left as archived.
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
/** the pose physics.hand draws for its five flexion commands (closure and neighbour coupling applied), as a joint
 *  vector: the archived chord rigs (bench, replay) drawn with the current hand. At closure 1 and coupling 0 it is
 *  synergy(commands). */
export function chordPose(commands, c=rigDefaults){
  const q=commands.map((command,i)=>{
    const nb=i===0?[]:[i-1,i+1].filter(j=>j>=1&&j<=4), adj=nb.length?nb.reduce((s,j)=>s+commands[j],0)/nb.length:0;
    return (c.closure??1)*(command+(c.coupling||0)*(1-command)*adj);
  });
  return synergy(q);
}

export function synergy(q){
  const p = new Array(JOINTS.length).fill(0);
  p[0]=12+45*q[0]; p[1]=35*q[0]; p[2]=5+58*q[0];
  for(let f=1;f<5;f++){ const o=3+4*(f-1); p[o]=4+66*q[f]; p[o+1]=5+76*q[f]; p[o+2]=5+47*q[f]; p[o+3]=0; }
  return p;
}

/** Thumb anatomy. 'legacy' is physics.mjs's thumb: two segments rooted on the MCP line, flexing palmward like a finger.
 *  'v2' adds the metacarpal from a CMC joint at the radial base of the palm and moves the thumb as a thumb:
 *  thumb.cmc swings the metacarpal across the palm, thumb.opp lifts it out of the palm plane (palmar abduction) and
 *  turns the pad to face the fingers (pronation), and thumb.ip flexes the MCP and IP joints about that turned axis, so
 *  a closing thumb curls across the palm toward the little finger instead of straight into it. Authored from
 *  textbook proportions, not measured on the wearer. The ring sits on the proximal phalanx.
 *  Past 50° (its range in JOINTS, up to `wrap.max`) thumb.opp also bends the MCP joint by itself, which is what lays a thumb
 *  across curled fingers (2026-12-23). Poses within the JOINTS range are unchanged by it. */
export const ANATOMY = 'v2';
export const THUMB = {cmc:[-.020,.010,.006], lengths:[.044,.033,.024],
  swing:[40,-.55], abduction:[8,.6], pronation:[42,.6,.5], mcp:[.8,0], wrap:{from:50, max:90, mcp:1.5, abduction:1},
  // contact: the thumb's axis keeps `fingerGap` from the other fingers' axes and `palmGap` above the palm's bone plane
  // over the palm. Where the commanded pose would pass through them it rests against them instead: it moves along a
  // contact path that ends `swing` degrees further radial, `lift` degrees more palmar and with `reach` of its flexion.
  fingerGap:.017, palmGap:.024, contact:{swing:30, lift:20, reach:.5}, contactSteps:4, contactScale:.06};

/** the most each joint can really reach: JOINTS, but thumb.opp goes on to `wrap.max` where the thumb lies across curled fingers */
export const REACH = JOINTS.map(j=>({...j, max:j.name==='thumb.opp'?THUMB.wrap.max:j.max}));
/** a pose held to those limits. Use this for anything that may be a fist, a point, a two…; clamping to JOINTS cuts those thumbs short
 *  (the learned model's drawn hand did until 2026-12-25) */
export const limitPose = p => Array.from(p, (v,i)=>Math.max(REACH[i].min, Math.min(REACH[i].max, v)));

function ring(i, start, tangent, len, normal, lateral, c){
  const shift=i===c.selected?(c.remount||0)/1000:0, tilt=rad(i===c.selected?(c.tilt||0):0);
  let marker={centre:add(add(start,mul(tangent,len/2+shift)),mul(normal,c.side==='dorsal'?-.007:.007)),
    axis:mul(add(mul(normal,Math.cos(tilt)),mul(tangent,Math.sin(tilt))),c.polarity==='mixed'?polarities[i]:1), lateral};
  const mount=c.mounts?.[i];
  if(mount){
    const angle=rad(mount.clock), incline=rad(mount.tilt);
    const radial=add(mul(normal,Math.cos(angle)),mul(lateral,Math.sin(angle)));
    const transverse=sub(mul(lateral,Math.cos(angle)),mul(normal,Math.sin(angle)));
    marker={centre:add(add(start,mul(tangent,len/2+mount.slide/1000)),mul(radial,-mount.radius/1000)),
      axis:mul(add(mul(radial,Math.cos(incline)),mul(tangent,Math.sin(incline))),mount.sign), lateral:transverse};
  }
  return marker;
}

/** the v2 thumb: metacarpal direction and pad normal from thumb.cmc and thumb.opp, then two phalanges. `k` (0 … 1)
 *  moves it along the contact path: back toward the radial side, lifted palmward, flexion relaxed */
export function thumbV2(pose, c, k=0, T=THUMB){
  const C=T.contact, reach=1-k*(1-C.reach), lift=k*C.lift, W=T.wrap, w=W?Math.max(0,pose[1]-W.from):0, opp=pose[1]-w;
  const swing=rad(T.swing[0]+T.swing[1]*pose[0]+k*C.swing), abd=rad(T.abduction[0]+T.abduction[1]*opp+(w?W.abduction*w:0)+lift);
  const pron=rad(T.pronation[0]+T.pronation[1]*opp+T.pronation[2]*pose[0]);
  const m=[-Math.sin(swing)*Math.cos(abd), Math.cos(swing)*Math.cos(abd), Math.sin(abd)];
  const n0=unit(sub([0,0,1],mul(m,m[2]))), toward=unit(cross(n0,m)).map((v,_,a)=>a[0]<0?-v:v);
  const n=add(mul(n0,Math.cos(pron)),mul(toward,Math.sin(pron))), axis=cross(m,n);
  const pts=[T.cmc, add(T.cmc,mul(m,T.lengths[0]))];
  const mcp=T.mcp[0]*pose[0]+T.mcp[1]*pose[2]+(w?W.mcp*w:0), flex=[rad(mcp*reach), rad((mcp+pose[2])*reach)];
  // the ring on the proximal phalanx (0, the default) or the distal one (1: c.thumbRing 'distal', or mounts[0].segment)
  const seg=c.mounts?.[0]?.segment ?? (c.thumbRing==='distal'?1:0);
  if(seg!==0&&seg!==1) throw new RangeError("Invalid thumb ring segment");
  let marker;
  flex.forEach((a,j)=>{
    const tangent=add(mul(m,Math.cos(a)),mul(n,Math.sin(a))), normal=sub(mul(n,Math.cos(a)),mul(m,Math.sin(a)));
    const start=pts[j+1], len=T.lengths[j+1];
    pts.push(add(start,mul(tangent,len)));
    if(j===seg) marker=ring(0,start,tangent,len,normal,axis,c);
  });
  return {pts, marker, ringSegment:1+seg, contact:k,
    anglesDeg:[swing, abd, pron, flex[0], flex[1]-flex[0]].map(v=>v*180/Math.PI)};
}
/** closest distance between segments ab and cd (m) */
function segmentGap(a,b,c,d){
  const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2], vx=d[0]-c[0], vy=d[1]-c[1], vz=d[2]-c[2], wx=a[0]-c[0], wy=a[1]-c[1], wz=a[2]-c[2];       // written out: this runs ten million times a session
  const A=ux*ux+uy*uy+uz*uz, B=ux*vx+uy*vy+uz*vz, C=vx*vx+vy*vy+vz*vz, D=ux*wx+uy*wy+uz*wz, E=vx*wx+vy*wy+vz*wz, den=A*C-B*B;
  let s=den>1e-14?Math.max(0,Math.min(1,(B*E-C*D)/den)):0, t=(B*s+E)/C;
  if(t<0){ t=0; s=Math.max(0,Math.min(1,-D/A)); } else if(t>1){ t=1; s=Math.max(0,Math.min(1,(B-D)/A)); }
  return Math.hypot((a[0]+ux*s)-(c[0]+vx*t), (a[1]+uy*s)-(c[1]+vy*t), (a[2]+uz*s)-(c[2]+vz*t));
}
// 1 over the palm (x −32 … 34 mm, y 0 … 62 mm), easing to 0 within 8 mm outside it, so contact varies continuously
const ease=(v,a,b)=>{ const t=Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };
const overPalm=(p,k=1,w=1)=>ease(p[0]/k/w,-.040,-.032)*(1-ease(p[0]/k/w,.034,.042))*ease(p[1]/k,-.008,0)*(1-ease(p[1]/k,.062,.070));
/** how far the thumb's phalanges are from touching (m; negative = passing through) the fingers or the palm */
export function thumbClearance(thumb, fingers, T=THUMB){
  let worst=Infinity;
  for(let k=1;k<3;k++){
    const a=thumb.pts[k], b=thumb.pts[k+1];
    for(const f of fingers) for(let j=0;j<f.pts.length-1;j++) worst=Math.min(worst, segmentGap(a,b,f.pts[j],f.pts[j+1])-T.fingerGap);
    for(const p of [a,b,add(a,mul(sub(b,a),.5))]) worst=Math.min(worst, p[2]-T.palmGap*overPalm(p,T.size,T.wide));
  }
  return worst;
}
/** the thumb pushed out of whatever its commanded pose passes through: a few fixed steps along the contact path,
 *  each in proportion to the remaining penetration. Every step is a continuous function of the pose, so the thumb
 *  never snaps (a first-touch search does, when a finger moves out of the way); the cost is that a thumb commanded
 *  deep through the fingers can be left slightly inside them. */
export function thumbInContact(pose, c, fingers, T=THUMB){
  let k=0, t=thumbV2(pose,c,0,T);
  for(let i=0;i<T.contactSteps;i++){
    const depth=-thumbClearance(t,fingers,T); if(depth<=(T.slack||0)) break;
    k=Math.min(1,k+depth/T.contactScale); t=thumbV2(pose,c,k,T);
  }
  return t;
}

/** the thumb of a hand of another size (c.hand, below). With proportions of its own, four steps along the contact path left some thumbs 10 mm inside a finger; twenty leave 3, ending early within .2 mm */
const wider=(p,H)=>[p[0]*H.palm*(H.wide??1),p[1]*H.palm,p[2]*H.palm], own=(H,i,j)=>H.digits?.[i][j]??1;
const sizedThumb=(H,T=THUMB)=>({...T, size:H.palm, wide:H.wide??1, cmc:wider(T.cmc,H), lengths:[T.lengths[0]*H.palm*own(H,0,0),T.lengths[1]*H.fingers*own(H,0,1),T.lengths[2]*H.fingers*own(H,0,2)],
  swing:[T.swing[0]-(H.fan?.[0]??0),T.swing[1]], fingerGap:T.fingerGap*H.fingers, palmGap:T.palmGap*H.palm*(H.thick??1), ...(H.digits?{contactSteps:20, slack:.0002}:{}), contactScale:T.contactScale*H.palm});

/** segment points and the ring magnet of each finger, for a pose (degrees) and a rig (physics.mjs rigDefaults: side,
 *  polarity, remount, tilt, selected, mounts; anatomy 'v2' or 'legacy'). ringSegment is the segment (index into pts)
 *  that carries the ring. c.hand {palm, fingers}: how many times larger than the usual hand (2026-12-25); absent, the usual hand.
 *  A hand with measurements of its own (2026-12-26) also has, each against its own size: wide, the palm's breadth; thick, its depth;
 *  digits, every bone's length [thumb's three, then each finger's three]; fan, degrees each digit points further to the little finger. */
export function handPose(pose, c=rigDefaults){
  const anatomy=c.anatomy||ANATOMY, H=c.hand;
  const hand=[0,1,2,3,4].map(i=>{
    if(i===0&&anatomy==='v2') return null;
    let yaw, angles;
    if(i===0){ yaw=rad(spread[0]+pose[1]); angles=[pose[0], pose[0]+pose[2]]; }
    else { const o=3+4*(i-1); yaw=rad(spread[i]+pose[o+3]+(H?.fan?.[i]??0)); angles=[pose[o], pose[o]+pose[o+1], pose[o]+pose[o+1]+pose[o+2]]; }
    const lateral=[Math.cos(yaw),-Math.sin(yaw),0], pts=[H?wider(roots[i],H):roots[i]], ringSegment=i===0?0:(c.mounts?.[i]?.segment??1);
    if(!Number.isInteger(ringSegment)||ringSegment<0||ringSegment>=angles.length) throw new RangeError("Invalid ring segment");
    let marker;
    for(let j=0;j<angles.length;j++){
      const a=rad(angles[j]), tangent=[Math.sin(yaw)*Math.cos(a),Math.cos(yaw)*Math.cos(a),Math.sin(a)];
      const normal=unit(cross(lateral,tangent)), start=pts[j], len=H?lengths[i][j]*H.fingers*own(H,i,j):lengths[i][j];
      pts.push(add(start,mul(tangent,len)));
      if(j===ringSegment) marker=ring(i,start,tangent,len,normal,lateral,c);
    }
    return {pts, marker, ringSegment};
  });
  if(anatomy==='v2') hand[0]=thumbInContact(pose,c,hand.slice(1),H?sizedThumb(H):THUMB);
  return hand;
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
