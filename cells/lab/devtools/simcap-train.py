"""python devtools/simcap-train.py PATH_TO_GENERATED_DIRECTORY. Requires NumPy and scikit-learn."""
import os
for k in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS']: os.environ[k]='1'
import sys,json
from pathlib import Path
import numpy as np
from sklearn.cluster import KMeans

root=Path(sys.argv[1])
def read(name):
    d=np.loadtxt(root/(name+'.csv'),skiprows=1,delimiter=',')
    return d[d[:,-1]==1]
def features(d,mode):
    a,b=d[:,2:5],d[:,5:8]
    return a if mode=='A' else (a-b if mode=='diff' else np.column_stack([a,a-b]))
def fit(data,mode,k,shrink):
    x=features(data,mode)
    model=[]
    for chord in range(32):
        subset=x[data[:,-2]==chord]
        groups=KMeans(n_clusters=k,n_init=3,random_state=19).fit_predict(subset) if k>1 else np.zeros(len(subset))
        components=[]
        for j in range(k):
            v=subset[groups==j]
            mean=v.mean(axis=0)
            cov=(v-mean).T@(v-mean)/len(v)
            cov=(1-shrink)*cov+shrink*np.diag(np.diag(cov))+np.eye(len(mean))*.25
            components.append(dict(mean=mean.tolist(),precision=np.linalg.inv(cov).tolist(),
                logWeight=float(np.log(len(v)/len(subset))-.5*np.linalg.slogdet(cov)[1])))
        model.append(components)
    return model
def score(data,mode,model):
    x=features(data,mode)
    scores=[]
    for components in model:
        terms=[]
        for g in components:
            delta=x-g['mean']
            terms.append(g['logWeight']-.5*np.sum((delta@np.array(g['precision']))*delta,axis=1))
        scores.append(np.logaddexp.reduce(terms,axis=0))
    pred=np.argmax(scores,axis=0)
    ids=data[:,0].astype(int);y=data[:,-2].astype(int)
    per=[dict(seed=int(i),correct=int(np.sum((pred==y)&(ids==i))),n=int(np.sum(ids==i))) for i in np.unique(ids)]
    return dict(correct=int(np.sum(pred==y)),n=len(y),rigMean=float(np.mean([r['correct']/r['n'] for r in per])),perRig=per)
train=read('train');ideal=read('train-ideal');val=read('validation');test=read('test')
assert len(set(train[:,0])&set(test[:,0]))==0 and len(set(val[:,0])&set(train[:,0]))==0 and len(set(test[:,0])&set(val[:,0]))==0
out={};weights={}
for mode in ['A','diff','joint']:
    candidates=[]
    for profile,d in [('ideal',ideal),('rich',train)]:
        for k in [1,2,4]:
            for shrink in [.1,.5]:
                model=fit(d,mode,k,shrink)
                candidates.append((dict(profile=profile,k=k,shrink=shrink,validation=score(val,mode,model)['rigMean']),model))
    best=max(candidates,key=lambda cm:cm[0]['validation'])
    baseline=candidates[0]
    weights[mode]=best[1]
    out[mode]=dict(candidates=[x[0] for x in candidates],winner=best[0],test=score(test,mode,best[1]),baselineTest=score(test,mode,baseline[1]))
(root/'decoder.json').write_text(json.dumps(weights,separators=(',',':')))
(root/'scores.json').write_text(json.dumps(out,indent=2))
for m,v in out.items():print(m,v['winner'],v['test']['correct'],v['test']['n'],v['baselineTest']['correct'])
