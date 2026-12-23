"""numpy port of client/simcap/pose.mjs, batched, point dipoles; the puck contact limit on the thumb is left out"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import numpy as np
rad=np.radians
ROOT=np.array([[-.035,.022,0],[-.024,.058,0],[-.006,.064,0],[.012,.061,0],[.028,.052,0]]);LEN=[None,[.040,.024,.017],[.044,.028,.019],[.041,.025,.018],[.032,.020,.015]];SPR=[-55,-8,-2,6,14]
MOM=1.4*np.pi*.003**2*.003/(4e-7*np.pi)
def st(*a): return np.stack(np.broadcast_arrays(*a),-1)
def mount(start,t,L,n,lat,clock,tilt,slide,radius):
    c,i=rad(clock)[...,None],rad(tilt)[...,None]; r=np.cos(c)*n+np.sin(c)*lat
    return start+t*(L/2+slide[...,None])-r*radius[...,None], np.cos(i)*r+np.sin(i)*t
def markers(q,abd,clock,tilt,slide,radius,thumbseg):
    """q (...,5) flexion 0..1, abd (...,4) deg; mounts (...,5). radius<0 palmar (as pose.mjs: centre = -radial*radius)"""
    C=[];A=[]
    cmc=12+45*q[...,0];opp=35*q[...,0];ip=5+58*q[...,0]
    sw=rad(40-.55*cmc);ab=rad(8+.6*opp);pr=rad(42+.6*opp+.5*cmc)
    m=st(-np.sin(sw)*np.cos(ab),np.cos(sw)*np.cos(ab),np.sin(ab)); z=np.array([0,0,1.])
    n0=z-m*m[...,2:3];n0/=np.linalg.norm(n0,axis=-1,keepdims=True);tw=np.cross(n0,m);tw/=np.linalg.norm(tw,axis=-1,keepdims=True);tw=np.where(tw[...,:1]<0,-tw,tw)
    n=n0*np.cos(pr)[...,None]+tw*np.sin(pr)[...,None];ax=np.cross(m,n);p=np.array([-.020,.010,.006])+m*.044
    for j,(a,L) in enumerate([(rad(.8*cmc),.033),(rad(.8*cmc+ip),.024)]):
        t=m*np.cos(a)[...,None]+n*np.sin(a)[...,None];nn=n*np.cos(a)[...,None]-m*np.sin(a)[...,None]
        if j==thumbseg: c,x=mount(p,t,L,nn,ax,clock[...,0],tilt[...,0],slide[...,0],radius[...,0]);C.append(c);A.append(x)
        p=p+t*L
    for f in range(1,5):
        yaw=rad(SPR[f]+abd[...,f-1]);lat=st(np.cos(yaw),-np.sin(yaw),0*yaw);p=np.broadcast_to(ROOT[f],lat.shape)
        an=[4+66*q[...,f]];an.append(an[0]+5+76*q[...,f])
        for j in range(2):
            a=rad(an[j]);t=st(np.sin(yaw)*np.cos(a),np.cos(yaw)*np.cos(a),np.sin(a));nn=np.cross(lat,t)
            if j==1: c,x=mount(p,t,LEN[f][1],nn,lat,clock[...,f],tilt[...,f],slide[...,f],radius[...,f]);C.append(c);A.append(x)
            p=p+t*LEN[f][j]
    return np.stack(C,-2),np.stack(A,-2)
def field(C,A,sign,sensor,scale=1.):
    r=sensor[...,None,:]-C;d2=(r*r).sum(-1);d2=np.maximum(d2,.006**2);d=np.sqrt(d2);mr=(A*r).sum(-1)
    B=.1*MOM*(3*mr[...,None]*r/d2[...,None]-A)/(d*d2)[...,None]
    return (B*np.asarray(sign)[...,None]*np.asarray(scale)[...,None,None]).sum(-2),d
if __name__=='__main__':
    q=np.array([.3,.6,.2,.8,.5]);z=np.zeros(5)
    for rr,seg in((.007,0),(-.007,1)):
        C,A=markers(q,np.zeros(4),z,z,z,np.full(5,rr),seg);print(np.round(C*1000,3).tolist());print(np.round(field(C,A,[1,1,-1,1,-1],np.array([0,.033,.010]))[0],3))
