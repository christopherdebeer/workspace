import json,collections,random,sys
T=json.load(open('/home/user/workspace/cells/jev/static/etree-transfer.json'))['cases']
key={}
for i in range(5): key.update(json.load(open(f'ceiling-keys/key{i}.json')))
def load(m):
    a={}
    for i in range(5):
        for k,v in json.load(open(f'ceiling/answers-{m}-{i}.json')).items(): a[key[k]]=v
    return a
def score(said):
    ok=[said.get(c['id'])==c['gold'] for c in T]
    b=collections.defaultdict(list)
    for c,x in zip(T,ok): b[c['base']].append(x)
    gu=[c for c in T if c['gold']=='unresolved']; ga=[c for c in T if c['gold'] not in('unresolved','conflicting')]
    oc=sum(said.get(c['id']) not in('unresolved','conflicting') for c in gu)/len(gu)
    uc=sum(said.get(c['id']) in('unresolved','conflicting') for c in ga)/len(ga)
    B=list(b.values()); random.seed(7); cs=[]
    for _ in range(2000):
        s=[random.choice(B) for _ in B]; cs.append(sum(all(x) for x in s)/len(s))
    cs.sort()
    fam=collections.defaultdict(lambda:[0,0])
    for c,x in zip(T,ok): k=c['family']+'/'+c['variant'] if c['family']!='mixed' else 'mixed'; fam[k][0]+=x; fam[k][1]+=1
    return ok,f"acc {sum(ok)/len(ok):.0%} consistent {sum(all(x) for x in B)/len(B):.0%} [{cs[100]:.0%}-{cs[1900]:.0%}] overclaim {oc:.0%} underclaim {uc:.0%} missing {sum(c['id'] not in said for c in T)}",{k:f"{a}/{b}" for k,(a,b) in sorted(fam.items())}
A={m:load(m) for m in ('haiku','sonnet')}
for m,a in A.items():
    ok,l,f=score(a); print(m,l); print('  ',f)
dis=[c for c in T if A['haiku'].get(c['id'])==A['sonnet'].get(c['id'])!=c['gold']]
print('both agree, differ from gold:',len(dis))
for c in dis: print(' ',c['id'],c['family'],c['variant'],'gold',c['gold'],'said',A['sonnet'][c['id']])
json.dump({'answers':A,'both_disagree':[c['id'] for c in dis]},open('ceiling/result.json','w'))
