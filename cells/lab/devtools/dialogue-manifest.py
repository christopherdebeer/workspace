"""The film's assets as screened: static/dialogue/manifest.json, a short hash of every file the player draws or plays
(the photographs, cards, reliefs, control maps, stills, performance frames, voices, mouth tracks), and one digest of
them all. A screening link carries the digest (`assets=`); the player compares it with the deployed manifest, so a
screening says whether it's still showing what it showed.
  python3 devtools/dialogue-manifest.py
"""
import hashlib, json, os, re
D = os.path.join(os.path.dirname(__file__), '../static/dialogue/')
PAT = re.compile(r'^(a|rd|g|o|r3|r4|r6|st|pf|vo|take)-.*\.(webp|png|jpg|mp3|json|mp4)$')
files = {f: hashlib.sha1(open(D + f, 'rb').read()).hexdigest()[:10] for f in sorted(os.listdir(D)) if PAT.match(f) or f in ('voices.json', 'takes.json')}
digest = hashlib.sha1(json.dumps(files, sort_keys=True).encode()).hexdigest()[:10]
json.dump({'digest': digest, 'files': files}, open(D + 'manifest.json', 'w'), indent=0, sort_keys=True)
print(len(files), 'files, digest', digest)
