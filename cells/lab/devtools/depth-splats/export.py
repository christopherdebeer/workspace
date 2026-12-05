"""Stage 5: publish the sets for the viewer's Set mode.

  python3 export.py            # needs set.py A, B and AB (held-out runs)

For each set (A alone, B alone, both in the joint solve): surfels thinned to one per adaptive voxel (the voxel is the
surfel's own footprint ×THIN, rounded to a power of two; the best-supported surfel stays), cameras for every training
keyframe and every evaluated held-out frame. Target frames come from the clips themselves (their CDN allows CORS). Everything lands flat in static/depth-splats/, each file ≤ 680 KB.

Chunk format (little endian), 12 bytes a surfel:
  int16 x, y, z  quantised to the manifest's bounds   uint8 luminance   uint8 radius (log2 code: r = 2^(c/16 − 12) units)
  uint8 support (other views agreeing, capped at 127; high bit = contradicted, render only for its own view)  uint8 view (index into the set's views)  uint16 view frame
"""
import json, numpy as np, cv2
from common import WORK, PUBLISH, CLIPS, frame_path, write_json, keyframes

MAX = 680 * 1024
THIN = 10       # voxel = this many half-resolution pixel footprints
CHUNKS = 2       # per set (~116k discs): what the cell's 250 MiB bundle leaves room for, not taste
manifest = {'version': 1, 'kind': 'goldberg-set', 'convention': 'OpenCV world-to-camera (x right, y down, z forward); per-set frame; '
            '1 unit = that solve\'s first-to-last baseline; not metric', 'fps': 24, 'frames': 241, 'render': [1018, 508],
            'held_out': [[84, 107], [180, 203]],
            'videos': {c: {'url': v['url'], 'sha256': v['sha256'], 'title': v['title']} for c, v in CLIPS.items()}, 'sets': {}}
import sys
for solve in (sys.argv[1:] or ['A', 'B', 'AB']):
    d = WORK / 'set' / solve
    S = np.load(d / 'surfels.npz'); unit = float(S['unit'])
    X = S['X'] / unit; rgb = S['rgb']; foot = S['foot'] / unit; sup = S['support']; view = S['view']; carved = S['carved']
    thin = THIN * (1.5 if solve == 'AB' else 1)   # the joint set holds twice the views
    lvl = np.round(np.log2(np.maximum(foot * thin, 1e-6))).astype(int)
    cell = 2.0 ** lvl
    # contradicted surfels are thinned separately and per view: each may only render for its own view
    group = np.where(carved, view.astype(np.int64) + 1, 0)
    key = np.stack([np.floor(X[:, 0] / cell), np.floor(X[:, 1] / cell), np.floor(X[:, 2] / cell), lvl, group], 1).astype(np.int64)
    o = np.lexsort((-sup.astype(int), key[:, 4], key[:, 3], key[:, 2], key[:, 1], key[:, 0]))
    k = key[o]; first = np.r_[True, np.any(k[1:] != k[:-1], axis=1)]
    sel = o[first]
    lo = np.percentile(X[sel], 0.5, axis=0); hi = np.percentile(X[sel], 99.5, axis=0)
    inb = np.all((X[sel] >= lo) & (X[sel] <= hi), axis=1); sel = sel[inb]
    rng = np.random.default_rng(0); sel = sel[rng.permutation(len(sel))]     # any prefix is a fair preview
    sel = sel[:CHUNKS * (MAX // 12)]
    q = np.round((X[sel] - lo) / (hi - lo) * 65535 - 32768).astype(np.int16)
    L = np.round(rgb[sel].astype(np.float32) @ [0.299, 0.587, 0.114]).clip(0, 255).astype(np.uint8)
    r = np.clip(np.round((np.log2(np.maximum(foot[sel] * thin * 0.6, 1e-9)) + 12) * 16), 0, 255).astype(np.uint8)
    frames = S['view_frames']
    rec = np.zeros(len(sel), dtype=[('x', '<i2'), ('y', '<i2'), ('z', '<i2'), ('l', 'u1'), ('r', 'u1'), ('s', 'u1'), ('v', 'u1'), ('f', '<u2')])
    rec['x'], rec['y'], rec['z'] = q[:, 0], q[:, 1], q[:, 2]; rec['l'] = L; rec['r'] = r
    rec['s'] = np.minimum(sup[sel], 127) | (carved[sel].astype(np.uint8) << 7); rec['v'] = view[sel]; rec['f'] = frames[view[sel]]
    per = MAX // 12; chunks = []
    for i in range(0, len(rec), per):
        fn = f'set-{solve}-{i // per}.bin'; (PUBLISH / fn).write_bytes(rec[i:i + per].tobytes()); chunks.append({'file': fn, 'count': int(min(per, len(rec) - i))})
    # cameras
    ev = json.load(open(d / 'eval.json'))
    import pycolmap
    R = pycolmap.Reconstruction(str(WORK / 'sfm' / solve / 'model' / '0'))
    cams = []
    for im in sorted(R.images.values(), key=lambda im: im.name):
        T = im.cam_from_world(); c, f = im.name.split('/')
        cams.append({'clip': c, 'frame': int(f[:4]), 'kind': 'train', 'R': T.rotation.matrix().round(7).flatten().tolist(),
                     't': (T.translation / unit).round(7).tolist(), 'f': float(R.cameras[im.camera_id].params[0])})
    for t in ev['targets']:
        cams.append({'clip': t['clip'], 'frame': t['frame'], 'kind': 'held-out', 'R': t['pose']['R'], 't': [x / unit for x in t['pose']['t']], 'f': t['pose']['f'],
                     'scores': {k: t[k] for k in ('planar', 'nearest', 'layered', 'fused')}, 'holes_share': t['holes_share']})
    cams.sort(key=lambda c: (c['clip'], c['frame']))
    manifest['sets'][solve] = {'label': {'A': 'A only', 'B': 'B only', 'AB': 'A + B'}[solve], 'bounds': [lo.tolist(), hi.tolist()], 'surfels': int(len(rec)),
                               'thinned_from': int(len(X)), 'contradicted': int(carved[sel].sum()), 'chunks': chunks, 'cameras': cams, 'views': [str(n) for n in S['view_names']],
                               'summary': ev['summary']}
    print(solve, len(X), '→', len(rec), 'surfels,', len(chunks), 'chunks')
old = json.load(open(PUBLISH / 'set.json')) if (PUBLISH / 'set.json').exists() else {'sets': {}}
manifest['sets'] = {**{k: v for k, v in old.get('sets', {}).items() if k not in manifest['sets']}, **manifest['sets']}
manifest['sets'] = {k: manifest['sets'][k] for k in ('A', 'B', 'AB') if k in manifest['sets']}
write_json(PUBLISH / 'set.json', manifest)
big = [p.name for p in PUBLISH.iterdir() if p.stat().st_size > MAX]
print('manifest', (PUBLISH / 'set.json').stat().st_size, 'bytes; oversize:', big)
