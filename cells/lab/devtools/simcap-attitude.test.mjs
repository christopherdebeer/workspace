// SIMCAP wrist attitude (client/simcap/attitude.mjs): the heading correction gives back the true attitude, the
// world frame keeps world up as the stage's up, headings move with yaw, and a pure yaw has no tilt gap.
import {rotation, yawWorld, earthFrom} from '../client/simcap/imu.mjs';
import {headingCorrected, headingOffset, displayFromHand, readAttitude, attitudeGap, NORTH, EAST} from '../client/simcap/attitude.mjs';
const close=(a,b,e=1e-9)=>{ if(Math.abs(a-b)>e) throw Error(a+' vs '+b); };
const R=rotation(37,-20,15), d=23, Rest=[0,1,2].map(i=>[0,1,2].map(j=>R[i].reduce((s,_,k)=>s+R[i][k]*yawWorld(-d)[k][j],0)));
const C=headingCorrected(Rest,d); C.flat().forEach((v,i)=>close(v,R.flat()[i]));
close(headingOffset(Rest,R),d); close(headingOffset(R,R),0); close(attitudeGap(R,headingCorrected(Rest,headingOffset(Rest,R))).heading,0,1e-6);
// display frame: orthonormal, det +1; world up becomes display +y
const M=displayFromHand(R), up=R.map(r=>r[2]); // hand coords of world up
const dUp=[0,1,2].map(i=>M[i].reduce((s,v,k)=>s+v*up[k],0)); close(dUp[1],1); close(dUp[0],0); close(dUp[2],0);
const det=M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1])-M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0])+M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0]); close(det,1);
// heading: yawing the hand by +10° about the vertical changes heading by the same 10° (one sign throughout)
const h=a=>readAttitude(rotation(a,10,5)).heading, g1=h(40)-h(30), g2=h(-50)-h(-60); close(g1,g2,1e-6); close(Math.abs(g1),10,1e-6);
close(attitudeGap(rotation(30,10,5), rotation(42,10,5)).tilt, 0, 1e-6); close(Math.abs(attitudeGap(rotation(30,10,5), rotation(42,10,5)).heading), 12, 1e-6);
close(readAttitude(rotation(0,0,0)).roll,0); console.log('simcap attitude ok: heading correction, world frame up, heading sign, tilt gap');
