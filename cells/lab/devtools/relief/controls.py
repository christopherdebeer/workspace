"""A card's face controls from references edited in place (the face brief: every pixel outside the mask unchanged).
For each reference: its image as a card (a-<card>-<ref>.webp) and its control map (rd-ctl-<card>-<ref>.png, half the
card's size): R, G the optical flow from the card to the reference (128 + 4 × card pixels), B the region's mask,
feathered, from the brief's mask. The player morphs inside the mask: both warped toward each other, dissolved.
  python3 controls.py <card.webp> <mask.png> <ref.webp> <card-id> <ref-id> <out dir>
"""
import sys, os, numpy as np, cv2
A, M, B, CID, RID, OUT = sys.argv[1:7]
a = cv2.imread(A, cv2.IMREAD_UNCHANGED); b = cv2.imread(B, cv2.IMREAD_UNCHANGED); h, w = a.shape[:2]
assert b.shape == a.shape, (a.shape, b.shape)
m = cv2.resize(cv2.imread(M, 0), (w, h)).astype(np.float32) / 255
changed = (np.abs(a[..., :3].astype(int) - b[..., :3].astype(int)).sum(2) > 6).astype(np.float32)
# (the region: the brief's mask where something changed, closed and feathered by a few percent of the face)
k = max(9, int(0.012 * w) | 1)
reg = cv2.dilate(cv2.morphologyEx(changed * m, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8)), np.ones((k, k), np.uint8))
reg = np.minimum(cv2.GaussianBlur(reg, (0, 0), k / 2), m if m.max() > 0 else 1)
ga = cv2.GaussianBlur(cv2.cvtColor(a[..., :3], cv2.COLOR_BGR2GRAY), (0, 0), 1.2)
gb = cv2.GaussianBlur(cv2.cvtColor(b[..., :3], cv2.COLOR_BGR2GRAY), (0, 0), 1.2)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
F = cv2.GaussianBlur(dis.calc(ga, gb, None), (0, 0), 2) * reg[..., None]
half = lambda x: cv2.resize(x, (w // 2, h // 2), interpolation=cv2.INTER_AREA)
bgr = np.dstack([half(reg) * 255, np.clip(128 + 4 * half(F[..., 1]), 0, 255), np.clip(128 + 4 * half(F[..., 0]), 0, 255)]).astype(np.uint8)
cv2.imwrite(os.path.join(OUT, f'rd-ctl-{CID}-{RID}.png'), bgr)
cv2.imwrite(os.path.join(OUT, f'a-{CID}-{RID}.webp'), b, [cv2.IMWRITE_WEBP_QUALITY, 95])
print(CID, RID, f'region {float((reg > 0.5).mean()):.2%} of the card, changed {int(changed.sum())} px, max flow {float(np.abs(F).max()):.1f} px')
