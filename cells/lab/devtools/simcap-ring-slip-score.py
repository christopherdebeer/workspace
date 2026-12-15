"""Score four matched SIMCAP layouts under independent end-joint motion and an isolated ring slip."""
import json
import sys
from pathlib import Path
import numpy as np

root, dest = map(Path,sys.argv[1:])
manifest = json.loads((root/'manifest.json').read_text())
layouts = manifest['layouts']
policies = ['current', 'open_history']
sessions = manifest['sessions']
digits = ['thumb','index','middle','ring','little']
modes = ['coupled','independent']
# Dimensions of each input row and permitted magnetic columns are defined in the generator's manifest.
datasets = {s['seed']:np.fromfile(root/(str(s['seed'])+'.bin'),'<f4').reshape(2,400,49) for s in sessions}
def build(split,layout,policy):
    xs,ys,keys=[],[],[]
    for s in sessions:
        if s['split']!=split: continue
        data=datasets[s['seed']]
        i=s['seed']-manifest['seeds'][split][0]
        for m in range(2):
            a=data[m]
            frames=np.arange(45,len(a))
            valid=a[:,24].astype(bool)
            if not valid[:20].all():
                raise ValueError('Opening reference saturated')
            frames=frames[valid[frames]&valid[frames-3]&valid[frames-10]]
            for slip in ([(i//2)%2] if split=='train' else [0,1]):
                start=25+slip*12+layout*3
                b=a[:,start:start+3]
                x=[np.minimum(a[frames,:1],4),a[frames,1:7],b[frames]]
                if policy=='open_history':
                    x.extend((b[frames]-b[:20].mean(0),b[frames]-b[frames-3],b[frames]-b[frames-10]))
                xs.append(np.column_stack(x))
                ys.append(a[frames,7:24])
                keys.append(np.column_stack([np.full(len(frames),v) for v in (s['seed'],m,slip)]+[frames-s['eventFrame']]))
    return np.vstack(xs).astype('d'),np.vstack(ys).astype('d'),np.vstack(keys)

def metric(pred,y):
    tips=np.linalg.norm((pred[:,:15]-y[:,:15]).reshape(-1,5,3),axis=2)
    return np.column_stack((tips.mean(1),tips,abs(pred[:,15:]-y[:,15:])))

def fit(layout,policy):
    x,y,_=build('train',layout,policy)
    v,truth,_=build('validation',layout,policy)
    mu=x.mean(0)
    sd=np.maximum(x.std(0),1e-6)
    rng=np.random.default_rng(114)
    w=rng.normal(size=(x.shape[1],384))/np.sqrt(x.shape[1])
    bias=rng.normal(0,.5,384)
    def features(x):
        z=np.clip((x-mu)/sd,-8,8)
        return np.column_stack((np.ones(len(z)),z,np.tanh(z@w+bias)))
    g=0
    cross=0
    for start in range(0,len(x),4096):
        a=features(x[start:start+4096])
        g+=a.T@a
        cross+=a.T@y[start:start+4096]
    v=features(v)
    fits=[]
    for lam in (.1,3,30,300):
        beta=np.linalg.solve(g+lam*np.eye(len(g)),cross)
        loss=metric(v@beta,truth)[:,0].mean()
        fits.append((loss,lam,beta))
    loss,penalty,beta=min(fits,key=lambda item:item[0])
    def predict(a):
        return np.vstack([features(a[k:k+4096])@beta for k in range(0,len(a),4096)])
    return float(loss),penalty,predict

models={}
validation={}
for layout,name in enumerate(layouts):
    validation[name]={}
    for policy in policies:
        loss,lam,model=fit(layout,policy)
        models[name,policy]=model
        validation[name][policy]=dict(mean_mm=loss,penalty=lam)
# Select a single policy across all layouts before loading any test inputs into the estimators.
selected=min(policies,key=lambda p:np.mean([s[p]['mean_mm'] for s in validation.values()]))
print('selected:',selected,flush=True)
test_rigs=sorted(s['seed'] for s in sessions if s['split']=='test')
idx=np.random.default_rng(5002).integers(0,len(test_rigs),(10000,len(test_rigs)))
def interval(perrig):
    return dict(mean=perrig.mean(0).tolist(),ci95=np.quantile(perrig[idx].mean(1),[.025,.975],axis=0).tolist())
def rigmeans(e,mask,keys):
    return np.stack([e[mask&(keys[:,0]==s)].mean(0) for s in test_rigs])
layout_results={}
rig_stats={}
for layout,name in enumerate(layouts):
    x,y,keys=build('test',layout,selected)
    pred=models[name,selected](x)
    e=metric(pred,y)
    baseline,slipped=keys[:,2]==0,keys[:,2]==1
    assert np.array_equal(keys[baseline][:,[0,1,3]],keys[slipped][:,[0,1,3]])
    assert np.array_equal(y[baseline],y[slipped])
    difference=np.linalg.norm((pred[baseline,:15]-pred[slipped,:15]).reshape(-1,5,3),axis=2)
    assert difference[keys[baseline,3]<0].max()<1e-7
    after=keys[baseline,3]>=0
    def describe(window):
        return dict(mean_mm=difference[window].mean(),p90_mm=np.quantile(difference[window],.9))
    impact=rigmeans(e,slipped&(keys[:,3]>=0),keys)-rigmeans(e,baseline&(keys[:,3]>=0),keys)
    groups={}
    for cond,mask in [('all',np.ones(len(e),bool)),('coupled',keys[:,1]==0),('independent',keys[:,1]==1),
                      ('stable',baseline),('slipped',slipped)]:
        per=rigmeans(e,mask,keys)
        groups[cond]=dict(means=per.mean(0).tolist(),p90_tip_mm=np.quantile(e[mask,1:6],.9),
                          per_digit_p90_mm=np.quantile(e[mask,1:6],.9,axis=0).tolist(),worst_rig_mean_mm=per[:,0].max())
        rig_stats[name,cond]=per
    layout_results[name]=dict(groups=groups,slip_error_change=interval(impact),slip_tip_displacement={
        'event_frame':describe(keys[baseline,3]==0),'first_second':describe((keys[baseline,3]>=0)&(keys[baseline,3]<25)),
        'after_event':describe(after)},rig_means=rig_stats[name,'all'].tolist())
    print(name,groups['all']['means'],flush=True)
contrasts={}
for original,candidate in [('original','little'),('original','ring'),('original','both'),('little','both'),('ring','both')]:
    contrasts[original+'_minus_'+candidate]={g:interval(rig_stats[original,g]-rig_stats[candidate,g])
                                              for g in ('all','coupled','independent')}
# Fixed time-only population prior fitted exclusively to training poses in empirical time bins.
train_current,train_y,_=build('train',0,'current')
train_x=train_current[:,0]
test_x,test_y,test_k=build('test',0,'current')
bins=np.minimum((train_x*5).astype(int),20)
prior=np.vstack([train_y[bins==b].mean(0) if (bins==b).any() else train_y.mean(0) for b in range(21)])
pe=metric(prior[np.minimum((test_x[:,0]*5).astype(int),20)],test_y)
prior_groups={g:pe[mask].mean(0).tolist() for g,mask in [('all',np.ones(len(pe),bool)),('independent',test_k[:,1]==1)]}
out=dict(metrics=['all_tip_mm']+[f+'_mm' for f in digits]+['ring_DIP_deg','little_DIP_deg'],
         model=selected,validation=validation,training_rows=len(train_y),test_rows=len(test_y),test_seeds=test_rigs,
         prior=prior_groups,layouts=layout_results,paired_gains=contrasts,seeds=manifest['seeds'],
         rail_exclusions=sum(s['excluded'] for s in sessions),
         test_distal_stop_frame_counts=[sum(s['axialStop'][i] for s in sessions if s['split']=='test') for i in range(2)],
         test_rigs_at_stop=[s['seed'] for s in sessions if s['split']=='test' and any(s['axialStop'])])
dest.write_text(json.dumps(out,indent=1,allow_nan=False)+'\n')
