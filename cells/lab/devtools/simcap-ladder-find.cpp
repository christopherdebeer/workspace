// Following many possible hands that each find the set-up too: the fast part of simcap-ladder-find.py, which explains it, builds it and tests it. Double precision throughout.
// g++ -O3 -march=native -ffast-math -shared -fPIC
#include <algorithm>
#include <cmath>
#include <cstring>
#include <random>
#include <vector>
using std::vector;
constexpr int K = 18, P = 50, MV = 20, S = MV + P, KN = 41;   // numbers of the set-up that one ring's reading depends on; all of them; four for each finger's movement; both; knots of a bend
constexpr double RAD = M_PI / 180, R3 = 1.7320508075688772;

// a number and how it changes with K others
struct Dual { double v; double d[K]; Dual() {} Dual(double x) : v(x) { std::memset(d, 0, sizeof d); } };
#define EACH for (int i = 0; i < K; i++)
static inline Dual operator+(const Dual &a, const Dual &b) { Dual r; r.v = a.v + b.v; EACH r.d[i] = a.d[i] + b.d[i]; return r; }
static inline Dual operator-(const Dual &a, const Dual &b) { Dual r; r.v = a.v - b.v; EACH r.d[i] = a.d[i] - b.d[i]; return r; }
static inline Dual operator*(const Dual &a, const Dual &b) { Dual r; r.v = a.v * b.v; EACH r.d[i] = a.d[i] * b.v + a.v * b.d[i]; return r; }
static inline Dual operator*(const Dual &a, double b) { Dual r; r.v = a.v * b; EACH r.d[i] = a.d[i] * b; return r; }
static inline Dual operator*(double b, const Dual &a) { return a * b; }
static inline Dual operator+(const Dual &a, double b) { Dual r = a; r.v += b; return r; }
static inline Dual operator+(double b, const Dual &a) { return a + b; }
static inline Dual operator-(const Dual &a, double b) { return a + -b; }
static inline Dual chain(const Dual &a, double f, double g) { Dual r; r.v = f; EACH r.d[i] = g * a.d[i]; return r; }
static inline Dual sin(const Dual &a) { return chain(a, std::sin(a.v), std::cos(a.v)); }
static inline Dual cos(const Dual &a) { return chain(a, std::cos(a.v), -std::sin(a.v)); }
static inline Dual inv(const Dual &a) { return chain(a, 1 / a.v, -1 / (a.v * a.v)); }
static inline Dual sqrt(const Dual &a) { double r = std::sqrt(a.v); return chain(a, r, .5 / r); }
static inline double inv(double a) { return 1 / a; }
template <class T> struct V3 { T x, y, z; };
template <class T, class U> static inline auto operator*(const V3<T> &a, const U &b) { return V3<decltype(a.x * b)>{a.x * b, a.y * b, a.z * b}; }
template <class T, class U> static inline auto operator+(const V3<T> &a, const V3<U> &b) { return V3<decltype(a.x + b.x)>{a.x + b.x, a.y + b.y, a.z + b.z}; }
template <class T, class U> static inline auto operator-(const V3<T> &a, const V3<U> &b) { return V3<decltype(a.x - b.x)>{a.x - b.x, a.y - b.y, a.z - b.z}; }
template <class T> static inline T dot(const V3<T> &a, const V3<T> &b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
template <class T> static inline V3<T> cross(const V3<T> &a, const V3<T> &b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
template <class T> struct M3 { V3<T> r[3]; V3<T> on(const V3<T> &v) const { return {dot(r[0], v), dot(r[1], v), dot(r[2], v)}; } V3<T> back(const V3<double> &v) const { return r[0] * v.x + r[1] * v.y + r[2] * v.z; } };

// the hand and the ranges, as simcap_live.py has them
static const double ROOTS[4][3] = {{-.024, .058, 0}, {-.006, .064, 0}, {.012, .061, 0}, {.028, .052, 0}}, LEN[4][3] = {{.040, .024, .017}, {.044, .028, .019}, {.041, .025, .018}, {.032, .020, .015}}, FAN[4] = {-8, -2, 6, 14}, CMC[3] = {-.020, .010, .006}, TLEN[3] = {.044, .033, .024};
enum { PALM, FINGERS, WIDE, THICK, DIGIT, BONE = DIGIT + 5, FAN_ = BONE + 11, TURN = FAN_ + 4, TILT = TURN + 5, SLIDE = TILT + 5, RADIUS = SLIDE + 5, SPIN = RADIUS + 5, LEAN, PLACE = LEAN + 2, LIFT = PLACE + 2 };
// what one ring's reading depends on: ten numbers all share, and eight of its own
static void own(int f, int at[K]) { int i = 0; for (int k : {(int)PALM, (int)FINGERS, (int)WIDE, (int)THICK, (int)SPIN, (int)LEAN, LEAN + 1, (int)PLACE, PLACE + 1, (int)LIFT}) at[i++] = k; at[i++] = DIGIT + f; if (!f) for (int k = 0; k < 3; k++) at[i++] = BONE + k; else { at[i++] = BONE + 3 + 2 * (f - 1); at[i++] = BONE + 4 + 2 * (f - 1); at[i++] = FAN_ + f - 1; } for (int k : {TURN, TILT, SLIDE, RADIUS}) at[i++] = k + f; }

template <class T> struct Body { T palm, fingers, wide, thick; V3<T> size; M3<T> D; V3<T> site[2]; };
static double C3, C5, C7, POWER; static V3<double> SECOND;     // the magnet's shape beyond a point's, and its strength; the second sensor from the first, in the sensor's own axes
template <class T> static M3<T> device(const T &spin, const T &lx, const T &ly) {
  T t2 = lx * lx + ly * ly, A = t2 * (-1. / 24) + .5, s = t2 * (-1. / 6) + 1., c = t2 * A * -1. + 1.; T xx = lx * lx * A + c, yy = ly * ly * A + c, xy = lx * ly * A, xs = lx * s, ys = ly * s, cs = cos(spin), ss = sin(spin);
  V3<T> a{xx, xy, ys}, b{xy, yy, xs * -1.}, e{ys * -1., xs, c}; return {{a * cs + b * ss, b * cs - a * ss, e}}; }
template <class T, class G> static Body<T> body(const G &u, double spread) {
  Body<T> w; w.palm = 1. + u(PALM) * (.13 / R3); w.fingers = w.palm * (1. + u(FINGERS) * (.05 / R3)); w.wide = 1. + u(WIDE) * (.08 / R3); w.thick = 1. + u(THICK) * (.12 / R3); w.size = {w.palm * w.wide, w.palm, w.palm};
  w.D = device<T>(u(SPIN) * (20 / R3 * RAD) + (155.8 * RAD - std::atan2(-.0113, .0046)), u(LEAN) * (2.5 * RAD), u(LEAN + 1) * (2.5 * RAD));
  w.site[0] = {(u(PLACE) * (4 / R3) + -4.) * w.palm * .001, (u(PLACE + 1) * (4 / R3) + 45.) * w.palm * .001, w.palm * w.thick * .0185 + .0067 + (u(LIFT) * (1 / std::sqrt(12.)) + spread / 2) * .002}; w.site[1] = w.site[0] + w.D.back(SECOND); return w; }

// a ring's magnet on its bone
template <class T, class G> static void ring(const V3<T> &start, const V3<T> &tan, const V3<T> &normal, const V3<T> &lateral, const T &len, const Body<T> &w, const G &u, int f, V3<T> &c, V3<T> &ax) {
  T an = (u(TURN + f) * (15 / R3) + 180.) * RAD, inc = u(TILT + f) * (15 / R3 * RAD); V3<T> rad = normal * cos(an) + lateral * sin(an); c = start + tan * (len * .5 + u(SLIDE + f) * (.008 / R3)) - rad * ((u(RADIUS + f) * (2 / R3) + 9.) * w.fingers * .001); ax = (rad * cos(inc) + tan * sin(inc)) * -1.; }
static void joints(double b, double a[3]) { double p = 4 + 66 * b, q = 5 + 76 * b; a[0] = p * RAD; a[1] = (p + q) * RAD; a[2] = (p + q + .64 * q) * RAD; }
template <class T, class G> static void finger(double b, int f, const Body<T> &w, const G &u, V3<T> &c, V3<T> &ax) {
  int k = f - 1; double a[3]; joints(b, a); T yaw = (u(FAN_ + k) * (4 / R3) + FAN[k]) * RAD, s = sin(yaw), co = cos(yaw), l = w.fingers * (1. + u(DIGIT + f) * (.06 / R3)); double c0 = std::cos(a[0]), s0 = std::sin(a[0]), c1 = std::cos(a[1]), s1 = std::sin(a[1]);
  V3<T> t0{s * c0, co * c0, T(s0)}, t1{s * c1, co * c1, T(s1)}, root{w.size.x * ROOTS[k][0], w.size.y * ROOTS[k][1], w.size.z * ROOTS[k][2]}, start = root + t0 * (l * (1. + u(BONE + 3 + 2 * k) * (.04 / R3)) * LEN[k][0]);
  ring(start, t1, V3<T>{s * -s1, co * -s1, T(c1)}, V3<T>{co, s * -1., T(0.)}, l * (1. + u(BONE + 4 + 2 * k) * (.04 / R3)) * LEN[k][1], w, u, f, c, ax); }

// the thumb goes along its path until it no longer passes through the fingers or the palm. simcap-ladder-net.py's tables bend one finger at a time with the others half bent, so a bent finger
// that pushes the half-bent thumb aside carries that change with it, and so it is here
struct Fingers { V3<double> p[4][4]; };
template <class G> static Fingers bent(const Body<double> &w, const G &u, int which = -1, double b = .5) { Fingers o; for (int k = 0; k < 4; k++) { double a[3]; joints(k == which ? b : .5, a); double yaw = (u(FAN_ + k) * (4 / R3) + FAN[k]) * RAD, l = w.fingers * (1 + u(DIGIT + k + 1) * (.06 / R3)); V3<double> q{w.size.x * ROOTS[k][0], w.size.y * ROOTS[k][1], 0}; o.p[k][0] = q; for (int j = 0; j < 3; j++) { double e = l * LEN[k][j] * (j < 2 ? 1 + u(BONE + 3 + 2 * k + j) * (.04 / R3) : 1); q = q + V3<double>{std::sin(yaw) * std::cos(a[j]), std::cos(yaw) * std::cos(a[j]), std::sin(a[j])} * e; o.p[k][j + 1] = q; } } return o; }
static inline double cl(double x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
static double gap(const V3<double> &a, const V3<double> &b, const V3<double> &c, const V3<double> &d, double *S_ = nullptr, double *T_ = nullptr) {
  V3<double> u = b - a, v = d - c, w = a - c; double A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), den = A * C - B * B, s = den > 1e-14 ? cl((B * E - C * D) / den) : 0, t = (B * s + E) / C; s = t < 0 ? cl(-D / A) : t > 1 ? cl((B - D) / A) : s; t = cl(t); V3<double> r = w + u * s - v * t; if (S_) *S_ = s, *T_ = t; return std::sqrt(dot(r, r)); }
static double ease2(double v, double a, double b) { double t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); }
template <class T> struct Thumb { V3<T> m, nn, p1, p2, p3, t2, normal; T len; };
template <class T, class G> static Thumb<T> thumb_at(double b, const T &k, const Body<T> &w, const G &u) {
  double n = 12 + 45 * b, ip = 5 + 58 * b, pr = (42 + .6 * 17 + .5 * n) * RAD, mcp = .8 * n, cp = std::cos(pr), sp = std::sin(pr); Thumb<T> o; T sw = (k * 30. + (40 - .55 * n)) * RAD, ab = (k * 20. + (8 + .6 * 17)) * RAD, r = (1. - k * .5) * RAD, ca = cos(ab), h = ca, g = 1. + u(DIGIT) * (.06 / R3);
  T sa = sin(ab), ss = sin(sw), cs = cos(sw); o.m = {ss * ca * -1., cs * ca, sa}; T ih = inv(h); V3<T> n0{o.m.x * sa * ih * -1., o.m.y * sa * ih * -1., h}, to{o.m.y * ih * -1., o.m.x * ih, T(0.)}; double flip = (*(double *)&to.x) < 0 ? -1 : 1; o.nn = n0 * cp + to * (sp * flip);
  T f1 = r * mcp, f2 = r * (mcp + ip), c1 = cos(f1), s1 = sin(f1), c2 = cos(f2), s2 = sin(f2); T l0 = w.palm * g * (1. + u(BONE) * (.04 / R3)) * TLEN[0], l1 = w.fingers * g * (1. + u(BONE + 1) * (.04 / R3)) * TLEN[1]; o.len = w.fingers * g * (1. + u(BONE + 2) * (.04 / R3)) * TLEN[2];
  V3<T> cmc{w.size.x * CMC[0], w.size.y * CMC[1], w.size.z * CMC[2]}; o.p1 = cmc + o.m * l0; o.p2 = o.p1 + (o.m * c1 + o.nn * s1) * l1; o.t2 = o.m * c2 + o.nn * s2; o.p3 = o.p2 + o.t2 * o.len; o.normal = o.nn * c2 - o.m * s2; return o; }
struct Touch { int kind = -1, seg = 0, f = 0, j = 0; double worst = 1; };      // the nearest thing to the thumb: a finger's bone, or the palm
template <class G> static Touch touch(double b, double k, const Body<double> &w, const G &u, const Fingers &F) {
  Thumb<double> o = thumb_at<double>(b, k, w, u); Touch r; V3<double> t[3] = {o.p1, o.p2, o.p3}; double fg = .017 * w.fingers, pg = .024 * w.palm * w.thick;
  for (int s = 0; s < 2; s++) for (int f = 0; f < 4; f++) for (int j = 0; j < 3; j++) { double g = gap(t[s], t[s + 1], F.p[f][j], F.p[f][j + 1]) - fg; if (g < r.worst) r = {0, s, f, j, g}; }
  V3<double> q[5] = {t[0], t[1], t[2], (t[0] + t[1]) * .5, (t[1] + t[2]) * .5}; for (int i = 0; i < 5; i++) { double x = q[i].x / w.size.x, y = q[i].y / w.size.y, g = q[i].z - pg * ease2(x, -.040, -.032) * (1 - ease2(x, .034, .042)) * ease2(y, -.008, 0) * (1 - ease2(y, .062, .070)); if (g < r.worst) r = {1, i, 0, 0, g}; } return r; }
template <class G> static double settle(double b, const Body<double> &w, const G &u, const Fingers &F, Touch &last) { double k = 0; for (int i = 0; i < 20; i++) { last = touch(b, k, w, u, F); if (!(-last.worst > .0002)) break; k = std::min(1., k - last.worst / (.06 * w.palm)); } return k; }

// the magnet's field at r from it, its axis ax: a point's and three corrections for its size
template <class T> struct Poly; static inline void shape(double t, double q, double &G, double &Gt, double &Gq, double &H, double &Ht, double &Hq) {
  double a3 = C3 / 2, a5 = C5 / 8, a7 = C7 / 16, g3 = 15 * t - 3, g5 = (315 * t - 210) * t + 15, g7 = ((3003 * t - 3465) * t + 945) * t - 35, h3 = -35 * t + 15, h5 = (-693 * t + 630) * t - 105, h7 = ((-6435 * t + 9009) * t - 3465) * t + 315;
  G = 1 + q * (a3 * g3 + q * (a5 * g5 + q * a7 * g7)); Gq = a3 * g3 + q * (2 * a5 * g5 + 3 * q * a7 * g7); Gt = q * (a3 * 15 + q * (a5 * (630 * t - 210) + q * a7 * ((9009 * t - 6930) * t + 945))); H = -3 + q * (a3 * h3 + q * (a5 * h5 + q * a7 * h7)); Hq = a3 * h3 + q * (2 * a5 * h5 + 3 * q * a7 * h7); Ht = q * (a3 * -35 + q * (a5 * (-1386 * t + 630) + q * a7 * ((-19305 * t + 18018) * t - 3465))); }
static inline Dual two(const Dual &a, const Dual &b, double f, double fa, double fb) { Dual r; r.v = f; EACH r.d[i] = fa * a.d[i] + fb * b.d[i]; return r; }
static inline double two(double, double, double f, double, double) { return f; }
static inline double val(double x) { return x; } static inline double val(const Dual &x) { return x.v; }
template <class T> static V3<T> field(const V3<T> &r, const V3<T> &ax) {
  T u = dot(r, ax), q = inv(dot(r, r)), t = u * u * q; double G, Gt, Gq, H, Ht, Hq; shape(val(t), val(q), G, Gt, Gq, H, Ht, Hq); T i3 = q * sqrt(q) * POWER, g = two(t, q, G, Gt, Gq) * i3, h = two(t, q, H, Ht, Hq) * i3 * q * u; return ax * (g * -1.) + r * (h * -1.); }

struct World { int m; double spread; const double *tab, *mid; };   // m readings; tab [5][KN][m], mid [m] when the set-up is told
// One set-up, and what each finger adds to the reading at each knot of its bend, with how that changes with the set-up: worked out when first asked for, and kept.
// Between knots readings go in a straight line, as in simcap-ladder-net.py's tables
struct Place {
  struct Slope { double own[6][K], push[6][K]; bool pushed; };
  World W; double u[P]; Body<double> w0; Fingers half; double rest; bool drawn[5]; Body<Dual> w[5]; int at[5][K], where[5][P]; char has[5][KN]; double v[5][KN][6]; Slope d[5][KN];
  double g(int k) const { return std::min(3., std::max(-3., u[k])) * W.spread; }
  void go(const World &W_, const double *u_) { W = W_; std::memset(has, 0, sizeof has); if (W.tab) return; std::memcpy(u, u_, sizeof u); auto f = [&](int k) { return g(k); }; w0 = body<double>(f, W.spread); half = bent(w0, f); std::fill(drawn, drawn + 5, false); Touch t; rest = settle(.5, w0, f, half, t); }
  Dual gd(int f, int q) const { Dual x(g(q)); if (where[f][q] >= 0) x.d[where[f][q]] = W.spread; return x; }
  const Body<Dual> &about(int f) { if (!drawn[f]) { drawn[f] = true; own(f, at[f]); std::fill(where[f], where[f] + P, -1); for (int q = 0; q < K; q++) where[f][at[f][q]] = q; w[f] = body<Dual>([&](int q) { return gd(f, q); }, W.spread); } return w[f]; }
  void add0(const V3<double> &c, const V3<double> &ax, double sign, double *out) const { for (int s = 0; s < W.m / 3; s++) { V3<double> B = w0.D.on(field(w0.site[s] - c, ax)); out[3 * s] += sign * B.x; out[3 * s + 1] += sign * B.y; out[3 * s + 2] += sign * B.z; } }
  void add(const Body<Dual> &b, const V3<Dual> &c, const V3<Dual> &ax, double sign, double *out, double to[6][K]) const { for (int s = 0; s < W.m / 3; s++) { V3<Dual> B = b.D.on(field(b.site[s] - c, ax)); const Dual *z[3] = {&B.x, &B.y, &B.z}; for (int j = 0; j < 3; j++) { out[3 * s + j] += sign * z[j]->v; for (int q = 0; q < K; q++) to[3 * s + j][q] += sign * z[j]->d[q]; } } }
  void thumb(double x, const Fingers &F, double k0, double sign, double *out, double (*to)[K]) {       // the thumb bent x among fingers F, gone k0 of its way aside
    auto g0 = [&](int q) { return g(q); }; if (!to) { V3<double> c, ax; auto o = thumb_at<double>(x, k0, w0, g0); ring(o.p2, o.t2, o.normal, cross(o.m, o.nn), o.len, w0, g0, 0, c, ax); add0(c, ax, sign, out); return; }
    const Body<Dual> &b = about(0); auto g1 = [&](int q) { return gd(0, q); }; Dual kk(k0);
    if (k0 > 0 && k0 < 1) {                                    // still touching: how far it goes changes with the set-up so that it goes on just touching
      Touch t = touch(x, k0, w0, g0, F); auto o = thumb_at<Dual>(x, kk, b, g1); V3<Dual> p[3] = {o.p1, o.p2, o.p3}; Dual worst;
      if (t.kind == 0) { V3<double> a{p[t.seg].x.v, p[t.seg].y.v, p[t.seg].z.v}, e{p[t.seg + 1].x.v, p[t.seg + 1].y.v, p[t.seg + 1].z.v}; double s, q; gap(a, e, F.p[t.f][t.j], F.p[t.f][t.j + 1], &s, &q); V3<double> h = F.p[t.f][t.j] * (1 - q) + F.p[t.f][t.j + 1] * q; V3<Dual> z = p[t.seg] * (1 - s) + p[t.seg + 1] * s - V3<Dual>{b.size.x * (h.x / w0.size.x), b.size.y * (h.y / w0.size.y), b.fingers * (h.z / w0.fingers)}; worst = sqrt(dot(z, z)) - b.fingers * .017; }
      else { V3<Dual> z = t.seg < 3 ? p[t.seg] : (p[t.seg - 3] + p[t.seg - 2]) * .5; worst = z.z - b.palm * b.thick * .024; }
      double d = (touch(x, k0 + 1e-4, w0, g0, F).worst - touch(x, k0 - 1e-4, w0, g0, F).worst) / 2e-4; if (d > .01) EACH kk.d[i] = -worst.d[i] / d; }
    V3<Dual> c, ax; auto o = thumb_at<Dual>(x, kk, b, g1); ring(o.p2, o.t2, o.normal, cross(o.m, o.nn), o.len, b, g1, 0, c, ax); add(b, c, ax, sign, out, to); }
  const double *knot(int k, int i, bool slopes) {
    if (W.tab) return W.tab + (k * KN + i) * W.m; double *out = v[k][i]; if (has[k][i] > slopes) return out; has[k][i] = 1 + slopes; std::fill(out, out + 6, 0.); auto g0 = [&](int q) { return g(q); }; double x = i / (KN - 1.); Touch t; Slope &s = d[k][i]; if (slopes) { std::memset(s.own, 0, sizeof s.own); s.pushed = false; }
    if (!k) { thumb(x, half, settle(x, w0, g0, half, t), 1, out, slopes ? s.own : nullptr); return out; }
    if (slopes) { const Body<Dual> &b = about(k); V3<Dual> c, ax; finger(x, k, b, [&](int q) { return gd(k, q); }, c, ax); add(b, c, ax, 1, out, s.own); } else { V3<double> c, ax; finger(x, k, w0, g0, c, ax); add0(c, ax, 1, out); }
    Fingers F = bent(w0, g0, k - 1, x); double pushed = settle(.5, w0, g0, F, t); if (pushed != rest) { if (slopes) { s.pushed = true; std::memset(s.push, 0, sizeof s.push); } thumb(.5, F, pushed, 1, out, slopes ? s.push : nullptr); thumb(.5, half, rest, -1, out, slopes ? s.push : nullptr); } return out; }
};
static inline double within(double x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

// the reading of bends b; Hb: how it changes with each bend, Hs: with each number of the set-up (or not, if null). sd: how unsure each bend is. Its slope is then the one over the whole stretch it may be in,
// and R [m,m] what that straight line leaves over: some fields turn sharp corners, where the thumb slides off a finger
static void feel(Place &p, const double *b, double *r, double *Hb, double *Hs, const double *sd = nullptr, double *R = nullptr) {
  int m = p.W.m; if (R) std::fill(R, R + m * m, 0.); if (Hs) std::fill(Hs, Hs + m * P, 0.); for (int j = 0; j < m; j++) r[j] = p.W.tab ? p.W.mid[j] : 0;
  for (int k = 0; k < 5; k++) { double x = within(b[k]) * (KN - 1); int i = std::min((int)x, KN - 2); double f = x - i; const double *lo = p.knot(k, i, Hs), *hi = p.knot(k, i + 1, Hs); double here[6];
    for (int j = 0; j < m; j++) { here[j] = lo[j] + (hi[j] - lo[j]) * f; r[j] += here[j]; Hb[j * 5 + k] = (hi[j] - lo[j]) * (KN - 1); }
    if (Hs) for (int e = 0; e < 2; e++) { const Place::Slope &s = p.d[k][i + e]; double share = e ? f : 1 - f; for (int j = 0; j < m; j++) { for (int q = 0; q < K; q++) Hs[j * P + p.at[k][q]] += share * s.own[j][q]; if (s.pushed) for (int q = 0; q < K; q++) Hs[j * P + p.at[0][q]] += share * s.push[j][q]; } }
    if (R && sd[k] > .006) { double w[2][6], y[2] = {within(b[k] + R3 * sd[k]), within(b[k] - R3 * sd[k])}, c[6]; if (y[0] - y[1] < 1e-9) continue; for (int e = 0; e < 2; e++) { double z = y[e] * (KN - 1); int q = std::min((int)z, KN - 2); const double *l = p.knot(k, q, false), *h = p.knot(k, q + 1, false); for (int j = 0; j < m; j++) w[e][j] = l[j] + (h[j] - l[j]) * (z - q); }
      for (int j = 0; j < m; j++) { c[j] = w[0][j] + w[1][j] - 2 * here[j]; r[j] += c[j] / 6; Hb[j * 5 + k] = (w[0][j] - w[1][j]) / (y[0] - y[1]); } for (int j = 0; j < m; j++) for (int l = 0; l < m; l++) R[j * m + l] += c[j] * c[l] / 18; } } }

// a small symmetric V [m,m] as L times itself, and the log of its determinant; false if it is no longer one that can be. And e divided by it
static bool chol(const double *V, int m, double *L, double &ld) { ld = 0; for (int i = 0; i < m; i++) for (int j = 0; j <= i; j++) { double s = V[i * m + j]; for (int k = 0; k < j; k++) s -= L[i * m + k] * L[j * m + k]; if (i == j) { if (!(s > 0)) return false; L[i * m + i] = std::sqrt(s); ld += std::log(s); } else L[i * m + j] = s / L[j * m + j]; } return true; }
static void solve(const double *L, int m, double *e) { for (int i = 0; i < m; i++) { for (int k = 0; k < i; k++) e[i] -= L[i * m + k] * e[k]; e[i] /= L[i * m + i]; } for (int i = m; i--;) { for (int k = i + 1; k < m; k++) e[i] -= L[k * m + i] * e[k]; e[i] /= L[i * m + i]; } }

// A finger's movement is a run of strokes: from where it rests, one smooth reach of D, begun o readings from reading `at` and lasting exp(lam) seconds; then it stays there until the next.
// The state is, for the five fingers in turn, where the stroke began, D, o, lam; and then the set-up
constexpr int MOST = 30, LAG = 2, GAP = 5; constexpr double REST2 = 1e-7, PACE[3] = {-1.204, -.693, -.223}, PACE2 = .2 * .2, WHEN2 = 1.5 * 1.5, REACH2 = 1, MID2 = .3 * .3, EDGE2 = 4e-4;   // creep a reading; strokes of about .3, .5 and .8 s
struct Stroke { int at, pace; double x0, D, o, lam; };
struct Hand { double x[S], C[S][S], went; int ns[5]; Stroke st[5][MOST]; };    // went: how likely its strokes' beginnings were (log)
// how much of a stroke is done, and how the bend changes with its four numbers
static double done(double D, double o, double lam, int since, double g[4]) { double rho = std::exp(-lam) / 25, u = (since + o) * rho, E = u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 + u * (-15 + 6 * u)), s = u <= 0 || u >= 1 ? 0 : 30 * u * u * (1 - u) * (1 - u); g[0] = 1; g[1] = E; g[2] = D * s * rho; g[3] = -D * s * u; return E; }

struct Line { double r[6], H[6][S], R[36]; };                  // the reading at some point, how it changes, and what a straight line leaves over
static void line(Place &p, const double *x, const int *since, const double (*C)[S], Line &l) {
  double b[5], G[5][4], sd[5], hb[30], hs[6 * P]; for (int k = 0; k < 5; k++) { double E = done(x[5 + k], x[10 + k], x[15 + k], since[k], G[k]); b[k] = x[k] + x[5 + k] * E; if (C) { double v = 0; for (int q = 0; q < 4; q++) for (int w = 0; w < 4; w++) v += G[k][q] * G[k][w] * C[5 * q + k][5 * w + k]; sd[k] = std::sqrt(std::max(0., v)); } }
  const World &W = p.W; feel(p, b, l.r, hb, W.tab ? nullptr : hs, C ? sd : nullptr, C ? l.R : nullptr); if (!C) std::fill(l.R, l.R + 36, 0.);
  for (int j = 0; j < W.m; j++) { for (int k = 0; k < 5; k++) for (int q = 0; q < 4; q++) l.H[j][5 * q + k] = hb[j * 5 + k] * G[k][q]; if (!W.tab) std::memcpy(l.H[j] + MV, hs + j * P, sizeof(double) * P); } }

// a Kalman filter's correction of x0 with the line drawn at `at`: the new x, how well it was foreseen (log), and what is needed to go on
struct Fix { double HC[6][S], L[36], s[6], V[36]; };
static void spread(const Line &l, const double C[S][S], int m, int N, double noise2, Fix &f) { for (int j = 0; j < m; j++) { std::fill(f.HC[j], f.HC[j] + S, 0.); for (int k = 0; k < N; k++) { double h = l.H[j][k]; if (h != 0) for (int c = 0; c < N; c++) f.HC[j][c] += h * C[k][c]; } } for (int j = 0; j < m; j++) for (int q = 0; q < m; q++) { double v = l.R[j * m + q] + (j == q ? noise2 : 0); for (int k = 0; k < N; k++) v += f.HC[j][k] * l.H[q][k]; f.V[j * m + q] = v; } }
static double correct(const Line &l, const double *y, const double *at, const double *x0, int m, int N, Fix &f, double *x) { double e[6], d; for (int j = 0; j < m; j++) { e[j] = y[j] - l.r[j]; for (int k = 0; k < N; k++) e[j] -= l.H[j][k] * (x0[k] - at[k]); } if (!chol(f.V, m, f.L, d)) return -1e300; std::memcpy(f.s, e, sizeof e); solve(f.L, m, f.s); double q = 0; for (int j = 0; j < m; j++) q += f.s[j] * e[j]; for (int c = 0; c < N; c++) { double v = x0[c]; for (int j = 0; j < m; j++) v += f.HC[j][c] * f.s[j]; x[c] = v; } return -.5 * (q + d); }
static void surer(double C[S][S], const Fix &f, int m, int N) { double Li[6][S]; for (int j = 0; j < m; j++) for (int c = 0; c < N; c++) { double s = f.HC[j][c]; for (int k = 0; k < j; k++) s -= f.L[j * m + k] * Li[k][c]; Li[j][c] = s / f.L[j * m + j]; } for (int j = 0; j < m; j++) for (int c = 0; c < N; c++) { double s = Li[j][c]; for (int k = 0; k < N; k++) C[c][k] -= s * Li[j][k]; } for (int c = 0; c < N; c++) if (C[c][c] < 1e-10) C[c][c] = 1e-10; }
// the sum of two of its numbers is known to be `to`, give or take
static double pinned(double *x, double C[S][S], int N, int i, int j, double to, double give2) { double G[S], v = C[i][i] + 2 * C[i][j] + C[j][j] + give2, e = to - x[i] - x[j]; for (int c = 0; c < N; c++) G[c] = C[c][i] + C[c][j]; for (int c = 0; c < N; c++) { x[c] += G[c] / v * e; for (int k = 0; k < N; k++) C[c][k] -= G[c] * G[k] / v; } return -.5 * e * e / v; }
// finger k's last stroke is over and a new one begins, of which only what is usual is known. g: how its bend changed with the old one's numbers
static void begin(double *x, double C[S][S], int N, int k, int pace, const double g[4], double b) { x[k] = b; for (int c = 0; c < N; c++) C[k][c] += g[1] * C[5 + k][c] + g[2] * C[10 + k][c] + g[3] * C[15 + k][c]; for (int c = 0; c < N; c++) C[c][k] += g[1] * C[c][5 + k] + g[2] * C[c][10 + k] + g[3] * C[c][15 + k];
  const double v[3] = {REACH2, WHEN2, PACE2}, to[3] = {0, 0, PACE[pace]}; for (int q = 1; q < 4; q++) { int i = 5 * q + k; for (int c = 0; c < N; c++) C[i][c] = C[c][i] = 0; C[i][i] = v[q - 1]; x[i] = to[q - 1]; } pinned(x, C, N, k, 5 + k, .5, MID2); }

// how badly a hand's strokes and set-up do: the readings missed, the strokes that are unlikely, the set-up far from usual
static double misfit(Place &p, const World &W, const double *z, int T, Hand &a, const double *sh, const double *mean, const double *cov, double noise2) {
  double J = 0, r[6], hb[30], g[4], b[5]; int cur[5]; std::fill(cur, cur + 5, -1); for (int k = 0; k < 5; k++) { double x = 0; for (int j = 0; j < a.ns[k]; j++) { Stroke &s = a.st[k][j]; s.x0 = x; double to = x + s.D, out = to < 0 ? to : to > 1 ? to - 1 : 0, mid = to - .5, l = s.lam - PACE[s.pace]; J += s.D * s.D / REACH2 + mid * mid / MID2 + s.o * s.o / WHEN2 + l * l / PACE2 + out * out / EDGE2; x += s.D * (j + 1 < a.ns[k] ? done(s.D, s.o, s.lam, a.st[k][j + 1].at - s.at, g) : 1); } }
  p.go(W, sh); for (int t = 0; t < T; t++) { for (int k = 0; k < 5; k++) { while (cur[k] + 1 < a.ns[k] && a.st[k][cur[k] + 1].at <= t) cur[k]++; if (cur[k] < 0) b[k] = 0; else { const Stroke &s = a.st[k][cur[k]]; b[k] = s.x0 + s.D * done(s.D, s.o, s.lam, t - s.at, g); } } feel(p, b, r, hb, nullptr); for (int j = 0; j < W.m; j++) { double e = z[t * W.m + j] - r[j]; J += e * e / noise2; } }
  if (!W.tab) for (int k = 0; k < P; k++) J += (sh[k] - mean[k]) * (sh[k] - mean[k]) / cov[k]; return J / 2; }

// all of one hand's readings again: its strokes and set-up are fitted together, a few times over, each time with straight lines drawn about where the last fit had them, and never further than helps.
// Forwards it is a Kalman filter, backwards Bryson and Frazier's smoother. Returns how well the readings were foreseen (log)
struct Kept { double H[6][S]; Fix f; }; struct Turn { int t, k, j; double x[4], C[4][S], g[4]; };
static double again(Place &p, const World &W, const double *z, int T, Hand &a, const double *mean, const double *cov, double noise2, int times, vector<Kept> &keep) {
  int m = W.m, N = W.tab ? MV : S; double sh[P], evidence = 0; std::memcpy(sh, a.x + MV, sizeof sh); if ((int)keep.size() < T) keep.resize(T); vector<Turn> turns; bool last = times < 2;
  for (int k = 0; k < 5; k++) if (a.ns[k]) { Stroke &s = a.st[k][a.ns[k] - 1]; s.D = a.x[5 + k]; s.o = a.x[10 + k]; s.lam = a.x[15 + k]; }
  double here = misfit(p, W, z, T, a, sh, mean, cov, noise2);     // this also works out where each stroke begins
  for (int it = 0;; it++) { evidence = 0; turns.clear(); std::memset(a.x, 0, sizeof a.x); std::memset(a.C, 0, sizeof a.C); for (int k = 0; k < 5; k++) a.C[k][k] = REST2; if (!W.tab) for (int k = 0; k < P; k++) { a.x[MV + k] = mean[k]; a.C[MV + k][MV + k] = cov[k]; }
    int cur[5]; std::fill(cur, cur + 5, -1); double at[S] = {}; std::memcpy(at + MV, sh, sizeof sh); p.go(W, sh);
    for (int t = 0; t < T; t++) { int since[5];
      for (int k = 0; k < 5; k++) { if (cur[k] + 1 < a.ns[k] && a.st[k][cur[k] + 1].at <= t) { Turn u; u.t = t; u.k = k; u.j = cur[k]; u.g[0] = 1; u.g[1] = u.g[2] = u.g[3] = 0; double b = a.x[k];
            if (cur[k] >= 0) { const Stroke &s = a.st[k][cur[k]]; double E = done(s.D, s.o, s.lam, t - s.at, u.g); b = a.x[k] + E * a.x[5 + k] + u.g[2] * (a.x[10 + k] - s.o) + u.g[3] * (a.x[15 + k] - s.lam); for (int q = 0; q < 4; q++) { u.x[q] = a.x[5 * q + k]; std::memcpy(u.C[q], a.C[5 * q + k], sizeof u.C[q]); } }
            turns.push_back(u); const Stroke &s = a.st[k][++cur[k]]; begin(a.x, a.C, N, k, s.pace, u.g, b); double to = s.x0 + s.D; if (to < 0 || to > 1) evidence += pinned(a.x, a.C, N, k, 5 + k, to < 0 ? 0 : 1, EDGE2); at[k] = s.x0; at[5 + k] = s.D; at[10 + k] = s.o; at[15 + k] = s.lam; }
        since[k] = cur[k] < 0 ? 0 : t - a.st[k][cur[k]].at; a.C[k][k] += REST2; }
      Line l; Kept &q = keep[t]; line(p, at, since, nullptr, l); spread(l, a.C, m, N, noise2, q.f); double e = correct(l, z + t * m, at, a.x, m, N, q.f, a.x); if (e < -1e299) return e; evidence += e; surer(a.C, q.f, m, N); std::memcpy(q.H, l.H, sizeof q.H); }
    if (last) break;
    // backwards: what later readings say of each stroke
    vector<double> to(turns.size() * 3); double back[S] = {}, s1[P], s0[P]; int e = turns.size(); for (int t = T; t--;) { const Kept &q = keep[t]; double w[6]; for (int j = 0; j < m; j++) { w[j] = 0; for (int c = 0; c < N; c++) w[j] += q.f.HC[j][c] * back[c]; } solve(q.f.L, m, w); for (int j = 0; j < m; j++) { double g = q.f.s[j] + w[j]; for (int c = 0; c < N; c++) back[c] -= g * q.H[j][c]; }
      while (e && turns[e - 1].t == t) { const Turn &u = turns[--e]; for (int c = 1; c < 4; c++) back[5 * c + u.k] = u.g[c] * back[u.k]; if (u.j >= 0) for (int c = 1; c < 4; c++) { double x = u.x[c]; for (int i = 0; i < N; i++) x -= u.C[c][i] * back[i]; to[e * 3 + c - 1] = x; } } }
    // go there, or only part of the way if that is worse than here
    Hand was; std::memcpy(was.ns, a.ns, sizeof a.ns); std::memcpy(was.st, a.st, sizeof a.st); std::memcpy(s0, sh, sizeof sh); std::memcpy(s1, a.x + MV, sizeof s1); bool better = false; double there = here;
    auto move = [&](int k, int j, double D, double o, double lam, double part) { Stroke &s = a.st[k][j]; const Stroke &v = was.st[k][j]; s.D = v.D + part * (D - v.D); s.o = std::max(-6., std::min(9., v.o + part * (o - v.o))); s.lam = std::max(-1.7, std::min(.3, v.lam + part * (lam - v.lam))); };
    for (double part = 1; part > .02 && !better; part *= .4) { for (size_t i = 0; i < turns.size(); i++) if (turns[i].j >= 0) move(turns[i].k, turns[i].j, to[i * 3], to[i * 3 + 1], to[i * 3 + 2], part); for (int k = 0; k < 5; k++) if (a.ns[k] && cur[k] >= 0) move(k, cur[k], a.x[5 + k], a.x[10 + k], a.x[15 + k], part); if (!W.tab) for (int k = 0; k < P; k++) sh[k] = std::max(-2.9, std::min(2.9, s0[k] + part * (s1[k] - s0[k]))); there = misfit(p, W, z, T, a, sh, mean, cov, noise2); better = there < here; }
    if (!better) { std::memcpy(a.st, was.st, sizeof a.st); std::memcpy(sh, s0, sizeof sh); last = true; } else { last = here - there < .1 || it + 2 >= times; here = there; } }
  return std::isfinite(evidence) ? evidence : -1e300; }

extern "C" void magnet(double c3, double c5, double c7, double power, const double *second) { C3 = c3; C5 = c5; C7 = c7; POWER = power; SECOND = {second[0], second[1], second[2]}; }
extern "C" void felt(const double *b, const double *u, int m, double spread, const double *tab, const double *mid, double *r, double *Hb, double *Hs) { Place *p = new Place; p->go({m, spread, tab, mid}, u); feel(*p, b, r, Hb, Hs); delete p; }

// z [T,m]: every `every` readings, the possible hands' bends out_x [marks,n,5+P] (and set-ups), how unsure each is of its bends out_c [marks,n,5,5], and their weights
extern "C" int follow(const double *z, int T, int m, double spread_, const double *tab, const double *mid, const double *mean, const double *cov, int n, const double *ways, int seed, int every, double *out_x, double *out_c, double *out_w, double *evidence) {
  World W{m, spread_, tab, mid}; const double noise2 = ways[0] * ways[0], split = ways[1], p0 = 1 / 25. / ways[2], fine2 = ways[4] * ways[4], trust = ways[7], loyal = ways[8]; const int times = (int)ways[3], fits = (int)ways[5], most = (int)ways[6], N = tab ? MV : S; constexpr int O = 16; int marks = 0, since = 0;
  std::mt19937_64 g(seed); std::normal_distribution<double> gauss; std::uniform_real_distribution<double> uni; vector<Hand> A(n), B(n); vector<Line> lines(n); vector<double> lw(n, -std::log(n)), lo(n * O), like(n), first(n); vector<int> from(n), way(n), start{0, n}; vector<double> tale{0.}; vector<char> twin(n); vector<Kept> keep; vector<Place> room_(1); Place &p = room_[0];      // stories: hands start[s]..start[s+1], and how well each did (log)
  for (Hand &a : A) { std::memset(&a, 0, sizeof a); for (int k = 0; k < 5; k++) a.C[k][k] = REST2; if (!tab) for (int k = 0; k < P; k++) { double e = n > 1 ? split : 0; a.x[MV + k] = mean[k] + std::sqrt(e * cov[k]) * gauss(g); a.C[MV + k][MV + k] = cov[k] * (1 - e); } }
  auto free = [&](const Hand &a, int k, int t) { if (!a.ns[k]) return t >= GAP; const Stroke &s = a.st[k][a.ns[k] - 1]; return a.ns[k] < MOST && t - s.at + a.x[10 + k] - 25 * std::exp(a.x[15 + k]) >= GAP; };       // may it begin a stroke: only once it has rested a little
  auto ago = [&](const Hand &a, int t, int *out) { for (int k = 0; k < 5; k++) out[k] = a.ns[k] ? t - a.st[k][a.ns[k] - 1].at : 0; };
  double early[3]; for (int p = 0; p < 3; p++) { early[p] = 0; double q[4]; for (int i = -8; i <= 8; i++) { double E = done(1, i * .1875 * 1., PACE[p], LAG, q); early[p] += E * E / 17; } early[p] *= .4 * .4; }          // how far a stroke may have come when it is noticed
  for (int t = 0; t < T; t++) { const double *y = z + t * m;
    for (int i = 0; i < n; i++) {                             // how well does each foresee this reading: as it is going, or with one finger beginning a stroke, quick, middling or slow
      Hand &a = A[i]; for (int k = 0; k < 5; k++) a.C[k][k] += REST2; int s[5]; ago(a, t, s); Line &l = lines[i]; p.go(W, a.x + MV); line(p, a.x, s, a.C, l); Fix f; spread(l, a.C, m, N, noise2, f); double e[6], L[36], d; for (int j = 0; j < m; j++) e[j] = y[j] - l.r[j]; int able = 0; for (int k = 0; k < 5; k++) able += free(a, k, t);
      for (int o = 0; o < O; o++) { int k = (o - 1) / 3, pace = (o - 1) % 3; double &w = lo[i * O + o]; w = -1e300; if (o && !free(a, k, t)) continue; double V[36], v[6]; std::memcpy(V, f.V, sizeof V); if (o) { for (int j = 0; j < m; j++) for (int q = 0; q < m; q++) V[j * m + q] += early[pace] * l.H[j][k] * l.H[q][k]; } if (!chol(V, m, L, d)) continue; std::memcpy(v, e, sizeof v); solve(L, m, v); double q = 0; for (int j = 0; j < m; j++) q += v[j] * e[j]; w = lw[i] - .5 * (q + d) + (o ? std::log(p0 / 3) : std::log(1 - p0 * able)); } }
    std::fill(twin.begin(), twin.end(), 0);                    // hands of one story compete with each other, and stories only when all is gone over again
    for (int s = 0; s + 1 < (int)start.size(); s++) { int a0 = start[s], a1 = start[s + 1], c0 = a1 - a0; double top = *std::max_element(lo.begin() + a0 * O, lo.begin() + a1 * O), sum = 0, sq = 0; for (int i = a0 * O; i < a1 * O; i++) { lo[i] = std::exp(lo[i] - top); sum += lo[i]; } for (int i = a0; i < a1; i++) { double v = 0; for (int o = 0; o < O; o++) v += lo[i * O + o]; like[i] = v / sum; sq += like[i] * like[i]; } tale[s] += top + std::log(sum);
      if (1 / sq < c0 / 2. || c0 < 8) { double c = 0, u = uni(g) / c0; int j = 0; for (int i = 0; i < c0 * O && j < c0; i++) { c += lo[a0 * O + i] / sum; while (j < c0 && u + j / (double)c0 < c) { from[a0 + j] = a0 + i / O; way[a0 + j] = i % O; j++; } } while (j < c0) { from[a0 + j] = from[a0 + j - 1]; way[a0 + j] = way[a0 + j - 1]; j++; } for (int i = a0; i < a1; i++) { lw[i] = -std::log(c0); if (i > a0 && from[i] == from[i - 1] && way[i] == way[i - 1]) twin[i] = twin[i - 1] = 1; } }
      else for (int i = a0; i < a1; i++) { double v = 0, u = uni(g) * like[i] * sum; int o = 0; for (; o < O - 1; o++) { v += lo[i * O + o]; if (u < v) break; } from[i] = i; way[i] = o; lw[i] = std::log(like[i] + 1e-300); } }
    for (int j = 0; j < n; j++) {                             // each goes on that way and is corrected, a few times: each time about where the last ended
      Hand &a = B[j]; a = A[from[j]]; int o = way[j], k = (o - 1) / 3, s[5]; int able = 0; for (int q = 0; q < 5; q++) able += free(a, q, t); a.went += o ? std::log(p0 / 3) : std::log(1 - p0 * able);
      if (o) { double q[4] = {1, 0, 0, 0}, b = a.x[k]; int at = std::max(0, t - LAG); if (a.ns[k]) { Stroke &v = a.st[k][a.ns[k] - 1]; v.D = a.x[5 + k]; v.o = a.x[10 + k]; v.lam = a.x[15 + k]; b += v.D * done(v.D, v.o, v.lam, t - v.at, q); at = std::max(at, v.at + 1); } begin(a.x, a.C, N, k, (o - 1) % 3, q, b); a.st[k][a.ns[k]++] = {at, (o - 1) % 3, b, 0, 0, a.x[15 + k]}; }
      ago(a, t, s); double x0[S], x[S], was = 0, now = 0; std::memcpy(x0, a.x, sizeof x0); Fix f; Line l; for (int it = 0; it < times; it++) { if (!it && !o) l = lines[from[j]]; else { p.go(W, a.x + MV); line(p, a.x, s, a.C, l); } spread(l, a.C, m, N, noise2, f); now = correct(l, y, a.x, x0, m, N, f, x); if (!(now > -1e299)) break; if (!it) was = now; for (int q = 0; q < 5; q++) { x[10 + q] = std::max(-6., std::min(9., x[10 + q])); if (a.ns[q]) x[15 + q] = std::max(-1.7, std::min(.3, x[15 + q])); } double far = 0; if (it + 1 < times) { double v[6]; for (int j = 0; j < m; j++) { v[j] = l.r[j]; for (int c = 0; c < N; c++) v[j] += l.H[j][c] * (x[c] - a.x[c]); } double b[5], hb[30], r[6], G[4]; for (int c = 0; c < 5; c++) b[c] = x[c] + x[5 + c] * done(x[5 + c], x[10 + c], x[15 + c], s[c], G); p.go(W, x + MV); feel(p, b, r, hb, nullptr); for (int j = 0; j < m; j++) far = std::max(far, std::fabs(r[j] - v[j])); } std::memcpy(a.x, x, sizeof(double) * N); if (far < .5 * ways[0]) break; }
      if (!(now > -1e299) || !std::isfinite(now)) { lw[j] = -1e300; a.x[0] = 0; continue; } lw[j] += std::max(-20., std::min(20., now - was)); surer(a.C, f, m, N);
      for (int q = 0; q < 5; q++) if (a.ns[q]) { double to = a.x[q] + a.x[5 + q]; if (to < -.02 || to > 1.02) lw[j] += pinned(a.x, a.C, N, q, 5 + q, to < 0 ? 0 : 1, EDGE2); }   // a finger cannot bend past its ends
      if (twin[j] && split > 0) {                             // copies share out what they are unsure of, so that they are different hands
        vector<int> on; for (int c = 0; c < N; c++) if (c >= MV || a.ns[c % 5]) on.push_back(c); int q = on.size(); vector<double> V_(q * q), L_(q * q), xi(q); for (int c = 0; c < q; c++) for (int i = 0; i < q; i++) V_[c * q + i] = (a.C[on[c]][on[i]] + a.C[on[i]][on[c]]) / 2 + (c == i ? 1e-9 : 0); double d; if (chol(V_.data(), q, L_.data(), d)) { for (double &v : xi) v = gauss(g); for (int c = 0; c < q; c++) { double v = 0; for (int i = 0; i <= c; i++) v += L_[c * q + i] * xi[i]; a.x[on[c]] += std::sqrt(split) * v; } for (int c = 0; c < N; c++) for (int i = 0; i < N; i++) a.C[c][i] *= 1 - split; } } }
    std::swap(A, B); since++; for (int s = 0; s + 1 < (int)start.size(); s++) { int a0 = start[s], a1 = start[s + 1]; double hi = *std::max_element(lw.begin() + a0, lw.begin() + a1), z_ = 0; if (hi < -1e200) { tale[s] = -1e200; for (int i = a0; i < a1; i++) lw[i] = -std::log(a1 - a0); continue; } for (int i = a0; i < a1; i++) z_ += std::exp(lw[i] - hi); for (int i = a0; i < a1; i++) lw[i] -= hi + std::log(z_); tale[s] += hi + std::log(z_); }
    if (fits && since >= (t < 50 ? 5 : t < 150 ? 10 : 25)) {   // every so often the likeliest hands of each story are fitted again to all the readings so far; stories that now agree become one, and the likeliest go on
      since = 0; int room = std::max(12, std::min(most, most * 200 / (t + 1))), G = tale.size(), U = t / 3 + 1; double top = *std::max_element(tale.begin(), tale.end()); vector<std::pair<double, int>> by; for (int s = 0; s < G; s++) for (int i = start[s]; i < start[s + 1]; i++) by.push_back({(tale[s] - top) * loyal + lw[i], i}); std::sort(by.rbegin(), by.rend());
      vector<float> path(n * U * 5); auto trace = [&](int i) { Hand &a = A[i]; double q[4]; for (int k = 0; k < 5; k++) { double x = 0; int j = 0; for (int u = 0; u < U; u++) { int v = t - 3 * (U - 1 - u); while (j < a.ns[k] && a.st[k][j].at <= v) { if (j) { const Stroke &s = a.st[k][j - 1]; x += s.D * done(s.D, s.o, s.lam, a.st[k][j].at - s.at, q); } j++; } double D = 0, o = 0, l = 0; int w = 0; if (j) { const Stroke &s = a.st[k][j - 1]; bool now = j == a.ns[k]; D = now ? a.x[5 + k] : s.D; o = now ? a.x[10 + k] : s.o; l = now ? a.x[15 + k] : s.lam; w = v - s.at; } path[(i * U + u) * 5 + k] = x + D * done(D, o, l, w, q); } } }; for (int i = 0; i < n; i++) trace(i);
      auto same = [&](int i, int j) { const float *p = &path[i * U * 5], *q = &path[j * U * 5]; for (int u = U * 5; u--;) if (std::fabs(p[u] - q[u]) > .07) return false; return true; };
      vector<int> take; for (auto &v : by) { if ((int)take.size() >= room) break; int near = 0; for (int j : take) near += same(v.second, j); if (near < 2) take.push_back(v.second); }
      vector<std::pair<double, int>> fit; for (int i : take) { fit.push_back({again(p, W, z, t + 1, A[i], mean, cov, fine2, fits, keep) + A[i].went, i}); trace(i); } std::sort(fit.rbegin(), fit.rend());
      vector<std::pair<double, int>> on; for (auto &v : fit) { if (v.first < -1e299) break; bool seen = false; for (auto &w : on) if (same(v.second, w.second)) { seen = true; break; } if (!seen) on.push_back(v); }
      if (!on.empty()) { double best = on[0].first, s = 0; int M = std::min((int)on.size(), n / 4); vector<double> part(M); for (int i = 0; i < M; i++) s += part[i] = std::exp((on[i].first - best) * loyal); start.assign(1, 0); tale.clear(); int j = 0; double c = 0; for (int i = 0; i < M; i++) { c += part[i] / s; int end = std::min(n - 2 * (M - 1 - i), std::max(j + 2, (int)std::lround(c * n))); if (i == M - 1) end = n; for (; j < end; j++) { from[j] = on[i].second; lw[j] = -std::log(end - start.back()); } start.push_back(j); tale.push_back(on[i].first); } for (int i = 0; i < n; i++) B[i] = A[from[i]]; std::swap(A, B); } }
    double top = *std::max_element(tale.begin(), tale.end()), all = 0; vector<double> say(tale); for (double &v : say) all += v = std::exp((v - top) * trust); if (!std::isfinite(top)) return -1;
    if ((t + 1) % every == 0) { for (int s = 0; s + 1 < (int)start.size(); s++) for (int i = start[s]; i < start[s + 1]; i++) { const Hand &a = A[i]; double *x = out_x + (marks * n + i) * (5 + P), G[5][4]; int e[5]; ago(a, t, e); for (int k = 0; k < 5; k++) x[k] = a.x[k] + a.x[5 + k] * done(a.x[5 + k], a.x[10 + k], a.x[15 + k], e[k], G[k]); std::memcpy(x + 5, a.x + MV, sizeof(double) * P);
        for (int k = 0; k < 5; k++) for (int l = 0; l < 5; l++) { double v = 0; for (int q = 0; q < 4; q++) for (int w = 0; w < 4; w++) v += G[k][q] * G[l][w] * a.C[5 * q + k][5 * w + l]; out_c[((marks * n + i) * 5 + k) * 5 + l] = v; } out_w[marks * n + i] = std::exp(lw[i]) * say[s] / all; } evidence[marks++] = top; } }
  return marks; }

// one hand whose strokes' beginnings are given, fitted to all its readings: for checks. st [count,5]: finger, at, D, o, lam; u [P] in and out; the bends as they are now, and how unsure, in now [5] and c [25]
extern "C" double refit(const double *z, int T, int m, double spread_, const double *st, int count, double *u, double *now, double *c, const double *ways, int times) {
  World W{m, spread_, nullptr, nullptr}; vector<Kept> keep; vector<Place> p(1); Hand *a = new Hand; std::memset(a, 0, sizeof *a); double mean[P] = {}, one[P], G[5][4]; std::fill(one, one + P, 1.); for (int i = 0; i < count; i++) { const double *s = st + i * 5; int k = (int)s[0], p = s[4] < -.95 ? 0 : s[4] < -.46 ? 1 : 2; a->st[k][a->ns[k]++] = {(int)s[1], p, 0, s[2], s[3], s[4]}; a->x[5 + k] = s[2]; a->x[10 + k] = s[3]; a->x[15 + k] = s[4]; }
  std::memcpy(a->x + MV, u, sizeof(double) * P); double e = again(p[0], W, z, T, *a, mean, one, ways[4] * ways[4], times, keep); std::memcpy(u, a->x + MV, sizeof(double) * P); for (int k = 0; k < 5; k++) now[k] = a->x[k] + a->x[5 + k] * done(a->x[5 + k], a->x[10 + k], a->x[15 + k], a->ns[k] ? T - 1 - a->st[k][a->ns[k] - 1].at : 0, G[k]);
  for (int k = 0; k < 5; k++) for (int l = 0; l < 5; l++) { double v = 0; for (int q = 0; q < 4; q++) for (int w = 0; w < 4; w++) v += G[k][q] * G[l][w] * a->C[5 * q + k][5 * w + l]; c[k * 5 + l] = v; } delete a; return e; }
