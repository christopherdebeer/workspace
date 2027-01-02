import {rng} from './model.js'
import {fieldAt} from './pose.mjs'
import {rigDefaults} from './physics.mjs'
const poses=rng(91232),fits=rng(723),u=a=>(2*fits()-1)*a
const counts={},signals={},N=20000
const joint=x=>[4+66*x,5+76*x,.64*(5+76*x),0]
const d=Math.hypot(4.7,11.31)
const angle=-Math.atan2(5,24)
// Hand x points towards the little finger, y towards fingertips. Rotate the radial
// direction from board centre to B into unit (24,-5). Top viewed from components.
for(let i=0;i<N;i++){
  const [t,...b]=Array.from({length:5},()=>poses())
  const pose=[12+45*t,17,5+58*t,...b.flatMap(joint)]
  const mounts=Array.from({length:5},()=>({clock:180+u(15),tilt:u(15),slide:u(8),radius:9+u(2),sign:-1}))
  for(let [label,x,y,yaw] of [
    ['existing centre',-4,45,angle],['centred between targets',8,42.5,angle],
    ['5 mm wristward',8,37.5,angle],['straight',8.25,45,0]
  ]){
    const s=counts[label]??={n:N,invalid:0,A:0,B:0,either:0,typicalB:0,twinMMC:0}
    const sites=[-d,d].map(r=>[(x+r*Math.cos(yaw))/1000,(y+r*Math.sin(yaw))/1000,.0262])
    const rot=yaw-Math.atan2(11.31,-4.7),cs=Math.cos(rot),sn=Math.sin(rot)
    try{
      const {magnets}=fieldAt(pose,sites,{...rigDefaults,mounts},[0,0,0])
      const [a,h]=magnets.map(([x,y,z])=>Math.max(Math.abs(cs*x+sn*y),Math.abs(-sn*x+cs*y),Math.abs(z)))
      if(!Number.isFinite(a+h))throw Error()
      s.A+=+(a>3000);s.B+=+(h>5000);s.either+=+(a>3000||h>5000);s.typicalB+=+(a>3000||h>4915.2);s.twinMMC+=+(a>3000||h>3000)
    }catch(e){if(!(e instanceof RangeError))throw e;s.invalid++}
    // Per-pose B-only field sensitivity at the two recommended mount positions.
    if(x===8){
      const pair=signals[label]??=new Map()
      const change=b[3]+(b[3]>.8?-.2:.2)
      const get=p=>fieldAt(p,[sites[1]],{...rigDefaults,mounts},[0,0,0]).magnets[0]
      try{
        const v=get(pose),w=get([...pose.slice(0,-4),...joint(change)])
        pair.set(i,Math.hypot(...w.map((q,j)=>q-v[j])))
      }catch(e){if(!(e instanceof RangeError))throw e}
    }
  }
}
const both=Object.values(signals)
const ids=[...both[0].keys()].filter(i=>both[1].has(i))
for(const [l,v] of Object.entries(signals)){
  const a=ids.map(i=>v.get(i)).sort((a,b)=>a-b)
  counts[l].sensitivityPairs=a.length
  counts[l].medianBchange_uT=(a[(a.length-1)>>1]+a[a.length>>1])/2
}
console.log(JSON.stringify(counts,null,2))
