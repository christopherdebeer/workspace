"""score the labelled session against shuffled labels; summarise the unlabelled ones"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import json,numpy as np
R=json.load(open('m_current.json'))+json.load(open('m_aligned.json'));D=json.load(open('streams.json'))
F=[[],[],[0,1,2,3,4],[0],[1],[2],[3],[4],[0,1],[3,4],[2,3,4]];Y=np.array([[f in x for f in range(5)] for x in F],float)
lb=[r for r in R if 'P' in r];P=np.array([r['P'] for r in lb])
def sc(P,Y): a=P-P.mean(1,keepdims=True);b=Y-Y.mean(0);return (a*b).sum((1,2))/np.sqrt((a*a).sum((1,2))*(b*b).sum())
r0=sc(P,Y);rg=np.random.default_rng(0)
for s in(1,.15):
    m=np.array([r['sc']==s for r in lb]);N=[]
    for _ in range(2000):
        p=np.r_[0,1,2+rg.permutation(9)];N.append(sc(P[m],Y[p]).max())
    b=np.argmax(np.where(m,r0,-9));print('field scale',s,'best r %.2f'%r0[b],{k:lb[b][k] for k in('mn','flip','sg','y')},'median r over settings %.2f'%np.median(r0[m]),'shuffled best: median %.2f 95%% %.2f, p=%.3f'%(np.median(N),np.percentile(N,95),np.mean(np.array(N)>=r0[b])));print(np.round(P[b],2).tolist())
print('unlabelled: predicted mean / movement of flexion, per session, range over orientations')
for n in D:
    q=[r for r in R if r['name']==n and True]
    if q and 'P' not in q[0]: m=np.array([r['mean'] for r in q]);print(n,'signal %.1f'%D[n]['rms'],'mean flexion by setting: spread between settings %.2f'%m.std(0).mean(),'movement %.2f'%np.mean([r['sd'] for r in q]),'stated sd %.2f'%np.mean([r['stated'] for r in q]),'beyond range %.0f%%'%(100*np.mean([r['out'] for r in q])))
