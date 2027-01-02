// The hands that could have given one reading, each as often as it should be (simcap-puck-four.py). Many hands are drawn from what is plausible; the reading is let in little by little;
// at each step hands that fit worse give way to copies of those that fit better, and every hand then moves about among those that fit as well, by steps shaped to what the sensors cannot see.
// Where the reading is so exact that only tiny steps are left, that stops: by then the hands are spread as they should be, close to those that fit, and each goes the last short way to its own slightly wrong version of the reading.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>
using namespace std;
typedef double D;
struct Dice { uint64_t s; D spare = 0; bool has = false; explicit Dice(uint64_t v) : s(v * 0x9E3779B97F4A7C15ull + 1) {} uint64_t next() { s += 0x9E3779B97F4A7C15ull; uint64_t z = s; z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull; z = (z ^ (z >> 27)) * 0x94D049BB133111EBull; return z ^ (z >> 31); }
  D flat() { return (next() >> 11) * 0x1.0p-53; } D bell() { if (has) { has = false; return spare; } D a, b, r; do { a = 2 * flat() - 1; b = 2 * flat() - 1; r = a * a + b * b; } while (r >= 1 || r == 0); r = sqrt(-2 * log(r) / r); spare = b * r; has = true; return a * r; } };
const int Q = 15, M = 12;
struct World {
  const float *tab; const int *size; const D *lo, *step; int m;          // what each digit's magnet adds, over its three joints: [5][size0*size1*size2][m], and where each joint's places are [5][3]
  const D *places; const int *from; int knots; const D *L; int q;        // a joint [15] at each of `knots` places along the bell-curve number it follows, which one that is, and how those hang together [q,q]
  const D *z, *sure; int stride; const float *thumb; const int *at; const D *body;   // and for a thumb the fingers stop: what its magnet adds over its joints and how far it is pushed [at0*at1*at2*at3][stride], and the hand's sizes
                                          // the reading [m] and how sure each number is [m,m]
};
// The thumb is moved along its contact path until it clears the fingers and the palm, as in simcap_live.py (thumb_at), but all the way: there it stops within .2 mm
struct Body { D fan, l[3], cmc[3], size, wide, finger, palm, yaw[4], len[4][3], root[4][3]; };
const D RAD = M_PI / 180;
static void fingers(const Body &b, const D *x, int f, D p[4][3]) { D yaw = (b.yaw[f] + x[3 * f + 5]) * RAD, s = sin(yaw), c = cos(yaw), a = 0; const D bend[3] = {x[3 * f + 3], x[3 * f + 4], .64 * x[3 * f + 4]}; for (int i = 0; i < 3; i++) p[0][i] = b.root[f][i];
  for (int j = 0; j < 3; j++) { a += bend[j] * RAD; D ca = cos(a) * b.len[f][j]; p[j + 1][0] = p[j][0] + s * ca; p[j + 1][1] = p[j][1] + c * ca; p[j + 1][2] = p[j][2] + sin(a) * b.len[f][j]; } }
static void thumb(const Body &b, const D *x, D k, D p[3][3]) {
  D n = x[0], ip = x[2], over = max(x[1] - 50, 0.), opp = x[1] - over, pron = (42 + .6 * opp + .5 * n) * RAD, mcp = .8 * n + 1.5 * over, sw = (40 - b.fan - .55 * n + 30 * k) * RAD, ab = (8 + .6 * opp + over + 20 * k) * RAD, r = (1 - .5 * k) * RAD, ca = cos(ab), m[3] = {-sin(sw) * ca, cos(sw) * ca, sin(ab)}, hn = hypot(m[0], m[1]), cp = cos(pron), sp = sin(pron), flip = m[1] > 0 ? -1 : 1, to[3] = {-m[1] / hn * flip, m[0] / hn * flip, 0}, n0[3] = {-m[0] * m[2] / hn, -m[1] * m[2] / hn, hn}, f1 = mcp * r, f2 = (mcp + ip) * r, c1 = cos(f1), s1 = sin(f1), c2 = cos(f2), s2 = sin(f2);
  for (int i = 0; i < 3; i++) { D nn = n0[i] * cp + to[i] * sp; p[0][i] = b.cmc[i] + m[i] * b.l[0]; p[1][i] = p[0][i] + (m[i] * c1 + nn * s1) * b.l[1]; p[2][i] = p[1][i] + (m[i] * c2 + nn * s2) * b.l[2]; } }
template <class T> static inline T gap2(const T *a, const T *b, T c0, T c1, T c2, T d0, T d1, T d2) {       // the squared distance between two bones
  T u0 = b[0] - a[0], u1 = b[1] - a[1], u2 = b[2] - a[2], v0 = d0 - c0, v1 = d1 - c1, v2 = d2 - c2, w0 = a[0] - c0, w1 = a[1] - c1, w2 = a[2] - c2, A = u0 * u0 + u1 * u1 + u2 * u2, B = u0 * v0 + u1 * v1 + u2 * v2, C = v0 * v0 + v1 * v1 + v2 * v2, d = u0 * w0 + u1 * w1 + u2 * w2, E = v0 * w0 + v1 * w1 + v2 * w2, den = A * C - B * B;
  T s = den > T(1e-14) ? min(max((B * E - C * d) / max(den, T(1e-14)), T(0)), T(1)) : T(0), t = (B * s + E) / C, lo = min(max(-d / A, T(0)), T(1)), hi = min(max((B - d) / A, T(0)), T(1)); s = t < 0 ? lo : t > 1 ? hi : s; t = min(max(t, T(0)), T(1));
  T x = w0 + u0 * s - v0 * t, y = w1 + u1 * s - v1 * t, z = w2 + u2 * s - v2 * t; return x * x + y * y + z * z; }
static D ease(D v, D a, D b) { D t = min(max((v - a) / (b - a), 0.), 1.); return t * t * (3 - 2 * t); }
static D over_palm(const Body &b, const D p[3][3], int i) { D q[3]; for (int a = 0; a < 3; a++) q[a] = i < 3 ? p[i][a] : (p[i - 3][a] + p[i - 2][a]) / 2; D x = q[0] / (b.size * b.wide), y = q[1] / b.size; return q[2] - b.palm * ease(x, -.040, -.032) * (1 - ease(x, .034, .042)) * ease(y, -.008, 0) * (1 - ease(y, .062, .070)); }
struct Bones { float a[3][12], b[3][12]; };
static D clear(const Body &b, const D p[3][3], const Bones &o, int &what) {    // how far the thumb is clear (below 0: inside), and what of: bone of the thumb * 12 + bone of a finger, or 24 + a place over the palm
  float near[24], q[3][3]; for (int i = 0; i < 3; i++) for (int a = 0; a < 3; a++) q[i][a] = float(p[i][a]); for (int s = 0; s < 2; s++) { float *to = near + 12 * s; const float *u = q[s], *v = q[s + 1]; for (int j = 0; j < 12; j++) to[j] = gap2<float>(u, v, o.a[0][j], o.a[1][j], o.a[2][j], o.b[0][j], o.b[1][j], o.b[2][j]); }
  int i = int(min_element(near, near + 24) - near); D worst = sqrt(D(near[i])) - b.finger; what = i; for (int j = 0; j < 5; j++) { D v = over_palm(b, p, j); if (v < worst) { worst = v; what = 24 + j; } } return worst; }
static D pushed(const Body &b, const D *x, D *by) {                              // how far along its path the thumb ends up, and how that changes with each joint
  D f[4][4][3], p[3][3], k = 0; Bones o; for (int i = 0; i < 4; i++) { fingers(b, x, i, f[i]); for (int j = 0; j < 3; j++) for (int a = 0; a < 3; a++) { o.a[a][3 * i + j] = float(f[i][j][a]); o.b[a][3 * i + j] = float(f[i][j + 1][a]); } }
  for (int j = 0; j < 15; j++) by[j] = 0; int what; thumb(b, x, 0, p); D worst = clear(b, p, o, what); if (worst > -1e-6) return 0;
  auto just = [&](const D q[3][3], const D g[4][3]) { if (what >= 24) return over_palm(b, q, what - 24); int s = what / 12, j = what % 12 % 3; return sqrt(gap2<D>(q[s], q[s + 1], g[j][0], g[j][1], g[j][2], g[j + 1][0], g[j + 1][1], g[j + 1][2])) - b.finger; };
  const int none = 0; auto mine = [&]() { return what >= 24 ? none : what % 12 / 3; }; D rate = 0, here = 0; const D h = 1e-5;
  for (int t = 0; t < 60; t++) { const D slow = -worst / (.06 * b.size); D go = slow; if (worst > -.001) { D q[3][3]; here = just(p, f[mine()]); thumb(b, x, k + h, q); rate = (just(q, f[mine()]) - here) / h; if (rate > .01 * b.size) go = min(6 * slow, -here / rate + 1e-7); }
    k += max(go, 1e-7); if (k >= 1) return 1; thumb(b, x, k, p); worst = clear(b, p, o, what); if (worst > -1e-6) break; }
  D q[3][3]; here = just(p, f[mine()]); thumb(b, x, k + h, q); rate = (just(q, f[mine()]) - here) / h; if (!(rate > .002 * b.size)) return k; D y[Q]; for (int j = 0; j < 15; j++) y[j] = x[j]; const D e = 1e-3;
  for (int j = 0; j < 3; j++) { y[j] += e; thumb(b, y, k, q); by[j] = -(just(q, f[mine()]) - here) / e / rate; y[j] = x[j]; }
  if (what < 24) { int i = mine(); D g[4][3]; for (int j = 3 + 3 * i; j < 6 + 3 * i; j++) { y[j] += e; fingers(b, y, i, g); by[j] = -(just(p, g) - here) / e / rate; y[j] = x[j]; } }
  return k; }
struct Hand { D u[Q], x[Q], miss, H[Q * Q], g[Q]; };                     // H and g: what the reading alone says about the bell-curve numbers, and which way it pulls
static D felt(const World &w, const D *x, float *r, float d[15][M]) {             // what hand x adds to r, and what each joint changes; gives how far the thumb was pushed
  const int m = w.m; for (int f = w.body ? 1 : 0; f < 5; f++) { const int *n = w.size; int i[3]; float t[3]; bool in[3]; for (int a = 0; a < 3; a++) { D v = (x[3 * f + a] - w.lo[3 * f + a]) / w.step[3 * f + a]; in[a] = v > 0 && v < n[a] - 1; v = min(max(v, 0.), n[a] - 1.000001); i[a] = int(v); t[a] = float(v - i[a]); }
    const float *p = w.tab + (size_t(f) * n[0] * n[1] * n[2] + (size_t(i[0]) * n[1] + i[1]) * n[2] + i[2]) * w.stride; const size_t A = size_t(n[1]) * n[2] * w.stride, B = size_t(n[2]) * w.stride, C = w.stride; const float a = t[0], b = t[1], c = t[2]; float *d0 = d[3 * f], *d1 = d[3 * f + 1], *d2 = d[3 * f + 2];
    for (int k = 0; k < m; k++) { float v00 = p[k] + c * (p[C + k] - p[k]), v01 = p[B + k] + c * (p[B + C + k] - p[B + k]), v10 = p[A + k] + c * (p[A + C + k] - p[A + k]), v11 = p[A + B + k] + c * (p[A + B + C + k] - p[A + B + k]), v0 = v00 + b * (v01 - v00), v1 = v10 + b * (v11 - v10);
      r[k] += v0 + a * (v1 - v0); d0[k] = v1 - v0; d1[k] = (1 - a) * (v01 - v00) + a * (v11 - v10); d2[k] = (1 - a) * ((1 - b) * (p[C + k] - p[k]) + b * (p[B + C + k] - p[B + k])) + a * ((1 - b) * (p[A + C + k] - p[A + k]) + b * (p[A + B + C + k] - p[A + B + k])); }
    for (int e = 0; e < 3; e++) { float by = in[e] ? float(1 / w.step[3 * f + e]) : 0.f; for (int k = 0; k < m; k++) d[3 * f + e][k] *= by; } }
  if (!w.body) return 0; D by[15]; const D k = pushed(*reinterpret_cast<const Body *>(w.body), x, by); const int *n = w.at; const D v[4] = {x[0], x[1], x[2], k}; size_t i[4]; float t[4], each[4], own[4][M] = {}; for (int a = 0; a < 4; a++) { const D lo = a < 3 ? w.lo[a] : 0, step = a < 3 ? w.step[a] * (w.size[a] - 1) / (n[a] - 1) : 1. / (n[3] - 1), s = (v[a] - lo) / step; each[a] = s > 0 && s < n[a] - 1 ? float(1 / step) : 0.f; if (a == 3) each[a] = float(1 / step); const D c = min(max(s, 0.), n[a] - 1.000001); i[a] = size_t(c); t[a] = float(c - i[a]); }
  for (int c = 0; c < 16; c++) { float one = 1, but[4] = {1, 1, 1, 1}; size_t at = 0; for (int a = 0; a < 4; a++) { const int up = c >> a & 1; const float s = up ? t[a] : 1 - t[a]; one *= s; for (int b = 0; b < 4; b++) but[b] *= a == b ? (up ? each[a] : -each[a]) : s; at = at * n[a] + i[a] + up; } const float *p = w.thumb + at * w.stride; for (int q = 0; q < m; q++) { r[q] += one * p[q]; for (int b = 0; b < 4; b++) own[b][q] += but[b] * p[q]; } }
  for (int j = 0; j < 15; j++) for (int q = 0; q < m; q++) d[j][q] = (j < 3 ? own[j][q] : d[j][q]) + float(by[j]) * own[3][q];
  return k;
}
static void look(const World &w, Hand &h, const D *z = nullptr) {
  const int m = w.m, q = w.q; if (!z) z = w.z; D s[Q], dx[Q]; for (int i = 0; i < q; i++) { s[i] = 0; for (int j = 0; j <= i; j++) s[i] += w.L[i * q + j] * h.u[j]; }
  for (int j = 0; j < 15; j++) { D v = (s[w.from[j]] + 4) * (w.knots - 1) / 8; int i = min(max(int(floor(v)), 0), w.knots - 2); D a = w.places[j * w.knots + i], b = w.places[j * w.knots + i + 1]; h.x[j] = a + (b - a) * (v - i); dx[j] = (b - a) * (w.knots - 1) / 8; }
  float r[M], d[15][M]; for (int a = 0; a < m; a++) r[a] = -z[a];
  felt(w, h.x, r, d); for (int j = 0; j < 15; j++) for (int a = 0; a < m; a++) d[j][a] *= float(dx[j]);
  D J[Q][M] = {}, S[Q][M], e[M]; for (int j = 0; j < 15; j++) { int i = w.from[j]; for (int l = 0; l <= i; l++) { D by = w.L[i * q + l]; if (by != 0) for (int k = 0; k < m; k++) J[l][k] += by * d[j][k]; } }
  h.miss = 0; for (int a = 0; a < m; a++) { e[a] = 0; for (int b = 0; b < m; b++) e[a] += w.sure[a * m + b] * r[b]; h.miss += e[a] * r[a]; }
  for (int i = 0; i < q; i++) { h.g[i] = 0; for (int a = 0; a < m; a++) { h.g[i] -= J[i][a] * e[a]; S[i][a] = 0; for (int b = 0; b < m; b++) S[i][a] += w.sure[a * m + b] * J[i][b]; } }
  for (int i = 0; i < q; i++) for (int j = 0; j <= i; j++) { D v = 0; for (int a = 0; a < m; a++) v += S[i][a] * J[j][a]; h.H[i * Q + j] = h.H[j * Q + i] = v; }
}
struct Step { D C[Q * Q], to[Q], half; };                                 // the root of H at this much of the reading, where its pull alone leads, and the log of the root's size
static void shape(const Hand &h, D part, int q, Step &s) {
  s.half = 0; for (int i = 0; i < q; i++) for (int j = 0; j <= i; j++) { D v = part * h.H[i * Q + j] + (i == j); for (int k = 0; k < j; k++) v -= s.C[i * Q + k] * s.C[j * Q + k]; if (i == j) { s.C[i * Q + i] = sqrt(max(v, 1e-12)); s.half += log(s.C[i * Q + i]); } else s.C[i * Q + j] = v / s.C[j * Q + j]; }
  for (int i = 0; i < q; i++) { D v = part * h.g[i] - h.u[i]; for (int k = 0; k < i; k++) v -= s.C[i * Q + k] * s.to[k]; s.to[i] = v / s.C[i * Q + i]; }
  for (int i = q; i--;) { D v = s.to[i]; for (int k = i + 1; k < q; k++) v -= s.C[k * Q + i] * s.to[k]; s.to[i] = v / s.C[i * Q + i]; }
}
static D reach(const Hand &a, const Step &s, const Hand &b, D e, int q) {  // log chance of a step of size e from a landing on b
  D d[Q], t = 0; for (int i = 0; i < q; i++) d[i] = b.u[i] - a.u[i] - e * e / 2 * s.to[i]; for (int i = 0; i < q; i++) { D v = 0; for (int k = i; k < q; k++) v += s.C[k * Q + i] * d[k]; t += v * v; } return s.half - t / (2 * e * e);
}
extern "C" int narrowed(const float *tab, int stride, const int *size, const D *lo, const D *step, int m, const D *places, const int *from, int knots, const D *L, int q, const D *z, const D *sure, const float *thumb, const int *at, const D *body, int n, int moves, D least, const D *root, uint64_t seed, int show, D *out, D *took) {
  World w{tab, size, lo, step, m, places, from, knots, L, q, z, sure, stride, thumb, at, body}; Dice dice(seed); vector<Hand> h(n), was(n); vector<D> weight(n); for (auto &v : h) { for (int i = 0; i < q; i++) v.u[i] = dice.bell(); look(w, v); }
  D part = 0, e = 1; int levels = 0; took[0] = took[1] = 0;
  while (part < 1 && levels < 400 && e >= least) {
    D best = 1e300; for (auto &v : h) best = min(best, v.miss);
    auto left = [&](D more) { D a = 0, b = 0; for (auto &v : h) { D x = exp(-more / 2 * (v.miss - best)); a += x; b += x * x; } return a * a / b / n; };
    D most = 1 - part; if (left(most) < .5) { D a = 0, b = most; for (int i = 0; i < 60; i++) { D c = a > 0 ? sqrt(a * b) : b / 1024; if (left(c) < .5) b = c; else a = c; } most = a; }
    if (!(most > 0)) return -1; part = part + most > 1 - 1e-12 ? 1 : part + most; D all = 0; for (int i = 0; i < n; i++) all += weight[i] = exp(-most / 2 * (h[i].miss - best));
    swap(h, was); D at = dice.flat() / n, sum = 0; for (int i = 0, j = -1; i < n; i++, at += 1. / n) { while (sum < at && j < n - 1) sum += weight[++j] / all; h[i] = was[max(j, 0)]; }
    int yes = 0, tried = 0; for (int t = 0; t < moves * (part == 1 ? 3 : 1); t++) { int now = 0;
      for (auto &v : h) { Step a, b; shape(v, part, q, a); D by = e * exp(log(6.) * (dice.flat() - .7)), y[Q]; Hand to; for (int i = 0; i < q; i++) y[i] = dice.bell(); for (int i = q; i--;) { for (int k = i + 1; k < q; k++) y[i] -= a.C[k * Q + i] * y[k]; y[i] /= a.C[i * Q + i]; }
        for (int i = 0; i < q; i++) to.u[i] = v.u[i] + by * by / 2 * a.to[i] + by * y[i]; look(w, to); shape(to, part, q, b); D c = -part / 2 * (to.miss - v.miss); for (int i = 0; i < q; i++) c -= (to.u[i] * to.u[i] - v.u[i] * v.u[i]) / 2; c += reach(to, b, v, by, q) - reach(v, a, to, by, q); if (log(dice.flat()) < c) { v = to; now++; } }
      yes += now; tried += n; D share = D(now) / n; e = min(1.4, max(.005, e * exp(1.2 * (share - .45)))); }
    took[0] = D(yes) / tried; took[1] = e; levels++;
  }
  took[2] = part;
  for (int i = 0; i < show && part < 1; i++) { Hand &v = h[size_t(i) * n / show]; const Hand was = v; const D rest = 1 - part; D d[M], A[Q * Q]; for (int a = 0; a < m; a++) d[a] = z[a]; for (int b = 0; b < m; b++) { D x = dice.bell() / sqrt(rest); for (int a = 0; a < m; a++) d[a] += root[a * m + b] * x; }
    for (int i = 0; i < q * Q; i++) A[i] = 0; for (int i = 0; i < q; i++) for (int j = 0; j < q; j++) A[i * Q + j] = (i == j) + part * was.H[i * Q + j];          // how firmly each hand stays where it is, by what has been let in so far
    auto price = [&](const Hand &x) { D c = rest * x.miss; for (int i = 0; i < q; i++) for (int j = 0; j < q; j++) c += (x.u[i] - was.u[i]) * A[i * Q + j] * (x.u[j] - was.u[j]); return c; };
    look(w, v, d); D cost = price(v), damp = 1e-6; for (int t = 0; t < 25; t++) { Hand s = v; Step go; s.miss = 0; for (int i = 0; i < q; i++) { D g = rest * v.g[i]; for (int j = 0; j < q; j++) { g -= A[i * Q + j] * (v.u[j] - was.u[j]); s.H[i * Q + j] = A[i * Q + j] + rest * v.H[i * Q + j] - (i == j); } s.H[i * Q + i] += damp * (s.H[i * Q + i] + 1); s.g[i] = g; s.u[i] = 0; } shape(s, 1, q, go);
      Hand to; for (int i = 0; i < q; i++) to.u[i] = v.u[i] + go.to[i]; look(w, to, d); D c = price(to); if (c < cost) { const bool enough = cost - c < 1e-3; v = to; cost = c; damp = max(damp / 10, 1e-9); if (enough) break; } else { damp = max(damp, 1e-6) * 10; if (damp > 1e6) break; } }
    look(w, v); }
  for (int i = 0; i < show; i++) { const Hand &v = h[size_t(i) * n / show]; for (int j = 0; j < 15; j++) out[i * 16 + j] = v.x[j]; out[i * 16 + 15] = v.miss; } return levels;
}
extern "C" void feels(const float *tab, int stride, const int *size, const D *lo, const D *step, int m, const float *thumb, const int *at, const D *body, const D *x, int n, D *out, D *slopes) {        // what hands x [n,15] read [n,m+1], the last how far the thumb was pushed; slopes [n,15,m]
  World w{}; w.tab = tab; w.stride = stride; w.size = size; w.lo = lo; w.step = step; w.m = m; w.thumb = thumb; w.at = at; w.body = body; for (int i = 0; i < n; i++) { float r[M] = {}, d[15][M]; out[i * (m + 1) + m] = felt(w, x + i * 15, r, d); for (int a = 0; a < m; a++) { out[i * (m + 1) + a] = r[a]; for (int j = 0; j < 15; j++) slopes[(i * 15 + j) * m + a] = d[j][a]; } }
}
