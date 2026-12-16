"""Score causal observations from simcap-seat-replay.mjs. Usage: python scorer.py DIR PROBES_JSON OUT_JSON"""
import json
import sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

root, probes_file, dest = map(Path, sys.argv[1:])
protocol = json.loads((root/'manifest.json').read_text())
seeds = {s:list(range(a,a+n)) for s,(a,n) in protocol['splits'].items()}
seats, arms, families = (protocol[k] for k in ['seats','arms','families'])
n = protocol['frames']
check = protocol['checkFrame']
meta, obs, truth = {}, {}, {}
for ids in seeds.values():
    for seed in ids:
        meta[seed] = json.loads((root/f'{seed}.json').read_text())
        obs[seed] = np.memmap(root/f'{seed}.obs', '<f4', 'r', shape=(2,4,2,n,12))
        truth[seed] = np.fromfile(root/f'{seed}.truth', '<f4').reshape(n,15)

def dump(x):
    if isinstance(x,np.ndarray): return x.tolist()
    if isinstance(x,np.generic): return x.item()
    raise TypeError(type(x))

def delta(seed,seat,arm,fam,routine):
    fixture,count=routine.split('_')
    return np.array(meta[seed]['check'][f'{seat}/{arm}'][fam][fixture][:3 if count=='open' else 9])

def detector(seat,fam,routine):
    def sample(ids,arm):
        return np.array([delta(s,seat,arm,fam,routine) for s in ids])
    train=sample(seeds['train'],'quiet')
    mean=train.mean(0)
    cov=np.cov(train.T)
    inv=np.linalg.inv(cov+np.eye(len(mean))*.04*np.trace(cov)/len(mean))
    def score(rows):
        x=rows-mean
        return np.einsum('ij,jk,ik->i',x,inv,x)
    cutoff=np.quantile(score(sample(seeds['cal'],'quiet')),.95,method='higher')
    def flags(ids,arm):
        return score(sample(ids,arm))>cutoff
    return flags,cutoff

def feature(row,fam,mode,offset=None):
    k=np.arange(len(row))
    t=np.minimum(k/25,4)[:,None]
    if mode=='prior': return t
    imu=row[:,6:12].astype('d')
    base=[t,imu,imu-imu[np.maximum(0,k-4)]]
    if mode=='imu': return np.column_stack(base)
    b=row[:,3*fam:3*fam+3].astype('d').copy()
    if offset is not None: b[check:]-=offset
    return np.column_stack(base+[b,b-b[:15].mean(0)]+[b-b[np.maximum(0,k-l)] for l in (2,6,12)])

def dataset(split,fam,mode,step):
    xs,ys=[],[]
    times=np.arange(19,n,step)
    for idx,seed in enumerate(seeds[split]):
        # Each rig visits all 16 seat, load and reseat branches across the training population.
        for si in range(2):
            for arm in range(4):
                branch=(idx+arm+si)%2
                x=feature(obs[seed][si,arm,branch],fam,mode)
                xs.append(x[times]);ys.append(truth[seed][times])
    return np.vstack(xs),np.vstack(ys)

def lengths(pred,target):
    return np.linalg.norm((pred-target).reshape(-1,5,3),axis=-1)

class Tracker:
    def __init__(self,fam,mode):
        x,y=dataset('train',fam,mode,4)
        vx,vy=dataset('tune',fam,mode,8)
        self.mu=x.mean(0);self.sd=np.maximum(x.std(0),1e-5)
        r=np.random.default_rng(127)
        self.w=r.normal(size=(x.shape[1],192))/np.sqrt(x.shape[1]);self.bias=r.normal(0,.5,192)
        g=0; b=0
        for k in range(0,len(x),2048):
            phi=self.phi(x[k:k+2048]);g+=phi.T@phi;b+=phi.T@y[k:k+2048]
        self.bank=np.vstack([truth[s][19::2] for s in seeds['train']]).astype('d')
        self.bone_tree=cKDTree(self.bank)
        errors=[]
        for penalty in (.3,10,100):
            beta=np.linalg.solve(g+penalty*np.eye(len(g)),b)
            pred=self.phi(vx)@beta
            errors.append((lengths(pred,vy).mean(),penalty,beta))
        self.tune_error,self.penalty,self.beta=min(errors,key=lambda x:x[0])
        # A sensor-conditioned neighbourhood provides feasible full-hand alternatives.
        # Index by a learned low-dimensional embedding of causal observations, represented in tip space.
        self.alt_bank=y[::4]
        self.obs_tree=cKDTree(self.phi(x[::4])@self.beta)
    def phi(self,x):
        z=np.clip((x-self.mu)/self.sd,-8,8)
        return np.column_stack([np.ones(len(z)),z,np.tanh(z@self.w+self.bias)])
    def predict(self,x,spread=False):
        center=self.phi(x)@self.beta
        pred=self.bank[self.bone_tree.query(center,k=1)[1]]
        if not spread: return pred
        alt=self.alt_bank[self.obs_tree.query(center,k=24)[1]]
        distances=np.linalg.norm((alt-pred[:,None,:]).reshape(-1,24,5,3),axis=-1)
        return pred,np.quantile(distances,.8,axis=1)
    def smoothed(self,x,alpha,where):
        center=self.phi(x)@self.beta
        # A causal first-order filter in tip coordinates, then project to a realised whole hand.
        for k in range(1,len(center)):
            center[k]=alpha*center[k]+(1-alpha)*center[k-1]
        return self.bank[self.bone_tree.query(center[where],k=1)[1]]

frames=np.arange(19,n,3)
post=frames>=check+14
hold=(frames>=103)&(frames<125)
hold0=np.searchsorted(frames,94)
last=np.searchsorted(frames,check)-1
bootstrap=np.random.default_rng(245).integers(0,len(seeds['test']),(5000,len(seeds['test'])))
def interval(d):
    d=np.asarray(d)
    return {'mean':d.mean(0),'ci95':np.quantile(d[bootstrap].mean(1),[.025,.975],axis=0)}
def summarize(e):
    return {'mean_mm':e.mean(),'p90_mm':np.quantile(e,.9),'per_digit_mean_mm':e.mean((0,1)),
            'per_digit_p90_mm':np.quantile(e,.9,axis=(0,1)), 'worst_rig_mean_mm':e.mean((1,2)).max(),
            'mean_rig_p90_mm':np.quantile(e,.9,axis=(1,2)).mean()}

result={'protocol':protocol,'fit':{},'hardware':{},'controls':{},'contrasts':{},'uncertainty':{},
        'motion':{},'references':{},'source_checks':{},'paired_rig_results':{},'probes':[]}
ids=seeds['test']
for name in ['free','flat','form']:
    for span in (['open'] if name=='flat' else ['open','three']):
        items=[meta[s]['checks'][name]['byHold'][0] if span=='open' else meta[s]['checks'][name] for s in ids]
        result['references'][name+'_'+span]={k:np.sqrt(np.mean([x[j] for x in items])) for k,j in
                                           [('joint_revisit_rms_deg','jointSq'),('tip_revisit_rms_mm','tipSq')]}
for seat in seats:
    a=[meta[s]['mechanics'][seat+'/combined'] for s in ids]
    result['motion'][seat]={}
    for label,key in [('translation_mm','distance'),('rotation_euler_norm_deg','angle')]:
        arr=np.array([x[key] for x in a])
        result['motion'][seat][label]={'pooled_p90':np.quantile(arr,.9),'median_peak_per_rig':np.median(arr.max(1)),
                                      'median_at_check':np.median(arr[:,check-1]),'max':arr.max()}
result['source_checks']={'rail_samples':sum(x['minmax']['rails'] for x in meta.values()),
                         'minimum_clearance_mm':min(x['minmax']['minClearanceMm'] for x in meta.values()),
                         'max_12_vs_24_substep_generalized_distance_mm':max(v['convergenceMax'] for s in ids[:4] for v in meta[s]['mechanics'].values())}
probes=json.loads(probes_file.read_text())
per_rig={}
errors_by_layout={}
for fi,fam in enumerate(families):
    model=Tracker(fi,'fused')
    result['controls'][fam]={'ridge':model.penalty,'tune_unprojected_mean_mm':model.tune_error}
    filter_tune={}
    for alpha in (1.,.45,.25):
        movement=[];frozen=[]
        for seed in seeds['tune']:
            for si in range(2):
                x=feature(obs[seed][si,3,0],fi,'fused')
                pred=model.smoothed(x,alpha,frames)
                movement.append(lengths(pred[post],truth[seed][frames[post]]).mean())
                frozen.append(lengths(pred[hold],np.broadcast_to(pred[hold0],pred[hold].shape)).mean())
        filter_tune[alpha]={'post_mean':np.mean(movement),'hold_false_mean':np.mean(frozen)}
    eligible=[a for a,v in filter_tune.items() if v['post_mean']<=filter_tune[1.]['post_mean']+1.]
    alpha=min(eligible,key=lambda a:filter_tune[a]['hold_false_mean'])
    result['controls'][fam].update({'filter_tune':filter_tune,'alpha':alpha})
    calibrate=[]
    for seed in seeds['cal']:
        for si in range(2):
            for ai in range(4):
                x=feature(obs[seed][si,ai,0],fi,'fused')[frames[post]]
                p,w=model.predict(x,True)
                calibrate.append(lengths(p,truth[seed][frames[post]])-w)
    correction=np.quantile(np.vstack(calibrate),.90,axis=0,method='higher')
    result['uncertainty'][fam]={'additive_calibration_mm':correction}
    other={mode:Tracker(fi,mode) for mode in ('prior','imu')}
    for si,seat in enumerate(seats):
        hardware_key=seat+'/'+fam
        alarm={}
        result['fit'][hardware_key]={}
        for routine in protocol['routines']:
            flags,cutoff=detector(seat,fam,routine)
            alarm[routine]={arm:flags(ids,arm) for arm in arms}
            result['fit'][hardware_key][routine]={'cutoff':cutoff,'n':len(ids),
                'test_alarm_n':{arm:int(bits.sum()) for arm,bits in alarm[routine].items()}}
        # The independently specified three-pose form is the primary reseat policy.
        for ai,arm in enumerate(arms):
            key=hardware_key+'/'+arm
            allerr={};test_cov=[];test_rad=[];false_motion=[];smooth_hold=[]
            for i,s in enumerate(ids):
                inputs=obs[s][si,ai]
                y=truth[s][frames]
                full=feature(inputs[0],fi,'fused')
                x=full[frames]
                p,w=model.predict(x,True)
                radius=np.maximum(0,w+correction)
                err=lengths(p,y);test_cov.append((err<=radius)[post]);test_rad.append(radius[post])
                false_motion.append(lengths(p[hold],np.broadcast_to(p[hold0],p[hold].shape)))
                rez=model.predict(feature(inputs[1],fi,'fused')[frames])
                smooth=model.smoothed(full,alpha,frames)
                smooth_hold.append(lengths(smooth[hold],np.broadcast_to(smooth[hold0],smooth[hold].shape)))
                predictions={'unchanged':p,'always_reseat':rez,'hold_last':np.broadcast_to(p[last],p.shape),'causal_smooth':smooth}
                for routine in protocol['routines']:
                    predictions[routine]=rez if alarm[routine][arm][i] else p
                for routine in ['free_open','form_open']:
                    shift=delta(s,seat,arm,fam,routine)
                    predictions['rezero_'+routine]=model.predict(feature(inputs[0],fi,'fused',shift)[frames])
                for mode,baseline in other.items():
                    predictions[mode]=baseline.predict(feature(inputs[0],fi,mode)[frames])
                for name,v in predictions.items():
                    allerr.setdefault(name,[]).append(lengths(v[post],y[post]))
            allerr={k:np.asarray(v) for k,v in allerr.items()}
            result['hardware'][key]={k:summarize(e) for k,e in allerr.items()}
            e=allerr['unchanged'];primary=allerr['form_three']
            tests={'unassisted':e,'form_reseat':primary}
            for tag,arr in tests.items():
                per_rig[key,tag]=np.quantile(arr,.9,axis=(1,2))
            result['paired_rig_results'][key]={tag:per_rig[key,tag] for tag in tests}
            result['paired_rig_results'][key]['form_alarms']=alarm['form_three'][arm].astype(int)
            paired={k:interval(np.quantile(v,.9,axis=(1,2))-per_rig[key,'unassisted']) for k,v in allerr.items() if k!='unchanged'}
            result['contrasts'][key+'/policy_minus_unchanged']=paired
            result['hardware'][key]['hold_false_motion']={'mean_mm':np.mean(false_motion),'p90_mm':np.quantile(false_motion,.9)}
            result['hardware'][key]['smoothed_hold_false_motion']={'mean_mm':np.mean(smooth_hold),'p90_mm':np.quantile(smooth_hold,.9),
                'paired_change_in_mean_mm':interval(np.mean(smooth_hold,axis=(1,2))-np.mean(false_motion,axis=(1,2)))}
            if arm=='combined':
                for tag,flag in [('edge_hands','edge'),('new_motion','novelMotion')]:
                    mask=[meta[s][flag] for s in ids]
                    result['hardware'][key][tag]=summarize(e[mask])
            test_cov=np.asarray(test_cov);test_rad=np.asarray(test_rad)
            result['uncertainty'][fam][seat+'/'+arm]={'coverage':test_cov.mean((0,1)),'mean_radius_mm':test_rad.mean((0,1)),
                'worst_rig_all_digits_coverage':test_cov.mean((1,2)).min()}
    for arm in arms:
        for tag in ('unassisted','form_reseat'):
            d=per_rig['saddle/'+fam+'/'+arm,tag]-per_rig['strap/'+fam+'/'+arm,tag]
            result['contrasts'][fam+'/'+arm+'/'+tag+'_saddle_minus_strap']=interval(d)
    # Use constant wrist, identical enrolment, quantised fields. Read each trajectory independently.
    for rec in (z for z in probes if z['family']==fam):
        def run_path(fields):
            series=[rec['open']]*25+[rec['initial']]*100+fields
            rows=np.zeros((len(series),12))
            rows[:,3*fi:3*fi+3]=series;rows[:,-1]=9.81
            return model.predict(feature(rows,fi,'fused')[[124,-1]],True)
        p,w=run_path(rec['rows'])
        stationary,_=run_path([rec['initial']]*len(rec['rows']))
        z={k:rec[k] for k in ['kind','family','seed']}
        if rec['kind']=='matched':
            a=np.asarray(rec['truthA'])[9:12];b=np.asarray(rec['truthB'])[9:12]
            radius=max(0,w[-1,3]+correction[3])
            z.update({'frames':rec['matched'],'unequal_packets':rec['unequal'],'max_residual_uT':rec['residual'],
                      'endpoint_separation_mm':np.linalg.norm(a-b),'prediction_separation_mm':np.linalg.norm(stationary[-1]-p[-1]),
                      'ring_radius_mm':radius,'endpoint_errors_mm':[np.linalg.norm(p[-1,9:12]-v) for v in [a,b]],
                      'both_endpoints_covered':all(np.linalg.norm(p[-1,9:12]-v)<=radius for v in [a,b])})
            if rec.get('ringPath'):
                z['replay']={'ring_path_mm':rec['ringPath'],'held_ring_mm':a,'estimated_ring_mm':p[-1,9:12],
                             'board_vector_uT':rec['initial'],'palm_frame_axes':['ulnar','distal','palmar']}
        else:
            digit=rec['digit'];sl=slice(3*digit,3*digit+3)
            z.update({'digit':digit,'true_motion_mm':np.linalg.norm(np.array(rec['truthB'])[sl]-np.array(rec['truthA'])[sl]),
                      'predicted_motion_mm':np.linalg.norm(p[-1,sl]-stationary[-1,sl]),
                      'field_delta_uT':np.linalg.norm(np.array(rec['rows'][-1])-np.array(rec['initial']))})
        result['probes'].append(z)
    print(fam,'complete',flush=True)
for seat in seats:
    for arm in arms:
        for tag in ('unassisted','form_reseat'):
            a=per_rig[seat+'/hybrid/'+arm,tag]-per_rig[seat+'/dorsal/'+arm,tag]
            result['contrasts'][seat+'/'+arm+'/'+tag+'_hybrid_minus_dorsal']=interval(a)
dest.write_text(json.dumps(result,default=dump,allow_nan=False,separators=(',',':'))+'\n')
