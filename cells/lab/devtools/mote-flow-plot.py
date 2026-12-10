# Side-on pictures of mote-flow.mjs snapshots: python mote-flow-plot.py snaps.json out.png [every k-th]
import json, sys
from PIL import Image, ImageDraw
S = json.load(open(sys.argv[1])); k = int(sys.argv[3]) if len(sys.argv) > 3 else 1
S = S[::k][:40]
cols, W, H, sc = 8, 200, 140, 600
img = Image.new('RGB', (cols * W, ((len(S) + cols - 1) // cols) * H), (12, 12, 14)); d = ImageDraw.Draw(img)
for j, s in enumerate(S):
    ox, oy = (j % cols) * W, (j // cols) * H
    cx = sum(p[0] for p in s['x']) / len(s['x'])
    d.line([(ox, oy + H - 12), (ox + W, oy + H - 12)], fill=(60, 60, 60))
    for x, y, z in sorted(s['x'], key=lambda p: p[2]):
        px, py = ox + W / 2 + (x - cx) * sc, oy + H - 12 - y * sc
        c = int(120 + 120 * (z + 0.08) / 0.16); c = max(60, min(255, c))
        d.point((px, py), fill=(c, c, int(c * 0.8)))
    d.text((ox + 4, oy + 2), f"{s['tag']} {s['t']}", fill=(200, 180, 90))
img.save(sys.argv[2])
