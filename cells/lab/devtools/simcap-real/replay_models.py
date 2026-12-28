"""usage: replay_models.py current|aligned ; runs the deployed GRU on streams.json over puck orientations"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import json,base64,numpy as np,sys,time
from scipy.special import erf
AS=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../static/simcap/')
FILES={'current':'2026-12-18-seqbench-gru-wear-mac.json','aligned':'2026-12-18-seqbench-gru-aligned.json'}
class M:
    def __init__(s,f):
        a=json.load(open(AS+f));s.T={}
        ar=a['architecture'];H=ar['gru']['hidden'];s.H=H;s.L=ar['gru']['layers'];s.sc=a['inputScale']
        for k,v in a['tensors'].items(): s.T[k]=np.frombuffer(base64.b64decode(v['data']),'<f4')
        T=s.T
        for k in list(T):
            if k.endswith('weight') or 'weight_' in k:
                n={'inp.0.weight':128,'inp.2.weight':128,'head.0.weight':192,'head.2.weight':44}.get(k,3*H);T[k]=T[k].reshape(n,-1).T
    def run(s,x):   # x (batch,time,10) -> flexion, sd
        T=s.T;g=lambda v:.5*v*(1+erf(v/np.sqrt(2)));sg=lambda v:1/(1+np.exp(-v));H=s.H
        x=(x/np.r_[[s.sc['mag']]*3,[s.sc['gyro']]*3,[s.sc['accel']]*3,1]).astype('f4')
        a=g(g(x@T['inp.0.weight']+T['inp.0.bias'])@T['inp.2.weight']+T['inp.2.bias']).astype('f4');n,t,_=a.shape
        for l in range(s.L):
            gi=a@T[f'gru.weight_ih_l{l}']+T[f'gru.bias_ih_l{l}'];h=np.zeros((n,H),'f4');W=T[f'gru.weight_hh_l{l}'];b=T[f'gru.bias_hh_l{l}'];o=np.empty((n,t,H),'f4')
            for i in range(t):
                gh=h@W+b;q=gi[:,i];r=sg(q[:,:H]+gh[:,:H]);z=sg(q[:,H:2*H]+gh[:,H:2*H]);h=(1-z)*np.tanh(q[:,2*H:]+r*gh[:,2*H:])+z*h;o[:,i]=h
            a=o
        y=g(a@T['head.0.weight']+T['head.0.bias'])@T['head.2.weight']+T['head.2.bias'];return y[...,:5],np.exp(np.clip(y[...,5:10],-9,3)/2)
def inp(s,yaws,flips,sgs,sc=1.):
    X=[];K=[];mg,w,a=(np.array(s[k],float) for k in('mag','gyro','acc'));rl=np.array(s['rail'],float)[:,None]*(sc==1)
    for f in flips:
        for g in sgs:
            for y in yaws:
                c,q=np.cos(np.radians(y)),np.sin(np.radians(y));R=np.diag([-1,1,1])@(np.diag([1,-1,-1]) if f else np.eye(3))@np.array([[c,q,0],[-q,c,0],[0,0,1]])
                X.append(np.c_[mg@R.T*g*sc,-(w@R.T),(a@R.T)*(-1 if g>0 else 1),rl]);K.append((f,g,y))
    return np.array(X),K
if __name__=='__main__':
    D=json.load(open('streams.json'));mn=sys.argv[1];m=M(FILES[mn]);out=[];t=time.time()
    # parity with the page's own code is checked by parity.mjs on this input
    if mn=='aligned':
        s=D['2025-12-31T14_06_18'];x,_=inp(s,[30],[0],[1]);json.dump(dict(x=x[0,:200].tolist(),f=m.run(x[:,:200])[0][0,-1].tolist()),open('par.json','w'))
    for n,s in D.items():
        lb='31T14' in n
        for sc in ((1.,.15) if lb else (1.,)):
            x,K=inp(s,range(0,360,15) if lb else range(0,360,90),(0,1),(1,-1),sc);F,sd=m.run(x)
            L=np.array(s['lab'])
            for i,k in enumerate(K):
                r=dict(mn=mn,name=n,flip=k[0],sg=k[1],y=k[2],sc=sc,mean=F[i].mean(0).tolist(),sd=F[i].std(0).tolist(),stated=float(sd[i].mean()),out=float(((F[i]<-.15)|(F[i]>1.15)).any(1).mean()))
                if lb: r['P']=[np.median(F[i][L==l],0).tolist() for l in range(11)]
                out.append(r)
    json.dump(out,open(f'm_{mn}.json','w'));print(mn,round(time.time()-t),'s')
