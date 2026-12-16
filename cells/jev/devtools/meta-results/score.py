import json,collections
C={c['id']:c for c in json.load(open('candidates.json'))}
P={p['id']:p['ranked'] for p in json.load(open('meta-picks.json'))}
G={g['id']:set(g['decisive']) for g in json.load(open('gold.json'))}
T={c['id']:c for c in json.load(open('/home/user/workspace/cells/jev/static/etree-transfer.json'))['cases']}
def fam(i): c=T[i]; return c['family']
rows=collections.defaultdict(lambda: collections.Counter())
for i,g in G.items():
    if not g: rows['all']['none']+=1; continue
    for k in ('all',fam(i)):
        r=rows[k]; r['n']+=1
        rk=[x for x,_ in P[i]]
        r['top1']+= rk[:1] and rk[0] in g
        r['top3']+= bool(set(rk[:3])&g)
        r['heur']+= C[i]['heuristic'] in g
        r['chance']+= len(g)/len(C[i]['candidates'])
        r['kind1']+= bool(rk) and any(rk[0].split(':')[0]==d.split(':')[0] for d in g)
print(f"{'':18} n   top1  top3  heuristic  chance  right-kind@1")
for k,r in sorted(rows.items(), key=lambda x: x[0]!='all'):
    if 'n' not in r: print(k, r); continue
    n=r['n']; print(f"{k:18} {n:3} {r['top1']/n:5.0%} {r['top3']/n:5.0%} {r['heur']/n:8.0%} {r['chance']/n:7.1%} {r['kind1']/n:8.0%}")
pk=collections.Counter(P[i][0][0].split(':')[0] for i in G if P[i]); gk=collections.Counter(d.split(':')[0] for g in G.values() for d in g)
print('Jev top-1 kinds:',dict(pk)); print('gold kinds:',dict(gk))
