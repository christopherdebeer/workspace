"""Audit a GAMBIT v2.1 capture. Usage: python simcap-capture.py CAPTURE.json > report.json"""
import sys, json, hashlib
from pathlib import Path
import numpy as np

FINGERS = ["thumb", "index", "middle", "ring", "pinky"]
ANCHORS = [0, 1, 2, 4, 8, 16]

def analyse(path):
    payload = path.read_bytes()
    data = json.loads(payload)
    samples = data["samples"]
    fields = np.array([[s[k] for k in ("mx_ut", "my_ut", "mz_ut")] for s in samples])
    counts = np.array([[s["my"], -s["mx"], s["mz"]] for s in samples])
    scale_error = np.max(np.abs(fields - counts * (100 / 1024)))
    if scale_error > 1e-6:
        raise ValueError(f"Board-frame scale differs by {scale_error} µT")
    raw = np.array([[s[k] for k in ("mx", "my", "mz")] for s in samples])
    rails = np.any((raw == -32768) | (raw == 32767), axis=1)
    gravity = np.array([[s[k] for k in ("ax_g", "ay_g", "az_g")] for s in samples])
    segments = []
    for seg in data.get("labels", []):
        fingers = seg.get("labels", seg).get("fingers", {})
        states = [fingers.get(k) for k in FINGERS]
        if not all(v in ("extended", "flexed") for v in states):
            continue
        mask = sum((v == "flexed") << i for i, v in enumerate(states))
        start = seg.get("start_sample", seg.get("startIndex"))
        end = seg.get("end_sample", seg.get("endIndex"))
        if not 0 <= start <= end < len(samples): raise ValueError("Invalid label bounds")
        if segments and start <= segments[-1][2]: raise ValueError("Overlapping labels")
        if segments and segments[-1][0] == mask and segments[-1][2] + 1 == start:
            segments[-1][2] = end
        else:
            segments.append([mask, start, end])
    blocks = []
    for mask, start, end in segments:
        values = fields[start:end+1]
        median = np.median(values, axis=0)
        blocks.append(dict(mask=mask, start=start, end=end, n=len(values),
            median=median.tolist(), transport_rail_frames=int(rails[start:end+1].sum()), scatter_p50_uT=float(np.median(np.linalg.norm(values-median,axis=1))),
            gravity_g=np.median(gravity[start:end+1],axis=0).tolist()))
    report = dict(source=path.name, sha256=hashlib.sha256(payload).hexdigest(), frames=len(fields),
                  max_axis_mapping_error_uT=float(scale_error), transport_rail_frames=int(rails.sum()), blocks=blocks,
                  known_label_frames=sum(b["n"] for b in blocks), sensor_frame="(my,-mx,mz)*100/1024 µT")
    if len(sys.argv)>2 and __name__=="__main__":
        # A compact lossless magnetic replay; retain acquisition order, no invented uniform clock.
        trace = dict(source=report["source"], sha256=report["sha256"], axes="board X,Y,Z in GAMBIT counts", uT_per_count=100/1024,
                     counts=counts.tolist(), blocks=blocks)
        Path(sys.argv[2]).write_text(json.dumps(trace,separators=(",",":"))+"\n")
    if not all(any(b["mask"]==m for b in blocks) for m in ANCHORS): return report
    # Equal weight per physical hold. An adjacent label boundary does not confer independence.
    anchors = {m:np.median([b["median"] for b in blocks if b["mask"]==m],axis=0) for m in ANCHORS}
    templates = np.array([anchors[0]+sum((anchors[k]-anchors[0] for k in ANCHORS[1:] if k&m), start=np.zeros(3)) for m in range(32)])
    report["templates_uT"] = templates.tolist()
    tests = []
    for b in blocks:
        m=b["mask"]
        if m in ANCHORS: continue
        v=np.array(b["median"])
        order=np.argsort(np.linalg.norm(templates-v,axis=1))
        values=fields[b["start"]:b["end"]+1]
        guessed=np.argmin(np.linalg.norm(values[:,None,:]-templates,axis=2),axis=1)
        tests.append(dict(mask=m,pred=int(order[0]),rank=int(np.where(order==m)[0][0])+1,
            predicted_field_uT=templates[m].tolist(), residual_uT=float(np.linalg.norm(v-templates[m])),
            open_only_error_uT=float(np.linalg.norm(v-anchors[0])), within_hold_p50_uT=b["scatter_p50_uT"],
            exact_frames=int(sum(guessed==m)),frames=len(guessed)))
    report["held_out_compounds"]=tests
    return report

if __name__ == "__main__":
    print(json.dumps(analyse(Path(sys.argv[1])),indent=2,allow_nan=False))
