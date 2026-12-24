"""Store an exported model's weights at half precision, for models that would pass the lab's 6 MB response limit.
python3 devtools/simcap-half.py MODEL.json OUT.json   (scaling and parity samples stay at full precision; seqmodel.mjs reads both)"""
import sys, json, base64
import numpy as np
j = json.load(open(sys.argv[1])); worst = 0
for v in j['tensors'].values():
    a = np.frombuffer(base64.b64decode(v['data']), '<f4'); h = a.astype('<f2'); assert np.isfinite(h).all(); worst = max(worst, float(np.abs(h - a).max()))
    v['data'] = base64.b64encode(h.tobytes()).decode(); v['type'] = 'f16'
s = json.dumps(j); open(sys.argv[2], 'w').write(s); print(len(s), 'bytes; largest change to a weight', worst); assert len(s) < 6e6
