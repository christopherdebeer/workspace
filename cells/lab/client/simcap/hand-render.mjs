import {relief as artecRelief, sections as artecSections, thenar} from './artec-fit.mjs';
import {PUCK_V21, PARTS, PADS} from './puck.mjs';
// SIMCAP display-only anatomical skin and hardware. All positions in metres.
// Consumes the plant's actual pts, marker centre/axis/lateral and sites; never changes them.
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a), unit=a=>mul(a,1/Math.max(1e-12,norm(a))), mix=(a,b,t)=>add(mul(a,1-t),mul(b,t));
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), TAU=Math.PI*2;
const skin=[.61,.436,.372], estimate=[.65,.469,.38], nail=[.76,.52,.46], metal=[.77,.78,.79], north=[.84,.83,.79], south=[.76,.77,.78], sensor=[.15,.56,.59], ink=[.15,.24,.48], fabric=[.79,.79,.75], plastic=[.91,.91,.88];
const PALMAR=[.76,.552,.49], FLUSH=[.67,.385,.34];
const perFinger=[.0106,.0095,.0098,.00915,.00765];
function vertex(dst,p,n,c,m){const a=dst.data,i=dst.offset;a[i]=p[0];a[i+1]=p[1];a[i+2]=p[2];a[i+3]=n[0];a[i+4]=n[1];a[i+5]=n[2];a[i+6]=c[0];a[i+7]=c[1];a[i+8]=c[2];a[i+9]=m;
  if(dst.surface){
    const j=i/10*4;
    dst.surface[j]=c[3]??0; dst.surface[j+1]=c[4]??0;
    dst.surface[j+2]=c[5]??32; dst.surface[j+3]=c[6]??0;
  }
  dst.offset=i+10;}
function quad(dst,a,b,c,d,na,nb,nc,nd,col,mat){
  vertex(dst,a,na,col,mat);vertex(dst,b,nb,col,mat);vertex(dst,c,nc,col,mat);
  vertex(dst,a,na,col,mat);vertex(dst,c,nc,col,mat);vertex(dst,d,nd,col,mat);
}
// A ring of elliptical cross-sections; axes may change at every section.
function makeRings(sections,col,res,roundTip){
  const rings=sections.map(({p,u,v,rx,rz,fold=0,pad=0,flush=0,crease=0,along=0,joint=32})=>Array.from({length:res},(_,i)=>{
    const a=TAU*i/res,x=Math.cos(a),z=Math.sin(a);
    // Flesh compresses on the inside of a bent joint; the dorsal knuckle stretches.
    const pal=Math.max(0,z),dors=Math.max(0,-z),s=1-fold*.075*pal*pal;
    // (and over a bent joint the knuckle shows on the back)
    // Broad pulp and a flatter nail bed give the distal section different dorsal and volar silhouettes.
    const broad = x * (1 + .18*z*z);
    const crown = z * (1 + .22*x*x);
    const press=pal>0&&Math.abs(joint)<5?pal*pal*Math.exp(-((joint/1.75)**2)):0;
    const pos=add(p,add(mul(u,rx*broad*(1+fold*.055)),mul(v,rz*crown*s+pad*pal*pal-.00042*press-rz*(fold*.10-crease*.08)*dors*dors*dors)));
    const radial=unit(add(mul(u,x/Math.max(rx,1e-5)),mul(v,z/Math.max(rz,1e-5))));
    const tone=1-fold*(.15*pal*pal+.035*dors)-crease*.115*dors*dors;
    // (skin is paler and pinker on the palmar side, flushed at the tips and over the knuckles)
    const c=mix(mix(col,mix(col,PALMAR,.6),pal*pal),FLUSH,clamp(flush*(.55+.45*pal)+fold*.25*dors,0,.7));
    const tip=roundTip?clamp(rx/.004,0,1):1;
    const pigment=mul(mix(col,c,tip),tone); pigment.push(1000*rx*x,along,joint,z*tip);
    return [pos,radial,pigment];
  }));
  // Use surface derivatives, not purely radial normals, for the taper, cap and joint curves.
  for(let j=0;j<rings.length;j++)for(let k=0;k<res;k++){
    const r=rings[j][k],da=sub(rings[j][(k+1)%res][0],rings[j][(k+res-1)%res][0]);
    const ds=sub(rings[Math.min(j+1,rings.length-1)][k][0],rings[Math.max(j-1,0)][k][0]);
    const n=unit(cross(ds,da));
    if(norm(n)>.5){
      if(roundTip && j>=rings.length-4){
        const axis=unit(cross(sections[j].v,sections[j].u));
        r[1]=unit(mix(dot(n,axis)<0?mul(n,-1):n,axis,clamp(1-sections[j].rx/.003,0,1)));
        continue;
      }
      const edge=j===0?0:j===1?.45:1;
      r[1]=unit(mix(r[1],dot(n,r[1])<0?mul(n,-1):n,edge));
    }
  }
  return rings;
}
function sweep(dst,sections,col,mat=0,res=16,roundTip=false,rings=makeRings(sections,col,res,roundTip)){
  for(let j=0;j<rings.length-1;j++)for(let k=0;k<res;k++){
    const l=(k+1)%res,[a,na,ca]=rings[j][k],[b,nb,cb]=rings[j][l],[c,nc,cc]=rings[j+1][l],[d,nd,cd]=rings[j+1][k];
    // Do not interpolate through a fictitious joint where the nearest crease changes.
    let topC=cc,topD=cd;
    if(ca[5]>0 && cc[5]<0){
      topC=cc.slice();topD=cd.slice();
      topC[5]=topD[5]=ca[5]+cc[4]-ca[4];
    }
    vertex(dst,a,na,ca,mat);vertex(dst,c,nc,topC,mat);vertex(dst,b,nb,cb,mat);
    vertex(dst,a,na,ca,mat);vertex(dst,d,nd,topD,mat);vertex(dst,c,nc,topC,mat);
  }
  // Close the minute tip aperture left by the minimum section radius.
  const tip=rings[rings.length-1];
  for(let k=1;k+1<res;k++)for(const v of [tip[0],tip[k+1],tip[k]])vertex(dst,...v,mat);
}
function ellipsoid(dst,p,u,v,w,rx,ry,rz,col,mat=0,res=16,rows=10){
  const at=(j,k)=>{
    const t=Math.PI*j/rows,a=TAU*k/res,x=Math.sin(t)*Math.cos(a),y=Math.cos(t),z=Math.sin(t)*Math.sin(a);
    return [add(p,add(mul(u,rx*x),add(mul(v,ry*y),mul(w,rz*z)))),unit(add(mul(u,x/rx),add(mul(v,y/ry),mul(w,z/rz)))),typeof col==='function'?col(x,y,z):col];
  };
  for(let j=0;j<rows;j++)for(let k=0;k<res;k++){
    const [a,na,ca]=at(j,k),[b,nb,cb]=at(j,k+1),[c,nc,cc]=at(j+1,k+1),[d,nd,cd]=at(j+1,k);
    vertex(dst,a,na,ca,mat);vertex(dst,b,nb,cb,mat);vertex(dst,c,nc,cc,mat);vertex(dst,a,na,ca,mat);vertex(dst,c,nc,cc,mat);vertex(dst,d,nd,cd,mat);
  }
}
// One continuous cross-sectional palm surface, including broad thenar/hypothenar pads.
// All dimensions are visual estimates; joint centres and physical plant remain unchanged.
const palmRows=[[-.047,-.003,.0001,.0001],[-.046,-.003,.024,.014],[-.035,-.003,.026,.014],[-.024,-.003,.025,.0125],[-.012,-.002,.029,.013],[.002,-.002,.034,.013],[.018,-.003,.039,.0135],[.034,-.001,.039,.0125],[.046,.001,.037,.0110],[.054,.001,.035,.0100],[.060,-.001,.030,.0082],[.065,-.004,.021,.0062],[.070,-.005,.0001,.0001]];
// With a forearm (the stage): the palm's heel runs on into the wrist and forearm instead of closing.
const armRows=[[-.205,-.004,.0001,.0001],[-.20,-.004,.034,.0215],[-.16,-.004,.032,.0205],[-.12,-.0042,.0295,.019],[-.09,-.0043,.0272,.0172],[-.07,-.004,.0258,.016],[-.056,-.0035,.0248,.0152],...palmRows.slice(2)];
function palmProfile(y,rows=palmRows){
  let j=0;while(j<rows.length-2&&y>rows[j+1][0])j++;
  const a=rows[j],b=rows[j+1],u=clamp((y-a[0])/(b[0]-a[0]),0,1);
  return [a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u,a[3]+(b[3]-a[3])*u];
}
// (the metacarpal heads under the back of the hand, and the extensor tendons that run from them to the wrist)
const knuckles=[[-.024,.058],[-.006,.064],[.012,.061],[.028,.052]];
function dorsum(x,y){
  let k=0;
  for(const [kx,ky] of knuckles){
    k+=.0024*Math.exp(-(((x-kx)/.0068)**2+((y-ky)/.0085)**2));
    const ax=-.004,ay=-.04,dx=kx-ax,dy=ky-ay,t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1),d=Math.hypot(x-ax-t*dx,y-ay-t*dy);
    k+=.00115*Math.exp(-((d/.0022)**2))*clamp((y+.04)/.03,0,1)*(1-clamp((y-.045)/.012,0,1));
  }
  return k;
}
function palmPoint(y,a,rows=palmRows){
  const [cx,rx,rz]=palmProfile(y,rows),x=cx+rx*Math.cos(a),v=Math.sin(a);
  // Flesh pads are smooth changes to the cross-section instead of intersecting ellipsoids.
  const bump=(xc,yc,sx,sy)=>Math.exp(-(((x-xc)/sx)**2+((y-yc)/sy)**2));
  const pad=v>0?(.0070*bump(-.021,.014,.017,.026)+.0045*bump(.024,.017,.014,.027)):0;
  // Four metacarpal fat pads merge into the distal transverse arch.
  let relief=pad;
  if(v>0){
    for(const [kx,ky] of knuckles) relief+=.0028*bump(kx,ky-.009,.008,.010);
    relief-=.0022*bump(.002,.020,.015,.022);
  }
  const z=rz*v+relief*v*v-(v<0?dorsum(x,y)*v*v:0);
  return [x,y,z];
}
function palmNormal(y,a,rows=palmRows){
  const eps=.0002,da=.006,lo=rows[0][0]+.00001,hi=rows[rows.length-1][0]-.00001;
  const dy=sub(palmPoint(Math.min(hi,y+eps),a,rows),palmPoint(Math.max(lo,y-eps),a,rows)),dtheta=sub(palmPoint(y,a+da,rows),palmPoint(y,a-da,rows));
  return unit(cross(dy,dtheta));
}
function palmSurface(dst,col,forearm=false,around=40){
  const table=forearm?armRows:palmRows,lo=table[0][0]+.0001,hi=table[table.length-1][0]-.0001;
  // Closely-spaced rows retain a smooth silhouette across the hand.
  const rows=table.flatMap((r,i)=>i===table.length-1?[r[0]]:[r[0],(2*r[0]+table[i+1][0])/3,(r[0]+2*table[i+1][0])/3]);
  // (palmar skin paler and pinker, the thenar and hypothenar pads flushed, the knuckles a little red)
  const colour=(p,a)=>{
    const v=Math.sin(a),pal=Math.max(0,v),pads=Math.exp(-(((p[0]+.021)/.017)**2+((p[1]-.014)/.026)**2))+Math.exp(-(((p[0]-.024)/.014)**2+((p[1]-.017)/.027)**2));
    const kn=v<0?dorsum(p[0],p[1])/.0024:0;
    return mix(mix(col,mix(col,PALMAR,.6),pal*pal),FLUSH,clamp(.35*pads*pal+.3*kn,0,.6));
  };
  const surface=(y,k)=>{const a=k*TAU/around,p=palmPoint(y,a,table);return [p,palmNormal(clamp(y,lo,hi),a,table),colour(p,a)];};
  for(let j=0;j<rows.length-1;j++)for(let k=0;k<around;k++){
    const [a,na,ca]=surface(rows[j],k),[b,nb,cb]=surface(rows[j],k+1),[c,nc,cc]=surface(rows[j+1],k+1),[d,nd,cd]=surface(rows[j+1],k);
    vertex(dst,a,na,ca,5);vertex(dst,b,nb,cb,5);vertex(dst,c,nc,cc,5);vertex(dst,a,na,ca,5);vertex(dst,c,nc,cc,5);vertex(dst,d,nd,cd,5);
  }
}
// Artec Group Inc., Hand (CC BY 3.0). See artec-fit.mjs for the adapted data.
// The two rest-palm fields are signed z offsets at 2.5 mm intervals, 1/32 mm units.
// Sample before computing normals and attachment loops, only on a static cache miss.
const palmOffsets=Int8Array.from(atob(artecRelief),c=>c.charCodeAt(0));
function fitPalm(p,side){
  const x=p[0]*400+16,y=p[1]*400+6;
  if(x<0||x>=32||y<0||y>=32)return p;
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
  const k=(side>0?0:33*33)+j*33+i,a=palmOffsets;
  const dz=(1-v)*((1-u)*a[k]+u*a[k+1])+v*((1-u)*a[k+33]+u*a[k+34]);
  p[2]+=dz*(side>0?1.05:1.08)/32000;
  return p;
}

// Interpolate in bone coordinates. Retain the model's joint folds, nail bed
// and contact patch. The scan never contributes a pose or a marker position.
function fitSection(sec,i,t,contact){
  if(!(t>=.5&&t<2.25))return;
  const q=(t-.5)*8,k=Math.floor(q),u=q-k;
  const a=artecSections[i][k],b=artecSections[i][k+1];
  const start=i===0?1.04:.76;
  const fade=clamp((t-start)/.22,0,1)*clamp((2.25-t)/.48,0,1)*clamp((contact-2)/6,0,1);
  const rx=(a[0]+u*(b[0]-a[0]))*.001,rz=(a[1]+u*(b[1]-a[1]))*.001;
  sec.rx+=fade*.64*clamp(rx-sec.rx,-.0009,.00135);
  sec.rz+=fade*.58*clamp(rz-sec.pad*.5-sec.rz,-.0009,.00145);
}

// Pose-dependent palmar soft tissue. All profiles below are in millimetres.
// Rest fullness, thumb opposition, ulnar cupping, common grip and four local
// pads. The shallow trough between the two heels stays open as they rise.
function padProfile(x,y){
  const bell=(a,b)=>Math.exp(-a*a-b*b);
  const heel=bell((x-23+.14*(y-10))/13,(y-11)/26);
  const thumb=bell((x+18+.16*(y-10))/14,(y-12)/23);
  const line=x+7-.17*(y-8)+.016*(y-8)**2;
  const fold=bell(line/4.7,(y-12)/22);
  const hollow=bell((x-3)/14,(y-19)/17);
  const outer=bell((x-30+.08*(y-25))/13,(y-23)/24);
  const bank=bell((x-2)/32,(y-44+.10*x+.005*x*x)/9);
  const blend=clamp((y+22)/13,0,1)*clamp((59-y)/13,0,1);
  const pads=[
    3.3*heel+2.8*thumb-.95*fold-1.2*hollow+1.35*bank,
    3.2*thumb-2.45*fold+1.5*bell((x+20)/13,(y-31)/13),
    3.9*heel+3.7*outer,
    2.7*bank-2.35*hollow-.75*bell((y-35+.14*x)/3.8,x/26)
  ];
  for(const [kx,ky] of knuckles)pads.push(4.7*bell((x-1000*kx)/10,(y-1000*ky+12)/9));
  return pads.map(a=>a*blend);
}
function palmDrive(fingers){
  const bends=fingers.slice(1).map(f=>clamp((unit(sub(f.pts[1],f.pts[0]))[2]-.035)/.90,0,1));
  const thumb=fingers[0].pts;
  // Distinguish lift from the sweep across the palm. Use the actual chain
  // after contact correction, independent of marker clocking and pose labels.
  const axis=thumb.length===4?unit(sub(thumb[1],thumb[0])):[-.64,.76,.16];
  const lift=clamp((axis[2]-.16)/.81,0,1);
  const swing=clamp((axis[0]+.64)/.55,0,1);
  const opposition=lift*(.36+.64*swing);
  const index=fingers[1].pts;
  const gap=norm(sub(thumb[1],mix(index[0],index[1],.25)));
  const gather=clamp((.048-gap)/.025,0,1);
  const press=thumb.length===4?clamp((axis[1]-.72)/.145,0,1):0;
  const grip=bends.reduce((a,b)=>a+b,0)*.25, cup=.36*bends[2]+.64*bends[3];
  return {pads:[1,opposition,cup,grip,...bends],opposition,grip,cup,lift,swing,gather,press};
}

// Cache the displacement and its slopes once per unique vertex. Move each
// copied triangle corner and its matching attachment by the same amount.
function preparePads(out,openings){
  const records=[], lookup=new Map(),a=out.data;
  function register(x,y,z){
    if(y<-.022||y>.059||z<=0)return null;
    const key=[x,y,z].map(t=>Math.round(t*1e7)).join();
    if(lookup.has(key))return lookup.get(key);
    const u=x*1000,v=y*1000;
    const f=padProfile(u,v),lo=padProfile(u-.5,v),hi=padProfile(u+.5,v);
    const near=padProfile(u,v-.5),far=padProfile(u,v+.5);
    const edge=clamp(z/.009,0,1);
    const basis=new Float32Array(24);
    for(let j=0;j<8;j++){
      basis[j]=.001*edge*f[j];
      basis[j+8]=edge*(hi[j]-lo[j]);
      basis[j+16]=edge*(far[j]-near[j]);
    }
    // The crease rides inwards as the thenar muscles shorten. Cache
    // the shear and its two slopes for normal transport, in rest space.
    const dx=(u+11)/15,dy=(v-13)/19;
    const roll=.0058*Math.exp(-dx*dx-dy*dy)*edge;
    const record={basis,corners:[],dx:roll,du:-2000*dx*roll/15,dv:-2000*dy*roll/19};
    lookup.set(key,record);records.push(record);
    return record;
  }
  for(let i=0;i<out.offset;i+=10)register(a[i],a[i+1],a[i+2])?.corners.push(i);
  // At very small opening angles, the inside of the web yields
  // toward the index metacarpal to give the approaching thumb room.
  const yields=[];
  for(let i=0;i<out.offset;i+=10){
    const x=a[i]*1000,y=a[i+1]*1000,z=a[i+2]*1000;
    if(x>=-14||y<20||y>56)continue;
    const u=clamp((-x-14)/19,0,1),v=clamp((y-20)/16,0,1)*clamp((56-y)/11,0,1);
    yields.push(i,u*u*(3-2*u)*v*v*(3-2*v),clamp(z/10,0,1));
  }
  openings.yields=yields;
  openings.records=records;
  return openings;
}
// Tip the hypothenar edge towards the fingers, including the silhouette.
// The rotation dies away below the finger roots and at the wrist.
function cupEdge(a,i,roll){
  const x=a[i],y=a[i+1],z=a[i+2];
  if(x<.007||y<-.016||y>.045)return;
  const d=clamp((x-.007)/.023,0,1),v=(y+.016)/.061;
  const angle=roll*d*d*(3-2*d)*16*v*v*(1-v)*(1-v);
  const sn=Math.sin(angle),cs=Math.cos(angle);
  a[i]=.007+(x-.007)*cs-z*sn;
  a[i+2]=(x-.007)*sn+z*cs;
  const nx=a[i+3],nz=a[i+5];
  a[i+3]=nx*cs-nz*sn;
  a[i+5]=nx*sn+nz*cs;
}
function movePads(out,openings,drive){
  const a=out.data;
  for(const r of openings.records){
    let dz=0,gx=0,gy=0;
    for(let j=0;j<8;j++){
      dz+=r.basis[j]*drive.pads[j];gx+=r.basis[8+j]*drive.pads[j];gy+=r.basis[16+j]*drive.pads[j];
    }
    const roll=drive.opposition;
    const dx=r.dx*roll,du=1+r.du*roll,dv=r.dv*roll;
    for(const k of r.corners){
      a[k]+=dx;a[k+2]+=dz;
      // Apply the inverse transpose of the local x/z deformation.
      const x=(a[k+3]-gx*a[k+5])/du,y=a[k+4]-gy*a[k+5]-dv*x,z=a[k+5];
      const inv=1/Math.max(1e-8,Math.sqrt(x*x+y*y+z*z));
      a[k+3]=x*inv;a[k+4]=y*inv;a[k+5]=z*inv;
    }
  }
  const {press}=drive;
  if(press>0){
    const list=openings.yields;
    for(let j=0;j<list.length;j+=3){
      const k=list[j],w=list[j+1]*press;
      a[k]+=.006*w;
      a[k+2]-=.006*w*list[j+2];
    }
  }
  if(drive.cup>0)for(let k=0;k<out.offset;k+=10)cupEdge(a,k,.195*drive.cup);

}

// A shared boundary at the four finger webs and a radial opening for the thumb.
// Each opening is lofted onto a section of its own moving digit.
// The palm, knuckle bridges and first shaft rows now have common edges.
// Relax those vertices as one surface. Cache only connectivity, in local
// triangle offsets, so adding a ring or changing the pose cannot move a seam.
const neighbourhoods=new Map();
function softenJunctions(a,parts){
  const key=parts.map(([s,e])=>e-s).join('/');
  let patch=neighbourhoods.get(key);
  if(!patch){
    const ids=new Map(),vertices=[],faces=[];
    for(let part=0;part<parts.length;part++){
      const [s,end,fade]=parts[part];
      for(let i=s;i<end;i+=10){
        const xyz=a[i]+','+a[i+1]+','+a[i+2];
        let id=ids.get(xyz);
        if(id==null){
          id=vertices.length;ids.set(xyz,id);
          vertices.push({copies:[],neighbours:new Set(),weight:0});
        }
        const v=vertices[id];
        v.copies.push(part,i-s);
        const w=part===0?clamp((a[i+1]+.035)/.030,0,1)*.42:
          i<fade?1:i<fade+(end-fade)/2?.4:0;
        v.weight=Math.max(v.weight,w);
        faces.push(id);
      }
    }
    for(let k=0;k<faces.length;k+=3)for(let j=0;j<3;j++){
      const x=faces[k+j],y=faces[k+(j+1)%3];
      vertices[x].neighbours.add(y);vertices[y].neighbours.add(x);
    }
    for(const v of vertices)v.neighbours=Array.from(v.neighbours);
    const buffer=()=>new Float32Array(6*vertices.length);
    patch={vertices,one:buffer(),two:buffer()};
    neighbourhoods.set(key,patch);
  }
  const {vertices,one,two}=patch;
  for(let j=0;j<vertices.length;j++){
    const c=vertices[j].copies,k=parts[c[0]][0]+c[1];
    for(let d=0;d<6;d++)one[j*6+d]=a[k+d];
  }
  let from=one,to=two;
  for(let pass=0;pass<4;pass++){
    for(let j=0;j<vertices.length;j++){
      const {neighbours,weight}=vertices[j],i=j*6;
      let x=0,y=0,z=0,u=0,v=0,w=0;
      for(let h=0;h<neighbours.length;h++){
        const k=neighbours[h]*6;
        x+=from[k];y+=from[k+1];z+=from[k+2];u+=from[k+3];v+=from[k+4];w+=from[k+5];
      }
      const f=1/neighbours.length,g=.56*weight,b=.73*weight;
      to[i]=from[i]+g*(x*f-from[i]);
      to[i+1]=from[i+1]+g*(y*f-from[i+1]);
      to[i+2]=from[i+2]+g*(z*f-from[i+2]);
      to[i+3]=from[i+3]+b*(u*f-from[i+3]);
      to[i+4]=from[i+4]+b*(v*f-from[i+4]);
      to[i+5]=from[i+5]+b*(w*f-from[i+5]);
    }
    const swap=from;from=to;to=swap;
  }
  for(let j=0;j<vertices.length;j++){
    const {copies,weight}=vertices[j],k=j*6;
    if(!weight)continue;
    const x=from[k+3],y=from[k+4],z=from[k+5],f=1/Math.max(1e-6,Math.sqrt(x*x+y*y+z*z));
    for(let h=0;h<copies.length;h+=2){
      const i=parts[copies[h]][0]+copies[h+1];
      a[i]=from[k];a[i+1]=from[k+1];a[i+2]=from[k+2];
      a[i+3]=x*f;a[i+4]=y*f;a[i+5]=z*f;
    }
  }
}

function joinedPalm(dst, col, forearm, res) {
  const half=res/2, columns=4*half, rows=forearm?armRows:palmRows;
  const webs=[-.035,-.015,.003,.020,.035], heights=[.050,.060,.064,.058,.046];
  const levels=[...rows.filter(r=>r[0]<-.012).map(r=>r[0]),-.012,-.004,.004,.012,.020,.028,.036,.042,.048,.054,.060];
  // Resolve the dorsal tendons and the wrist without changing the attachment edges.
  if(res>=20) for(let j=levels.length-1;j>0;j--){
    const a=levels[j-1],b=levels[j];
    if(a>=-.09)levels.splice(j,0,(a+b)/2);
  }
  const thumbLow=levels.indexOf(-.012),thumbHigh=levels.indexOf(.036),cut=Math.round(half*1.82),dorsalCut=Math.round(half*.5);
  const restSurface=(j,k,side)=>{
    const digit=Math.min(3,Math.floor(k/half)),u=(k-digit*half)/half;
    const span=(1-Math.cos(Math.PI*u))/2;
    const topX=webs[digit]+(webs[digit+1]-webs[digit])*span;
    const topY=heights[digit]+(heights[digit+1]-heights[digit])*span+.003*Math.sin(Math.PI*u);
    const y0=levels[j], blend=clamp((y0-.028)/.032,0,1);
    // The thumb-index web starts higher along the index metacarpal and
    // thins to a free edge. Pin its ends at the finger roots and wrist.
    const fan=.0034*Math.exp(-((k/(.75*half))**2)-(((y0-.036)/.013)**2))*(1-blend);
    const y=y0+blend*(topY-.060)+fan, profile=palmProfile(Math.min(y0,.043),rows);
    const fraction=k/columns,angle=Math.PI*(1-fraction);
    // Fill the little-finger side of the palm up to the outer attachment.
    const border=clamp((topX-.021)/.014,0,1);
    const outer=.0027*border*border*clamp((y0-.034)/.020,0,1);
    // Round the thenar attachment into an arc at the heel and index.
    const edge=k/half-1.82;
    const arc=side>0&&k>0&&k<columns&&j<top?.008*Math.exp(-((edge/.85)**2))*(Math.exp(-(((y+.012)/.017)**2))+.85*Math.exp(-(((y-.036)/.011)**2))):0;
    // Taper the radial corner into the first web. Otherwise an exposed lip
    // remains at the original cutout as the thumb swings across the palm.
    const hollow=.0035*Math.exp(-((k/(.68*half))**2)-(((y0-.036)/.011)**2))*(1-blend);
    const x=(profile[0]+profile[1]*Math.cos(angle))*(1-blend)+topX*blend+outer-arc+hollow;
    const a=side>0?angle:-angle;
    const base=palmPoint(Math.min(y0,.043),a,rows);
    const kn=Math.sin(Math.PI*u);
    const tendon=Math.exp(-(((x+.004-.045*y)/.0035)**2))+.63*Math.exp(-(((x-.009+.06*y)/.0045)**2));
    const wrist=Math.exp(-(((y+.041)/.032)**2))*tendon*base[2]*.075;
    // Keep the transverse arch full until the last few mm of the webs.
    const inner=clamp((.034-Math.abs(topX))/.008,0,1);
    const arch=side<0?inner:.96*inner;
    const web=blend**(4+4*arch);
    const contour=kn**(1-.28*arch);
    const crown=Math.exp(-(((y-topY+.006)/.009)**2));
    const z=base[2]*(1-web)+side*.0092*contour*web+wrist*(1-web)+
      side*kn*kn*crown*(1-web)*.0021*(1-arch);
    if(side>0 && y<.022 && y>-.04){
      // Two rounded heel pads with a shallow central hollow. Fade at the wrist.
      const bump=(cx,cy,w,h)=>Math.exp(-(((x-cx)/w)**2+((y-cy)/h)**2));
      const heel=.0048*bump(-.018,-.003,.015,.020)+.0042*bump(.019,-.006,.013,.021)
                 -.0018*bump(.001,.003,.011,.015)-.0014*bump(.004,-.020,.029,.004);
      const fade=clamp((.022-y)/.014,0,1)*clamp((y+.040)/.014,0,1);
      return [x,y,z+heel*fade*Math.sin(angle)**2];
    }
    return [x,y,z];
  };
  const surface=(j,k,side)=>{
    // Preserve the registration loops so the minimum-travel seam cannot re-index
    // when the thumb turns across the palm or two adjacent fingers separate.
    const p=restSurface(j,k,side);
    // The two palm sheets have a common edge. Taper the scan relief
    // into it and keep the perimeter exactly coincident at every LOD.
    if(k===0||k===columns){p[2]=0;return p;}
    if(j===top && k%half===0)p[2]=0;
    if(j===top || (j>=thumbLow && j<=thumbHigh && k<=(side>0?cut:dorsalCut)))return p;
    const z=p[2];
    fitPalm(p,side);
    p[2]=z+(p[2]-z)*clamp(Math.abs(z)/.005,0,1);
    return p;
  };
  const top=levels.length-1,openings=[];
  for(let digit=0;digit<4;digit++){
    const loop=[];
    for(let k=0;k<half;k++)loop.push(surface(top,digit*half+k,1));
    for(let k=half;k>0;k--)loop.push(surface(top,digit*half+k,-1));
    openings.push(loop);
  }
  const thumb=[];
  for(let k=cut;k>0;k--)thumb.push(surface(thumbLow,k,1));
  for(let k=0;k<dorsalCut;k++)thumb.push(surface(thumbLow,k,-1));
  for(let j=thumbLow;j<thumbHigh;j++)thumb.push(surface(j,dorsalCut,-1));
  for(let k=dorsalCut;k>0;k--)thumb.push(surface(thumbHigh,k,-1));
  for(let k=0;k<cut;k++)thumb.push(surface(thumbHigh,k,1));
  for(let j=thumbHigh;j>thumbLow;j--)thumb.push(surface(j,cut,1));
  const corner=new Map(),heel=[];
  const key=p=>p.map(v=>Math.round(v*1e7)).join();
  for(const side of [-1,1]){
    const grid=levels.map((_,j)=>Array.from({length:columns+1},(_,k)=>{
      const p=surface(j,k,side);
      const dx=sub(surface(j,Math.min(columns,k+1),side),surface(j,Math.max(0,k-1),side));
      const dy=sub(surface(Math.min(top,j+1),k,side),surface(Math.max(0,j-1),k,side));
      const n=unit(mul(cross(dx,dy),side));
      if(k===0||k===columns){
        const sign=k===0?-1:1;
        const tangent=unit([sign*dy[1],-sign*dy[0],0]);
        n[0]=tangent[0];n[1]=tangent[1];n[2]=0;
      }
      return [p,n];
    }));
    heel.push(...(side>0?grid[0]:grid[0].slice(1,-1).reverse()));
    for(let j=0;j<top;j++)for(let k=0;k<columns;k++){
      if(k<(side>0?cut:dorsalCut)&&j>=thumbLow&&j<thumbHigh)continue;
      const a=grid[j][k],b=grid[j][k+1],c=grid[j+1][k+1],d=grid[j+1][k];
      for(const v of side>0?[a,b,c,a,c,d]:[a,c,b,a,d,c]){
        if(j===top-1||j>=thumbLow-1&&j<=thumbHigh&&k<=cut)corner.set(key(v[0]),dst.offset);
        vertex(dst,v[0],v[1],col,5);
      }
    }
  }
  for(let k=1;k+1<heel.length;k++)for(const v of [heel[0],heel[k+1],heel[k]])vertex(dst,v[0],v[1],col,5);
  const loops=[thumb,...openings].map(points=>({corners:points.map(p=>corner.get(key(p)))}));
  // Keep the seam a fixed distance round the web from its radial edge.
  // Re-solving this discrete correspondence every pose makes the mound jump.
  loops[0].seam=cut+2*dorsalCut+thumbHigh-thumbLow+Math.round(.14*half);
  return preparePads(dst,loops);
}
function palmWebs(dst,fingers,col){
  // Narrow soft tissue at the finger webs; keep these inside the main silhouette.
  for(let i=1;i<4;i++){
    const a=mix(fingers[i].pts[0],fingers[i].pts[1],.10),b=mix(fingers[i+1].pts[0],fingers[i+1].pts[1],.10),u=unit(sub(b,a)),v=unit(sub([0,1,0],mul(u,u[1]))),w=unit(cross(u,v));
    ellipsoid(dst,mix(a,b,.5),u,v,w,norm(sub(b,a))*.53,.0075,.0044,col,0,14,8);
  }
}

// The seam and MCP stay on their shared loops. The heel rolls medially
// and the skin gathers along the proximal edge of the thenar crease.
function shapeThenar(p,start,r,n,t,j,drive,q){
  const {opposition:oppose,grip,lift,swing,gather,press}=drive;
  const x=start[0]*1000,y=start[1]*1000;
  const pad=Math.sin(Math.PI*t)**1.55;
  const front=Math.max(0,n[2]),side=Math.max(0,-n[0]);
  const mound=(thenar[j]-thenar[12])*.45;
  const medial=clamp((x+30)/18,0,1);
  const base=clamp((36-y)/20,0,1);
  // Transfer fullness from the outer heel into the shortening belly.
  const belly=Math.exp(-(((q-.41)/.105)**2));
  const roll=pad*belly*oppose;
  p[2]+=.001*pad*((7.5+mound-3.5*lift)*front*(.22+.78*base)+1.5*side);
  p[0]+=.001*pad*((2+8*oppose)*medial*base-(3.5+.32*mound+grip)*side);
  p[1]-=.001*pad*(front-2*side)*base;
  p[0]+=.0042*roll+.0018*lift*pad*side;
  p[1]+=.0048*roll;
  p[2]+=.0028*roll-.0024*pad*side*lift;

  // First web. Turn down from the index before rising onto the thumb.
  // A shallow U opens under stretch and deepens when the two rays close.
  const edge=Math.sin(Math.PI*(q-.98));
  const web=Math.exp(-10*edge*edge);
  const arch=4*t*(1-t)*web;
  const radial=Math.sin(TAU*(q-.96));
  const release=clamp((y-18)/16,0,1)*clamp((-x-13)/15,0,1);
  const w=release*release*(3-2*release);
  // Turn the fold toward the index when the thumb sweeps in.
  const tuck=arch*(.28*lift+.35*swing+.37*gather);
  const fold=Math.exp(-(((t-.49-.16*radial)/.145)**2));
  p[0]+=(start[0]+(r[0]-start[0])*t-p[0])*w+.001*arch*(-1+6*radial-4*(1-t)**3);
  p[1]+=(start[1]+(r[1]-start[1])*t-p[1])*w-.001*arch*(2+2*lift+gather-2*radial+4*(1-t)**3);
  p[2]+=(start[2]+(r[2]-start[2])*t-p[2])*w+.001*arch*(1-lift);
  // The web draws up on the index side while its free edge turns
  // over. The small transverse fold fades into the back of the hand.
  const ridge=Math.exp(-(((q-.856)/.085)**2))*pad*lift;
  p[0]+=.0017*ridge*Math.exp(-(((t-.48+.95*(q-.85))/.125)**2));
  p[1]+=.0018*ridge-.0022*fold*tuck;
  p[2]+=.0016*tuck*(2*t-1);
  p[2]+=.003*press*pad*Math.exp(-(((q-.15)/.09)**2));
}

function finger(dst,f,i,col,hardware=true,detail=1,opening=null){
  const pts=f.pts.map(p=>p.slice()), r=perFinger[i]||.007;
  const t0=unit(sub(pts[1],pts[0]));
  // Thumb pronation: recover its actual flexion plane from the corrected bone chain.
  // Do not use a rotated ring marker to determine the skin frame.
  const v2=i===0&&pts.length===4;
  const bendAxis=v2?cross(t0,unit(sub(pts[2],pts[1]))):[0,0,0];
  const distalAxis=v2?cross(unit(sub(pts[2],pts[1])),unit(sub(pts[3],pts[2]))):[0,0,0];
  const thumbAxis=norm(bendAxis)>.005?bendAxis:distalAxis;
  const flat=norm([t0[1],-t0[0],0])>.001?unit([t0[1],-t0[0],0]):[1,0,0];
  const lat=v2&&norm(thumbAxis)>.005?unit(thumbAxis):flat;
  const sections=[], N=pts.length-1;
  // Roll the thumb pulp towards the index. The nail follows the same skin
  // frame, leaving the marker and its original lateral basis untouched.
  const roll=(u,v,w)=>v2?sub(mul(u,Math.cos(w)),mul(v,Math.sin(w))):u;
  const thumbRoll=.405;
  const thumbAxisDistal=v2?unit(sub(pts[3],pts[2])):null;
  const invThumbLength=v2?1/Math.max(1e-6,norm(sub(pts[3],pts[2]))):0;
  // A v2 thumb carries its metacarpal (four points); it is drawn thicker, as the thenar mass around it.
  const radii=i===0?(pts.length===4?[1.22,1.05,.86,.72]:[1,.83,.71]):[1,.94,.812,.707];
  // Skin width is independent of the segment lengths and the authored magnet frame.
  // Keep pulp at the tips while relieving the shafts below the first joints.
  const shaftScale=[1,.995,.946,.973,.914][i]??1;
  if(i>0){radii[2]=.807;radii[3]=.778;}
  const proximalWidth=u=>shaftScale+.04*(1-u)-(i===2?.028:.012)*clamp((.80-u)/.22,0,1);
  // Rounded joint transition: a quadratic fillet inside the 2 mm visual envelope.
  let bone=0;
  const append=(p,t,rx,rz,fold=0,pad=0,flush=0,crease=0)=>{const base=unit(sub(lat,mul(t,dot(lat,t))));
    const twist=v2?clamp((dot(sub(p,pts[2]),thumbAxisDistal)*invThumbLength+.14)*2.3,0,1):0;
    const u=v2?roll(base,cross(base,t),thumbRoll*twist*twist*(3-2*twist)):base,v=unit(cross(u,t));
    if(i===4 && bone>=1){
      const d=clamp(dot(sub(p,pts[2]),unit(sub(pts[3],pts[2])))/norm(sub(pts[3],pts[2])),0,1);
      const fullness=1+.063*Math.sin(Math.PI*d)**2;
      rx*=fullness;
      rz*=fullness;
    }
    if(v2 && bone===2){
      const d=clamp(dot(sub(p,pts[2]),t)*invThumbLength,0,1);
      p=sub(p,mul(v,.0027*d*d));
      rx*=1-.08*d;
      rz*=1-.12*d;
    }
    sections.push({p,u,v,rx,rz,fold,pad,flush,crease,bone});};
  const size=(j,u)=>r*(radii[j]*(1-u)+radii[j+1]*u);
  // Bury each root along its metacarpal. Surface normals turn gradually out of the palm.
  const heel=v2?[-.011,-.014,-.003]:[pts[0][0]*.72,pts[0][1]-.024,0];
  const rootAxis=unit(sub(pts[0],heel));
  for(let k=0;k<8;k++){
    const u=k/8,centre=mix(heel,pts[0],u);
    const axis=unit(mix(rootAxis,t0,u*u));
    const fullness=Math.sin(Math.PI*u);
    const width=v2?r*(.16+1.05*u+.12*fullness):r*(.35+.65*u+.16*fullness);
    append(centre,axis,width,width*(v2?.84:.82));
  }

  
  for(let j=0;j<N;j++){
    bone=j;
    const a=pts[j],b=pts[j+1],v=sub(b,a),len=norm(v),t=unit(v);
    const before=j===0?0:Math.min(.007,len*.24);
    const capLength=v2?Math.min(.011,len*.47):i===4?Math.min(.0075,len*.47):i===0?Math.min(.0088,len*.39):Math.min(.0076,len*.41);
    const after=j===N-1?capLength:Math.min(.007,len*.24);
    const samples=detail>=2?9:detail===1?6:4, waist=detail>=2?.035:.065;
    for(let k=j===0?0:1;k<=samples;k++){
      // A shallow taper leaves room between adjacent shafts above the web.
      const u=(before+(len-before-after)*k/samples)/len;
      const flare=j===0&&i>0?proximalWidth(u):1;
      const rr=size(j,u)*(1-waist*Math.sin(Math.PI*u));
      const belly = Math.sin(Math.PI*u);
      const pad = (j===N-1 ? (i===0?.00255:.00185) : .0011)*belly*belly;
      append(mix(a,b,u),t,rr*flare,rr*.83*(1+(flare-1)*.5),0,pad,j===N-1&&detail>=2?.55*clamp((u-.35)/.65,0,1)**1.5:0);
    }
    if(j<N-1){
      const nt=unit(sub(pts[j+2],b)),cut=Math.min(.007,norm(sub(pts[j+2],b))*.24);
      const p0=add(b,mul(t,-after)),p2=add(b,mul(nt,cut));
      const bend=Math.acos(clamp(dot(t,nt),-1,1)), compression=clamp(bend/(Math.PI*.65),0,1);
      const samples=detail>=2?10:detail===1?8:5;
      const prevU=1-after/len, nextU=cut/norm(sub(pts[j+2],b));
      const startRadius=size(j,prevU)*(1-waist*Math.sin(Math.PI*prevU));
      const endRadius=size(j+1,nextU)*(1-waist*Math.sin(Math.PI*nextU));
      for(let k=1;k<=samples;k++){
        const u=k/samples,p=add(add(mul(p0,(1-u)**2),mul(b,2*u*(1-u))),mul(p2,u*u));
        const tangent=unit(add(mul(sub(b,p0),1-u),mul(sub(p2,b),u)));
        const ease=u*u*(3-2*u);
        const bulge=Math.sin(Math.PI*u)**2;
        const rr=i===0&&!v2?r*radii[j+1]*(1+(detail>=2?.078:.08)*Math.sin(Math.PI*u)):
          startRadius*(1-ease)+endRadius*ease+r*(v2?(j===0?.052:.027):i===4?(j===0?.023:.006):j===0?.053:.016)*bulge;
        const width=i>0&&j===0?1+(proximalWidth(prevU)-1)*(1-ease):1;
        const pulp=i===0&&!v2?0:(1-ease)*.0011*Math.sin(Math.PI*prevU)**2+
          ease*(j+1===N-1?(v2?.00255:.00165):.0011)*Math.sin(Math.PI*nextU)**2;
        // Narrow compressed fold at the centre, with two adjacent softer folds.
        const fold=compression*Math.sin(Math.PI*u)**2;
        // Transverse dorsal skin folds soften as the joint flexes and stretches the skin.
        const crease=(i===0?.17:i===4?.09:.114)*(1-.72*compression)*Math.sin(Math.PI*u)**4;
        append(p,tangent,rr*width,rr*(i===0?.85:.83+.02*bulge),fold,pulp*(1-bulge),0,crease);
      }
    }else{
      const waist=detail>=2?.035:.065,cap=size(j,(len-after)/len)*(1-waist*Math.sin(Math.PI*(len-after)/len)),steps=detail>=2?12:8;
      for(let k=1;k<=steps;k++){const u=k/steps,rr=cap*Math.cos(u*Math.PI/2);append(add(b,mul(t,-after*(1-Math.sin(u*Math.PI/2)))),t,Math.max(.00001,rr),Math.max(.00001,rr*.83),0,(i===0?.00255:.00185)*Math.sin(Math.PI*after/len)**2*Math.cos(u*Math.PI/2),detail>=2?.55:0);}
      // Rounded nail plate on the dorsal side, oriented by the distal phalanx.
      const raw=unit(sub(lat,mul(t,dot(lat,t)))),lateral=roll(raw,cross(raw,t),thumbRoll),dorsal=mul(unit(cross(lateral,t)),-1);
      // Follow the changing depth of the fingertip with a curved keratin shell.
      const nailLength=Math.min(i===0?.014:.01325,len*(i===0?.73:.76));
      const halfWidth=r*(v2?.538:i===0?.60:.535), rows=14, cols=16;
      const nailAt=(row,column)=>{
        const v=row/rows, x=2*column/cols-1;
        const back=(i===0?.00265:.00355)+(1-v)*(nailLength-.001)+(i===0?.00135:.00125)*x*x*(2*v-1);
        const axial=clamp(1-back/len,0,1);
        const shaft=size(j,axial)*(1-waist*Math.sin(Math.PI*axial));
        const width=halfWidth*(i===0?.72+.28*Math.sin(Math.PI*v)**.39:.64+.36*Math.sin(Math.PI*v)**.38);
        const lateralOffset=x*width;
        const tipRound=back<after?Math.sqrt(Math.max(.01,1-(1-back/after)**2)):1;
        const shellWidth=(back<after?cap*tipRound:shaft)*(v2?1-.08*axial:i===4?1+.063*Math.sin(Math.PI*axial)**2:1);
        const ratio=clamp(lateralOffset/shellWidth,-.96,.96);
        let cosine=ratio;
        for(let k=0;k<3;k++)cosine=ratio/(1+.18*(1-cosine*cosine));
        const arch=Math.sqrt(1-cosine*cosine);
        const height=shellWidth*.83*arch*(1+.22*cosine*cosine)*(v2?(1-.12*axial)/(1-.08*axial):1)+(v2?.0027*axial*axial:0)+.00016+.00022*(1-x*x);
        const point=add(add(b,mul(t,-back)),add(mul(lateral,lateralOffset),mul(dorsal,height)));
        const normal=unit(add(dorsal,add(mul(lateral,.68*lateralOffset/(shellWidth*arch)),mul(t,back<after?.75*(1-back/after):-.06))));
        const moon=clamp((.21-.14*x*x-v)*10,0,1);
        const edge=clamp((v-.925-.05*x*x)*12,0,1);
        const tone=mix(mix(mix(col,[.765,.49,.45],.62),[.87,.72,.66],moon*.68),[.91,.84,.74],edge*.9);
        const colour=mix(tone,col,.73*clamp(1-v/.12,0,1));colour.push(x,v,0,0);
        return [point,normal,colour];
      };
      const grid=Array.from({length:rows+1},(_,j)=>Array.from({length:cols+1},(_,k)=>nailAt(j,k)));
      for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){
        const A=grid[j][k],B=grid[j][k+1],C=grid[j+1][k+1],D=grid[j+1][k];
        for(const v of [A,B,C,A,C,D])vertex(dst,...v,1);
      }
    }
  }
  // Round the ulnar border from the palm to the little finger. The distal thumb
  // pad tapers towards its nail. All widths are local to the moving phalanx.
  if(v2||i===4){
    for(const sec of sections){
      const j=sec.bone,axis=sub(pts[j+1],pts[j]);
      const u=clamp(dot(sub(sec.p,pts[j]),axis)/dot(axis,axis),0,1);
      if(v2 && j===1){
        sec.rx*=1+.08*(1-u)**2;
        sec.rz*=1+.055*(1-u)**2;
      }
      if(v2 && j===2){
        sec.pad+=.00055*Math.sin(Math.PI*u)**2;
      }
      if(i===4 && j===2){
        sec.pad+=.00046*Math.sin(Math.PI*u)**2;
      }
      if(i===4 && j===0){
        sec.rx*=1+.16*(1-u);
        sec.rz*=1+.06*(1-u);
      }
    }
  }
  // Rest-length coordinates keep the relief attached through articulation.
  const arc=[0];
  for(let j=1;j<pts.length;j++)arc.push(arc[j-1]+1000*norm(sub(pts[j],pts[j-1])));
  for(const sec of sections){
    const j=sec.bone,axis=sub(pts[j+1],pts[j]);
    sec.along=arc[j]+(arc[j+1]-arc[j])*dot(sub(sec.p,pts[j]),axis)/Math.max(1e-12,dot(axis,axis));
    sec.joint=32;
    for(let k=1;k<arc.length-1;k++){
      const d=sec.along-arc[k];
      if(Math.abs(d)<Math.abs(sec.joint))sec.joint=d;
    }
  }
  const seg=f.ringSegment??(i===0?0:1);
  const station=f.marker ? arc[seg]+1000*dot(sub(f.marker.centre,pts[seg]),unit(sub(pts[seg+1],pts[seg]))) : Infinity;
  if(opening && N===3){
    for(const sec of sections){
      const j=sec.bone,t=j+(sec.along-arc[j])/Math.max(1e-6,arc[j+1]-arc[j]);
      fitSection(sec,i,t,hardware?Math.abs(sec.along-station):Infinity);
    }
  }
  // Keep the narrow band contact shadow attached to the physical marker during flexion.
  if(f.marker){
    for(const sec of sections){
      sec.along+=50-station;
      // Palmar pulp yields under a worn ring. Only deform the visible skin.
      if(hardware && dot(sub(f.marker.centre,pts[seg]),sec.v)>0)
        sec.pad*=1-.94*Math.exp(-(((sec.along-50)/4.6)**4));
    }
  }
  const resolution=detail>=2?28:detail===1?16:12;
  if(opening){
    const seam=opening.seam, drive=opening.drive, boundaryNormals=opening.normals;opening=opening.points;
    const skip=v2?.85:.58;
    const start=sections.findIndex((sec,k)=>k>=8&&dot(sub(sec.p,pts[0]),t0)>=skip*norm(sub(pts[1],pts[0])));
    const kept=sections.slice(Math.max(8,start)), first=kept[0];
    // Share the actual first cross-section, including compression and pad
    // deformation. Approximating the rim here leaves slits in a closed grip.
    const shaft=makeRings(kept,col,resolution,v2||i===4);
    const rim=shaft[0].map(v=>v[0]);
    const at=(k,shift,dir,values=opening)=>{
      const q=((shift+dir*k/resolution*opening.length)%opening.length+opening.length)%opening.length;
      return mix(values[Math.floor(q)],values[(Math.floor(q)+1)%values.length],q%1);
    };
    // Match by anatomical side throughout the bend. A nearest-distance
    // match can rotate or reverse the attachment as the finger folds.
    const shift=v2?seam:opening.length/2,dir=v2?1:-1;
    // Stitch the actual boundary vertices too, including all corners on the thumb cutout.
    const phases=[...new Set([...rim.map((_,k)=>k/resolution),...opening.map((_,k)=>k/opening.length)])].sort((a,b)=>a-b);
    const steps=v2?12:7;
    const layers=Array.from({length:steps+1},(_,j)=>phases.map(q=>{
      const k=q*resolution, r=mix(rim[Math.floor(k)%resolution],rim[(Math.floor(k)+1)%resolution],k%1);
      const start=at(k,shift,dir), t=j/steps;
      if(j===0)return opening[(shift+dir*Math.round(q*opening.length)+opening.length)%opening.length];
      if(j===steps)return rim[Math.round(q*resolution)%resolution];
      const endNormal=unit(add(mul(first.u,Math.cos(TAU*q)/first.rx),mul(first.v,Math.sin(TAU*q)/first.rz)));
      const startNormal=unit(at(k,shift,dir,boundaryNormals));
      const delta=sub(r,start);
      const point=sub(mix(start,r,t),add(mul(startNormal,t*(1-t)*(1-t)*dot(delta,startNormal)),mul(endNormal,-t*t*(1-t)*dot(delta,endNormal))));
      // Ease the side walls into each web without moving either attachment loop.
      if(i>0){
        // Continue the dorsal skin around a flexed knuckle before turning
        // down the shaft. Both ends and the palmar half stay pinned.
        const bend=clamp((t0[2]-.24)/.74,0,1);
        const cap=Math.max(0,-startNormal[2])**2;
        point[1]+=.0065*bend*cap*16*t*(1-t)**5;
        // Turn the inner skin around the MCP instead of stretching it
        // flat across the corner on the inside of a closed grip.
        const pad=Math.max(0,Math.sin(TAU*q));
        point[1]-=.0038*bend*pad*16*t*t*(1-t)**2;
        point[2]+=.002*bend*pad*Math.sin(Math.PI*t);
        const lateral=Math.cos(TAU*q);
        const relief=(i===2?.00061:i===1?.00052:.00016)*Math.sin(Math.PI*t)**2*lateral**3;
        for(let axis=0;axis<3;axis++)point[axis]-=first.u[axis]*relief;
      }
      if(i===4){
        const belly=Math.sin(Math.PI*t)**2;
        point[0]+=belly*(.0015*Math.max(0,Math.cos(TAU*q))-.00195*Math.max(0,-Math.cos(TAU*q)));
        point[2]+=.0007*belly*Math.max(0,Math.sin(TAU*q));
      }
      if(v2){
        shapeThenar(point,start,r,startNormal,t,j,drive,q);
      }
      return point;
    }));
    // Relax the interior, leaving both anatomical boundaries pinned.
    {
      const n=phases.length, scratch=layers.map(row=>row.map(()=>[0,0,0]));
      // The full-resolution web has twice as many perimeter samples.
      // Extra circumferential passes ease the turn without flattening
      // the longitudinal profile of the mound.
      const passes=v2?(resolution>=20?22:9):i===4?7:3;
      for(let pass=0;pass<passes;pass++){
        for(let j=1;j<steps;j++)for(let k=0;k<n;k++){
          const row=layers[j],out=scratch[j][k];
          for(let axis=0;axis<3;axis++){
            const across=(row[(k+1)%n][axis]+row[(k+n-1)%n][axis])*.5;
            const along=(layers[j-1][k][axis]+layers[j+1][k][axis])*.5;
            out[axis]=row[k][axis]*.30+.70*(v2&&pass>=9?across:across*.55+along*.45);
          }
        }
        for(let j=1;j<steps;j++) [layers[j],scratch[j]]=[scratch[j],layers[j]];
      }
    }
    const rings=layers.map((points,j)=>points.map((p,k)=>{
      const q=phases[k], t=j/steps;
      const n0=unit(at(q*resolution,shift,dir,boundaryNormals));
      const n1=unit(add(mul(first.u,Math.cos(TAU*q)/first.rx),mul(first.v,Math.sin(TAU*q)/first.rz)));
      const pal=Math.max(0,Math.sin(TAU*q));
      const dorsal=Math.max(0,-Math.sin(TAU*q));
      const swell=dorsal*dorsal*Math.sin(t*Math.PI)**2;
      if(!v2) p=add(p,mul(n1,.0003*swell));
      const c=mix(mix(col,PALMAR,.6*pal*pal*t),FLUSH,.17*swell);
      if(v2){
        // Give the broad web its own rest coordinates. S.z below -90 marks
        // distance into the thumb mound, S.w carries crease compression.
        const anchor=layers[0][k],u=Math.cos(TAU*q),v=Math.sin(TAU*q);
        const medial=clamp((anchor[0]+.024)/.012,0,1)*clamp((anchor[2]+.001)/.010,0,1);
        c.push(1000*anchor[0]*(1-t)+(-42+9*u-3*v)*t,1000*anchor[1]*(1-t)+(41+6*u-9*v)*t,
          -100-35*t,medial*(.56+.44*drive.opposition)-
            Math.exp(-9*Math.sin(Math.PI*(q-.877))**2)*(.64*drive.lift+.36*drive.gather));
      }else c.push(1000*first.rx*Math.cos(TAU*q),first.along-(1-t)*12,32+10*t,Math.sin(TAU*q)*(i===4?clamp(t*3,0,1):1));
      let normal=unit(add(mix(n0,n1,t*t*(3-2*t)),mul(t0,v2?0:-.06*dorsal*dorsal*Math.sin(TAU*t))));
      if((v2||i===4||t0[2]>.24) && j>0 && j<steps){
        const m=phases.length;
        const actual=unit(cross(sub(points[(k+1)%m],points[(k+m-1)%m]),sub(layers[j+1][k],layers[j-1][k])));
        const weight=(v2?.88:i===4?.59:.64*clamp((t0[2]-.24)/.74,0,1))*Math.sin(t*Math.PI);
        normal=unit(mix(normal,dot(actual,normal)<0?mul(actual,-1):actual,weight));
      }
      if(j===steps){
        const end=shaft[0][Math.round(q*resolution)%resolution];
        // Copy shaft pigment but keep the bridge UV interval. Interpolating
        // to the next joint here would draw a false fold across the seam.
        for(let d=0;d<3;d++)c[d]=end[2][d];
        return [end[0],end[1],c];
      }
      return [p,normal,c];
    }));
    const bridge=dst.offset;
    // At the thumb there are more perimeter vertices than shaft vertices.
    // Collapse repeated edge samples to triangles instead of T-junctions.
    for(let j=0;j<steps;j++)for(let k=0;k<phases.length;k++){
      const l=(k+1)%phases.length,a=rings[j][k],b=rings[j][l],c=rings[j+1][l],d=rings[j+1][k];
      if(a[0]!==b[0]){vertex(dst,...a,0);vertex(dst,...c,0);vertex(dst,...b,0);}
      if(c[0]!==d[0]){vertex(dst,...a,0);vertex(dst,...d,0);vertex(dst,...c,0);}
    }
    dst.joins.push([bridge,dst.offset+resolution*60*2,dst.offset]);
    sweep(dst,kept,col,0,resolution,v2||i===4,shaft);
  }else sweep(dst,sections,col,0,resolution,v2||i===4);
  if(!hardware)return;
  // Position and axis of the physical 6 × 3 mm magnet are authoritative.
  const m=f.marker;if(!m)return;
  const j=f.ringSegment??(i===0?0:1);if(!pts[j+1])return;
  const t=unit(sub(pts[j+1],pts[j])),on=add(pts[j],mul(t,dot(sub(m.centre,pts[j]),t)));
  const radial=sub(m.centre,on),ringR=Math.max(.002,norm(radial)-.0015);
  const u=unit(radial),v=unit(cross(t,u)),width=.0028,thick=.0008;
  // Rounded polished silver band, centred at the actual mount's axial location.
  // It follows authored ring radius; it is not fitted to the display skin by moving the magnet.
  const ringLat=unit(sub(lat,mul(t,dot(lat,t)))),ringNormal=unit(cross(ringLat,t));
  const axial=clamp(dot(sub(on,pts[j]),t)/norm(sub(pts[j+1],pts[j])),0,1);
  const skinR=size(j,axial)*(1-.035*Math.sin(Math.PI*axial));
  const ringAt=(k,h)=>{
    const a=TAU*k/24,b=TAU*h/8,n=add(mul(u,Math.cos(a)),mul(v,Math.sin(a)));
    // Only the illustrative band fits the drawn skin. The disc and cup remain exactly at the plant's marker.
    const envelope=1/Math.sqrt((dot(n,ringLat)/skinR)**2+(dot(n,ringNormal)/(skinR*.83))**2);
    const bandR=Math.max(envelope*1.06+.00095,ringR*Math.max(0,dot(n,u))**4);
    return [add(on,add(mul(n,bandR-thick*.5+thick*.5*Math.cos(b)),mul(t,width*.5*Math.sin(b)))),unit(add(mul(n,Math.cos(b)),mul(t,.32*Math.sin(b))))];
  };
  for(let k=0;k<24;k++)for(let h=0;h<8;h++){
    const [a,na]=ringAt(k,h),[b,nb]=ringAt(k+1,h),[cc,nc]=ringAt(k+1,h+1),[d,nd]=ringAt(k,h+1);quad(dst,a,b,cc,d,na,nb,nc,nd,metal,2);
  }
  const axis=unit(m.axis),a0=unit(sub(m.lateral,mul(axis,dot(m.lateral,axis)))),b0=unit(cross(axis,a0));
  const outward=dot(axis,radial)>=0?1:-1, nout=mul(axis,outward);
  // The reference uses a small circular retaining cup. Its rim surrounds, not replaces, the actual magnet.
  const cupRows=[[-.0024,.00315],[-.0018,.0038],[-.00155,.0041],[-.00132,.0041],[-.00122,.00398],[.00092,.00398],[.00128,.00378],[.00132,.00325],[.00114,.00301]];
  for(let j=0;j<cupRows.length-1;j++)for(let k=0;k<24;k++){
    const angle=TAU*k/24,next=TAU*(k+1)/24,na=add(mul(a0,Math.cos(angle)),mul(b0,Math.sin(angle))),nb=add(mul(a0,Math.cos(next)),mul(b0,Math.sin(next)));
    const at=(n,row)=>add(add(m.centre,mul(n,row[1])),mul(nout,row[0]));
    const dr=cupRows[j+1][1]-cupRows[j][1],dz=cupRows[j+1][0]-cupRows[j][0];
    const normal=n=>unit(add(mul(n,dz),mul(nout,-dr)));
    quad(dst,at(na,cupRows[j]),at(nb,cupRows[j]),at(nb,cupRows[j+1]),at(na,cupRows[j+1]),normal(na),normal(nb),normal(nb),normal(na),metal,2);
  }
  for(let k=0;k<24;k++){
    const a=TAU*k/24,b=TAU*(k+1)/24,na=add(mul(a0,Math.cos(a)),mul(b0,Math.sin(a))),nb=add(mul(a0,Math.cos(b)),mul(b0,Math.sin(b)));
    const at=(n,z)=>add(add(m.centre,mul(n,.003)),mul(axis,z));
    quad(dst,at(na,-.0015),at(nb,-.0015),at(nb,.0015),at(na,.0015),na,nb,nb,na,[.68,.70,.71],2);
    for(const sign of [-1,1]){const n=mul(axis,sign),p=add(m.centre,mul(axis,.0015*sign)),cc=sign===1?north:south;
      vertex(dst,p,n,cc,4);vertex(dst,at(na,.0015*sign),n,cc,4);vertex(dst,at(nb,.0015*sign),n,cc,4);}
  }
  // Blue +/- is a visualization of the modeled outward polarity, not a transcription of the prototype labels.
  const face=add(m.centre,mul(nout,.00154));
  const stroke=(u,v)=>{const at=(x,y)=>add(face,add(mul(u,x),mul(v,y)));quad(dst,at(-.00135,-.00023),at(.00135,-.00023),at(.00135,.00023),at(-.00135,.00023),nout,nout,nout,nout,ink,4);};
  stroke(a0,b0);if(outward===1)stroke(b0,a0);
}
function cube(dst,p,size,col,mat=2){
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const n=[0,0,0];n[axis]=sign;const a=(axis+1)%3,b=(axis+2)%3;
    const at=(x,y)=>{const q=p.slice();q[axis]+=sign*size[axis]/2;q[a]+=x*size[a]/2;q[b]+=y*size[b]/2;return q;};
    quad(dst,at(-1,-1),at(1,-1),at(1,1),at(-1,1),n,n,n,n,col,mat);
  }
}

// The puck's published case, 36 × 12.5 mm (puck.mjs), on top of a 23 mm textile band, as the owner wears it. The
// simulated sensor stays at plant.sites[0]; X-ray shows it, and the puck's own cell, board and estimated chip height.
// base is pressed 2 mm into the band's highest side, so it is drawn on the strap and not floating over it (drawing only: the
// built rig in simcap-seqbench-gen.mjs keeps its own height).
const STRAP_TOP=.0165;
/** `puck`, if given ({centre:[x,y], spin}), is where the case's middle is and how it is turned; the chip is off its middle. */
export function prototypeEnvelope(site,puck=null){if(puck)return {center:[...puck.centre,STRAP_TOP],radius:PUCK_V21.radius,height:PUCK_V21.height};const [cx,rx]=palmProfile(site[1]),a=Math.acos(clamp((site[0]-cx)/rx,-1,1));return {center:[site[0],site[1],Math.max(site[2]+.003,palmPoint(site[1],a)[2]+.0015,STRAP_TOP)],radius:PUCK_V21.radius,height:PUCK_V21.height};}
// The puck with its cover off: base tray, coin cell, board and its parts, each where it sits in the closed case.
const turned=(R,v)=>R.map(r=>r[0]*v[0]+r[1]*v[1]+r[2]*v[2]);
/** a point of the puck once the fingers have nudged it (built.mjs seatPath): turned by R about its pivot, then shifted */
export const seated=(puck,p)=>puck?.R?turned(puck.R,p.map((v,j)=>v-puck.pivot[j])).map((v,j)=>v+puck.pivot[j]+puck.shift[j]):p;
/** `tray`: true with the case's tray, false without it, 'only' the tray alone (device-model.mjs puts other boards in it) */
export function openPuck(dst,[px,py,pz],tray=true){
  const K=PUCK_V21,dark=[.10,.10,.11],white=[.90,.91,.89],gold=[.80,.62,.32],
    KIND={module:[[.05,.20,.30],4],shield:[[.72,.62,.42],2],aerial:[[.88,.87,.80],4],chip:[[.07,.07,.08],4],led:[[.86,.85,.70],4],cap:[[.55,.47,.38],4]};
  const ring=(r0,z0,r1,z1,n0,n1,col,mat,x=0,y=0,N=48)=>{for(let k=0;k<N;k++){const at=(j,r,z)=>[px+x+r*Math.cos(TAU*j/N),py+y+r*Math.sin(TAU*j/N),pz+z],nn=j=>unit([Math.cos(TAU*j/N)*n0,Math.sin(TAU*j/N)*n0,n1]);
    quad(dst,at(k,r0,z0),at(k+1,r0,z0),at(k+1,r1,z1),at(k,r1,z1),nn(k),nn(k+1),nn(k+1),nn(k),col,mat);}};
  const drum=(R,z0,z1,col,mat,x=0,y=0,N=48)=>{ring(R,z0,R,z1,1,0,col,mat,x,y,N);ring(0,z1,R,z1,0,1,col,mat,x,y,N);ring(0,z0,R,z0,0,-1,col,mat,x,y,N);};
  const box=(x,y,w,d,z0,z1,col,mat)=>cube(dst,[px+x/1000,py+y/1000,pz+(z0+z1)/2],[w/1000,d/1000,z1-z0],col,mat);
  if(tray){drum(.0170,0,.0010,dark,4);ring(.0170,.0010,.0172,.0060,1,0,dark,4);ring(.0157,.0010,.0157,.0060,-1,0,dark,4);ring(.0157,.0060,.0172,.0060,0,1,dark,4);}if(tray==='only')return;
  const c=K.cell;drum(c.radius,c.z0,c.z1-.0004,metal,2);drum(c.radius-.0014,c.z1-.0004,c.z1,metal,2);
  const b=K.board;drum(b.radius,b.z0,b.z1,white,4);
  for(const [x,y] of PADS){ring(.0003,b.z1+.00004,.0008,b.z1+.00004,0,1,gold,2,x/1000,y/1000,14);ring(0,b.z1+.00004,.0003,b.z1+.00004,0,1,dark,4,x/1000,y/1000,10);}
  for(const [x,y,w,d,h,kind] of PARTS){const [col,mat]=KIND[kind],top=b.z1+h/1000;
    if(kind==='cap'||kind==='led'){const long=w>=d,e=.24*(long?w:d),q=long?(w-e)/2:(d-e)/2;box(x,y,long?w-2*e:w,long?d:d-2*e,b.z1,top,col,mat);for(const s of [-1,1])box(x+(long?s*q:0),y+(long?0:s*q),long?e:w,long?d:e,b.z1,top+.00003,metal,2);}
    else box(x,y,w,d,kind==='shield'||kind==='aerial'?b.z1+.0008:b.z1,top,col,mat);
    if(kind==='chip')for(let k=0;k<4;k++)for(const s of [-1,1])box(x+s*(w/2+.12),y+(k-1.5)*d/4.6,.3,d/9,b.z1,b.z1+.0002,metal,2);
    if(kind==='module')for(let k=0;k<13;k++){for(const s of [-1,1])box(x-w/2+2.2+k*.82,y+s*(d/2-.25),.42,.7,top,top+.00006,gold,2);if(k<11)box(x-w/2+.3,y-d/2+1.2+k*.8,.7,.42,top,top+.00006,gold,2);}}
}
// The webbing as an elastic band pulled tight (2026-12-23): in each of its lengthwise cords it is the convex hull of the
// flesh it goes round, so it spans hollows and rides over what bulges. Rebuilt for each pose: `flesh` is the drawn
// skin [mesh, thumb's start, thumb's end, end]; the thumb's base swells under the band as the thumb crosses the palm. It runs at a slant (the owner's
// drawing, 2026-12-23): up through the web between thumb and index, a little bunched there, and lower at the little finger's edge. Drawing only: the simulated puck does not move with it.
const BAND={half:.0115, over:.0008, bulge:.007, N:64, slope:.45, narrow:.2};
const intoWeb=x=>{const u=clamp((-x-.004)/.026,0,1);return u*u*(3-2*u);};
function tautStrap(dst,site,flesh=null){
  const cords=[-1,-.92,-.6,-.2,.2,.6,.92,1], x0=site[0], y0=site[1], wide=x=>BAND.half*Math.hypot(1,BAND.slope)*(1-BAND.narrow*intoWeb(x)), yAt=(x,c)=>y0-BAND.slope*(x-x0)+c*wide(x);
  const loose=cords.map(()=>[]);
  if(flesh){const [m,from,to]=flesh;for(let i=0;i<m.length&&i<flesh[3];i+=10){const x=m[i],y=m[i+1],z=m[i+2];if(Math.abs(y-y0+BAND.slope*(x-x0))>.018||(i>=from&&i<to&&(x<-.031||z<0)))continue;
    const c=(y-y0+BAND.slope*(x-x0))/wide(x);if(Math.abs(c)>1.15)continue;
    const [cx,rx]=palmProfile(y),u=clamp((x-cx)/rx,-1,1),skinZ=palmPoint(y,Math.acos(u)*(z<0?-1:1))[2];if((i>=from && Math.abs(z)>Math.abs(skinZ)+BAND.bulge)||Math.abs(x-cx)>rx+.004)continue;   // the free thumb passes in front of the band
    cords.forEach((q,k)=>{if(Math.abs(q-c)<.25)loose[k].push([x,z]);});}}
  const loops=cords.map((c,k)=>{
    const pts=loose[k].slice();
    for(let i=0;i<72;i++){const a=TAU*i/72;let x=.036*Math.cos(a);for(let n=0;n<4;n++)x=palmPoint(yAt(x,c),a)[0];pts.push([x,palmPoint(yAt(x,c),a)[2]]);}
    pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const turn=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    const half=list=>{const h=[];for(const q of list){while(h.length>1&&turn(h[h.length-2],h[h.length-1],q)<=0)h.pop();h.push(q);}return h.slice(0,-1);};
    const H=[...half(pts),...half(pts.slice().reverse())];
    // where a ray from the middle meets the hull
    return Array.from({length:BAND.N},(_,i)=>{const a=TAU*i/BAND.N,d=[Math.cos(a),Math.sin(a)];let r=0;
      for(let e=0;e<H.length;e++){const p=H[e],q=H[(e+1)%H.length],ex=q[0]-p[0],ez=q[1]-p[1],den=d[0]*ez-d[1]*ex;if(Math.abs(den)<1e-12)continue;
        const t=(p[0]*ez-p[1]*ex)/den,u=(p[0]*d[1]-p[1]*d[0])/den;if(t>0&&u>=-1e-6&&u<=1+1e-6)r=Math.max(r,t);}
      return [r*d[0],r*d[1]];});
  });
  const N=BAND.N,at=(k,i)=>{const [x,z]=loops[k][(i+N)%N];return [x,yAt(x,cords[k]),z];};
  const normal=(k,i)=>{const n=unit(cross(sub(at(Math.min(k+1,cords.length-1),i),at(Math.max(k-1,0),i)),sub(at(k,i+1),at(k,i-1))));const p=at(k,i);return n[0]*p[0]+n[2]*p[2]<0?mul(n,-1):n;};
  const P=[],Q=[];cords.forEach((c,k)=>{P.push([]);Q.push([]);for(let i=0;i<N;i++){const n=normal(k,i);Q[k].push(n);P[k].push(add(at(k,i),mul(n,BAND.over+.0010+(Math.abs(c)>.9?.0003:0))));}});
  for(let k=0;k<cords.length-1;k++)for(let i=0;i<N;i++){const j=(i+1)%N,edge=k===0||k===cords.length-2;
    quad(dst,P[k][i],P[k][j],P[k+1][j],P[k+1][i],Q[k][i],Q[k][j],Q[k+1][j],Q[k+1][i],edge?[.70,.69,.65]:fabric,3);}
  for(const [k,s] of [[0,-1],[cords.length-1,1]])for(let i=0;i<N;i++){const j=(i+1)%N,n=[0,s,0],inn=(p,q)=>add(p,mul(q,-.0016));
    quad(dst,P[k][i],P[k][j],inn(P[k][j],Q[k][j]),inn(P[k][i],Q[k][i]),n,n,n,n,fabric,3);}
}
// A real housing and board (device-model.mjs), turned and placed as the puck is. With no puck to follow, magnetometer A goes over the
// simulated sensor and the housing's strap line along the band.
function placeDevice(dst,device,site,open,puck){
  const m=open?device.open:device.closed;if(!m)return false;
  const at=devicePlace(device,site,puck),c=Math.cos(at.spin),q=Math.sin(at.spin),a=dst.data;let o=dst.offset;
  for(let i=0;i<m.length;i+=10,o+=10){a[o]=at.p[0]+c*m[i]-q*m[i+1];a[o+1]=at.p[1]+q*m[i]+c*m[i+1];a[o+2]=at.p[2]+m[i+2];a[o+3]=c*m[i+3]-q*m[i+4];a[o+4]=q*m[i+3]+c*m[i+4];a[o+5]=m[i+5];a[o+6]=m[i+6];a[o+7]=m[i+7];a[o+8]=m[i+8];a[o+9]=m[i+9];}
  dst.offset=o;return true;
}
/** where a loaded device's middle is and how it is turned (radians) */
export function devicePlace(device,site,puck=null){
  const p=prototypeEnvelope(site,puck).center;if(puck)return {p,spin:puck.spin*Math.PI/180};
  const spin=device.turn==null?0:device.turn*Math.PI/180-Math.atan(BAND.slope),[x,y]=device.marks[0]?.[2]??[0,0],c=Math.cos(spin),q=Math.sin(spin);
  return {p:[site[0]-c*x+q*y,site[1]-q*x-c*y,p[2]],spin};
}
function prototype(dst,site,open=false,puck=null,device=null){
  if(device&&placeDevice(dst,device,site,open,puck))return;
  const zs=[0,0,1];
  // Softly rounded white enclosure is offset from the active sensing point, rather than moving it.
  const p=prototypeEnvelope(site,puck).center;
  if(open){const a=dst.offset;openPuck(dst,p);if(puck){const c=Math.cos(puck.spin*Math.PI/180),q=Math.sin(puck.spin*Math.PI/180);
    for(let i=a;i<dst.offset;i+=10)for(const [j,ox,oy] of [[0,p[0],p[1]],[3,0,0]]){const x=dst.data[i+j]-ox,y=dst.data[i+j+1]-oy;dst.data[i+j]=ox+c*x-q*y;dst.data[i+j+1]=oy+q*x+c*y;}}return;}
  const kr=PUCK_V21.radius/.017,kz=PUCK_V21.height/.01055;
  const rows=[[0,.0145],[.0008,.0160],[.0025,.0170],[.0075,.0170],[.0079,.0169],[.0100,.01445],[.01015,.01405],[.01040,.009],[.01055,0]].map(([z,q])=>[z*kz,q*kr]);
  for(let j=0;j<rows.length-1;j++)for(let k=0;k<40;k++){
    const a=TAU*k/40,b=TAU*(k+1)/40,na=[Math.cos(a),Math.sin(a),0],nb=[Math.cos(b),Math.sin(b),0];
    const at=(n,row)=>add(add(p,mul(n,row[1])),mul(zs,row[0]));
    const dr=rows[j+1][1]-rows[j][1],dz=rows[j+1][0]-rows[j][0],normal=n=>unit(add(mul(n,dz),mul(zs,-dr)));
    quad(dst,at(na,rows[j]),at(nb,rows[j]),at(nb,rows[j+1]),at(na,rows[j+1]),normal(na),normal(nb),normal(nb),normal(na),plastic,4);
  }
  // Fine housing seam at the lower bevel.
  for(let k=0;k<40;k++){const a=TAU*k/40,b=TAU*(k+1)/40,na=[Math.cos(a),Math.sin(a),0],nb=[Math.cos(b),Math.sin(b),0],at=(n,z)=>add(add(p,mul(n,.01665*kr)),mul(zs,z*kz));quad(dst,at(na,.0016),at(nb,.0016),at(nb,.0018),at(na,.0018),na,nb,nb,na,[.70,.71,.69],4);}
}

const staticMeshes=new Map(), openingCache=new Map();
function copyStatic(dst,key,make,extra=0){
  let mesh=staticMeshes.get(key);
  if(!mesh){const tmp={data:new Float32Array(400000+extra),offset:0};make(tmp);if(tmp.offset>tmp.data.length)throw Error('Static mesh capacity exceeded');mesh=tmp.data.slice(0,tmp.offset);if(staticMeshes.size>=12)staticMeshes.delete(staticMeshes.keys().next().value);staticMeshes.set(key,mesh);}
  dst.data.set(mesh,dst.offset);dst.offset+=mesh.length;
}
// `ranges`, if given, gets where each part landed in the result (floats; 10 to a vertex): palm, finger 0…4, hardware.
// Move each web with both adjacent proximal bones. The cached palm is always
// in rest coordinates. Warp only the copy and its matching attachment loops.
function articulateWebs(out,fingers){
  const dirs=fingers.slice(1).map(f=>unit(sub(f.pts[1],f.pts[0])));
  const seams=[[-.015,.060,.017],[.003,.064,.017],[.020,.058,.014]].map(([x,y,h],i)=>{
    const a=dirs[i],b=dirs[i+1],axis=mul(add(a,b),.5);
    return [x,y,mul(axis,h*(.45+.55*Math.max(0,dot(a,b))))];
  });
  function warp(v,k){
    const x=v[k],y=v[k+1],z=v[k+2];
    if(y<.038)return;
    for(const [cx,cy,d] of seams){
      const dx=(x-cx)/.0115;
      if(Math.abs(dx)>=1)continue;
      const f=clamp((y-cy+.020)/.020,0,1);
      const w=f*f*(3-2*f)*(1-dx*dx)**2*Math.exp(-((z/.009)**2));
      for(let a=0;a<3;a++)v[k+a]+=w*d[a];
    }
  }
  for(let i=0;i<out.offset;i+=10)warp(out.data,i);

}
// Shape the same continuous dorsal cap on both sides of each loft seam.
const caps=[[-25,56],[-6,60],[12,57],[27,50]];
function sculptMcp(a,start,end){
  for(let i=start;i<end;i+=10){
    if(a[i+1]<.036||a[i+1]>.080)continue;
    if(a[i+2]>.002){
      // Transverse palm pad. Fade before the web tips so the gap stays sharp.
      const x=a[i]*1000,y=a[i+1]*1000,z=a[i+2]*1000;
      const edge=66-.012*(x+4)**2;
      const web=clamp((6-Math.abs(x-20))/5,0,1)*clamp((74-y)/9,0,1)*clamp((y-49)/7,0,1);
      const u=clamp((edge+10-y)/13,0,1);
      const w=Math.max(.96*web, u*u*(3-2*u)*clamp((y-37)/12,0,1)*clamp((34-Math.abs(x)+2*clamp((x-20)/6,0,1))/7,0,1)*clamp((z-2)/4,0,1));
      const d=(y-edge+7)/7;
      const h=1.35*w*Math.exp(-d*d);
      a[i+2]+=h*.001;
      const nx=a[i+3]*(1-w)+.011*x*w,ny=a[i+4]*(1-w)+.19*w+2*d*h/7,nz=a[i+5]*(1-w)+w;
      const inv=1/Math.max(1e-7,Math.sqrt(nx*nx+ny*ny+nz*nz));
      a[i+3]=nx*inv;a[i+4]=ny*inv;a[i+5]=nz*inv;
      continue;
    }
    if(a[i+2]>-.002)continue;
    const x=a[i]*1000,y=a[i+1]*1000;
    const f=clamp((-a[i+2]-.002)/.006,0,1);
    let h=0,gx=0,gy=0;
    for(const [cx,cy] of caps){
      const dx=x-cx,dy=y-cy;
      if(Math.abs(dx)>16||Math.abs(dy)>20)continue;
      const w=2.05*Math.exp(-dx*dx/46-dy*dy/61)*f*f*(3-2*f);
      h+=w;gx+=w*dx/23;gy+=w*dy/30.5;
    }
    a[i+2]-=h*.001;
    // Round the dorsal arch between the metacarpals before adding the four caps.
    const roof=x<3?64+.22*(x-3):64-.35*(x-3);
    const u=clamp((roof+16-y)/15,0,1);
    const v=clamp((34-Math.abs(x))/7,0,1)*clamp((y-36)/12,0,1);
    const t=u*u*(3-2*u)*v*(.80+.20*clamp((x-6)/10,0,1))*clamp((-a[i+2]-.001)/.003,0,1);
    a[i+3]+=(x*.008-a[i+3])*t;
    a[i+4]+=(.08-a[i+4])*t;
    a[i+5]+=(-1-a[i+5])*t;
    const nx=a[i+3]*(1-.22*h)-gx*a[i+5],ny=a[i+4]*(1-.17*h)-gy*a[i+5],nz=a[i+5];
    const inv=1/Math.max(1e-8,Math.sqrt(nx*nx+ny*ny+nz*nz));
    a[i+3]=nx*inv;a[i+4]=ny*inv;a[i+5]=nz*inv;
  }
}
export function handMesh(plant,{solved=false,hardware=true,buffer=null,prototypeHardware=true,detail=1,ranges=null,forearm=false,surface=null,open=false,device=null}={}){
  const out={surface,data:buffer||new Float32Array(1400000),offset:0},col=solved?estimate:skin;
  const joined=forearm&&plant.fingers.length===5;
  let openings;
  if(joined){
    const key='joined-palm-'+solved+'-'+detail;
    copyStatic(out,key,d=>openingCache.set(key,joinedPalm(d,col,forearm,detail>=2?28:detail===1?16:12)));
    const loops=openingCache.get(key), drive=palmDrive(plant.fingers);
    movePads(out,loops,drive);
    articulateWebs(out,plant.fingers);
    sculptMcp(out.data,0,out.offset);
    // Read the finished boundary once, after all palm corrections. Never
    // replay the warp independently on the finger side of the same seam.
    const xyz=k=>[out.data[k],out.data[k+1],out.data[k+2]];
    openings=loops.map(({corners,seam})=>({
      points:corners.map(xyz),normals:corners.map(k=>xyz(k+3)),drive,seam
    }));
    out.joins=[[0,out.offset,out.offset]];
  }else copyStatic(out,(solved?'palm-est':'palm-truth')+(forearm?'-arm':'')+detail,d=>palmSurface(d,col,forearm,detail>=2?56:40));
  if(!joined)palmWebs(out,plant.fingers,col);if(ranges)ranges.palm=[0,out.offset];
  let thumb=null;
  plant.fingers.forEach((f,i)=>{const a=out.offset;finger(out,f,i,col,hardware,detail,openings?.[i]);if(i===0)thumb=[out.data,a,out.offset];if(ranges)ranges[i]=[a,out.offset];});
  if(joined)softenJunctions(out.data,out.joins);
  if(ranges)ranges.hardware=[out.offset,out.offset];
  if(hardware&&prototypeHardware&&plant.sites?.length>0&&plant.sites.length<=2)tautStrap(out,plant.puck?.shift?plant.puck.centre.map((v,j)=>v+plant.puck.shift[j]):plant.puck?.centre||plant.sites[0],thumb&&[...thumb,out.offset]);
  if(hardware){const sites=plant.sites||[],from=out.offset;copyStatic(out,'hardware:'+JSON.stringify([prototypeHardware,plant.puck?[plant.puck.centre,plant.puck.spin]:sites,open,device?.key]),d=>{if(prototypeHardware&&sites.length>0&&sites.length<=2){prototype(d,sites[0],open&&sites.length===1,plant.puck,sites.length===1?device:null);sites.slice(1).forEach(p=>cube(d,p,[.004,.004,.003],sensor));}else sites.forEach(p=>cube(d,p,[.004,.004,.003],sensor));},device?device.open.length+(device.closed?.length??0):0);
    if(plant.puck?.R&&prototypeHardware)for(let i=from,a=out.data;i<out.offset;i+=10){const p=seated(plant.puck,[a[i],a[i+1],a[i+2]]),n=turned(plant.puck.R,[a[i+3],a[i+4],a[i+5]]);a.set(p,i);a.set(n,i+3);}}
  if(ranges)ranges.hardware[1]=out.offset;
  if(out.offset>out.data.length)throw Error('Hand mesh capacity exceeded');return out.data.subarray(0,out.offset);
}
const VS='attribute vec3 p,n,c; attribute float mat; uniform vec3 right,up,center; uniform mediump vec3 eye; uniform vec2 extent; varying mediump vec3 N,C,P; varying mediump float M; void main(){vec3 v=p-center;gl_Position=vec4(dot(v,right)/extent.x,dot(v,up)/extent.y,-dot(v,eye)/.16,1.);N=n;C=c;P=p;M=mat;}';
const FS='precision mediump float; varying mediump vec3 N,C,P; varying mediump float M; uniform mediump vec3 eye; void main(){vec3 n=normalize(N); vec3 l=normalize(vec3(-.65,.7,.8)); vec3 fill=normalize(vec3(.8,-.2,-.7)); float d=max(0.,dot(n,l)); float f=max(0.,dot(n,fill)); float wrap=clamp((dot(n,l)+.42)/1.42,0.,1.); float rim=pow(max(0.,1.-abs(dot(n,eye))),2.); float sp=pow(max(0.,dot(n,normalize(l+eye))),M>1.5?38.:M>.5?28.:12.); float grain=fract(sin(dot(mod(floor(P*12000.),64.),vec3(.129898,.78233,.4171)))*127.1)-.5; vec3 col=C*(.48+.34*wrap+.24*d+.13*f)+vec3(.10,.055,.035)*rim+sp*.10; if(M>1.5&&M<2.5){vec3 r=reflect(-eye,n);float strip=pow(abs(dot(r,normalize(vec3(-.6,.3,.8)))),14.);float stripe=pow(abs(dot(r,normalize(vec3(.7,.1,-.5)))),26.);col=C*(.30+.40*max(0.,r.y)+.31*abs(r.z))+vec3(.65)*strip+vec3(.44)*stripe+sp*.40;} else if(M>2.5&&M<3.5){float a=sin((P.x+.32*P.y)*24000.);float b=sin((P.y-.32*P.x+P.z*.55)*21000.);col=C*(.55+.40*wrap+.12*d)+.032*a*b+.014*(a+b);} else if(M>4.5){float pal=smoothstep(.15,.65,n.z);float c1=exp(-pow(abs((P.x-(-.018-.018*sin((P.y+.002)*44.)))/.00065),2.))*smoothstep(-.017,-.004,P.y)*(1.-smoothstep(.035,.050,P.y));float c2=exp(-pow(abs((P.y-(.039-.12*P.x-4.*P.x*P.x))/.00060),2.))*smoothstep(-.032,-.016,P.x)*(1.-smoothstep(.024,.036,P.x));float c3=exp(-pow(abs((P.y-(-.009+.09*P.x))/.00072),2.));col*=1.-pal*(.12*c1+.11*c2+.065*c3);} else if(M>3.5){col=C*(.55+.36*wrap+.16*d+.10*f)+sp*.12;} col+=grain*(M<.5||M>4.5?.025:.006); gl_FragColor=vec4(clamp(col,0.,1.),1.);}';
const cache=new WeakMap();
function create(canvas){
  const surface=document.createElement('canvas');const gl=surface.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:false});
  if(!gl)return null;
  const shader=(type,src)=>{const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;};
  const prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,VS));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const [name,n,offset] of [['p',3,0],['n',3,12],['c',3,24],['mat',1,36]]){const a=gl.getAttribLocation(prog,name);if(a>=0){gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,40,offset);}}
  gl.enable(gl.DEPTH_TEST);gl.clearColor(.075,.105,.12,1);
  const uniforms=Object.fromEntries(['right','up','eye','center','extent'].map(k=>[k,gl.getUniformLocation(prog,k)]));
  const state={surface,gl,buffer,uniforms,yaw:2.87,pitch:.17,drag:null,last:null,failed:false,xray:false,hardware:true,lastPaint:0,buffer1:new Float32Array(600000),buffer2:new Float32Array(600000)};
  // Orbit the display only. Touch on canvas drags; page scroll remains available elsewhere.
  canvas.style.touchAction='none';canvas.tabIndex=0;canvas.title='Drag to orbit · arrow keys rotate · double-click or Home resets';
  const redraw=()=>{if(state.last)renderHand(canvas,state.last[0],{...state.last[1],force:true});};
  canvas.addEventListener('pointerdown',e=>{state.drag=[e.clientX,e.clientY];canvas.setPointerCapture?.(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!state.drag)return;state.yaw+=(e.clientX-state.drag[0])*.012;state.pitch=clamp(state.pitch+(e.clientY-state.drag[1])*.012,-1.45,1.45);state.drag=[e.clientX,e.clientY];redraw();});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>state.drag=null);
  const reset=()=>{state.yaw=2.87;state.pitch=.17;redraw();};
  canvas.addEventListener('dblclick',reset);
  canvas.addEventListener('keydown',e=>{if(e.key==='Home'){e.preventDefault();reset();return;}const d={ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,-.15],ArrowDown:[0,.15]}[e.key];if(d){e.preventDefault();state.yaw+=d[0];state.pitch=clamp(state.pitch+d[1],-1.45,1.45);redraw();}});
  const tools=document.createElement('div');tools.style.cssText='display:flex;gap:6px;align-items:center;margin:5px 0;color:#9eb0ad;font-size:10px';
  const xray=document.createElement('button');xray.type='button';xray.textContent='X-ray';xray.setAttribute('aria-pressed','false');xray.onclick=()=>{state.xray=!state.xray;xray.setAttribute('aria-pressed',String(state.xray));xray.classList.toggle('on',state.xray);redraw();};
  const home=document.createElement('button');home.type='button';home.textContent='Reset view';home.onclick=reset;
  const palmView=document.createElement('button');palmView.type='button';palmView.textContent='Palm';palmView.onclick=()=>{state.yaw=Math.PI;state.pitch=0;redraw();};
  const backView=document.createElement('button');backView.type='button';backView.textContent='Back';backView.onclick=()=>{state.yaw=0;state.pitch=0;redraw();};
  tools.style.flexWrap='wrap';const hint=document.createElement('span');hint.textContent='Drag to orbit';const bare=document.createElement('button');bare.type='button';bare.textContent='Bare hand';bare.setAttribute('aria-pressed','false');bare.onclick=()=>{state.hardware=!state.hardware;bare.setAttribute('aria-pressed',String(!state.hardware));bare.classList.toggle('on',!state.hardware);state.plant=null;state.comparison=null;redraw();};tools.append(xray,bare,palmView,backView,home,hint);if(!new URLSearchParams(location.search).has('preview'))canvas.insertAdjacentElement('afterend',tools);
  surface.addEventListener('webglcontextlost',e=>{e.preventDefault();state.failed=true;});
  return state;
}
function camera(state,w,h,side){
  const yaw=state.yaw+(side?Math.PI/2:0),pitch=state.pitch;
  const eye=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
  const right=unit(cross(eye,[0,1,0])),up=unit(cross(right,eye));
  // fixed framing across pose and both halves; no autoscale that could hide errors
  const scale=Math.max(.119,.087*h/w);
  return {eye,right,up,scale,center:[0,.050,.017]};
}
function view(state,mesh,x,w,h,side){
  const {gl,uniforms}=state,{eye,right,up,scale,center}=camera(state,w,h,side);
  gl.viewport(x,0,w,h);gl.scissor(x,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform3fv(uniforms.eye,eye);gl.uniform3fv(uniforms.right,right);gl.uniform3fv(uniforms.up,up);gl.uniform3fv(uniforms.center,center);gl.uniform2fv(uniforms.extent,[scale*w/h,scale]);
  gl.bindBuffer(gl.ARRAY_BUFFER,state.buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,mesh.length/10);
}
// Illustrative surface clearance, NOT a contact solver or magnetic validity gate.
export function inspectFit(plant){
  const flags=[];
  for(const [i,f] of plant.fingers.entries()){
    const j=f.ringSegment??(i===0?0:1),m=f.marker;if(!m||!f.pts[j+1])continue;
    const a=f.pts[j],t=unit(sub(f.pts[j+1],a)),radial=sub(sub(m.centre,a),mul(t,dot(sub(m.centre,a),t)));
    const rad=norm(radial),ref=perFinger[i]||.007;
    // Conservative inner disc clearance to a nominal phalanx radius; no fitting of the plant.
    const inner=rad-.0015,nominal=ref*(i===0?.86:.79)*.83;
    if(inner<nominal-.001)flags.push({kind:'mount',finger:i,overlapMm:(nominal-inner)*1000});
  }
  if(plant.sites?.length===1){
    const e=prototypeEnvelope(plant.sites[0],plant.puck),f=plant.fingers[0],start=f.pts.length===4?1:0;
    let deepest=0;
    for(let j=start;j<f.pts.length-1;j++)for(let k=0;k<=12;k++){
      const p=mix(f.pts[j],f.pts[j+1],k/12),r=.008;
      const horizontal=Math.hypot(p[0]-e.center[0],p[1]-e.center[1])-e.radius,vertical=Math.max(e.center[2]-p[2],p[2]-e.center[2]-e.height);
      const distance=Math.hypot(Math.max(0,horizontal),Math.max(0,vertical))+Math.min(0,Math.max(horizontal,vertical));
      deepest=Math.max(deepest,r-distance);
    }
    if(deepest>0)flags.push({kind:'puck',overlapMm:deepest*1000});
  }
  return flags;
}
function overlay(ctx,state,plant,x,w,h,side){
  const {right,up,scale,center}=camera(state,w,h,side);
  const P=p=>{const q=sub(p,center);return [x+w/2+dot(q,right)*h/(2*scale),h/2-dot(q,up)*h/(2*scale)];};
  ctx.save();ctx.beginPath();ctx.rect(x,0,w,h);ctx.clip();ctx.lineWidth=1.2;ctx.font='10px ui-monospace,monospace';
  const mark=(p,r,col)=>{ctx.beginPath();ctx.arc(...P(p),r,0,TAU);ctx.strokeStyle=col;ctx.stroke();};
  ctx.setLineDash([3,3]);for(const f of plant.fingers){ctx.strokeStyle='#c6d2ca';ctx.beginPath();f.pts.forEach((p,i)=>i?ctx.lineTo(...P(p)):ctx.moveTo(...P(p)));ctx.stroke();for(const p of f.pts)mark(p,2,'#d0dfd6');}
  ctx.setLineDash([]);for(const f of plant.fingers){const m=f.marker;if(!m)continue;mark(m.centre,4,'#f3c575');ctx.strokeStyle='#f3c575';ctx.beginPath();ctx.moveTo(...P(m.centre));ctx.lineTo(...P(add(m.centre,mul(m.axis,.012))));ctx.stroke();}
  (plant.sites||[]).forEach((p,i)=>{mark(p,5,'#7ae8e4');const [px,py]=P(p);ctx.fillStyle='#a5ffff';ctx.fillText(String.fromCharCode(65+i),px+7,py+3);});ctx.restore();
}
// Returns false if no GL; caller retains its existing schematic renderer. Hidden GL surface
// is composited immediately into the original 2D canvas, so fallback remains possible.
export function renderHand(canvas,plant,options={}){
  if(!canvas||!plant?.fingers?.length)return false;
  try{
    let s=cache.get(canvas);
    if(options.live&&s&&!options.force){const r=canvas.getBoundingClientRect();if(r.bottom<0||r.top>window.innerHeight)return true;}if(s===undefined){s=create(canvas)||false;cache.set(canvas,s);}
    if(!s||s.failed||s.gl.isContextLost())return false;
    s.last=[plant,options];const now=performance.now();if(options.live&&!options.force&&now-s.lastPaint<50)return true;s.lastPaint=now;const {surface,gl}=s, w=canvas.width,h=canvas.height,ratio=Math.min(2,Math.max(1,window.devicePixelRatio||1)),W=Math.round(w*ratio),H=Math.round(h*ratio);
    if(surface.width!==W||surface.height!==H){surface.width=W;surface.height=H;}
    gl.enable(gl.SCISSOR_TEST);const split=!!options.compare,half=split?Math.floor(W/2):W;
    if(s.plant!==plant){s.mesh=handMesh(plant,{buffer:s.buffer1,hardware:s.hardware,detail:options.live?0:1});s.plant=plant;}
    view(s,s.mesh,0,half,H,options.side);
    if(split){if(s.comparison!==options.compare){s.mesh2=handMesh(options.compare,{solved:true,buffer:s.buffer2,hardware:s.hardware,detail:options.live?0:1});s.comparison=options.compare;}view(s,s.mesh2,half,W-half,H,options.side);}
    gl.disable(gl.SCISSOR_TEST);
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,w,h);ctx.drawImage(surface,0,0,w,h);
    if(s.xray){overlay(ctx,s,plant,0,split?w/2:w,h,options.side);if(split)overlay(ctx,s,options.compare,w/2,w/2,h,options.side);const flags=inspectFit(plant);if(flags.length){ctx.fillStyle='#ffc28c';ctx.font='10px ui-monospace,monospace';ctx.fillText('Visual proxy fit: '+flags.length+' possible overlaps',8,h-24);}}
    ctx.font='10px ui-monospace,monospace';ctx.fillStyle='#b9c9c7';
    if(split){ctx.fillRect(w/2,0,1,h);ctx.fillText('SIMULATED TRUTH',9,15);ctx.fillStyle='#eab777';ctx.fillText('ESTIMATED',w/2+9,15);}
    else{ctx.fillText((plant.sites||[]).length<=2?'PROTOTYPE / HAND FRAME':'EXPERIMENTAL SENSOR ARRAY',9,15);ctx.fillText('DRAG TO ORBIT',9,h-9);}
    return true;
  }catch(e){console.warn('SIMCAP anatomical view unavailable',e);cache.set(canvas,false);return false;}
}

/** The hand as a few capsules ([a, b, radius], metres), each inside the drawn flesh: the stage's shader shades the skin
 *  by them (contact shadows, occlusion in folds and between fingers). Display only. Packed as two vec4 per capsule:
 *  (a, r), (b, 0). */
export function handCapsules(plant,{forearm=false}={}){
  const out=[];
  plant.fingers.forEach((f,i)=>{
    const r=perFinger[i]||.007,radii=i===0?(f.pts.length===4?[1.22,1.05,.86,.72]:[1,.83,.71]):[1,.94,.812,.707];
    for(let j=0;j<f.pts.length-1;j++){
      const a=f.pts[j],b=f.pts[j+1];
      const radius=r*Math.min(radii[j],radii[j+1])*.78;
      // The end hemisphere of the shadow proxy must terminate inside the pad.
      const rounded=(i===0||i===4)&&j===f.pts.length-2;
      const end=rounded?sub(b,mul(unit(sub(b,a)),radius*1.12)):b;
      out.push([a,end,radius]);
    }
  });
  for(const y of [-.024,.002,.022,.042]){const [cx,rx,rz]=palmProfile(y),rr=Math.min(rz*.78,rx*.5);out.push([[cx-rx+rr*1.3,y,-.001],[cx+rx-rr*1.3,y,-.001],rr]);}
  if(forearm)out.push([[-.003,-.05,-.001],[-.004,-.2,-.001],.0155]);
  const a=new Float32Array(out.length*8);
  out.forEach(([p,q,r],k)=>{a.set([p[0],p[1],p[2],r,q[0],q[1],q[2],0],k*8);});
  return a;
}



