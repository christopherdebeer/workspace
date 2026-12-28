"""the puck's own distortion of a uniform field, from recordings in which it was turned in Earth's field
python3 -I puck_steel.py <raw>/GAMBIT [matrix.json]     reading = M . field + offset; M up to one overall scale"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import glob,json,numpy as np;from scipy.optimize import least_squares;from clean import load,glitches
LABELLED='2025-12-31T14_06'                                    # finger magnets worn: left out
def ball(c): q=np.linalg.lstsq(np.c_[2*c,np.ones(len(c))],(c*c).sum(1),rcond=None)[0];return q[:3],np.sqrt(max(1,q[3]+q[:3]@q[:3]))
def shape(p): return np.eye(3)+np.array([[p[0],p[2],p[3]],[p[2],p[1],p[4]],[p[3],p[4],-p[0]-p[1]]])
def turned(folder):
    D=[]
    for f in sorted(glob.glob(folder+'/*.json')):
        if LABELLED in f: continue
        try: B=load(f)[0]
        except Exception: continue
        if len(B)<200: continue
        B=B[~glitches(B,150)];b=B[np.linspace(0,len(B)-1,min(600,len(B))).astype(int)];o,r=ball(b)
        if 25<r<80 and np.linalg.eigvalsh(np.cov(((b-o)/r).T))[0]>.04: D.append((os.path.basename(f)[:19],b))
    return D
def fit(D):
    B=[ball(b) for _,b in D]
    f=lambda x:np.concatenate([(np.linalg.norm((b-x[5+4*i:8+4*i])@shape(x[:5]),axis=1)-x[8+4*i])*np.sqrt(600/len(b)) for i,(_,b) in enumerate(D)])
    return least_squares(f,np.concatenate([np.zeros(5)]+[np.r_[o,r] for o,r in B]),loss='soft_l1',f_scale=2,max_nfev=60).x[:5]
def miss(D,p):
    R=[]
    for _,b in D: c=b@shape(p);o,r=ball(c);R.append(np.median(abs(np.linalg.norm(c-o,axis=1)-r)))
    return np.median(R)
if __name__=='__main__':
    D=turned(sys.argv[1]);print(len(D),'sessions')
    for a,b in((D[::2],D[1::2]),(D[1::2],D[::2])): print('held-out misfit µT: no distortion %.2f, distortion fitted on the other half %.2f'%(miss(b,np.zeros(5)),miss(b,fit(a))))
    for s in D: w=np.linalg.eigvalsh(np.linalg.inv(shape(fit([s]))));print(s[0],'its own stretch %.2f : 1'%(w[2]/w[0]))
    p=fit(D);M=np.linalg.inv(shape(p));r=np.median([ball(b@shape(p))[1] for _,b in D]);M*=r/50;w,v=np.linalg.eigh(M)
    print('gains',w.round(2),'(scale assumes Earth 50 µT) strongest along',v[:,2].round(2))
    if len(sys.argv)>2: json.dump(M.tolist(),open(sys.argv[2],'w'))
