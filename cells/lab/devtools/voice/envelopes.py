"""Each recorded take's mouth track, for the player's face (face.ts): static/dialogue/vo-env.json.
Per take (by file): `env`, its loudness every 10 ms (0–255, RMS in dB from −50 to 0, smoothed over 30 ms), and
`syl`, its syllables: [seconds, shape] at each onset, shape one of ah, oo, ee, mm. Onsets are the envelope's rises
(local peaks in its derivative over a floor); the line's text gives the shapes in order (a vowel group opens to ah, oo
or ee by its first letter; m, b or p before it closes first, mm), assigned to the onsets in order, proportionally
where the counts differ. So the lips open when the voice actually does, and change the cast, change the lips.
  python3 envelopes.py
"""
import json, os, re, subprocess, numpy as np
D = os.path.join(os.path.dirname(__file__), '../../static/dialogue/')
V = json.load(open(D + 'voices.json'))
def pcm(f):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', D + f, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768
def shapes(text):
    s, out = text.lower(), []
    for i, ch in enumerate(s):
        if ch in 'aeiouy' and (i == 0 or s[i - 1] not in 'aeiouy'):
            if i and s[i - 1] in 'mbp': out.append('mm')
            out.append('ah' if ch == 'a' else 'oo' if ch in 'ou' else 'ee')
    return out
out = {}
for k in V.get('takes', []):
    f = k['file']
    if f in out or not os.path.exists(D + f): continue
    x = pcm(f)
    if not len(x): continue
    hop = 160
    n = len(x) // hop
    rms = np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, 1) + 1e-9)
    db = np.clip((20 * np.log10(rms) + 50) / 50, 0, 1)
    db = np.convolve(db, np.ones(3) / 3, 'same')
    d = np.diff(db, prepend=db[0])
    # (onsets: rises of the envelope, at least 80 ms apart, where it's voiced)
    on = [i for i in range(1, n - 1) if d[i] > 0.04 and d[i] >= d[i - 1] and d[i] >= d[i + 1] and db[i + 2 if i + 2 < n else i] > 0.35]
    keep = []
    for i in on:
        if not keep or i - keep[-1] >= 8: keep.append(i)
    sh = [s for s in shapes(k['text'])]
    syl = []
    if keep and sh:
        for j, i in enumerate(keep):
            syl.append([round(i * 0.01, 2), sh[min(len(sh) - 1, int(j * len(sh) / len(keep)))]])
    out[f] = {'env': [int(v * 255) for v in db], 'syl': syl}
json.dump(out, open(D + 'vo-env.json', 'w'), separators=(',', ':'))
print(len(out), 'takes;', os.path.getsize(D + 'vo-env.json') // 1024, 'KB; e.g.', next(iter(out)), len(next(iter(out.values()))['syl']), 'syllables')
