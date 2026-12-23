"""load a recording and mark misframed packets (one axis jumps while the others hold)"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import json,glob,os,numpy as np
def load(f):
    s=json.load(open(f))['samples'];s=[x for x in s if x.get('mx_ut') is not None and x.get('ax_g') is not None and x.get('gx_dps') is not None]
    g=lambda *k:np.array([[x[a] for a in k] for x in s],float)
    return g('mx_ut','my_ut','mz_ut'),g('ax_g','ay_g','az_g'),g('gx_dps','gy_dps','gz_dps'),g('mx','my','mz'),s
def glitches(B,big=700,span=90):
    """samples where one axis jumps by >big while another barely moves, up to the opposite jump back to the level before"""
    bad=np.zeros(len(B),bool);d=np.diff(B,axis=0);i=0
    for ax in range(3):
        oth=[k for k in range(3) if k!=ax];i=0
        while i<len(d):
            if abs(d[i,ax])>big and np.abs(d[i,oth]).max()<.25*abs(d[i,ax]):
                lvl=B[i,ax]
                for j in range(i+1,min(len(B),i+span)):
                    if abs(B[j,ax]-lvl)<.3*abs(d[i,ax]) : bad[i+1:j]=True;i=j;break
                else: i+=1
            else: i+=1
    return bad
