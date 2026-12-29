"""What the palm sensor reads from the magnets alone: simcap_live.py's render without noise, rounding, Earth or stalls, so that slopes can be taken from it (29 December 2026).

  signal(P, w, creep=None)   [B,T,3] uT along the sensor's own axes, through the puck's steel cell; and turn [B,T,3,3], which takes any field in the hand's frame there. The sensor stops
                             at RAIL on each axis. creep [B,T]: minutes since the rings were put on
  quiet(w)                   the same wearings with nothing but the magnets, to compare with render
P [B,T,19] joint degrees, already stopped at the puck (simcap_live.reach); w: simcap_live.wearings.
"""
import torch
import simcap_live as L
RAIL = 32767 * L.COUNT                                         # uT: beyond it an axis says only 'more than this'

def magnets(text):
    """five strengths, thumb to little finger, in today's discs (1,.33,.33,1,1), or fifteen numbers: each magnet across, along and out of its finger"""
    v = torch.tensor([float(x) for x in text.split(',')]); return v.view(5, 3) if len(v) == 15 else torch.stack([0 * v, 0 * v, v], 1)

def nudged(P, w):
    """how the fingers have pushed the puck: its turn [B,T,3,3] and shift [B,T,3] (render's lines)"""
    joints, open_, per = L.seat_map(); q = P.clone(); q[..., 1] = q[..., 1].clamp(max=50); k = lambda v: torch.tensor(v, device=P.device, dtype=P.dtype); v = (q[..., joints] - k(open_)) @ k(per).T * w['nudge'][:, None, None]
    a, b, c = (v[..., 3:] * L.RAD).unbind(-1); o, i = torch.zeros_like(a), torch.ones_like(a); m = lambda *r: torch.stack([L.vec(*x) for x in r], -2)
    return m((c.cos(), -c.sin(), o), (c.sin(), c.cos(), o), (o, o, i)) @ m((b.cos(), o, b.sin()), (o, i, o), (-b.sin(), o, b.cos())) @ m((i, o, o), (o, a.cos(), -a.sin()), (o, a.sin(), a.cos())), v[..., :3] / 1000

def signal(P, w, creep=None):
    B, T, _ = P.shape; S, shift = nudged(P, w); site = L.mv(S, (w['site'] - w['centre'])[:, None].expand(B, T, 3)) + w['centre'][:, None] + shift
    slide = w['slide'][:, None] + (0 if creep is None else w['creep'][:, None] * creep[..., None]); F = L.field(L.rings(P, w, slide.expand(B, T, 5))[2], site)
    turn = w['gain'][:, None, :, None] * (torch.tensor(L.STEEL, device=P.device, dtype=P.dtype) @ (w['D'][:, None] @ S.transpose(-1, -2))); return L.mv(turn, F), turn

def quiet(w):
    z = {k: (v.clone() if torch.is_tensor(v) else v) for k, v in w.items()}
    for k in ('earth', 'metal', 'wander', 'offset', 'noise', 'stalls', 'creep', 'wrist_amp', 'wrist_bias', 'gait_amp', 'turn_amp'): z[k] = z[k] * 0
    return z

def pick(w, i):
    """wearings i"""
    return {k: (v if k == 'imu' else v[i]) for k, v in w.items()}
