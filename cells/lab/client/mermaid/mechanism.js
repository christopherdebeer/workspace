import {mesh,TAU} from './mesh.js'
import {phase,clamp,ease,mix,atTime,inspect} from './engine.js'
const {sin,cos,min,max,PI,hypot}=Math
const brass=['dca457',.88],gold=['f5c776',.85],brushed=['b6bec1',.91],chrome=['e0e6e6',.96],gun=['414949',.65]
const black=['232d2f',.18],dark=['10191c',.25],bone=['f4edd9',.18],cream=['e8e0c9',.12],oxide=['ac4326',.33],red=['f04a23',.16],wood=['955d3e',.1]
const dyes=['f04b21','10a2aa','ff9d09','e13c28','5a7acf','88ad48']
const track=.845,bead=.202
const color=i=>[dyes[i%dyes.length],.19]
function port(n,e,out){
  const list=out?n.outs:n.ins,i=list.indexOf(e)
  return (i-(list.length-1)*.5)*n.gap
}
function station(n,e,out){
  const dir=out?1:-1
  let r=n.r,z=n.z
  if(n.role==='join'||n.role==='choice'||n.role==='fork'){r=.58;z+=port(n,e,out)}
  if(n.role==='feed')r=.54
  if(n.role==='out')r=0
  return [n.x+r*dir,track,z]
}
export function assemble(g){
 const m=mesh(),{rigid,disc,ring,ball,box,tube,gear,spin}=m
 const small=g.nodes.length>22||g.edges.length>35,N=small?16:36
 const loops=g.edges.filter(e=>e.loop||e.b.rank-e.a.rank>1)
 const gap=2.45
 let X=0,Z=1.6,axis=0
 const col=g.ranks.map(row=>{
   let full=0
   for(const n of row){
     n.r=n.role==='wheel'?min(.79,.53+n.duration*.06):.62
     n.gap=.57
     n.span=max(n.ins.length,n.outs.length,1)*n.gap+.34
     n.wide=['fork','choice','join'].includes(n.role)
     n.extent=n.wide?max(gap,n.span+.52):gap
     n.z=full+n.extent*.5;full+=n.extent
   }
   Z=max(Z,full*.5)
   for(const n of row)n.z-=full*.5
   return row.every(n=>n.role==='out'||n.role==='feed')?.74:row.every(n=>n.wide)?.91:1.46
 })
 for(let i=0;i<g.ranks.length;i++){
   if(i)axis+=col[i-1]+col[i]+.42
   for(const n of g.ranks[i])n.x=axis
 }
 X=max(2.35,(axis+col[0]+col.at(-1))*.5+.46)
 for(const n of g.nodes)n.x-=(axis-col[0]+col.at(-1))*.5
 if(loops.length)Z+=.68
 if(g.dir==='RL'||g.dir==='BT')for(const n of g.nodes)n.z*=-1
 box(0,-.58,0,400,.1,400,['eeece5',-1],.01,.001)
 const skip=m.count()
 function screw(x,y,z,r=.083,angle=.48){
   disc(x,y,z,r,.034,brushed,.008,12)
   box(x,y+.034,z,r*1.45,.003,r*.22,dark,.009,.001,angle)
 }
 function pedestal(x,z,r,y){
   disc(x,.01,z,r+.048,.076,black,.02,N)
   disc(x,.078,z,r,y-.078,gun,.028,N)
   ring(x,y-.08,z,r+.013,r-.045,.049,brass,.007,N)
   disc(x,y-.003,z,r-.033,.024,dark,.007,N)
 }
 // Laminated instrument bed with an inset skin and a perimeter seam.
 box(0,-.475,0,X*1.94,.106,Z*1.89,black,.36,.045)
 box(0,-.394,0,X*2-.038,.285,Z*2-.038,wood,.4,.058)
 box(0,-.19,0,X*2,.052,Z*2,gun,.397,.012)
 box(0,-.14,0,X*2,.16,Z*2,bone,.415,.069)
 box(0,.019,0,X*2-.33,.009,Z*2-.33,['c1bca9',.39],.29,.003)
 box(0,.027,0,X*2-.37,.011,Z*2-.37,cream,.285,.003)
 for(const a of [-1,1])for(const b of [-1,1]){
   const x=a*(X-.39),z=b*(Z-.4)
   ring(x,.038,z,.116,.061,.018,gun,.004,16);screw(x,.055,z,.092,a*b*.68)
   if(Z>2.35)for(let j=0;j<7;j++)box(a*(X-.79-j*.136),.04,z,.066,.018,.33,black,.033,.008)
 }
 // Recessed module beds reflect the bounds of flowchart subgraphs.
 for(const group of g.groups){
   if(!group.members.length)continue
   const xx=group.members.map(n=>n.x),zz=group.members.map(n=>n.z)
   const left=min(...xx)-1.15,right=max(...xx)+1.15,top=min(...zz)-1.1,bottom=max(...zz)+1.1
   box((left+right)/2,.04,(top+bottom)/2,right-left,.03,bottom-top,gun,.28,.012)
   box((left+right)/2,.07,(top+bottom)/2,right-left-.07,.026,bottom-top-.07,['bcc7bd',.31],.25,.01)
   group.center=[(left+right)/2,.13,top+.145]
 }
 // Raised bypass tracks return to an earlier stage outside the bank of wheels.
 for(const e of g.edges){
   const a=station(e.a,e,true),b=station(e.b,e,false),over=loops.indexOf(e)
   let path=[]
   const p=(t)=>{
     const u=ease(t)
     if(over>=0){
       const sign=over%2?1:-1,level=track+.64+.46*Math.floor(over/2)
       const top=sign*(Z-.58),reach=e.loop?1.12:.55
       if(t<.3){
         const v=t/.3
         return [a[0]+reach*sin(v*PI*.72),mix(track,level,ease(v)),mix(a[2],top,ease(v))]
       }
       if(t>.7){
         const v=(1-t)/.3
         return [b[0]-reach*sin(v*PI*.72),mix(track,level,ease(v)),mix(b[2],top,ease(v))]
       }
       return [mix(a[0]+reach*sin(PI*.72),b[0]-reach*sin(PI*.72),(t-.3)/.4),level,top]
     }
     const bulge=e.lane*.41*sin(PI*t)**2
     return [mix(a[0],b[0],t),track+bulge*.26,mix(a[2],b[2],u)+bulge]
   }
   let routeLen=0
   const count=over<0?22:82
   for(let j=0;j<=count;j++){
     const c=p(j/count)
     if(j){const q=path.at(-1);routeLen+=hypot(c[0]-q[0],c[1]-q[1],c[2]-q[2])}
     c.d=routeLen;path.push(c)
   }
   e.pos=f=>{
     const d=f*routeLen,k=max(1,path.findIndex(pt=>pt.d>=d)),l=path[k-1],r=path[k]
     return [0,1,2].map(i=>mix(l[i],r[i],clamp((d-l.d)/max(.0001,r.d-l.d))))
   }
   for(const side of [-1,1]){
     const rail=path.map((pt,i)=>{
       const q=path[max(0,i-1)],s=path[min(count,i+1)],dx=s[0]-q[0],dz=s[2]-q[2],k=side*.133/max(.0001,hypot(dx,dz))
       return [pt[0]-dz*k,pt[1]-.199,pt[2]+dx*k]
     })
     tube(rail,e.heavy?.061:.044,e.dash?gun:chrome,small?6:10)
   }
   for(let j=.49;j<routeLen-.2;j+=max(.88,routeLen/(small?3:18))){
     const [x,y,z]=e.pos(j/routeLen),q=e.pos((j+.03)/routeLen),ang=Math.atan2(q[2]-z,q[0]-x)
     disc(x,.04,z,.13,.08,gun,.01,12)
     disc(x,.11,z,.067,y-.396,brass,.01,12)
     box(x,y-.321,z,.11,.106,.417,black,.03,.014,ang)
   }
 }
 for(const n of g.nodes){
   const {x,z,role,r}=n
   if(role==='wheel'){
     const R=r+.189,teeth=Math.round(R*29)
     // The token travels in the actual crank pocket. The smaller spur runs in counter-rotation.
     pedestal(x,z,R,.36)
     rigid(f=>[x,0,z,f.angle[n.i]],()=>{
       gear(0,.385,0,R,.115,teeth,brass)
       ring(0,.41,0,R-.115,R-.195,.193,gun,.012,N)
       for(let i=0;i<6;i++){
         const a=i*TAU/6
         box(.46*r*cos(a),.41,.46*r*sin(a),r*.91,.123,.142,brass,.036,.013,a)
         if(i!==3&&i!==0)screw(r*cos(a),.599,r*sin(a),.045,a)
       }
       disc(0,.40,0,.281,.18,brass,.024,N)
       ring(0,.58,0,.256,.19,.03,black,.008,N)
       ring(0,.61,0,.21,.135,.077,color(1+n.outs[0]?.b.ins.indexOf(n.outs[0])||1),.016,N)
       disc(0,.615,0,.129,.125,chrome,.013,6)
       disc(0,.739,0,.064,.005,gun,.002,12)
       for(const r of [-n.r,n.r]){
       disc(-r,.548,0,.245,.065,gun,.014,24)
       ring(-r,.608,0,.229,.178,.11,brushed,.012,28)
       ring(-r,.693,0,.232,.2,.032,brass,.008,28)
       }
     })
     if(!small)for(let j=0;j<=20;j++){
       const a=PI+PI*j/20,len=j%5===0?.11:.057
       box(x+(R+.086)*cos(a),.04,z+(R+.086)*sin(a),len,.012,.019,gun,.005,.002,a)
     }
     const a=(n.i%2?1:-1)*.63,sub=10,rad=R*sub/teeth,xx=x+cos(a)*(R+rad),zz=z+sin(a)*(R+rad)
     disc(xx,.05,zz,.23,.316,black,.02,18)
     rigid(f=>[xx,0,zz,-f.angle[n.i]*teeth/sub+a+PI/sub],()=>{
       gear(0,.38,0,rad,.116,sub,brushed)
       disc(0,.36,0,rad-.11,.152,gun,.013,20)
       screw(0,.51,0,.087)
     })
     // Sliding brake shoe contacts the rim exactly while the brake is engaged.
     const sx=x-R-.2
     box(sx,.07,z+.44,.31,.26,.4,black,.046,.02)
     rigid(f=>[sx+(f.lock[n.i]?.19:0),0,z+.44],()=>{
       box(0,.36,0,.3,.16,.3,red,.048,.02);box(-.04,.52,0,.042,.012,.22,bone,.01,.004)
     })
   }else if(n.wide){
     const span=n.span,join=role==='join',dir=join?-1:1
     const ports=join?n.ins:n.outs
     box(x,.042,z,1.48,.12,span+.17,black,.16,.032)
     box(x,.162,z,1.417,.28,span+.084,gun,.12,.026)
     box(x,.44,z,1.37,.159,span,role==='choice'?oxide:bone,.102,.032)
     for(const a of [-1,1])for(const b of [-1,1])screw(x+a*.538,.60,z+b*(span/2-.13),.057)
     for(const [i,e] of ports.entries()){
       const dz=port(n,e,!join),zz=z+dz
       box(x+dir*.395,.595,zz,.515,.026,.43,dark,.12,.009)
       for(const b of [-1,1])box(x+dir*.373,.616,zz+b*.174,.575,.052,.04,brushed,.016,.006)
       rigid(f=>[x+dir*.22,0,zz,0,null,1],()=>{
         disc(0,.622,0,.125,.04,gun,.009,16)
         disc(0,.661,0,.084,.021,color(1+i%5),.007,16)
       })
       rigid(f=>{
         const level=join?(f.ports[n.i]?.has(i)?1:0):role==='choice'?+(f.channel[n.i]===i):f.load[n.i]
         return [x+dir*.344,.476+.165*level,zz,0,level?dyes[1+i%5]:'69726a']
       },()=>{box(0,0,0,.067,.16,.352,['fffef7',.27],.026,.012)})
     }
     if(role==='choice'){
       disc(x-.22,.612,z,.33,.07,dark,.022,26)
       rigid(f=>[x-.22,0,z,Math.atan2(port(n,n.outs[f.channel[n.i]],true),.66)],()=>{
         box(.218,.714,0,.63,.082,.137,brass,.064,.014)
         disc(0,.699,0,.194,.116,red,.023,20)
         screw(0,.818,0)
         ball(.51,.813,0,.087,red,14)
       })
     }else{
       // A common interlock shaft. It withdraws only after the last port is satisfied.
       const px=x-dir*.235
       rigid(f=>[px-dir*.14*f.load[n.i],.717-.15*f.load[n.i],z],()=>{
         box(0,0,0,.18,.122,span-.12,brass,.05,.02)
         for(const b of [-1,1])screw(0,.124,b*(span*.5-.19),.052)
         box(0,.123,0,.133,.03,span*.33,join?black:red,.019,.007)
       })
       for(const side of [-1,1])box(px,.604,z+side*(span*.5-.25),.52,.109,.123,gun,.042,.014)
     }
   }else if(role==='feed'){
     pedestal(x,z,.696,.48)
     ring(x,.47,z,.663,.478,.222,brushed,.035,N)
     ring(x,.692,z,.61,.502,.038,brass,.008,N)
     rigid(f=>[x,.54-.14*f.load[n.i],z],()=>{
       disc(0,0,0,.47,.445,oxide,.04,N)
       disc(0,.372,0,.476,.129,red,.045,N)
       ring(0,.501,0,.247,.213,.008,bone,.003,N)
       box(0,.5,0,.083,.012,.24,bone,.035,.006)
     })
   }else{
     pedestal(x,z,.69,.38)
     spin(x,.375,z,[[.05,.01],[.64,.01],[.685,.16],[.685,.288],[.65,.338],[.56,.338],[.518,.28],[.405,.13],[.05,.076]],brass,N)
     disc(x,.395,z,.36,.061,black,.012,N)
     ring(x,.715,z,.644,.565,.018,gold,.008,N)
     rigid(f=>f.out[n.i]?[x,.656,z,0,dyes[f.out[n.i].col]]:null,()=>ball(0,0,0,bead,['ffffff',2],24))
   }
 }
 // Pool of moving workpieces. All colours and positions come from event state.
 const capacity=Math.min(256,Math.max(12,g.edges.length*2+g.nodes.length))
 for(let i=0;i<capacity;i++)rigid(f=>f.pellets[i],()=>ball(0,0,0,bead,['ffffff',2],small?12:22))
 return {...m.finish(),skip,X,Z,g}
}

export function pose(g,run,t){
 const snap=inspect(run,t)
 const angle=[],load=[],lock=[],channel=[],ports=[],pellets=[],out=[]
 function add(p,col,size=1){pellets.push([...p,0,dyes[col],size])}
 for(const n of g.nodes){
   const hist=run.controls.get(n.id)
   lock[n.i]=n.role==='wheel'&&atTime(hist,t,false)
   channel[n.i]=n.role==='choice'?atTime(hist,t,0)%n.outs.length:0
   angle[n.i]=load[n.i]=0
   if(n.role==='join')ports[n.i]=snap.gates.get(n)
 }
 for(const job of run.jobs){
   if(job.start>t)continue
   const n=job.n,i=n.i,v=phase(job,t)
   if(n.role==='wheel'){
     angle[i]+=v*PI
     if(t<job.end){
       const a=PI+v*PI
       add([n.x+n.r*cos(a),track,n.z+n.r*sin(a)],job.col)
     }
   }else if(t<job.end){
     load[i]=sin(v*PI)
     if(n.role==='out')add([n.x,mix(track,.66,ease(v)),n.z],job.col)
     if(n.role==='fork'||n.role==='choice'){
       for(const [k,e] of n.outs.entries())if(n.role==='fork'||channel[i]===k){
         const [x,y,z]=station(n,e,true)
         add([mix(n.x-.47,x,ease(v)),y,mix(n.z,z,ease(v))],1+k%5,.65+.35*ease(v))
       }
     }
     if(n.role==='join'&&v>.35)add([mix(n.x,n.x+.58,ease((v-.35)/.65)),track,n.z],0,clamp((v-.35)*4))
   }
 }
 for(const stage of snap.delivered)out[stage.n.i]=stage
 for(const b of snap.waiting){
   const [x,y,z]=station(b.n,b.n.ins[b.port],false)
   const p=ease(clamp((t-b.end+.225)/.225))
   add([mix(x,b.n.x,p),y,mix(z,b.n.z,p)],b.col,1-p*.6)
 }
 for(const trip of snap.moving)add(trip.e.pos(clamp((t-trip.start)/(trip.end-trip.start))),trip.col)
 return {angle,load,lock,channel,ports,pellets,out,snap}
}
