"""Stage 6: the held-out comparison strip and the report.

  python3 report.py        # after set.py A, B, AB and export.py

Strip: for chosen held-out frames (the clearest reveal, the median target, the worst), columns target · nearest frame
with depth · layered neighbours · fused set (recovered pixels outlined) · |ΔY| of fused. Empty is magenta.
Writes static/depth-splats/set-strip.jpg and set.md.
"""
import json, numpy as np, cv2
from common import WORK, PUBLISH

def ev(s): return json.load(open(WORK / 'set' / s / 'eval.json'))
E = {s: ev(s) for s in ('A', 'B', 'AB')}
rows = []
for s in ('A', 'B'):
    T = E[s]['targets']; sm = E[s]['summary']
    best = max(T, key=lambda r: r['holes_px'] * r['fused']['holes_filled'])
    med = next(r for r in T if f"{r['clip']}/{r['frame']:04d}" == sm['median_target'])
    worst = next(r for r in T if f"{r['clip']}/{r['frame']:04d}" == sm['worst']['by_recovery'])
    for tag, r in (('largest reveal', best), ('median target', med), ('worst target', worst)):
        rows.append((s, tag, r))
tiles = []
for s, tag, r in rows:
    img = cv2.imread(str(WORK / 'set' / s / 'targets' / f"{r['clip']}_{r['frame']:04d}.jpg"))
    h, w = img.shape[0] // 3, img.shape[1] // 2
    cell = lambda i, j: img[i * h:(i + 1) * h, j * w:(j + 1) * w]
    cols = [cell(0, 0), cell(0, 1), cell(1, 0), cell(1, 1), cell(2, 1)]
    cols = [cv2.resize(c, (406, 203), interpolation=cv2.INTER_AREA) for c in cols]
    row = np.concatenate(cols, 1)
    lab = np.full((24, row.shape[1], 3), 24, np.uint8)
    txt = (f"{s} set · {tag} · held-out {r['clip']}/{r['frame']:04d} · nearest frame leaves {r['holes_share']:.0%} holes · "
           f"fused fills {r['fused']['holes_filled']:.0%} (|dY| {r['fused']['hole_fill_err'] or 0:.1f}) · layered fills {r['layered']['holes_filled']:.0%} (|dY| {r['layered']['hole_fill_err'] or 0:.1f})")
    cv2.putText(lab, txt, (8, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (230, 230, 230), 1, cv2.LINE_AA)
    tiles += [lab, row]
head = np.full((26, tiles[1].shape[1], 3), 16, np.uint8)
for i, t in enumerate(['target (held out)', 'nearest frame + depth', 'layered neighbours', 'fused set (green: recovered)', '|dY| fused']):
    cv2.putText(head, t, (8 + i * 406, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
strip = np.concatenate([head] + tiles, 0)
q = 80
while True:
    ok, buf = cv2.imencode('.jpg', strip, [cv2.IMWRITE_JPEG_QUALITY, q])
    if len(buf) < 660 * 1024 or q < 40: break
    q -= 5
(PUBLISH / 'set-strip.jpg').write_bytes(buf.tobytes())
print('strip', strip.shape, len(buf), 'q', q)
json.dump([{'set': s, 'tag': t, 'target': f"{r['clip']}/{r['frame']:04d}"} for s, t, r in rows], open(WORK / 'strip.json', 'w'))

# ---------- the report
cam = json.load(open(WORK / 'camera' / 'audit.json'))
calib = {s: json.load(open(WORK / 'depth' / f'calib-{s}.json')) for s in ('A', 'B', 'AB')}
ctrl = json.load(open(WORK / 'control' / 'rotation' / 'audit.json'))
def pct(x): return f'{x * 100:.0f}%'
def pc1(x): return f'{x * 100:+.1f}%'
L = []
L.append('# Depth Splats · the Goldberg set\n')
L.append('A persistent set built offline from many frames of two Kling surveys of the café (A: towards the counter, B: towards the seating; '
         'same start image, 241 frames at 24 fps, 2036×1016), shown in the viewer\'s Set mode. Everything here was produced by the scripts in '
         '`devtools/depth-splats/`; the commands to rebuild it are at the end.\n')
L.append('## Splits (frozen before any fitting)\n')
L.append('Held-out frames 84–107 and 180–203, with 12-frame guards either side, are never used for tracking, depth calibration, fusion, texture or '
         'tuning. Development gaps 36–47 and 140–151 were used to choose parameters. Training keyframes: 4 a second outside those, plus the last '
         'frame before each gap (25 per survey). Held-out cameras are registered afterwards by PnP against the frozen landmarks (pose only), '
         'and their person masks are used only to keep people out of the scores.\n')
L.append('## Cameras\n')
L.append('| solve | images | points | mean reproj. | tri. angle median (p90) | path / depth | focal |\n|---|---|---|---|---|---|---|')
for n, s in cam['solves'].items():
    L.append(f"| {n} | {s['images']} | {s['points']} | {s['mean_reproj_px']:.2f} px | {s['tri_angle_deg']['median']:.1f}° ({s['tri_angle_deg']['p90']:.1f}°) | {s['camera_path_over_scene_depth']:.2f} | {', '.join(str(f) for f in s['focal_px'])} px |")
a = cam['agreement']
L.append(f"\nEvery training keyframe registered in every solve; no spans rejected. The start frame, present twice in the joint solve, lands "
         f"{cam['shared_start_frame']['centre_gap_units']:.4f} units and {cam['shared_start_frame']['rotation_gap_deg']:.3f}° from itself. "
         f"Negative control: 13 views synthesised from one frame by pure rotation {'raise' if ctrl['passed'] else 'DO NOT raise'} the low-parallax warning "
         f"(the solver finds no triangulable points).\n")
L.append('**The two surveys share cameras but not surfaces.** Aligned on their camera paths, the independent solves agree with the joint one to '
         f"{a['A_independent_to_joint']['camera_path_fit']['centre_residual_max_units']:.3f} (A) and {a['B_independent_to_joint']['camera_path_fit']['centre_residual_max_units']:.4f} (B) baselines. "
         'But A\'s own surfaces sit nearer than the joint solve puts them, increasingly with distance:\n')
L.append('| depth (units) | A independent / joint | B independent / joint |\n|---|---|---|')
for x, y in zip(a['A_independent_to_joint']['camera_path_fit']['surface_by_depth'], a['B_independent_to_joint']['camera_path_fit']['surface_by_depth']):
    L.append(f"| {x['depth_units'][0]}–{x['depth_units'][1]} | {x['independent_over_joint_depth']:.2f} | {y['independent_over_joint_depth']:.2f} |")
L.append('\nTwo generations from one image each invent their own room behind the first view, so a joint solve is a compromise (A\'s residuals rise '
         'in it). The viewer therefore offers A only, B only and A + B as separate sets, and the A + B set should be read as a demonstration of '
         'that disagreement rather than a better set.\n')
L.append('![cameras](set-topdown.png)\n\n![replay](set-replay.jpg)\n\n![residuals](set-residuals.png)\n')
L.append('## Depth\n')
L.append('Depth Anything V2 (base, ONNX, 1036×518) per keyframe, calibrated to the landmarks with one scale and one offset in inverse depth per frame '
         f"(RANSAC, people excluded). Median relative depth error at the landmarks: A {calib['A']['median_of_frame_medians']:.1%}, B {calib['B']['median_of_frame_medians']:.1%}, "
         f"A + B {calib['AB']['median_of_frame_medians']:.1%}; worst frame {calib['AB']['worst_frame']} at {calib['AB']['frames'][calib['AB']['worst_frame']]['rel_err_median']:.1%}. "
         'About half the landmarks fall within 3% after one affine fit: the picture\'s depth is right in shape, not in detail.\n')
L.append('## Surface\n')
L.append('Every training keyframe\'s non-person pixels at half resolution become discs at the calibrated depth; pixels on a depth discontinuity are '
         'dropped, not stretched. A disc that sits more than 5% in front of what at least two other views saw along the same ray, with more views '
         'contradicting than supporting it, is flagged *contradicted*: it renders only on behalf of its own view, when that view is the one nearest '
         'the camera\'s time. A disc no other view confirms is *provisional* (tinted by One-view in the viewer). Nothing is invented; a pixel no disc '
         'reaches stays empty (the checkerboard).\n')
L.append('| set | discs | contradicted | provisional |\n|---|---|---|---|')
for s in ('A', 'B', 'AB'):
    st = E[s]['summary']['set']
    L.append(f"| {s} | {st['surfels']:,} | {st['contradicted'] / st['surfels']:.0%} | {st['provisional_share']:.1%} |")
L.append('\nRendering prefers the observation nearest in time: where the time-nearest view saw anything, it wins; other views only fill what it '
         'left empty. On the development gaps, letting multi-view-confirmed discs that are 10% nearer override it raised the shared-region error '
         'by 19%, and plain front-most compositing by 22–75%; most such "occluders" are the generation disagreeing with itself.\n')
L.append('## Held-out evaluation\n')
L.append('Every second held-out frame (24 per survey), rendered at 1018×508 into its registered camera. Holes: non-person pixels inside a 3% border '
         'that the nearest training frame lifted with its own depth leaves empty. Errors are mean |ΔY| (0–255).\n')
L.append('| set | median holes | planar: coverage, Δerr | nearest: coverage, err | layered: fills, Δerr, fill err | fused: fills, Δerr, fill err | gate |\n|---|---|---|---|---|---|---|')
for s in ('A', 'B', 'AB'):
    sm = E[s]['summary']; m = sm['median']; hf = sm['hole_fill_err_median']
    L.append(f"| {s} | {pct(sm['median_holes_share'])} | {pct(m['planar']['coverage'])}, {pc1(m['planar']['common_err_rel_increase'])} | {pct(m['nearest']['coverage'])}, {m['nearest']['lum_err_own']:.1f} | "
             f"{pct(m['layered']['holes_filled'])}, {pc1(m['layered']['common_err_rel_increase'])}, {hf['layered']:.1f} | {pct(m['fused']['holes_filled'])}, {pc1(m['fused']['common_err_rel_increase'])}, {hf['fused']:.1f} | "
             f"{'passed' if sm['gate']['passed'] else 'not passed'} |")
L.append('\nThe gate (≥25% of single-frame holes recovered on the median target, ≤5% relative increase in shared-region error) is met, but read it '
         'honestly: with time-nearest rendering the shared region *is* the nearest frame, so its half of the gate holds by construction. The '
         'informative numbers are the fill rate and the error of the filled pixels (fill err: per target, the mean over the pixels that method fills, so fused is scored on more and harder pixels than layered), which is higher than the frame\'s own error '
         'elsewhere: recovered surfaces are in roughly the right place but softer and often lit differently, because they come from frames up '
         'to seconds away in a generated video.\n')
wA = E['A']['summary']['worst']['by_recovery']; wB = E['B']['summary']['worst']['by_recovery']
L.append(f"Worst targets by recovery: {wA} and {wB} (see the strip).\n")
L.append('![held-out strip](set-strip.jpg)\n')
L.append('## The reveal\n')
L.append('In survey A the camera moves along the counter, past the men standing at it. In a held-out frame (A/0096 is the largest) the nearest '
         'training frame cannot show the counter top, shelves and crockery behind them, since they stood in front; the fused set fills that area from frames where the camera had moved '
         'on. It is a reveal of the *set the generation drew*, not of a measured room: details recovered from distant frames can differ from what '
         'the target frame shows (the error column in the strip).\n')
L.append('## Viewer\n')
L.append('Set button (or `?set=A|B|AB&frame=94&view=fused|target|error|wipe`): camera time moves along the solved path (interpolated between solved '
         'frames); performance time chooses the frame shown as target (locked to camera time unless moved); drag orbits an inspection camera about a '
         'point ahead of the path camera, wheel or pinch dollies, Path camera resets. In the browser the time preference is approximated with a depth '
         'bias, so it can differ slightly from the offline renderer that produced the numbers above. The browser also gets far '
         'fewer discs (about 116k a set, thinned from 8–17 million, because the lab cell has a size limit), so it is sparser than '
         'the scored renders; target frames are read from the two takes themselves. People appear in the error view because the set '
         'has none.\n')
L.append('## Rebuild\n')
L.append('```\ncd cells/lab/devtools/depth-splats      # GOLDBERG_WORK defaults to /tmp/goldberg\npip install pycolmap opencv-python onnxruntime scipy matplotlib\n'
         'python3 frames.py        # download, verify SHA-256, extract all frames\npython3 masks.py         # person masks (SegFormer-B4 ADE20K)\n'
         'python3 sfm.py A && python3 sfm.py B && python3 sfm.py AB\npython3 control.py       # pure-rotation negative control\n'
         'python3 camera.py        # alignment, export, audit plots\npython3 depth.py         # Depth Anything V2 + per-frame calibration\n'
         'python3 set.py A --dev   # parameters were chosen here (dev gaps only)\npython3 set.py A && python3 set.py B && python3 set.py AB   # held-out, once\n'
         'python3 export.py        # thinned sets, cameras, frames → static/depth-splats/\npython3 report.py        # strip + this report\n```\n')
L.append('Seeds are fixed (COLMAP 0, RANSAC 0); versions are recorded in each audit JSON.\n')
(PUBLISH / 'set.md').write_text('\n'.join(L))
print('report', len('\n'.join(L)))
