"""Who is who in the tracks, from the shot list where it knows: in a single (or an insert, or the platform) the largest
face and the largest body are its subject and any second one is the other man; elsewhere (wides, two-shots, the glass)
track.py's guess from the hair stands. Rewrites `who` in devtools/takes/tracks/<take>.json.gz and the index, and says
how each name was given (`named`: 'shot' or 'hair').

  python3 cast.py      (all the tracks; the shot of each take from static/dialogue/takes.json)
"""
import os, json, gzip, glob, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); TR = os.path.join(HERE, '..', 'tracks')
LEDGER = json.load(open(os.path.join(HERE, '..', '..', '..', 'static', 'dialogue', 'takes.json')))
SHOT = {r['id']: r['shot'] for r in LEDGER['records']}
# (the shot list's subjects: setups from sheet.ts; inserts by whose hands)
SUBJECT = {**{n: 'william' for n in (3, 4, 9, 11, 14, 17, 19, 22, 26)}, **{n: 'stranger' for n in (5, 8, 10, 12, 16, 18, 20, 23, 24, 25)}}
other = lambda w: 'stranger' if w == 'william' else 'william'
def fsize(f):
    k = f['key']; return abs(k['jawL'][0] - k['jawR'][0]) + abs(k['chin'][1] - k['forehead'][1])
def bsize(b):
    p = b['pts']; return abs(p[11][0] - p[12][0]) + abs(p[11][1] - p[23][1])

index = json.load(open(os.path.join(TR, 'index.json')))
for path in sorted(glob.glob(os.path.join(TR, 'g*.json.gz'))):
    d = json.load(gzip.open(path, 'rt')); take = d['take']; subj = SUBJECT.get(SHOT.get(take))
    for fr in d['frames']:
        for kind, size in (('faces', fsize), ('bodies', bsize)):
            xs = fr[kind]
            if subj and xs:
                big = max(xs, key=size)
                for x in xs: x['who'] = subj if x is big else other(subj); x['named'] = 'shot'
            else:
                for x in xs: x['named'] = 'hair'
    n = len(d['frames']); count = lambda kind, who: sum(1 for f in d['frames'] if any(x['who'] == who for x in f[kind]))
    s = d['summary']
    s['body'] = {'william': count('bodies', 'william'), 'stranger': count('bodies', 'stranger'), 'unnamed': sum(1 for f in d['frames'] if any(b['who'] is None for b in f['bodies']))}
    s['face'] = {'william': count('faces', 'william'), 'stranger': count('faces', 'stranger')}
    s['named'] = 'shot list (the subject is the largest)' if subj else 'hair'
    s['flags'] = [x for x in s['flags'] if 'one name' not in x]
    if any(len(f['bodies']) > 1 and f['bodies'][0]['who'] and f['bodies'][0]['who'] == f['bodies'][1]['who'] for f in d['frames']): s['flags'].append('two bodies given one name in some frames')
    if subj and any(len(f['bodies']) > 1 for f in d['frames']) and SHOT.get(take) in (3, 14, 24): s['flags'].append('an insert: the "bodies" are hands and arms')
    with gzip.open(path, 'wt') as fh: json.dump(d, fh, separators=(',', ':'))
    index[take] = s
    print(take, SHOT.get(take), subj or 'hair', s['body'], s['face'], '; '.join(s['flags']))
json.dump(dict(sorted(index.items(), key=lambda kv: int(kv[0][1:]))), open(os.path.join(TR, 'index.json'), 'w'), indent=1)
