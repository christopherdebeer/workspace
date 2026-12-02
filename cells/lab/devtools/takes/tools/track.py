"""The automated baseline: body and face pose from every generated take, frame by frame, in the take's own frames.
Not fitted to the rig and not cleaned: the raw observations a later fit (or a director) can start from.

Per frame, MediaPipe 1.2.3 in VIDEO mode (tracking across frames):
- bodies (up to 2): 33 pose landmarks, image x, y (0-1), z (relative depth), visibility;
- faces (up to 2): head yaw, pitch, roll (degrees, from the face transformation matrix), the 52 blendshapes, and 20 key
  landmarks (eyes, brows, nose, mouth corners and lips, chin, jaw) in image x, y;
- who: each face named William or the Stranger by the hair above it (the Stranger is grey: light and unsaturated;
  William dark), each body by the face nearest its nose; a person seen without a face keeps the name of the body
  nearest it in the frame before. Names are guesses with a confidence.

Writes devtools/takes/tracks/<take>.json.gz per take and devtools/takes/tracks/index.json (per take: frames, how many
frames have each man's body and face, the identity confidence, flags), and contact sheets with the skeletons drawn if
asked (--sheets).

  WORK_DIR=<dir with mp/*.task> TAKES_DIR=<dir with gNN.mp4> python3 track.py g11 g12 ... [--sheets]
"""
import sys, os, json, gzip, math
import numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

W = os.environ.get('WORK_DIR', '/tmp'); T = os.environ.get('TAKES_DIR', W + '/hf/gen')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'tracks'); os.makedirs(OUT, exist_ok=True)
SHEETS = '--sheets' in sys.argv; names = [a for a in sys.argv[1:] if not a.startswith('--')]
KEY = {'eyeR_out': 33, 'eyeR_in': 133, 'eyeL_in': 362, 'eyeL_out': 263, 'browR': 105, 'browL': 334, 'noseTip': 1, 'noseBridge': 168,
       'mouthR': 61, 'mouthL': 291, 'lipTop': 13, 'lipBottom': 14, 'chin': 152, 'jawR': 172, 'jawL': 397, 'forehead': 10,
       'cheekR': 205, 'cheekL': 425, 'irisR': 468, 'irisL': 473}
BONES = [(11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28), (0, 11), (0, 12)]

def angles(m):
    r = np.array(m)[:3, :3]
    return (math.degrees(math.atan2(-r[2, 0], math.hypot(r[0, 0], r[1, 0]))), math.degrees(math.atan2(r[2, 1], r[2, 2])), math.degrees(math.atan2(r[1, 0], r[0, 0])))

def hair_score(hl):
    # (grey hair: light and unsaturated -> the Stranger (> 0); dark -> William (< 0); its size is the confidence)
    return None if hl is None else (hl[0] - 95) / 60 - (hl[1] - 60) / 120

def hair_body(img, pts):
    """the hair above a body's head, where no face was found: the band above its nose, by the ears' (or shoulders') width"""
    h, w = img.shape[:2]; nose = np.array(pts[0][:2]) * [w, h]
    ew = abs(pts[7][0] - pts[8][0]) * w if min(pts[7][3], pts[8][3]) > .3 else abs(pts[11][0] - pts[12][0]) * w * .45
    if ew < 8 or pts[0][3] < .3: return None
    x0, x1 = int(max(0, nose[0] - ew * .4)), int(min(w, nose[0] + ew * .4)); y0, y1 = int(max(0, nose[1] - ew * 1.4)), int(max(0, nose[1] - ew * .85))
    if x1 - x0 < 3 or y1 - y0 < 3: return None
    hls = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2HLS).reshape(-1, 3).astype(float)
    return float(np.median(hls[:, 1])), float(np.median(hls[:, 2]))

def hair(img, lm):
    """lightness and saturation of the hair above a face (the band above the forehead landmark, one face-height up)"""
    h, w = img.shape[:2]; xs = [p.x for p in lm]; ys = [p.y for p in lm]
    fw = (max(xs) - min(xs)) * w; fh = (max(ys) - min(ys)) * h
    cx, top = lm[10].x * w, lm[10].y * h
    x0, x1 = int(max(0, cx - fw * .35)), int(min(w, cx + fw * .35)); y0, y1 = int(max(0, top - fh * .35)), int(max(0, top - fh * .08))
    if x1 - x0 < 3 or y1 - y0 < 3: return None
    hls = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2HLS).reshape(-1, 3).astype(float)
    return float(np.median(hls[:, 1])), float(np.median(hls[:, 2]))

index = json.load(open(os.path.join(OUT, 'index.json'))) if os.path.exists(os.path.join(OUT, 'index.json')) else {}
base = 0
for name in names:
    pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=W + '/mp/pose_landmarker_full.task'),
           running_mode=vision.RunningMode.VIDEO, num_poses=2, min_pose_detection_confidence=0.3))
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=W + '/mp/face_landmarker.task'),
           running_mode=vision.RunningMode.VIDEO, num_faces=2, output_face_blendshapes=True, output_facial_transformation_matrixes=True))
    cap = cv2.VideoCapture(f'{T}/{name}.mp4'); fps = cap.get(cv2.CAP_PROP_FPS) or 24; frames, i, sheet = [], 0, []
    prev = {}   # (name -> last body centre, for a body seen without a face)
    while True:
        ok, img = cap.read()
        if not ok: break
        h, w = img.shape[:2]; ts = int(i * 1000 / fps)
        im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
        rp, rf = pose.detect_for_video(im, ts), face.detect_for_video(im, ts)
        faces = []
        for k, lm in enumerate(rf.face_landmarks):
            y, p, r = angles(rf.facial_transformation_matrixes[k]); hl = hair(img, lm)
            # (grey hair: light and unsaturated -> the Stranger; dark -> William; the margin is the confidence)
            score = hair_score(hl)
            faces.append({'who': None if score is None else ('stranger' if score > 0 else 'william'), 'conf': None if score is None else round(min(1, abs(score)), 2),
                          'yaw': round(y, 1), 'pitch': round(p, 1), 'roll': round(r, 1),
                          'blend': {c.category_name: round(c.score, 3) for c in rf.face_blendshapes[k]} if rf.face_blendshapes else {},
                          'key': {n: [round(lm[j].x, 4), round(lm[j].y, 4)] for n, j in KEY.items() if j < len(lm)},
                          'nose': (lm[1].x, lm[1].y)})
        # (two faces called the same: the less sure one is the other man)
        if len(faces) == 2 and faces[0]['who'] and faces[0]['who'] == faces[1]['who']:
            lo = min(faces, key=lambda f: f['conf'] or 0); lo['who'] = 'william' if lo['who'] == 'stranger' else 'stranger'; lo['conf'] = 0
        bodies = []
        for lm in rp.pose_landmarks:
            pts = [[round(l.x, 4), round(l.y, 4), round(l.z, 3), round(l.visibility, 2)] for l in lm]
            nose = np.array(pts[0][:2]); centre = np.array([np.mean([pts[j][0] for j in (11, 12, 23, 24)]), np.mean([pts[j][1] for j in (11, 12, 23, 24)])])
            near = min(faces, key=lambda f: np.hypot(*(np.array(f['nose']) - nose)), default=None)
            who = near['who'] if near is not None and np.hypot(*(np.array(near['nose']) - nose)) < 0.08 else None
            if who is None:
                sc = hair_score(hair_body(img, pts))
                if sc is not None and abs(sc) > .15: who = 'stranger' if sc > 0 else 'william'
            if who is None and prev: who = min(prev, key=lambda n: np.hypot(*(prev[n] - centre)))
            bodies.append({'who': who, 'pts': pts, 'centre': centre})
        for b in bodies:
            if b['who']: prev[b['who']] = b['centre']
        frames.append({'faces': [{k: v for k, v in f.items() if k != 'nose'} for f in faces], 'bodies': [{'who': b['who'], 'pts': b['pts']} for b in bodies]})
        if SHEETS and i % max(1, round(fps / 2)) == 0 and len(sheet) < 12:
            g = img.copy()
            for b in bodies:
                col = (80, 200, 255) if b['who'] == 'stranger' else (120, 255, 120) if b['who'] == 'william' else (200, 200, 200)
                for a, c in BONES:
                    pa, pc = b['pts'][a], b['pts'][c]
                    if pa[3] > .4 and pc[3] > .4: cv2.line(g, (int(pa[0] * w), int(pa[1] * h)), (int(pc[0] * w), int(pc[1] * h)), col, 2)
            for f in faces:
                for n, (x, y) in f['key'].items(): cv2.circle(g, (int(x * w), int(y * h)), 2, (255, 255, 255), -1)
                cv2.putText(g, f"{f['who'] or '?'} {f['yaw']:.0f}", (int(f['key']['chin'][0] * w) - 30, int(f['key']['chin'][1] * h) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
            cv2.putText(g, f'{name} f{i}', (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 255, 255), 2)
            sheet.append(cv2.resize(g, (480, int(480 * h / w))))
        i += 1
    n = len(frames)
    count = lambda kind, who: sum(1 for f in frames if any(x['who'] == who for x in f[kind]))
    confs = [f2['conf'] for f in frames for f2 in f['faces'] if f2['conf'] is not None]
    flags = []
    if any(len(f['bodies']) > 1 and f['bodies'][0]['who'] and f['bodies'][0]['who'] == f['bodies'][1]['who'] for f in frames): flags.append('two bodies given one name in some frames')
    if n and sum(1 for f in frames if not f['bodies'] and not f['faces']) > n / 2: flags.append('nobody found in most frames')
    summary = {'frames': n, 'fps': fps, 'body': {'william': count('bodies', 'william'), 'stranger': count('bodies', 'stranger'), 'unnamed': sum(1 for f in frames if any(b['who'] is None for b in f['bodies']))},
               'face': {'william': count('faces', 'william'), 'stranger': count('faces', 'stranger')},
               'identity': round(float(np.median(confs)), 2) if confs else None, 'flags': flags}
    with gzip.open(os.path.join(OUT, f'{name}.json.gz'), 'wt') as fh:
        json.dump({'take': name, 'fps': fps, 'size': [w, h] if n else None, 'about': __doc__.split('\n')[0], 'summary': summary, 'frames': frames}, fh, separators=(',', ':'))
    index[name] = summary
    json.dump(dict(sorted(index.items(), key=lambda kv: int(kv[0][1:]))), open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
    if sheet:
        rows = [np.hstack(sheet[k:k + 4] + [np.zeros_like(sheet[0])] * (4 - len(sheet[k:k + 4]))) for k in range(0, len(sheet), 4)]
        cv2.imwrite(os.path.join(W, f'track-{name}.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
    print(f"{name}: {n} frames; body W {summary['body']['william']} S {summary['body']['stranger']}; face W {summary['face']['william']} S {summary['face']['stranger']}; identity {summary['identity']} {'; '.join(flags)}", file=sys.stderr, flush=True)
    pose.close(); face.close()
