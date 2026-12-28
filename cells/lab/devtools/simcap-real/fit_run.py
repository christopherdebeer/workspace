"""fit all 32 polarities to the labelled session, against shuffled labels"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
# usage: fit_run.py <recording.json> <out.json> <shuffles> [loose]
import json,itertools,sys,time,numpy as np;from multiprocessing import Pool;import fit;from scipy.special import logsumexp as L
from clean import load,glitches
REC,OUT,NS=sys.argv[1],sys.argv[2],int(sys.argv[3])
def holds():
    B,A,W,raw,s=load(REC);bad=glitches(B);R=[]
    for l in json.load(open(REC))['labels']:
        c=[x for x in (l['labels'].get('custom') or []) if x!='ft5mag'] if 'start_sample' in l else []
        if c: R.append((c[0],l['start_sample'],l['end_sample']))
    o=[]
    for a,b in zip(R[::2],R[1::2]):
        assert a[0]==b[0];k=np.arange(a[1]+(b[2]-a[1])//5,b[2]+1);k=k[~bad[k]];u=A[k]/np.linalg.norm(A[k],axis=1)[:,None]
        o.append(dict(pose=a[0],B=np.median(B[k],0).tolist(),Y=np.median(B[k]-47.8*u,0).tolist()))
    return o
Q=holds();NM=[p['pose'] for p in Q];H=len(Q);T=[n for n in NM if n not in('reference','all_extended')]
fit.LOOSE='loose' in sys.argv
if fit.LOOSE: fit.rad3=np.radians([45.,45.,60.])
fit.Y=np.array([p['Y'] for p in Q]);fit.B=np.array([p['B'] for p in Q]);fit.SIG=np.sqrt(15.**2+(.05*np.linalg.norm(fit.Y,axis=1))**2)
def lab(seed):
    m={}
    if seed: 
        r=np.random.default_rng(seed)
        while True:
            p=r.permutation(9)
            if (p!=np.arange(9)).sum()>=7: break
        m={T[i]:T[p[i]] for i in range(9)}
    return np.array([[1. if f in fit.F[m.get(n,n)] else 0. for f in range(5)] for n in NM])
SG=list(itertools.product([1,-1],repeat=5))
def job(a):
    q,s,fam=a;e,y=fit.best(fam,s,lab(q),np.arange(H),True,0,6);return q,s,fam,float(e[0]),float(e[1]),y,e[2].tolist(),e[3].tolist()
if __name__=='__main__':
    t=time.time()
    J=[(0,s,f) for f in('scene','palm-skin','deployed') for s in SG]+[(q,s,'scene') for q in range(1,NS+1) for s in SG]
    with Pool(4) as p: R=p.map(job,J,chunksize=8)
    json.dump(dict(holds=Q,loose=fit.LOOSE,runs=[x[:5] for x in R]),open(OUT,'w'));ev=lambda q,f='scene':L([r[3] for r in R if r[0]==q and r[2]==f])-np.log(32)
    print(round(time.time()-t),'s');print({f:round(ev(0,f),1) for f in('scene','palm-skin','deployed')})
    N=np.array([ev(q) for q in range(1,NS+1)]);print('shuffled',np.sort(N)[::-1].round(1));print('true rank',1+(N>ev(0)).sum(),'of',NS+1)
    for r in sorted([r for r in R if r[0]==0 and r[2]=='scene'],key=lambda r:-r[3])[:8]: print(r[1],round(r[3],1),'chi',round(r[4]),'sensor mm',np.round([10*r[6][0],38+10*r[6][1],20+7*r[6][2]]),'yaw~',r[5]*60)
