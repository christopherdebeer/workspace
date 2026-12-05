"""Stage 2: recover the cameras of each survey (and of both together) by incremental structure from motion.

  python3 sfm.py A        # one survey
  python3 sfm.py B
  python3 sfm.py AB       # both, in one coordinate system if the overlap allows it

Training keyframes only (common.keyframes()); people masked. One pinhole camera per clip: square pixels, the
principal point fixed at the centre, no distortion, one focal length for the whole clip, refined in bundle adjustment.
Writes WORK/sfm/<name>/{database.db, model/, audit.json}.
"""
import sys, shutil, json, numpy as np, pycolmap
from common import WORK, CLIPS, frame_path, mask_path, keyframes, write_json, versions

# a survey whose points are seen across less than this (median), or whose camera travels less than this share of
# the scene depth, is too close to a pure rotation to give depth: the audit flags it
LOW_PARALLAX = {'tri_angle_median_deg': 2.0, 'path_over_depth': 0.05}

def solve(out, images, mask_dir=None):
    """images: {'<folder>/<file>': source path}. One camera per folder."""
    if out.exists(): shutil.rmtree(out)
    imgdir = out / 'images'
    for n, src in images.items():
        (imgdir / n).parent.mkdir(parents=True, exist_ok=True)
        (imgdir / n).symlink_to(src)
    names = list(images)
    db = out / 'database.db'

    reader = pycolmap.ImageReaderOptions()
    reader.camera_model = 'SIMPLE_PINHOLE'
    if mask_dir: reader.mask_path = str(mask_dir)
    ext = pycolmap.FeatureExtractionOptions()
    ext.max_image_size = 2048
    ext.sift.max_num_features = 8192
    pycolmap.extract_features(db, imgdir, image_names=names, camera_mode=pycolmap.CameraMode.PER_FOLDER, reader_options=reader, extraction_options=ext, device=pycolmap.Device.cpu)
    pycolmap.match_exhaustive(db, device=pycolmap.Device.cpu)

    opt = pycolmap.IncrementalPipelineOptions()
    opt.random_seed = 0
    opt.ba_refine_principal_point = False
    opt.ba_refine_focal_length = True
    opt.multiple_models = True
    opt.min_model_size = 5
    # a slow survey never puts two frames 16° apart (COLMAP's default demand on its first pair); 4° still gives a
    # well-conditioned start, and every point's own angle is reported in the audit
    opt.mapper.init_min_tri_angle = 4.0
    (out / 'model').mkdir()
    return pycolmap.incremental_mapping(db, imgdir, out / 'model', opt) or None

def audit(rec):
    ims = sorted(rec.images.values(), key=lambda im: im.name)
    per, cams = [], []
    for im in ims:
        cam = rec.cameras[im.camera_id]
        errs = []
        for p2 in im.points2D:
            if not p2.has_point3D(): continue
            X = rec.points3D[p2.point3D_id].xyz
            uv = cam.img_from_cam(im.cam_from_world() * X)
            errs.append(float(np.linalg.norm(uv - p2.xy)))
        R = im.cam_from_world().rotation.matrix(); C = im.projection_center()
        cams.append({'name': im.name, 'center': C.tolist(), 'forward': (R.T @ np.array([0, 0, 1.0])).tolist(), 'focal': float(cam.params[0])})
        e = np.array(errs) if errs else np.array([np.nan])
        per.append({'name': im.name, 'points': len(errs), 'median_px': float(np.median(e)), 'p90_px': float(np.percentile(e, 90))})
    # triangulation angles: the widest angle between rays to each point
    angles = []
    centers = {im.image_id: im.projection_center() for im in ims}
    for p in rec.points3D.values():
        ids = list({el.image_id for el in p.track.elements})
        if len(ids) < 2: continue
        rays = [(p.xyz - centers[i]) / (np.linalg.norm(p.xyz - centers[i]) + 1e-12) for i in ids]
        best = 0.0
        for a in range(len(rays)):
            for b in range(a + 1, len(rays)):
                best = max(best, float(np.degrees(np.arccos(np.clip(rays[a] @ rays[b], -1, 1)))))
        angles.append(best)
    angles = np.array(angles) if angles else np.array([0.0])
    track = np.array([p.track.length() for p in rec.points3D.values()])
    C = np.array([c['center'] for c in cams]); F = np.array([c['forward'] for c in cams])
    path = float(np.sum(np.linalg.norm(np.diff(C, axis=0), axis=1))) if len(C) > 1 else 0.0
    depth = float(np.median([np.linalg.norm(p.xyz - C.mean(0)) for p in rec.points3D.values()]))
    turn = float(np.degrees(np.arccos(np.clip(F[0] @ F[-1], -1, 1)))) if len(F) > 1 else 0.0
    pod = path / depth if depth else 0.0
    low = float(np.median(angles)) < LOW_PARALLAX['tri_angle_median_deg'] or pod < LOW_PARALLAX['path_over_depth']
    return {
        'low_parallax_warning': bool(low),
        'images': len(ims), 'registered': [im.name for im in ims], 'points': len(rec.points3D),
        'mean_reproj_px': float(rec.compute_mean_reprojection_error()),
        'median_track': float(np.median(track)), 'tri_angle_deg': {'median': float(np.median(angles)), 'p90': float(np.percentile(angles, 90)), 'share_over_2deg': float((angles > 2).mean())},
        'camera_path_over_scene_depth': path / depth if depth else None, 'turn_first_last_deg': turn,
        'focal_px': sorted({round(c['focal'], 1) for c in cams}),
        'per_image': per, 'cameras': cams}

def report(name, recs, names, extra=None):
    models = []
    if recs:
        for k, rec in sorted(recs.items(), key=lambda kv: -kv[1].num_reg_images()):
            a = audit(rec); a['index'] = k; models.append(a)
            print(f"model {k}: {a['images']} images, {a['points']} points, reproj {a['mean_reproj_px']:.2f} px, tri angle median {a['tri_angle_deg']['median']:.1f}° (p90 {a['tri_angle_deg']['p90']:.1f}°), path/depth {a['camera_path_over_scene_depth']:.3f}, turn {a['turn_first_last_deg']:.1f}°, focal {a['focal_px']}" + ('  ** LOW PARALLAX **' if a['low_parallax_warning'] else ''))
            print('   registered:', ' '.join(n for n in a['registered']))
    else:
        print('no reconstruction (treated as a low-parallax failure)')
    unreg = sorted(set(names) - set(sum([m['registered'] for m in models], [])))
    print('unregistered:', unreg)
    return {'name': name, 'unregistered': unreg, 'models': models, 'low_parallax_warning': (not models) or models[0]['low_parallax_warning'],
            'thresholds': LOW_PARALLAX, 'versions': versions(), **(extra or {}),
            'options': {'camera_model': 'SIMPLE_PINHOLE', 'principal_point': 'fixed, centre', 'focal': 'one per clip, refined', 'seed': 0, 'matching': 'exhaustive, geometrically verified', 'masks': 'people (SegFormer-B4 ADE20K)', 'init_min_tri_angle_deg': 4.0}}

if __name__ == '__main__':
    name = sys.argv[1] if len(sys.argv) > 1 else 'B'
    out = WORK / 'sfm' / name
    images = {f'{c}/{f:04d}.jpg': frame_path(c, f) for c in name for f in keyframes()}
    recs = solve(out, images, WORK / 'masks')
    write_json(out / 'audit.json', report(name, recs, list(images), {'keyframes': keyframes()}))
