"""KIN-MUS UJI real hand motion → SIMCAP pose paths (2026-12-17).

python3 -I devtools/simcap-kinmus-convert.py KIN_MUS_UJI.mat OUT_DIR [seconds=60]

Source: the KIN-MUS UJI database (Jarque-Bou, Sancho-Bru, Vergara; 22 subjects × 26 activities of daily living, three
phases each, 18 CyberGlove joint angles at 100 Hz, plus EMG, unused here). The file holds a struct array EMG_KIN_v4 with
Subject, ADL, Phase, time, Kinematic_data [N,18], EMG_data.
Column order was not given with the file; it is inferred from the angles' ranges and correlations and matches the
CyberGlove's 18 sensors: 0 CMC1 flexion, 1 CMC1 abduction, 2 MCP1 flexion, 3 IP1 flexion, 4 index–middle abduction,
5 MCP2 flexion, 6 PIP2 flexion, 7 MCP3 flexion, 8 PIP3 flexion, 9 middle–ring abduction, 10 MCP4 flexion, 11 PIP4 flexion,
12 palm arch, 13 ring–little abduction, 14 MCP5 flexion, 15 PIP5 flexion, 16 wrist flexion, 17 wrist abduction. (MCPs
of neighbouring fingers correlate .8–.9, PIPs .9; the three abductions have ±10–20° ranges; the wrist −78…+30°.)
Mapping to the SIMCAP pose (client/simcap/pose.mjs JOINTS, degrees): the one devtools/simcap-kinmus-export.py and
simcap-kinmus-prior.py use for the real-pose prior (2026-12-13), without the prior's DIP noise:
  fingers  mcp, pip as measured; dip = Roda-Sales 2022 slope × PIP (.52, .75, .52, .80; the glove has no DIP);
           abduction from the relative abductions about their medians: index −a23, middle 0, ring a34, little a34 + a45
  thumb    CMC1 flexion, CMC1 abduction and IP1 flexion each rescaled from their 5–95 % range (whole database) onto
           thumb.cmc 12–57, thumb.opp 0–35, thumb.ip 5–63 (the glove's thumb angles are not the model's joints:
           thumb results are indicative)
  wrist    not used: the simulator's hand attitude stays synthetic.
All angles are then clamped to the model's joint limits. Subjects 1–16 supplied the 2026-12-13 pose prior used in
training; subjects 17–22 are unseen by every model. 100 Hz is averaged over 4 samples to 25 Hz. Each subject's 26
recordings (phases joined; they are contiguous) are concatenated in activity order with a 1 s quintic blend between the
end of one and the start of the next, then cut into sessions of `seconds` (the remainder is dropped).
SIMCAP_KM_ADLS=1,4,7,… keeps only those activities (for activity-held-out splits); the statistics and joint mapping
still use the whole database's percentiles.
Writes OUT_DIR/kinmus.poses.f32 [S,T,19], OUT_DIR/kinmus.src.i16 [S,T,3] (subject, activity, phase; phase 0 = blend),
OUT_DIR/kinmus.json (sessions: subject, activities covered), and OUT_DIR/kinmus-stats.json (real-motion statistics, see
motion_stats).
"""
import sys, json, os, numpy as np
import scipy.io as sio

SRC, OUT = sys.argv[1], sys.argv[2]; SEC = int(sys.argv[3]) if len(sys.argv) > 3 else 60
HZ = 25; T = SEC * HZ
LIM = [(0, 60), (0, 50), (0, 80)] + [(-10, 90), (0, 110), (0, 80), (-15, 15)] * 4

REF = {}   # whole-database 5/95 % points and medians (set in main)
def to_pose(K):
    """[N,18] glove angles → [N,19] SIMCAP joints"""
    P = np.zeros((len(K), 19), np.float32)
    resc = lambda j, lo, hi: lo + (K[:, j] - REF['p5'][j]) / (REF['p95'][j] - REF['p5'][j]) * (hi - lo)
    P[:, 0] = resc(0, 12, 57); P[:, 1] = resc(1, 0, 35); P[:, 2] = resc(3, 5, 63)
    for f, (m, p, sl) in enumerate([(5, 6, .52), (7, 8, .75), (10, 11, .52), (14, 15, .80)]):
        o = 3 + 4 * f; P[:, o] = K[:, m]; P[:, o + 1] = K[:, p]; P[:, o + 2] = sl * K[:, p]
    a23, a34, a45 = [K[:, j] - REF['med'][j] for j in (4, 9, 13)]
    P[:, 6] = -a23; P[:, 10] = 0; P[:, 14] = a34; P[:, 18] = a34 + a45
    for j, (lo, hi) in enumerate(LIM): P[:, j] = np.clip(P[:, j], lo, hi)
    return P

def flexion(P):   # client/simcap/single.mjs fingerFlexion
    return np.stack([(P[..., 0] - 12) / 45] + [((P[..., 3 + 4 * f] - 4) / 66 + (P[..., 4 + 4 * f] - 5) / 76) / 2 for f in range(4)], -1)

def ease(u): u = np.clip(u, 0, 1); return u ** 3 * (10 - 15 * u + 6 * u * u)

def motion_stats(F, src=None, hz=HZ):
    """F [S,T,5] flexion at 25 Hz. Speeds; neighbour events like the probe's (an adjacent finger changes ≥ 0.4 within 0.9 s)
    and what the other finger does over the following 2 s; adjacent-finger velocity correlation."""
    out = {}
    V = np.diff(F, axis=1) * hz
    out['speedAbs'] = {n: [round(float(np.percentile(np.abs(V[..., i]), q)), 3) for q in (50, 90, 99)] for i, n in enumerate(['thumb', 'index', 'middle', 'ring', 'little'])}
    out['movingShare'] = {n: round(float((np.abs(V[..., i]) > .25).mean()), 3) for i, n in enumerate(['thumb', 'index', 'middle', 'ring', 'little'])}
    out['adjacentVelocityCorr'] = {f'{a}-{b}': round(float(np.corrcoef(V[..., a].ravel(), V[..., b].ravel())[0, 1]), 3) for a, b in ((1, 2), (2, 3), (3, 4))}
    W, L = int(.9 * hz), int(2 * hz); ev = []; nev = 0
    for s in range(F.shape[0]):
        for nb in range(1, 5):
            k, last = 0, -10 ** 9
            while k < F.shape[1] - W - L:
                if src is not None and (src[s, k:k + W + L, 2] == 0).any(): k += 1; continue   # no events across a blend
                d = F[s, k + W, nb] - F[s, k, nb]
                if abs(d) >= .4 and k - last > L:
                    nev += 1   # (2026-12-18: events counted once each; index and little have one neighbour, so pairs/2 undercounted)
                    for tg in (nb - 1, nb + 1):
                        if 1 <= tg <= 4:
                            tr = F[s, k:k + W + L, tg] - F[s, k, tg]
                            ev.append([nb, tg, abs(d), float(np.abs(tr).max()), float(abs(tr[-1]))])
                    last = k; k += W
                else: k += 1
    ev = np.array(ev) if ev else np.zeros((0, 5))
    hrs = F.shape[0] * F.shape[1] / hz / 3600
    if len(ev):
        travel = ev[:, 3]
        out['neighbourEvents'] = dict(perHour=round(nev / hrs, 1), events=nev, pairs=len(ev),
            otherFingerTravel=dict(p25=round(float(np.percentile(travel, 25)), 3), median=round(float(np.median(travel)), 3), p75=round(float(np.percentile(travel, 75)), 3)),
            share=dict(heldUnder02=round(float((travel < .02).mean()), 3), heldUnder05=round(float((travel < .05).mean()), 3),
                       small08to20=round(float(((travel >= .08) & (travel <= .2)).mean()), 3), over20=round(float((travel > .2).mean()), 3),
                       over40=round(float((travel > .4).mean()), 3)))
    return out

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    m = sio.loadmat(SRC, squeeze_me=True, struct_as_record=False)['EMG_KIN_v4']
    rec = {}
    for x in m:
        K = np.atleast_2d(np.asarray(x.Kinematic_data, np.float64))
        if K.shape[1] != 18 or not np.isfinite(K).all(): continue
        rec.setdefault((int(x.Subject), int(x.ADL)), []).append((int(x.Phase), K))
    # SIMCAP_KM_REF_SUBJECTS=1-14 (2026-12-18): fit the mapping's percentiles and medians on those subjects only
    # (default: the whole database, as every study before 18 December did)
    rs = os.environ.get('SIMCAP_KM_REF_SUBJECTS'); lo, hi = map(int, rs.split('-')) if rs else (0, 10 ** 9)
    allK = np.concatenate([K for (sj, _), v in rec.items() if lo <= sj <= hi for _, K in v])
    REF.update(p5=np.percentile(allK, 5, 0), p95=np.percentile(allK, 95, 0), med=np.median(allK, 0))
    if os.environ.get('SIMCAP_KM_ADLS'):
        keep = {int(a) for a in os.environ['SIMCAP_KM_ADLS'].split(',')}; rec = {k: v for k, v in rec.items() if k[1] in keep}
    subjects = sorted({s for s, _ in rec}); seqs, srcs, sess = [], [], []
    for subj in subjects:
        parts, tags = [], []
        for adl in sorted(a for s, a in rec if s == subj):
            for ph, K in sorted(rec[(subj, adl)], key=lambda t: t[0]):
                n = len(K) // 4 * 4
                if n < 4: continue
                P = to_pose(K[:n]).reshape(-1, 4, 19).mean(1)
                if parts:   # 1 s blend from the previous part's end to this part's start (none between phases of one recording)
                    if tags[-1][-1][1] != adl:
                        a, b = parts[-1][-1], P[0]; u = ease(np.arange(1, HZ + 1) / (HZ + 1))[:, None]
                        parts.append(a + (b - a) * u); tags.append([(subj, adl, 0)] * HZ)
                parts.append(P); tags.append([(subj, adl, ph)] * len(P))
        A = np.concatenate(parts); G = np.array(sum(tags, []), np.int16)
        for i in range(len(A) // T):
            seqs.append(A[i * T:(i + 1) * T]); srcs.append(G[i * T:(i + 1) * T])
            sess.append(dict(subject=subj, activities=sorted({int(v) for v in G[i * T:(i + 1) * T, 1]})))
    Pz = np.stack(seqs).astype('<f4'); Sz = np.stack(srcs).astype('<i2')
    Pz.tofile(f'{OUT}/kinmus.poses.f32'); Sz.tofile(f'{OUT}/kinmus.src.i16')
    json.dump(dict(source='KIN-MUS UJI (EMG_KIN_v4)', hz=HZ, seconds=SEC, sessions=sess), open(f'{OUT}/kinmus.json', 'w'))
    st = motion_stats(flexion(Pz), Sz)
    held = np.array([s['subject'] > 16 for s in sess]); st['unseenSubjects17to22'] = motion_stats(flexion(Pz[held]), Sz[held]); st['unseenSessions'] = int(held.sum())
    st['hours'] = round(Pz.shape[0] * SEC / 3600, 2); st['sessions'] = int(Pz.shape[0]); st['subjects'] = len(subjects)
    st['flexionRange'] = {n: [round(float(np.percentile(flexion(Pz)[..., i], q)), 3) for q in (5, 50, 95)] for i, n in enumerate(['thumb', 'index', 'middle', 'ring', 'little'])}
    json.dump(st, open(f'{OUT}/kinmus-stats.json', 'w'), indent=1)
    print(json.dumps(st))
