"""what the puck's own clock says about gaps, and whether they follow magnetometer reads     python3 -I gaps.py <raw>/GAMBIT"""
import json,glob,sys,numpy as np
A=[];M=[]
for f in sorted(glob.glob(sys.argv[1]+'/*.json')):
    try: j=json.load(open(f))
    except ValueError: continue
    if not isinstance(j,dict) or 'samples' not in j: continue
    s=[x for x in j['samples'] if x.get('mx') is not None and x.get('t') is not None]
    if len(s)<200: continue
    t=np.array([x['t'] for x in s],float);d=np.diff(t);ok=(d>0)&(d<2000)
    if ok.mean()<.98 or np.median(d)<10: continue                     # an older firmware's clock: not usable
    g=lambda *k:np.array([[x.get(a) or 0 for a in k] for x in s],float);new=np.r_[False,(np.diff(g('mx','my','mz'),axis=0)!=0).any(1)]
    L=ok&(d>60);T=d[ok].sum();at=t[new];fr=np.diff(at);before=new[:-1]   # d[i] is the step after sample i
    A.append((ok.sum()/T*1000,d[L].sum()/T,L.sum()/T*1000,np.median(d[L]),np.median(fr[(fr>0)&(fr<5000)]),L[before&ok].mean(),L[~before&ok].mean()));M.append(len(s))
print(len(A),'sessions with a usable clock,',sum(M),'samples')
for n,v,lo,hi in zip(['samples per second','share of time inside gaps (> 60 ms)','gaps per second','gap length, ms','ms between new magnetometer values','P(gap after a new magnetometer value)','P(gap after a repeated one)'],np.median(A,0),np.min(A,0),np.max(A,0)): print(f'{n}: median {v:.3g} ({lo:.3g} to {hi:.3g})')
