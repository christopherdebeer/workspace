// One indexed mesh. Part numbers select rigid poses, updated independently of the topology.
export const TAU=2*Math.PI
const {sin,cos,hypot,PI}=Math
const rgbCache=new Map()
export function rgb(hex){
 if(!rgbCache.has(hex))rgbCache.set(hex,[16,8,0].map(s=>((parseInt(hex,16)>>s)&255)/255))
 return rgbCache.get(hex)
}
const norm=([x,y,z])=>{const l=hypot(x,y,z)||1;return [x/l,y/l,z/l]}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export function mesh(){
 const vertices=[],indices=[],poses=[()=>[0,0,0,0]]
 let part=0,c=[1,1,1],metal=0
 function material(m){c=rgb(m[0]);metal=m[1]||0}
 function rigid(pose,build){
   const prev=part
   part=poses.length;poses.push(pose);build();part=prev
 }
 function vertex(x,y,z,nx,ny,nz){vertices.push(x,y,z,nx,ny,nz,c[0],c[1],c[2],metal,part)}
 function rect(i,j){indices.push(i,j,i+1,i+1,j,j+1)}
 // Sweep a closed cross section with paired bevels. Normals break at shoulders.
 function spin(x,y,z,profile,m,count=40){
   material(m)
   for(let j=1;j<profile.length;j++){
     const [r0,h0]=profile[j-1],[r1,h1]=profile[j],l=hypot(h1-h0,r1-r0)||1,n=(h1-h0)/l,ny=(r0-r1)/l
     let k=vertices.length/11
     for(let i=0;i<=count;i++){
       const a=TAU*i/count,u=cos(a),v=sin(a)
       vertex(x+u*r0,y+h0,z+v*r0,u*n,ny,v*n)
       vertex(x+u*r1,y+h1,z+v*r1,u*n,ny,v*n)
       if(i<count)rect(k,k+2)
       k+=2
     }
   }
 }
 function disc(x,y,z,r,h,m,b=.018,count=36){
   b=Math.min(r*.48,h*.45,b)
   spin(x,y,z,[[0,0],[r-b,0],[r,b],[r,h-b],[r-b,h],[0,h]],m,count)
 }
 function ring(x,y,z,outer,inner,h,m,b=.014,count=40){
   b=Math.min((outer-inner)*.45,h*.45,b)
   spin(x,y,z,[[inner+b,0],[outer-b,0],[outer,b],[outer,h-b],[outer-b,h],[inner+b,h],[inner,h-b],[inner,b],[inner+b,0]],m,count)
 }
 function ball(x,y,z,r,m,n=24){
   material(m)
   const rows=Math.ceil(n/2)
   for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
     const a=TAU*i/n,b=PI*j/rows,dx=cos(a)*sin(b),dy=cos(b),dz=sin(a)*sin(b)
     if(i<n&&j<rows){const k=vertices.length/11;rect(k,k+n+1)}
     vertex(x+r*dx,y+r*dy,z+r*dz,dx,dy,dz)
   }
 }
 // Rounded rectangular casting with a rolled lip and an inset bottom edge.
 function box(x,y,z,w,h,d,m,r=.04,b=.015,angle=0){
   material(m)
   r=Math.min(r,w*.499,d*.499);b=Math.min(h*.48,r*.94,b)
   const ca=cos(angle),sa=sin(angle),rows=[]
   const segments=r>.085?7:r>.02?3:1
   for(const [inset,dy,ny] of [[b,0,-1],[b*.25,b*.25,-.7],[0,b,0],[0,h-b,0],[b*.25,h-b*.25,.7],[b,h,1]]){
     const arr=[]
     for(let j=0;j<=4;j++)for(let i=0;i<=(j===4?0:segments);i++){
       const a=(j+i/segments)*PI/2,u=cos(a),v=sin(a),side=cos((j+.5)*PI/2)>0?1:-1,depth=sin((j+.5)*PI/2)>0?1:-1
       const xx=side*(w*.5-r)+u*(r-inset),zz=depth*(d*.5-r)+v*(r-inset)
       const s=Math.sqrt(1-ny*ny)
       arr.push(vertices.length/11)
       vertex(x+xx*ca-zz*sa,y+dy,z+zz*ca+xx*sa,(u*ca-v*sa)*s,ny,(v*ca+u*sa)*s)
     }
     const prev=rows.at(-1)
     if(prev)for(let i=1;i<arr.length;i++)rect(prev[i-1],arr[i-1])
     rows.push(arr)
   }
   for(const j of [0,5]){
     const row=rows[j],k=vertices.length/11
     vertex(x,y+(j?h:0),z,0,j?1:-1,0)
     for(let i=1;i<row.length;i++)indices.push(k,row[i-1],row[i])
   }
 }
 function tube(path,r,m,n=9){
   material(m)
   let ref=[0,1,0]
   for(let j=0;j<path.length;j++){
     const p=path[j],t=norm(sub(path[Math.min(path.length-1,j+1)],path[Math.max(0,j-1)]))
     if(Math.abs(t[0]*ref[0]+t[1]*ref[1]+t[2]*ref[2])>.998)ref=[1,0,0]
     const u=norm(cross(t,ref)),v=norm(cross(u,t));ref=v
     for(let i=0;i<=n;i++){
       const a=cos(TAU*i/n),b=sin(TAU*i/n)
       const dx=a*u[0]+b*v[0],dy=a*u[1]+b*v[1],dz=a*u[2]+b*v[2]
       const k=vertices.length/11
       vertex(p[0]+dx*r,p[1]+dy*r,p[2]+dz*r,dx,dy,dz)
       if(j<path.length-1&&i<n)rect(k,k+n+1)
     }
   }
 }
 function gear(x,y,z,r,h,num,m){
   // Extrude tooth outlines as annuli. A bevel facet along each outer tooth catches the light.
   material(m)
   const pitch=TAU*r/num,b=.012,inner=r-.67*pitch
   const pts=[]
   for(let i=0;i<num;i++)for(const [phase,dr] of [[-.5,-.16],[-.255,-.16],[-.15,.15],[.15,.15],[.255,-.16]]){
     const a=TAU*(i+phase)/num
     pts.push([cos(a),sin(a),r+dr*pitch])
   }
   for(let i=0;i<pts.length;i++){
     const p=pts[i],q=pts[(i+1)%pts.length]
     const [nx,,nz]=norm([q[1]*q[2]-p[1]*p[2],0,p[0]*p[2]-q[0]*q[2]])
     const k=vertices.length/11
     for(const u of [p,q]){
       const [a,d,R]=u
       const add=(s,t,l,j)=>vertex(x+a*s,y+t,z+d*s,l*nx,j,l*nz)
       add(inner,0,0,-1);add(R,0,0,-1)
       add(R,0,1,0);add(R,h-b,1,0)
       add(R,h-b,.707,.707);add(R-b,h,.707,.707)
       add(R-b,h,0,1);add(inner,h,0,1)
       vertex(x+a*inner,y+h,z+d*inner,-a,0,-d);vertex(x+a*inner,y,z+d*inner,-a,0,-d)
     }
     for(let j=0;j<10;j+=2)rect(k+j,k+10+j)
   }
 }
 return {count:()=>indices.length,rigid,disc,ring,ball,box,tube,spin,gear,finish:()=>({v:new Float32Array(vertices),i:new Uint32Array(indices),poses})}
}
