#!/usr/bin/env python3
"""A SIMCAP housing as one .glb the scene can load (client/simcap/device-model.mjs), from its printed parts.

  simcap-housing.py OUT.glb HOUSING.json

HOUSING.json: {"parts": [{"name": "base", "stl": "base.stl", "color": [r, g, b]}, ...],   linear light, 0 to 1
  "board_seat": {"at": [x, y, z], "turn": deg, "lean": deg, "lean_towards": deg},          where a KiCad board's origin goes (its underside, its centre)
  "strap_top": z}                                                                          the height of the strap under it
All in one frame, millimetres, z up. A part named "top..." comes off in the scene's X-ray. Each part is thinned to about
"triangles" (3000 unless said) with its shape kept to a few hundredths of a millimetre, and shaded smooth except at edges.
Needs numpy, trimesh and fast-simplification."""
import json, math, os, struct, sys
import numpy as np, trimesh, fast_simplification

CREASE = math.cos(math.radians(32))
def thin(m, n):
    # (gently first: the simplifier stops short of the target rather than bend the shape, until it is pushed)
    for push in (2, 4, 6, 8, 10):
        if len(m.faces) <= n * 1.05: break
        v, f = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces, target_count=n, agg=push); m = trimesh.Trimesh(v, f, process=True)
    return m
def shaded(m):
    """corners with normals: each the mean of the faces around it that meet it at less than the crease angle, by angle"""
    f, v, fn, ang = m.faces, m.vertices, m.face_normals, m.face_angles
    around = [[] for _ in v]
    for i, t in enumerate(f):
        for k, j in enumerate(t): around[j].append((i, ang[i, k]))
    P, N, I, seen = [], [], [], {}
    for i, t in enumerate(f):
        for j in t:
            n = sum((fn[q] * a for q, a in around[j] if fn[q] @ fn[i] > CREASE), np.zeros(3)); n = n / (np.linalg.norm(n) or 1)
            key = (j, *np.round(n, 2)); 
            if key not in seen: seen[key] = len(P); P.append(v[j]); N.append(n)
            I.append(seen[key])
    return np.array(P, np.float32), np.array(N, np.float32), np.array(I, np.uint16 if len(P) < 65536 else np.uint32)
up = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype(np.float32)                 # z up to glTF's y up

def main(out, spec):
    here = os.path.dirname(os.path.abspath(spec)); s = json.load(open(spec)); g = dict(asset={'version': '2.0', 'generator': 'simcap-housing.py', 'copyright': s.get('copyright', '')}, scene=0, scenes=[{'nodes': [0]}], nodes=[{'name': s.get('name', 'housing'), 'children': []}], meshes=[], materials=[], accessors=[], bufferViews=[]); blob = b''
    def put(a, kind, target):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4); g['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)); blob += a.tobytes()
        q = dict(bufferView=len(g['bufferViews']) - 1, componentType={'float32': 5126, 'uint16': 5123, 'uint32': 5125}[a.dtype.name], count=len(a), type=kind)
        if kind == 'VEC3' and target == 34962: q.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        g['accessors'].append(q); return len(g['accessors']) - 1
    def node(**k): g['nodes'].append(k); g['nodes'][0]['children'].append(len(g['nodes']) - 1)
    for p in s['parts']:
        full = trimesh.load(os.path.join(here, p['stl'])); full.merge_vertices(); m = thin(full, p.get('triangles', 3000))
        off = abs(trimesh.proximity.ProximityQuery(full).signed_distance(m.vertices)).max(); print(f"{p['name']}: {len(full.faces)} to {len(m.faces)} triangles, within {off:.3f} mm")
        P, N, I = shaded(m)
        g['materials'].append(dict(name=p['name'], pbrMetallicRoughness=dict(baseColorFactor=[*p['color'], 1], metallicFactor=0, roughnessFactor=.6)))
        g['meshes'].append(dict(name=p['name'], primitives=[dict(attributes=dict(POSITION=put(up(P / 1000), 'VEC3', 34962), NORMAL=put(up(N), 'VEC3', 34962)), indices=put(I, 'SCALAR', 34963), material=len(g['materials']) - 1)]))
        node(name=p['name'], mesh=len(g['meshes']) - 1)
    b = s.get('board_seat')
    if b:
        a, l, t = (math.radians(b.get(k, 0)) for k in ('turn', 'lean', 'lean_towards'))
        axis = [-math.sin(t), math.cos(t), 0]; Z = trimesh.transformations.rotation_matrix
        M = Z(l, axis) @ Z(a, [0, 0, 1]); M[:3, 3] = np.array(b['at']) / 1000
        Y = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)       # the seat in glTF's axes: a KiCad .glb dropped in as this node's child sits right
        node(name='board_seat', matrix=(Y @ M @ Y.T).T.flatten().round(9).tolist())
    if 'strap_top' in s: node(name='strap_top', translation=[0, s['strap_top'] / 1000, 0])
    g['buffers'] = [dict(byteLength=len(blob))]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); blob += b'\0' * (-len(blob) % 4)
    open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob); print(out, os.path.getsize(out) // 1024, 'KB')

if __name__ == '__main__': main(*sys.argv[1:3])
