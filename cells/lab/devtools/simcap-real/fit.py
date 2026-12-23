"""MAP + Laplace fit of puck position/orientation, ring mounts, offset and per-hold pose to the labelled holds"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import numpy as np, json, sys
from hand import markers, field
F={'reference':[],'all_extended':[],'all_flexed':[0,1,2,3,4],'thumb_flex':[0],'index_flex':[1],'middle_flex':[2],'ring_flex':[3],'pinky_flex':[4],'thumb_index':[0,1],'ring_pinky':[3,4],'middle_ring_pinky':[2,3,4]}
Y=B=SIG=None   # set by fit_run.py
LOOSE=False    # True: puck tilt and ring turn almost free
FAM={ # sensor mean, sd (m); radius mean, sd ; thumb segment
 'deployed':  ((0,.033,.010),(.003,.003,.002), .007,.001,0),
 'palm-skin': ((0,.033,.010),(.004,.004,.003),-.007,.001,1),
 'scene':     ((0,.038,.020),(.010,.010,.007),-.009,.002,1)}
NG=3+3+3+5+5+5+5+1; NL=5+4+5
def rot(v):
    t=np.linalg.norm(v,axis=-1)[...,None,None]+1e-12;k=v/t[...,0];K=np.zeros(v.shape[:-1]+(3,3));K[...,0,1]=-k[...,2];K[...,0,2]=k[...,1];K[...,1,0]=k[...,2];K[...,1,2]=-k[...,0];K[...,2,0]=-k[...,1];K[...,2,1]=k[...,0]
    return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*(K@K)
class Fit:
    def __init__(s,fam,sign,lab,idx,mirror,yaw,flip=False,looseq=1.):
        s.f=FAM[fam];s.sign=np.array(sign,float);s.lab=lab[idx];s.y=Y[idx];s.sig=SIG[idx];s.b=B[idx];s.n=len(idx);s.lq=looseq
        c,d=np.cos(yaw),np.sin(yaw);s.R0=np.array([[c,-d,0],[d,c,0],[0,0,1.]])@(np.diag([1,-1,-1.]) if flip else np.eye(3))@np.diag([-1. if mirror else 1.,1,1])
    def pred(s,g,l):
        m,sd,r,rs,seg=s.f
        sen=np.array(m)+g[...,0:3]*np.array(sd); R=rot(g[...,3:6]*rad3)@s.R0; off=g[...,6:9]*30e0
        ck=g[...,9:14]*(60 if LOOSE else 20);ti=g[...,14:19]*(20 if LOOSE else 10);sl=g[...,19:24]*.003;ra=r+g[...,24:29]*rs;sc=1+.1*g[...,29]
        q=np.where(s.lab>0,.85,.08)+l[...,0:5]*np.where(s.lab>0,.20,.12)*s.lq
        C,A=markers(q,l[...,5:9]*6,ck[...,None,:]+l[...,9:14]*12,np.broadcast_to(ti[...,None,:],q.shape),np.broadcast_to(sl[...,None,:],q.shape),np.broadcast_to(ra[...,None,:],q.shape),seg)
        b,d=field(C,A,s.sign,sen[...,None,:],np.broadcast_to(sc[...,None],q.shape[:-1]))
        return np.einsum('...ij,...hj->...hi',R,b)+off[...,None,:],d,q
    def res(s,g,l):
        p,d,q=s.pred(g,l); e=(s.y-p)/s.sig[:,None]
        sat=s.b>3150; e=np.where(sat,np.maximum(e,0),e)
        pen=np.maximum(0,.010-d)/.001                 # magnet cannot be inside the puck
        return np.concatenate([e,pen,np.maximum(0,q-1.1)/.05+np.maximum(0,-.1-q)/.05],-1)
    def solve(s,rs,iters=60):
        g=rs.normal(size=NG)*.5;l=rs.normal(size=(s.n,NL))*.3;lam=1.;eps=1e-4
        def cost(g,l,r=None):
            r=s.res(g,l);return (r*r).sum()+(g*g).sum()+(l*l).sum(),r
        c,r=cost(g,l)
        for it in range(iters):
            Gg=np.concatenate([g[None]+eps*np.eye(NG),np.repeat(g[None],NL,0)]);LL=np.repeat(l[None],NG+NL,0)
            for k in range(NL): LL[NG+k,:,k]+=eps
            J=(s.res(Gg,LL)-r)/eps; Jg=J[:NG].transpose(1,2,0);Jl=J[NG:].transpose(1,2,0)     # hold,res,par
            W=np.einsum('hra,hrb->hab',Jl,Jl);V=np.einsum('hra,hrb->hab',Jg,Jl);U=np.einsum('hra,hrb->ab',Jg,Jg)
            bg=np.einsum('hra,hr->a',Jg,r)+g;bl=np.einsum('hra,hr->ha',Jl,r)+l;ok=False
            for _ in range(8):
                Wi=np.linalg.inv(W+np.eye(NL)*(1+lam));T=V@Wi;Sg=U+np.eye(NG)*(1+lam)-np.einsum('hab,hcb->ac',T,V)
                dg=-np.linalg.solve(Sg,bg-np.einsum('hab,hb->a',T,bl));dl=-np.einsum('hab,hb->ha',Wi,bl+np.einsum('hab,a->hb',V,dg))
                k=min(1,1.5/max(1e-9,np.abs(dg).max(),np.abs(dl).max()));c2,r2=cost(g+k*dg,l+k*dl)
                if c2<c: ok=True;break
                lam*=4
            if not ok: break
            done=c-c2<1e-3*c2/10; g,l,c,r=g+k*dg,l+k*dl,c2,r2;lam=max(lam/4,1e-6)
            if done and it>8: break
        Wi=np.linalg.inv(W+np.eye(NL));Sg=U+np.eye(NG)-np.einsum('hab,hcb->ac',V@Wi,V)
        ev=-.5*c-.5*np.linalg.slogdet(Sg)[1]-.5*np.linalg.slogdet(W+np.eye(NL))[1].sum()-3*np.log(s.sig).sum()-1.5*s.n*np.log(2*np.pi)
        return ev,c,g,l
rad3=np.radians([12.,12.,25.])
def best(fam,sign,lab,idx,mirror,seed,starts=4,flip=False):
    rs=np.random.default_rng(seed);out=None
    for y in range(starts):
        o=Fit(fam,sign,lab,idx,mirror,2*np.pi*y/starts,flip).solve(rs)
        if out is None or o[0]>out[0][0]: out=(o,y)
    return out
