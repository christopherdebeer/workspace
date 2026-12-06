# A Dialogue, research: line up a monocular depth map of a frame with the frame (edge correlation over scale and offset).
# Inputs in the working directory: depth-<w|s>.png and f<n>-color.png renders; writes align.json.
import numpy as np, cv2, json, sys
def edges(img):
    g = cv2.GaussianBlur(img.astype(np.float32), (0, 0), 2)
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    m = np.hypot(gx, gy); return (m - m.mean()) / (m.std() + 1e-6)
res = {}
for dm in ['w', 's']:
    D = cv2.imread(f'depth-{dm}.png', cv2.IMREAD_GRAYSCALE)  # bright = near
    best = None
    for n in [9, 11, 17, 19, 20, 23, 25]:
        C = cv2.imread(f'f{n}-color.png', cv2.IMREAD_GRAYSCALE)[116:785]
        Ce = edges(cv2.resize(C, (800, 334)))
        for sc in np.linspace(0.96, 1.08, 13):
            h = int(round(334 * sc * D.shape[0] / D.shape[1] * 1600 / 669 / (1600 / 669)))  # keep depth aspect, width 800*sc
            Dr = cv2.resize(D, (int(800 * sc), int(800 * sc * D.shape[0] / D.shape[1])))
            De = edges(Dr)
            for dy in range(-20, 21, 2):
                for dx in range(-16, 17, 2):
                    # place De centred on Ce with offset
                    oy = (De.shape[0] - Ce.shape[0]) // 2 + dy; ox = (De.shape[1] - Ce.shape[1]) // 2 + dx
                    if oy < 0 or ox < 0 or oy + Ce.shape[0] > De.shape[0] or ox + Ce.shape[1] > De.shape[1]: continue
                    s = float((De[oy:oy + Ce.shape[0], ox:ox + Ce.shape[1]] * Ce).mean())
                    if best is None or s > best[0]: best = (s, n, float(sc), dx, dy)
    res[dm] = best; print(dm, best)
json.dump(res, open('align.json', 'w'))
