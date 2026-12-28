// Named hand poses for the One sensor scene, each a full set of 19 joint angles (pose.mjs JOINTS), because one bend number per
// finger cannot tell a spread hand from a closed one, a hooked finger from a bent one, or a pinch from a fist. Authored by eye
// from an artist's reference sheet of one hand (2026-12-23), not measured. That sheet's crossed fingers and clasped hands are
// left out: the model does not stop fingers passing through each other, and has one hand.
import {rng} from './model.js';
const out=abd=>[2,4,3,abd], curl=(abd=0)=>[84,98,52,abd], P=(thumb,index,middle,ring,little)=>[...thumb,...index,...middle,...ring,...little];
const away=[4,4,6], over=[51,50,80];                 // over: across the open palm. A thumb.opp past 50 lays the thumb across curled fingers
/** [key, name, pose] */
export const GESTURES=[
  ['spread','Open, spread',P(away,out(-10),out(-3),out(6),out(13))],
  ['flat','Open, together',P([14,4,8],out(5),out(1),out(-4),out(-9))],
  ['four','Four, thumb across',P(over,out(-7),out(-2),out(4),out(10))],
  ['three-thumb','Thumb, index, middle',P(away,out(-9),out(5),curl(),curl())],
  ['three','Index, middle, ring',P([31,85,27],out(-9),out(0),out(9),curl(-4))],
  ['two','Two, spread',P([21,87,30],out(-10),out(8),curl(),curl())],
  ['two-together','Two together, thumb out',P(away,out(5),out(-1),curl(),curl())],
  ['ell','Thumb and index',P(away,out(-4),curl(),curl(),curl())],
  ['point','Pointing',P([17,75,64],out(0),curl(),curl(),curl())],
  ['beckon','Index hooked',P([17,75,64],[22,48,28,0],curl(),curl(),curl())],
  ['horns','Index and little',P([17,75,64],out(-4),curl(),curl(),out(8))],
  ['fist','Fist',P([0,73,80],curl(),curl(),curl(),curl())],
  ['thumb-up','Thumb up',P([0,0,2],curl(),curl(),curl(),curl())],
  ['loose-fist','Loose fist',P([34,32,34],[58,78,38,0],[60,80,40,0],[62,82,40,0],[62,80,40,0])],
  ['claw','Reaching, fingers hooked',P([10,24,30],[8,52,34,-10],[8,54,36,-3],[8,54,36,6],[8,50,34,13])],
  ['cup','Cupped',P([26,30,14],[34,36,20,4],[38,38,22,1],[42,40,22,-4],[46,40,22,-8])],
  ['relaxed','Relaxed',P([18,18,16],[18,28,14,0],[26,34,18,0],[32,38,20,-2],[36,38,20,-4])],
  ['ok','Thumb to index',P([15,45,20],[39,48,29,0],out(-2),out(6),out(12))],
  ['pinch','All tips to thumb',P([44,50,3],[39,37,16,9],[32,43,27,2],[56,31,15,-7],[54,31,14,-15])],
];
/** every pose once, in an order set by the seed */
export function tour(seed){ const r=rng(seed*6700417+5), o=GESTURES.map((_,i)=>i); for(let i=o.length-1;i>0;i--){ const j=Math.floor(r()*(i+1)); [o[i],o[j]]=[o[j],o[i]]; } return o.map(i=>GESTURES[i]); }
