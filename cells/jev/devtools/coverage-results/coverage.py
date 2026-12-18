import json,random,collections,statistics
T=json.load(open('/home/user/workspace/cells/jev/static/etree-transfer.json'))['cases']
o=json.load(open('cov.json'))
arms=['plain','meta-top1','meta-top3','meta-top3+wc']
said={a:o[a]['said'] for a in arms}
pr=o['plain']['probs']
ptop=[p[0][1] if p else 0 for p in pr]; marg=[(p[0][1]-(p[1][1] if len(p)>1 else 0)) if p else 0 for p in pr]
n=len(T); gold=[c['gold'] for c in T]
agree=lambda base:[sum(said[a][i]==said[base][i] for a in arms) for i in range(n)]
sig={'A top prob':('plain',ptop),'B margin':('plain',marg),
     'C agreement':('plain',[a+p*0.99 for a,p in zip(agree('plain'),ptop)]),
     'E agree/best arm':('meta-top3+wc',[a+p*0.99 for a,p in zip(agree('meta-top3+wc'),ptop)])}
def auroc(ok,s):
    P=[x for x,k in zip(s,ok) if k]; N=[x for x,k in zip(s,ok) if not k]
    return sum((a>b)+0.5*(a==b) for a in P for b in N)/(len(P)*len(N))
bases=sorted({c['base'] for c in T})
def cov_at(ok,s,idx_fit,idx_eval,target=0.9):
    # lowest threshold on fit half whose kept set is >= target accurate; apply to eval half
    best=None
    for t in sorted({s[i] for i in idx_fit},reverse=True):
        k=[i for i in idx_fit if s[i]>=t]
        if sum(ok[i] for i in k)/len(k)>=target: best=t
    if best is None: return 0,None
    k=[i for i in idx_eval if s[i]>=best]
    return len(k)/len(idx_eval),(sum(ok[i] for i in k)/len(k) if k else None)
random.seed(5)
for name,(base,s) in sig.items():
    ok=[said[base][i]==gold[i] for i in range(n)]
    order=sorted(range(n),key=lambda i:-s[i])
    sel=lambda f:sum(ok[i] for i in order[:round(n*f)])/round(n*f)
    cv=[];acc=[]
    for _ in range(200):
        b=bases[:]; random.shuffle(b); h=set(b[:len(b)//2])
        fit=[i for i in range(n) if T[i]['base'] in h]; ev=[i for i in range(n) if T[i]['base'] not in h]
        c,a=cov_at(ok,s,fit,ev); cv.append(c); 
        if a is not None: acc.append(a)
    cv.sort()
    print(f"{name:18} base acc {sum(ok)/n:.0%} AUROC {auroc(ok,s):.2f} | sel acc @25/50/75%: {sel(.25):.0%} {sel(.5):.0%} {sel(.75):.0%} | held-out coverage at 90% target: median {statistics.median(cv):.0%} [{cv[20]:.0%}-{cv[180]:.0%}], held-out acc of kept {statistics.mean(acc) if acc else float('nan'):.0%}")
    if name in('C agreement','E agree/best arm'):
        ag=agree(base)
        for k in (4,3,2,1):
            ix=[i for i in range(n) if ag[i]==k]
            if ix:
                gu=[i for i in ix if gold[i]=='unresolved']
                print(f"    agree={k}: n={len(ix)} acc {sum(ok[i] for i in ix)/len(ix):.0%} | gold-unresolved {len(gu)}, overclaimed {sum(said[base][i] not in('unresolved','conflicting') for i in gu)} | families {dict(collections.Counter(T[i]['family'] for i in ix))}")
# calibration of top prob
ok=[said['plain'][i]==gold[i] for i in range(n)]
for lo,hi in [(0,.5),(.5,.7),(.7,.9),(.9,1.01)]:
    ix=[i for i in range(n) if lo<=ptop[i]<hi]
    if ix: print(f"  plain p_top {lo}-{hi}: n={len(ix)} acc {sum(ok[i] for i in ix)/len(ix):.0%}")
