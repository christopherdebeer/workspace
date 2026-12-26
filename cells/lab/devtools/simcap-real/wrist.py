"""field and pose information at palm and wrist-strap positions"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import numpy as np;from hand import *
z5=np.zeros(5);rs=np.random.default_rng(1);C0=np.full((5,5),.75);np.fill_diagonal(C0,1);C0[0,1:]=C0[1:,0]=.35;PR={'fingers independent':np.eye(5)*.3**2,'fingers move together (as real hands do)':C0*.3**2}
SITES={'palm (simulated so far)':[(0,33,10)],'palm, puck as built':[(5,50,25)],'wrist, strap 45 mm back, one':[(4,-45,22)],'wrist strap, two 25 mm apart across':[(-9,-45,22),(16,-45,22)],'wrist strap, two along the arm':[(4,-35,22),(4,-60,22)],'wrist crease, two across':[(-9,-20,20),(16,-20,20)]}
qs=rs.uniform(.05,.95,(200,5))
def B(q,site,side,sign,k=1.):
    C,A=markers(q,np.zeros(q.shape[:-1]+(4,)),*[np.broadcast_to(z5,q.shape)]*3,np.full(q.shape,.007 if side=='dorsal' else -.009),1);b,d=field(C,A,sign,np.array(site)/1000.);return b*k,d
for side in('palmar','dorsal'):
  for nm,ss in SITES.items():
    o=[B(np.zeros(5),s,side,[1]*5)[0] for s in ss];w=[]
    for f in range(5):
        q=np.zeros(5);q[f]=.9;w.append(max(np.linalg.norm(B(q,s,side,[1]*5)[0]-o[i]) for i,s in enumerate(ss)))
    fist=np.linalg.norm(B(np.full(5,.9),ss[0],side,[1]*5)[0]-o[0]);line=f"{side:6s} {nm:36s} single finger {np.round(w,1)} fist {fist:.1f} µT |"
    for noise,mg in((1.,1.),(5.,1.),(5.,8.)):
        res=[]
        for pn,Pc in PR.items():
            v=[]
            for q in qs[:100]:
                J=[]
                for s in ss:
                    J.append(np.stack([(B(q+1e-3*np.eye(5)[i],s,side,[1]*5,mg)[0]-B(q,s,side,[1]*5,mg)[0])/1e-3 for i in range(5)],1))
                J=np.concatenate(J);v.append(np.sqrt(np.diag(np.linalg.inv(np.linalg.inv(Pc)+J.T@J/noise**2)).mean())/.3)
            res.append('%.0f%%'%(100*np.median(v)))
        line+=f" err {noise:.0f}µT x{mg:.0f}: {'/'.join(res)}"
    print(line)
print('last columns: remaining uncertainty as % of knowing nothing, independent / together')
