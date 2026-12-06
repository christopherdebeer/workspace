"""Stage 1a: fetch both surveys (checking their hashes), extract every frame with its presentation time.

  python3 frames.py
"""
import json, subprocess, urllib.request
from common import WORK, CLIPS, FRAMES, frame_path, sha256, write_json, keyframes, excluded, HELD_OUT, DEV, GUARD, versions

for c, info in CLIPS.items():
    src = WORK / f'{c}.mp4'
    if not src.exists():
        print('fetching', c); urllib.request.urlretrieve(info['url'], src)
    h = sha256(src)
    assert h == info['sha256'], f'{c}: hash {h} does not match the brief'
    out = frame_path(c, 0).parent; out.mkdir(parents=True, exist_ok=True)
    if len(list(out.glob('*.jpg'))) != FRAMES:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-fps_mode', 'passthrough', '-q:v', '2', '-start_number', '0', str(out / '%04d.jpg')], check=True)
    pts = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=pts_time', '-of', 'json', str(src)], capture_output=True, text=True).stdout)
    times = [float(f['pts_time']) for f in pts['frames']]
    assert len(times) == FRAMES, (c, len(times))
    info['pts'] = times
    print(c, 'frames', len(list(out.glob('*.jpg'))), 'first/last pts', times[0], times[-1])

write_json(WORK / 'inputs.json', {
    'clips': CLIPS, 'frames': FRAMES, 'held_out': HELD_OUT, 'guard': GUARD, 'dev': DEV,
    'excluded_from_training': sorted(excluded()), 'keyframes': keyframes(), 'versions': versions()})
print('keyframes', len(keyframes()), keyframes())
