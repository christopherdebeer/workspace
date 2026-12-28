"""usage: streams.py <raw>/GAMBIT ; writes streams.json (25 Hz, cleaned) for replay_models.py"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
from clean import *
out={}
print('session            n   |B|50 |B|95  tilt-spread  finger-like signal rms µT (after best constant offset)')
for f in sorted(glob.glob(sys.argv[1]+'/*.json')):
    if 'manifest' in f or os.path.getsize(f)<2.5e5: continue
    try:B,A,W,raw,s=load(f)
    except Exception: continue
    n=len(B)
    if n<300: continue
    t=np.array([x['t'] if x.get('t') is not None else np.nan for x in s],float);bad=glitches(B,big=150)|(np.abs(np.linalg.norm(A,axis=1)-1)>1.2)
    dt=np.diff(t,prepend=t[0]);
    if np.isnan(t).any(): T=np.arange(n)/20.
    else: T=np.cumsum(np.where((dt>0)&(dt<1000),dt,30))/1000
    k=~bad&(np.linalg.norm(A,axis=1)>.2);T,B,A,W,raw=T[k],B[k],A[k],W[k],raw[k];W=W-np.median(W,0)*(np.linalg.norm(W-np.median(W,0),axis=1).mean()<30)
    na=np.linalg.norm(A,axis=1);ok=np.abs(na-1)<.08;U=A/na[:,None]
    bst=None
    for fy in (1,-1):
        y=((B*[1,fy,1])*U).sum(1)
        X=U[ok];r=y[ok]-47.8;c=np.linalg.solve(X.T@X+2e-3*np.eye(3)*len(X),X.T@r);e=r-X@c
        if bst is None or np.sqrt((e**2).mean())<.8*bst[0]: bst=(np.sqrt((e**2).mean()),fy,c)
    B=B*[1,bst[1],1]
    g=np.arange(T[0],T[-1],.04);ix=np.searchsorted(T,g,side='right')-1
    nm=os.path.basename(f)[:19];lab=[-1]*n
    if '31T14' in nm:
        for l in json.load(open(f))['labels']:
            c=[x for x in (l['labels'].get('custom') or []) if x!='ft5mag'] if 'start_sample' in l else []
            if c:
                for i in range(l['start_sample'],l['end_sample']+1): lab[i]=['reference','all_extended','all_flexed','thumb_flex','index_flex','middle_flex','ring_flex','pinky_flex','thumb_index','ring_pinky','middle_ring_pinky'].index(c[0])
    L=np.array(lab)[k][ix]
    b=np.linalg.norm(B,axis=1);print(nm,str(n).rjust(5),*(str(round(v)).rjust(6) for v in np.percentile(b,[50,95])),U.std(0).round(2),'y axis',bst[1],'rms %.1f'%bst[0],'offset',bst[2].round())
    out[nm]=dict(mag=B[ix].round(2).tolist(),acc=(A[ix]*9.81).round(3).tolist(),gyro=W[ix].round(2).tolist(),rail=(np.abs(raw[ix])>=32767).any(1).astype(int).tolist(),lab=L.tolist(),rms=bst[0],off=bst[2].tolist(),b50=float(np.median(b)))
json.dump(out,open('streams.json','w'))
