"""Movements as a person makes them (29 December 2026; question 2 of the training plan). Rules and a page of dials, drawn from a seed; no recording is stored or trained on.

  lifelike(n, T, g, dials=None)   n movements of T readings at 25 Hz: joint degrees [n,T,19], beginning, like simcap_live.movements, with a second of open hand
  DIALS                           what every session draws from: one number, or a range (low, high). simcap-likeness.py sets them

The hand as a whole goes from pose to pose around this session's own resting hand; the larger the move, the longer it takes. The fingers follow as a chain, index - middle - ring - little: each keeps
near its neighbour, closes a little more or less than it, and now and then goes its own way. How a bend is shared between knuckle and middle joint is mostly common to all four. The thumb partly follows.
Every size is in bend (0 straight, 1 curled), every time in seconds.
"""
import torch
import simcap_live as L

DIALS = dict(
    home=(.25, .75), reach=(.15, .4), back=.3,                        # the resting hand; how far poses lie from it; how often the next pose is home again
    pace=(.25, .8), stretch=.5, vary=.35,                             # seconds a move of .3 takes; how much longer larger ones take (0 not at all, 1 in proportion); how uneven that is
    stay=(.2, .7), long=(.6, 3.), short=.1,                           # how often a pose is held; for how long; the pause otherwise
    step0=(.08, .06, .07), lag=.08, gain=.15,                         # neighbours' own offset (index, ring, little); index straighter by; how unevenly fingers close
    step=(.08, .05, .05), own=(.08, .04, .05), alone=.06,             # neighbours part as the hand moves; in their own time; how often a finger really goes alone
    share0=.08, tilt=-.07, share=.12, shareown=.05, sharebend=.1,     # knuckle less middle joint, half of it: a person's own; on average; as the hand moves; each finger's own; the more bent
    thumb0=.12, tie=(0., .5), thumb=.15, thumbown=.12, laid=.1,       # the thumb's own resting place; how far it follows; as the hand moves; in its own time; how often it is laid across the fingers
    wander=.012)                                                      # a held hand is never quite still

def glide(v, d, h, T, g):
    """[n,c,T] from pose to pose v [n,c,K+1]: least-jerk moves lasting d, pauses h [n,c,K], begun at a random moment"""
    n, c, K = d.shape; start = (d + h).cumsum(-1) - d - h; start = start - start[..., 3:4] * torch.rand(n, c, 1, generator=g); t = (torch.arange(T) / L.HZ).expand(n, c, T).contiguous(); k = (torch.searchsorted(start.contiguous(), t, right=True) - 1).clamp(0, K - 1)
    q = lambda x: x.gather(-1, k); a, b = q(v[..., :-1]), q(v[..., 1:]); return a + (b - a) * L.ease(((t - q(start)) / q(d)).clamp(0, 1))

def lifelike(n, T, g=None, dials=None):
    D = {**DIALS, **(dials or {})}; r = lambda *s: torch.rand(*s, generator=g); z = lambda *s: torch.randn(*s, generator=g); K = max(60, int(T / L.HZ * 2.5)); on = lambda *s, p: (r(*s) < p).float()
    def one(k, *s):
        a = D[k]; return torch.full(s, float(a)) if not isinstance(a, (tuple, list)) else a[0] + (a[1] - a[0]) * r(*s)
    home, reach, stay, tie = (one(k, n, 1, 1) for k in ('home', 'reach', 'stay', 'tie')); pace = D['pace'][0] * (D['pace'][1] / D['pace'][0]) ** r(n, 1, 1); long = D['long'][0] * (D['long'][1] / D['long'][0]) ** r(n, 1, 1)
    lasts = lambda size: (pace * (size / .3).clamp(min=.1) ** D['stretch'] * (D['vary'] * z(*size.shape)).exp()).clamp(.12, 4); rests = lambda c: torch.where(r(n, c, K) < stay, long * (.7 * z(n, c, K)).exp(), D['short'] * 2 * r(n, c, K))
    # the hand as a whole, and everything that moves on its clock: one glide of 1 + 3 + 4 + 1 + 1 channels
    w = home + torch.where(r(n, 1, K + 1) < D['back'], .04 * z(n, 1, K + 1), reach * z(n, 1, K + 1)); w = w.clamp(-.12, 1.15); d, h = lasts((w[..., 1:] - w[..., :-1]).abs()), rests(1)
    col = lambda k: torch.tensor(D[k])[None, :, None]; same = torch.cat([w, col('step') * z(n, 3, K + 1), D['share'] * z(n, 1, K + 1), D['shareown'] * z(n, 4, K + 1), D['thumb'] * z(n, 1, K + 1)], 1); s = glide(same, d.expand(-1, 10, -1), h.expand(-1, 10, -1), T, g)
    # what moves in its own time: each step of the chain, each finger's sharing, the thumb; and now and then a finger alone
    away = on(n, 3, K + 1, p=D['alone']) * (.35 + .5 * r(n, 3, K + 1)) * (2 * on(n, 3, K + 1, p=.5) - 1); o = torch.cat([col('own') * z(n, 3, K + 1) + away, D['shareown'] * z(n, 4, K + 1), D['thumbown'] * z(n, 4, K + 1)], 1); u = glide(o, lasts((o[..., 1:] - o[..., :-1]).abs() + .1), rests(11), T, g)
    slow = torch.nn.functional.avg_pool1d(z(n, 5, T + 24), 25, 1) * 5 * D['wander']; bent = s[:, :1] - home
    step = col('step0') * z(n, 3, 1) + D['gain'] * z(n, 3, 1) * bent + s[:, 1:4] + u[:, :3]; middle = s[:, 0]; ring = middle + step[:, 1]; f = torch.stack([middle + step[:, 0] - D['lag'], middle, ring, ring + step[:, 2]], 1) + slow[:, :4]
    share = D['share0'] * (z(n, 1, 1) + .5 * z(n, 4, 1)) + D['tilt'] + s[:, 4:5] + s[:, 5:9] + u[:, 3:7] + D['sharebend'] * bent
    mcp, pip = (4 + 66 * (f + share)).clamp(-10, 90), (5 + 76 * (f - share)).clamp(0, 110); like = torch.zeros(()); quick = pace[:, 0, 0] * 1.5; tip = L.track(n, 4, T, g, quick, lambda k: 4 * z(n, 4, k), like); dip = (.64 * pip + tip).clamp(0, 80)
    side = L.track(n, 5, T, g, quick, lambda k: torch.cat([2 * r(n, 1, k) - 1, 3 * z(n, 4, k)], 1), like); fan = torch.tensor([-9., -3, 5, 12])[None, :, None]; abd = (side[:, :1] * fan * (1 - .8 * f.clamp(0, 1)) + side[:, 1:]).clamp(-15, 15)
    t = .5 + D['thumb0'] * z(n, 1, 1) + tie * bent + s[:, 9:10] + u[:, 7:8] + slow[:, 4:]; own = D['thumb0'] * z(n, 2, 1) + 1.2 * u[:, 8:10]; laid = L.track(n, 1, T, g, 2 + 0 * pace[:, 0, 0], lambda k: on(n, 1, k, p=D['laid']) * (.4 + .6 * r(n, 1, k)), like)
    th = torch.cat([(12 + 45 * t).clamp(0, 57), (17 + 35 * (.5 * (t - .5) + own[:, :1]) + 50 * laid * t.clamp(0, 1)).clamp(0, 90), (34 + 58 * (.5 * (t - .5) + own[:, 1:])).clamp(0, 80)], 1)
    P = torch.cat([th, torch.stack([mcp, pip, dip, abd], 2).flatten(1, 2)], 1).transpose(1, 2); e = L.ease(((torch.arange(T) / L.HZ - 1) / .8).clamp(0, 1))[None, :, None]; q = torch.tensor(L.OPEN, dtype=torch.float32); return q + (P - q) * e
