// Following many possible hands that each find the set-up too: the fast part of simcap-ladder-find.py, which explains it, builds it and tests it. Double precision throughout.
// g++ -O3 -march=native -ffast-math -shared -fPIC
#include <algorithm>
#include <cmath>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <deque>
#include <memory>
#include <random>
#include <type_traits>
#include <vector>
using std::vector;
constexpr int K = 20, ROOM = 6, P = ROOM + 55, MV = 20, S = MV + P, KN = 41;   // numbers of the set-up that one magnet's reading depends on; the room's: Earth's field and the gyro's steady error; all of them, the room's first; four for each finger's movement; both; knots of a bend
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
static inline Dual operator-(double a, const Dual &b) { return b * -1. + a; }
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
enum { EARTH, DRIFT = 3, PALM = ROOM, FINGERS, WIDE, THICK, DIGIT, BONE = DIGIT + 5, FAN_ = BONE + 15, TURN = FAN_ + 5, TILT = TURN + 5, SLIDE = TILT + 5, RADIUS = SLIDE + 5, SPIN = RADIUS + 5, LEAN, PLACE = LEAN + 2, LIFT = PLACE + 2 };
// what one magnet's reading depends on: eleven numbers all share (the thumb's fan matters only to the thumb), and nine of its own (a finger's end bone matters only to a nail; the thumb has one fewer, said twice)
static void own(int f, int at[K]) { int i = 0; for (int k : {(int)PALM, (int)FINGERS, (int)WIDE, (int)THICK, (int)SPIN, (int)LEAN, LEAN + 1, (int)PLACE, PLACE + 1, (int)LIFT}) at[i++] = k; at[i++] = DIGIT + f; if (!f) for (int k : {0, 1, 2, 2}) at[i++] = BONE + k; else { for (int k = 0; k < 3; k++) at[i++] = BONE + 3 * f + k; at[i++] = FAN_ + f; } at[i++] = FAN_; for (int k : {TURN, TILT, SLIDE, RADIUS}) at[i++] = k + f; }

template <class T> struct Body { T palm, fingers, wide, thick; V3<T> size; M3<T> D; V3<T> site[2]; };
static double C3, C5, C7, POWER; static V3<double> SECOND;     // the magnet's shape beyond a point's, and its strength; the second sensor from the first, in the sensor's own axes
template <class T> static M3<T> device(const T &spin, const T &lx, const T &ly) {
  T t2 = lx * lx + ly * ly, A = t2 * (-1. / 24) + .5, s = t2 * (-1. / 6) + 1., c = t2 * A * -1. + 1.; T xx = lx * lx * A + c, yy = ly * ly * A + c, xy = lx * ly * A, xs = lx * s, ys = ly * s, cs = cos(spin), ss = sin(spin);
  V3<T> a{xx, xy, ys}, b{xy, yy, xs * -1.}, e{ys * -1., xs, c}; return {{a * cs + b * ss, b * cs - a * ss, e}}; }
template <class T, class G> static Body<T> body(const G &u, double spread) {
  Body<T> w; w.palm = 1. + u(PALM) * (.13 / R3); w.fingers = w.palm * (1. + u(FINGERS) * (.05 / R3)); w.wide = 1. + u(WIDE) * (.08 / R3); w.thick = 1. + u(THICK) * (.12 / R3); w.size = {w.palm * w.wide, w.palm, w.palm};
  w.D = device<T>(u(SPIN) * (20 / R3 * RAD) + (155.8 * RAD - std::atan2(-.0113, .0046)), u(LEAN) * (2.5 * RAD), u(LEAN + 1) * (2.5 * RAD));
  w.site[0] = {(u(PLACE) * (4 / R3) + -4.) * w.palm * .001, (u(PLACE + 1) * (4 / R3) + 45.) * w.palm * .001, w.palm * w.thick * .0185 + .0067 + (u(LIFT) * (1 / std::sqrt(12.)) + spread / 2) * .002}; w.site[1] = w.site[0] + w.D.back(SECOND); return w; }

// where the magnets are worn: rings on the palm side of each finger's middle bone, or on the nails, on the back of its end bone. Degrees round the bone, mm out from it and along it; and how far off each may be
struct Worn { int bone; double round, out, along, round_, tilt_, along_, out_; }; static const Worn RING{1, 180, 9, 0, 15, 15, 8, 2}, NAIL{2, 0, 8, 4, 10, 10, 2, 1}; static Worn WORN = RING;
extern "C" void worn(int nail) { WORN = nail ? NAIL : RING; }
// a magnet on its bone
template <class T, class G> static void ring(const V3<T> &start, const V3<T> &tan, const V3<T> &normal, const V3<T> &lateral, const T &len, const Body<T> &w, const G &u, int f, V3<T> &c, V3<T> &ax) {
  T an = (u(TURN + f) * (WORN.round_ / R3) + WORN.round) * RAD, inc = u(TILT + f) * (WORN.tilt_ / R3 * RAD); V3<T> rad = normal * cos(an) + lateral * sin(an); c = start + tan * (len * .5 + (u(SLIDE + f) * (WORN.along_ / R3) + WORN.along) * .001) - rad * ((u(RADIUS + f) * (WORN.out_ / R3) + WORN.out) * w.fingers * .001); ax = (rad * cos(inc) + tan * sin(inc)) * -1.; }
static void joints(double b, double a[3]) { double p = 4 + 66 * b, q = 5 + 76 * b; a[0] = p * RAD; a[1] = (p + q) * RAD; a[2] = (p + q + .64 * q) * RAD; }
template <class T, class G> static void finger(double b, int f, const Body<T> &w, const G &u, V3<T> &c, V3<T> &ax) {
  int k = f - 1; double a[3]; joints(b, a); T yaw = (u(FAN_ + 1 + k) * (4 / R3) + FAN[k]) * RAD, s = sin(yaw), co = cos(yaw), l = w.fingers * (1. + u(DIGIT + f) * (.06 / R3)); double c0 = std::cos(a[0]), s0 = std::sin(a[0]), c1 = std::cos(a[1]), s1 = std::sin(a[1]);
  V3<T> t0{s * c0, co * c0, T(s0)}, t1{s * c1, co * c1, T(s1)}, root{w.size.x * ROOTS[k][0], w.size.y * ROOTS[k][1], w.size.z * ROOTS[k][2]}, start = root + t0 * (l * (1. + u(BONE + 3 + 3 * k) * (.04 / R3)) * LEN[k][0]); T l1 = l * (1. + u(BONE + 4 + 3 * k) * (.04 / R3)) * LEN[k][1];
  if (WORN.bone == 2) { const double c2 = std::cos(a[2]), s2 = std::sin(a[2]); ring(start + t1 * l1, V3<T>{s * c2, co * c2, T(s2)}, V3<T>{s * -s2, co * -s2, T(c2)}, V3<T>{co, s * -1., T(0.)}, l * (1. + u(BONE + 5 + 3 * k) * (.04 / R3)) * LEN[k][2], w, u, f, c, ax); return; }
  ring(start, t1, V3<T>{s * -s1, co * -s1, T(c1)}, V3<T>{co, s * -1., T(0.)}, l1, w, u, f, c, ax); }

// the thumb goes along its path until it no longer passes through the fingers or the palm. simcap-ladder-net.py's tables bend one finger at a time with the others half bent, so a bent finger
// that pushes the half-bent thumb aside carries that change with it, and so it is here
struct Fingers { V3<double> p[4][4], mid[4][3]; double half[4][3]; };        // the joints, and each bone's middle and half its length
template <class G> static Fingers bent(const Body<double> &w, const G &u, int which = -1, double b = .5) { Fingers o; for (int k = 0; k < 4; k++) { double a[3]; joints(k == which ? b : .5, a); double yaw = (u(FAN_ + 1 + k) * (4 / R3) + FAN[k]) * RAD, l = w.fingers * (1 + u(DIGIT + k + 1) * (.06 / R3)); V3<double> q{w.size.x * ROOTS[k][0], w.size.y * ROOTS[k][1], 0}; o.p[k][0] = q; for (int j = 0; j < 3; j++) { double e = l * LEN[k][j] * (1 + u(BONE + 3 + 3 * k + j) * (.04 / R3)); q = q + V3<double>{std::sin(yaw) * std::cos(a[j]), std::cos(yaw) * std::cos(a[j]), std::sin(a[j])} * e; o.mid[k][j] = (o.p[k][j] + q) * .5; o.half[k][j] = std::fabs(e) / 2; o.p[k][j + 1] = q; } } return o; }
// the point q of the way along bone j of finger k, as `bent` has it
template <class T, class G> static V3<T> along(const Body<T> &w, const G &u, int k, double b, int j, double q) { double a[3]; joints(b, a); T yaw = (u(FAN_ + 1 + k) * (4 / R3) + FAN[k]) * RAD, s = sin(yaw), c = cos(yaw), l = w.fingers * (1. + u(DIGIT + k + 1) * (.06 / R3)); V3<T> p{w.size.x * ROOTS[k][0], w.size.y * ROOTS[k][1], T(0.)};
  for (int i = 0; i <= j; i++) { T e = l * LEN[k][i] * (1. + u(BONE + 3 + 3 * k + i) * (.04 / R3)); if (i == j) e = e * q; p = p + V3<T>{s * std::cos(a[i]), c * std::cos(a[i]), T(std::sin(a[i]))} * e; } return p; }
static inline double cl(double x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
static double gap(const V3<double> &a, const V3<double> &b, const V3<double> &c, const V3<double> &d, double *S_ = nullptr, double *T_ = nullptr) {
  V3<double> u = b - a, v = d - c, w = a - c; double A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), den = A * C - B * B, s = den > 1e-14 ? cl((B * E - C * D) / den) : 0, t = (B * s + E) / C; s = t < 0 ? cl(-D / A) : t > 1 ? cl((B - D) / A) : s; t = cl(t); V3<double> r = w + u * s - v * t; if (S_) *S_ = s, *T_ = t; return std::sqrt(dot(r, r)); }
static double ease2(double v, double a, double b) { double t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); }
static Dual ease2(const Dual &v, double a, double b) { double t = cl((v.v - a) / (b - a)); return chain(v, t * t * (3 - 2 * t), 6 * t * (1 - t) / (b - a)); }
template <class T> struct Thumb { V3<T> m, nn, p1, p2, p3, t2, normal; T len; };
template <class T, class G> static Thumb<T> thumb_at(double b, const T &k, const Body<T> &w, const G &u) {
  double n = 12 + 45 * b, ip = 5 + 58 * b, pr = (42 + .6 * 17 + .5 * n) * RAD, mcp = .8 * n, cp = std::cos(pr), sp = std::sin(pr); Thumb<T> o; T sw = (k * 30. + (40 - .55 * n) - u(FAN_) * (4 / R3)) * RAD, ab = (k * 20. + (8 + .6 * 17)) * RAD, r = (1. - k * .5) * RAD, ca = cos(ab), h = ca, g = 1. + u(DIGIT) * (.06 / R3);
  T sa = sin(ab), ss = sin(sw), cs = cos(sw); o.m = {ss * ca * -1., cs * ca, sa}; T ih = inv(h); V3<T> n0{o.m.x * sa * ih * -1., o.m.y * sa * ih * -1., h}, to{o.m.y * ih * -1., o.m.x * ih, T(0.)}; double flip = (*(double *)&to.x) < 0 ? -1 : 1; o.nn = n0 * cp + to * (sp * flip);
  T f1 = r * mcp, f2 = r * (mcp + ip), c1 = cos(f1), s1 = sin(f1), c2 = cos(f2), s2 = sin(f2); T l0 = w.palm * g * (1. + u(BONE) * (.04 / R3)) * TLEN[0], l1 = w.fingers * g * (1. + u(BONE + 1) * (.04 / R3)) * TLEN[1]; o.len = w.fingers * g * (1. + u(BONE + 2) * (.04 / R3)) * TLEN[2];
  V3<T> cmc{w.size.x * CMC[0], w.size.y * CMC[1], w.size.z * CMC[2]}; o.p1 = cmc + o.m * l0; o.p2 = o.p1 + (o.m * c1 + o.nn * s1) * l1; o.t2 = o.m * c2 + o.nn * s2; o.p3 = o.p2 + o.t2 * o.len; o.normal = o.nn * c2 - o.m * s2; return o; }
struct Touch { int kind = -1, seg = 0, f = 0, j = 0; double worst = 1; };      // the nearest thing to the thumb: a finger's bone, or the palm
template <class G> static Touch touch(double b, double k, const Body<double> &w, const G &u, const Fingers &F, int only = -1, double bar = 1) {
  Thumb<double> o = thumb_at<double>(b, k, w, u); Touch r; V3<double> t[3] = {o.p1, o.p2, o.p3}; double fg = .017 * w.fingers, pg = .024 * w.palm * w.thick;
  // a bone whose middle is too far off to be the nearest is not looked at more closely. only: just this finger
  V3<double> mid[2] = {(t[0] + t[1]) * .5, (t[1] + t[2]) * .5}; double half[2] = {std::sqrt(dot(t[1] - t[0], t[1] - t[0])) / 2, std::sqrt(dot(t[2] - t[1], t[2] - t[1])) / 2}; if (only >= 0) r.worst = bar;
  for (int f = only < 0 ? 0 : only; f < (only < 0 ? 4 : only + 1); f++) for (int s = 0; s < 2; s++) for (int j = 0; j < 3; j++) { double reach = r.worst + fg + half[s] + F.half[f][j]; V3<double> v = mid[s] - F.mid[f][j]; if (reach <= 0 || dot(v, v) >= reach * reach) continue; double g = gap(t[s], t[s + 1], F.p[f][j], F.p[f][j + 1]) - fg; if (g < r.worst) { r.kind = 0; r.seg = s; r.f = f; r.j = j; r.worst = g; } }
  if (only >= 0) return r;
  V3<double> q[5] = {t[0], t[1], t[2], (t[0] + t[1]) * .5, (t[1] + t[2]) * .5}; for (int i = 0; i < 5; i++) { double x = q[i].x / w.size.x, y = q[i].y / w.size.y, g = q[i].z - pg * ease2(x, -.040, -.032) * (1 - ease2(x, .034, .042)) * ease2(y, -.008, 0) * (1 - ease2(y, .062, .070)); if (g < r.worst) { r.kind = 1; r.seg = i; r.f = r.j = 0; r.worst = g; } } return r; }

// the magnet's field at r from it, its axis ax: a point's and three corrections for its size
template <class T> struct Poly; static inline void shape(double t, double q, double &G, double &Gt, double &Gq, double &H, double &Ht, double &Hq) {
  double a3 = C3 / 2, a5 = C5 / 8, a7 = C7 / 16, g3 = 15 * t - 3, g5 = (315 * t - 210) * t + 15, g7 = ((3003 * t - 3465) * t + 945) * t - 35, h3 = -35 * t + 15, h5 = (-693 * t + 630) * t - 105, h7 = ((-6435 * t + 9009) * t - 3465) * t + 315;
  G = 1 + q * (a3 * g3 + q * (a5 * g5 + q * a7 * g7)); Gq = a3 * g3 + q * (2 * a5 * g5 + 3 * q * a7 * g7); Gt = q * (a3 * 15 + q * (a5 * (630 * t - 210) + q * a7 * ((9009 * t - 6930) * t + 945))); H = -3 + q * (a3 * h3 + q * (a5 * h5 + q * a7 * h7)); Hq = a3 * h3 + q * (2 * a5 * h5 + 3 * q * a7 * h7); Ht = q * (a3 * -35 + q * (a5 * (-1386 * t + 630) + q * a7 * ((-19305 * t + 18018) * t - 3465))); }
static inline Dual two(const Dual &a, const Dual &b, double f, double fa, double fb) { Dual r; r.v = f; EACH r.d[i] = fa * a.d[i] + fb * b.d[i]; return r; }
static inline double two(double, double, double f, double, double) { return f; }
static inline double val(double x) { return x; } static inline double val(const Dual &x) { return x.v; }
// Closer than CLOSE the corrections no longer do and the disc is taken as the simulator has it, 120 small magnets (5 rings of 12, two deep). The field lies in the plane through the disc's axis: `along` the axis
// and `out` from it (a metre), u along and s the square of the distance; its twelve sides are smoothed over
constexpr double CLOSE = .013; struct Discs { double x[240], y[240], z[240]; Discs() { int n = 0; for (int i = 0; i < 5; i++) for (int a = 0; a < 24; a++) for (int e = -1; e < 2; e += 2) { double r = .003 * std::sqrt((i + .5) / 5), at = (a + .25) * M_PI / 12; x[n] = r * std::cos(at); y[n] = r * std::sin(at); z[n++] = e * .0015 / R3; } } };
static void close(double u, double s, double &along, double &out) { static const Discs d; double w = std::sqrt(std::max(1e-12, s - u * u)), A = 0, O = 0; for (int i = 0; i < 240; i++) { double x = w - d.x[i], z = u - d.z[i], q = 1 / (x * x + d.y[i] * d.y[i] + z * z), q3 = q * std::sqrt(q), a = 3 * z * q; A += q3 * (a * z - 1); O += q3 * a * x; } along = A * POWER / 240; out = O * POWER / 240 / w; along -= u * out; }
static inline double pair(double, double, double f, double, double) { return f; } static inline Dual pair(const Dual &a, const Dual &b, double f, double fa, double fb) { return two(a, b, f, fa, fb); }
template <class T> static V3<T> field(const V3<T> &r, const V3<T> &ax) {
  { T u = dot(r, ax), s = dot(r, r); const double u0 = val(u), s0 = val(s); if (s0 < CLOSE * CLOSE) { double A, O, a[4] = {}, o[4] = {}; close(u0, s0, A, O); if (!std::is_same<T, double>::value) { const double h = 1e-6, k = 2e-8; close(u0 + h, s0, a[0], o[0]); close(u0 - h, s0, a[1], o[1]); close(u0, s0 + k, a[2], o[2]); close(u0, s0 - k, a[3], o[3]); a[0] = (a[0] - a[1]) / 2 / h; o[0] = (o[0] - o[1]) / 2 / h; a[2] = (a[2] - a[3]) / 2 / k; o[2] = (o[2] - o[3]) / 2 / k; }
      return ax * pair(u, s, A, a[0], a[2]) + r * pair(u, s, O, o[0], o[2]); } }
  T u = dot(r, ax), q = inv(dot(r, r)), t = u * u * q; double G, Gt, Gq, H, Ht, Hq; shape(val(t), val(q), G, Gt, Gq, H, Ht, Hq); T i3 = q * sqrt(q) * POWER, g = two(t, q, G, Gt, Gq) * i3, h = two(t, q, H, Ht, Hq) * i3 * q * u; return ax * (g * -1.) + r * (h * -1.); }

// The simulator moves the thumb aside in small steps and stops when less than .2 mm of it is still inside, so where it stops jumps about by that much as the set-up changes. Here it slides smoothly, to just .1 mm inside,
// and readings are taken to be off by what SOFT (m, one spread) of the thumb's way makes. 0: the simulator's own steps, for checks
static double SOFT = .7e-4; constexpr double DEEP = 1e-4;
struct World { int m; double spread; const double *tab, *mid, *gyro = nullptr; int free() const { return tab ? (gyro ? ROOM : 0) : P; } int N() const { return MV + free(); } };   // m readings; tab [5][KN][m], mid [m] when the set-up is told; gyro [T][3], deg/s, when there is an Earth field. How many of its numbers are to be found, and with those of the movement
// One set-up, and what each finger adds to the reading at each knot of its bend, with how that changes with the set-up: worked out when first asked for, and kept.
// Between knots readings go in a straight line, as in simcap-ladder-net.py's tables
struct Place {
  struct Slope { double own[6][K], all[6][P]; bool pushed; };     // how the finger's own ring moves the reading, by the numbers it depends on; and how the thumb pushed aside does, by all of them
  struct Aside { double k, sd, to[P]; int n; double way[25], worst[25]; bool met[4]; };                           // how far the thumb is pushed aside, how unsure that is, and how it changes with the set-up
  World W; double u[P]; Body<double> w0; Fingers half; Aside rest; bool drawn[5], easy; Body<Dual> w[5]; int at[5][K], where[5][P]; char has[5][KN]; double v[5][KN][6], soft[5][KN][6]; Slope d[5][KN];
  double g(int k) const { return std::min(3., std::max(-3., u[k])) * W.spread; }
  bool fresh; void go(const World &W_, const double *u_) { if (!fresh) return; fresh = false; W = W_; std::memset(has, 0, sizeof has); if (W.tab) return; std::memcpy(u, u_, sizeof u); auto f = [&](int k) { return g(k); }; w0 = body<double>(f, W.spread); half = bent(w0, f); std::fill(drawn, drawn + 5, false); rest = settle(.5, half, -1, .5, false); easy = true; }
  Dual gd(int f, int q) const { Dual x(g(q)); if (where[f][q] >= 0) x.d[where[f][q]] = W.spread; return x; }
  const Body<Dual> &about(int f) { if (!drawn[f]) { drawn[f] = true; own(f, at[f]); std::fill(where[f], where[f] + P, -1); for (int q = 0; q < K; q++) where[f][at[f][q]] = q; w[f] = body<Dual>([&](int q) { return gd(f, q); }, W.spread); } return w[f]; }
  void add0(const V3<double> &c, const V3<double> &ax, double sign, double *out) const { for (int s = 0; s < W.m / 3; s++) { V3<double> B = w0.D.on(field(w0.site[s] - c, ax)); out[3 * s] += sign * B.x; out[3 * s + 1] += sign * B.y; out[3 * s + 2] += sign * B.z; } }
  void add(const Body<Dual> &b, const V3<Dual> &c, const V3<Dual> &ax, double sign, double *out, double to[6][K]) const { for (int s = 0; s < W.m / 3; s++) { V3<Dual> B = b.D.on(field(b.site[s] - c, ax)); const Dual *z[3] = {&B.x, &B.y, &B.z}; for (int j = 0; j < 3; j++) { out[3 * s + j] += sign * z[j]->v; for (int q = 0; q < K; q++) to[3 * s + j][q] += sign * z[j]->d[q]; } } }
  // how deep the thumb bent x, gone k of its way aside, is in whatever is nearest, and how that changes with every number of the set-up; bending: the finger that is not half bent but bx
  double deep(double x, double k, const Fingers &F, int bending, double bx, double *to) {
    auto g0 = [&](int q) { return g(q); }; const Body<Dual> &b = about(0); auto g1 = [&](int q) { return gd(0, q); }; Touch t = touch(x, k, w0, g0, F); auto o = thumb_at<Dual>(x, Dual(k), b, g1); V3<Dual> p[3] = {o.p1, o.p2, o.p3}; Dual worst; std::fill(to, to + P, 0.);
    if (t.kind == 0) { V3<double> a{p[t.seg].x.v, p[t.seg].y.v, p[t.seg].z.v}, e{p[t.seg + 1].x.v, p[t.seg + 1].y.v, p[t.seg + 1].z.v}; double s, q; gap(a, e, F.p[t.f][t.j], F.p[t.f][t.j + 1], &s, &q); const double fb = t.f == bending ? bx : .5; V3<Dual> z = p[t.seg] * (1 - s) + p[t.seg + 1] * s - along<Dual>(b, g1, t.f, fb, t.j, q); worst = sqrt(dot(z, z)) - b.fingers * .017;
      const double far = std::sqrt(z.x.v * z.x.v + z.y.v * z.y.v + z.z.v * z.z.v); for (int n : {DIGIT + t.f + 1, BONE + 3 + 3 * t.f, BONE + 4 + 3 * t.f, BONE + 5 + 3 * t.f, FAN_ + 1 + t.f}) { V3<double> h[2]; for (int e2 = 0; e2 < 2; e2++) h[e2] = along<double>(w0, [&](int i) { return g(i) + (i == n ? (e2 ? -1e-3 : 1e-3) : 0); }, t.f, fb, t.j, q); to[n] -= (z.x.v * (h[0].x - h[1].x) + z.y.v * (h[0].y - h[1].y) + z.z.v * (h[0].z - h[1].z)) / far / 2e-3 * W.spread; } }
    else { V3<Dual> z = t.seg < 3 ? p[t.seg] : (p[t.seg - 3] + p[t.seg - 2]) * .5; Dual u = z.x * inv(b.size.x), v = z.y * inv(b.size.y); worst = z.z - b.palm * b.thick * .024 * (ease2(u, -.040, -.032) * (1. - ease2(u, .034, .042)) * ease2(v, -.008, 0) * (1. - ease2(v, .062, .070))); }     // the palm slopes away at its edges
    for (int q = 0; q < K; q++) to[at[0][q]] += worst.d[q]; return t.worst; }
  Aside settle(double x, const Fingers &F, int bending, double bx, bool slopes) {
    Aside a; a.k = a.sd = 0; a.n = 0; std::fill(a.to, a.to + P, 0.); std::fill(a.met, a.met + 4, false); auto g0 = [&](int q) { return g(q); }; auto in = [&](double k) { Touch t = touch(x, k, w0, g0, F); if (!t.kind) a.met[t.f] = true; if (a.n < 25) { a.way[a.n] = k; a.worst[a.n] = t.worst; } a.n++; return t.worst; }; auto rise = [&](double k) { return (in(k + 1e-4) - in(k - 1e-4)) / 2e-4; };
    double way[21], worst = in(0), one = .06 * w0.palm; int n = 0; way[0] = 0; while (n < 20 && -worst > .0002) { way[n + 1] = std::min(1., way[n] - worst / one); worst = in(way[++n]); } a.k = way[n]; if (!n) return a;
    double d = a.k < 1 ? rise(a.k) : 0;
    if (worst > -.0002 && worst < .00005 && d > .01) {         // it has settled: it goes on just touching whatever the set-up
      if (SOFT > 0) { double k = a.k; double left = worst + DEEP; for (int i = 0; i < 4 && std::fabs(left) > .02 * DEEP; i++) { k -= left / d; left = in(k) + DEEP; } if (std::fabs(left) < .3 * DEEP && k > 0 && std::fabs(k - a.k) * d < 4 * DEEP) { a.k = k; if (slopes) d = std::max(.01, rise(k)); } a.sd = SOFT / d; }
      if (slopes) { deep(x, a.k, F, bending, bx, a.to); for (double &v : a.to) v /= -d; } }
    else if (slopes && a.k < 1) {                               // it has not, or has sprung clear: as far as the steps took it, whatever that is
      double to[P]; const double grow = .13 / R3 * W.spread; for (int i = 0; i < n; i++) { double w = deep(x, way[i], F, bending, bx, to), r = i ? rise(way[i]) : (in(1e-4) - w) / 1e-4; for (int q = 0; q < P; q++) a.to[q] -= (to[q] + r * a.to[q]) / one; a.to[PALM] += w / one / w0.palm * grow; }
      double most = 0; for (double v : a.to) most = std::max(most, std::fabs(v)); if (most > 6) { for (double &v : a.to) v *= 6 / most; } }
    return a; }
  void thumb(double x, const Aside &a, double sign, double *out, double *soft, double (*own)[K], double (*all)[P]) {       // what the thumb bent x and pushed aside adds to the reading
    auto g0 = [&](int q) { return g(q); }; auto at_ = [&](double k, double s, double *to) { V3<double> c, ax; auto o = thumb_at<double>(x, k, w0, g0); ring(o.p2, o.t2, o.normal, cross(o.m, o.nn), o.len, w0, g0, 0, c, ax); add0(c, ax, s, to); };
    double by[6] = {}; if (a.k > 0) { at_(a.k + 1e-4, sign / 2e-4, by); at_(a.k - 1e-4, -sign / 2e-4, by); for (int j = 0; j < W.m; j++) soft[j] += by[j] * by[j] * a.sd * a.sd; } if (!own && !all) { at_(a.k, sign, out); return; }
    const Body<Dual> &b = about(0); auto g1 = [&](int q) { return gd(0, q); }; double to[6][K] = {}; V3<Dual> c, ax; auto o = thumb_at<Dual>(x, Dual(a.k), b, g1); ring(o.p2, o.t2, o.normal, cross(o.m, o.nn), o.len, b, g1, 0, c, ax); add(b, c, ax, sign, out, to);
    for (int j = 0; j < W.m; j++) { if (own) std::memcpy(own[j], to[j], sizeof to[j]); else for (int q = 0; q < K; q++) all[j][at[0][q]] += to[j][q]; for (int q = 0; q < P; q++) all[j][q] += by[j] * a.to[q]; } }
  const double *knot(int k, int i, bool slopes) {
    if (W.tab) return W.tab + (k * KN + i) * W.m; double *out = v[k][i]; if (has[k][i] > slopes) return out; has[k][i] = 1 + slopes; std::fill(out, out + 6, 0.); double *soft_ = soft[k][i]; std::fill(soft_, soft_ + 6, 0.); auto g0 = [&](int q) { return g(q); }; double x = i / (KN - 1.); Slope &s = d[k][i]; if (slopes) { std::memset(&s, 0, sizeof s); }
    if (!k) { Aside a = settle(x, half, -1, .5, slopes); s.pushed = a.k > 0; thumb(x, a, 1, out, soft_, slopes ? s.own : nullptr, slopes ? s.all : nullptr); return out; }
    if (slopes) { const Body<Dual> &b = about(k); V3<Dual> c, ax; finger(x, k, b, [&](int q) { return gd(k, q); }, c, ax); add(b, c, ax, 1, out, s.own); } else { V3<double> c, ax; finger(x, k, w0, g0, c, ax); add0(c, ax, 1, out); }
    Fingers F = bent(w0, g0, k - 1, x); bool same = !rest.met[k - 1] && rest.n <= 25; for (int e = 0; e < rest.n && same; e++) same = touch(.5, rest.way[e], w0, g0, F, k - 1, rest.worst[e]).kind < 0; if (same) return out;      // it comes nowhere near the thumb
    Aside a = settle(.5, F, k - 1, x, slopes); if (a.k != rest.k) { if (slopes && easy) { easy = false; rest = settle(.5, half, -1, .5, true); } s.pushed = true; thumb(.5, a, 1, out, soft_, nullptr, slopes ? s.all : nullptr); thumb(.5, rest, -1, out, soft_, nullptr, slopes ? s.all : nullptr); } return out; }
};
// Earth's field in a room as the turning puck feels it. The puck does not know the field, nor its gyro's steady error; the first is said as the puck feels it at the first reading. turn: how the puck has turned since,
// by the gyro less that error; by: what each degree a second of error has turned it by (radians, in the first reading's axes)
constexpr double FIELD = 35, ERROR = .35;                      // one spread of each: uT, deg/s
struct Room { double e[3]; int n = 0; vector<double> turn, by;
  void upto(const double *gyro, int T) { turn.resize(9 * T); by.resize(9 * T); if (!n) { for (int i = 0; i < 9; i++) turn[i] = i % 4 ? 0 : 1, by[i] = 0; n = 1; }
    for (; n < T; n++) { const double *a = &turn[9 * n - 9]; double *b = &turn[9 * n], h = RAD / 25, x = (gyro[3 * n] - e[0]) * h, y = (gyro[3 * n + 1] - e[1]) * h, z = (gyro[3 * n + 2] - e[2]) * h, q = x * x + y * y + z * z, s = 1 - q / 6 * (1 - q / 20 * (1 - q / 42)), c = .5 - q / 24 * (1 - q / 30 * (1 - q / 56));
      const double M[9] = {1 - c * (y * y + z * z), c * x * y + s * z, c * x * z - s * y, c * x * y - s * z, 1 - c * (x * x + z * z), c * y * z + s * x, c * x * z + s * y, c * y * z - s * x, 1 - c * (x * x + y * y)};
      for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { b[3 * i + j] = M[3 * i] * a[j] + M[3 * i + 1] * a[3 + j] + M[3 * i + 2] * a[6 + j]; } for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) by[9 * n + 3 * i + j] = by[9 * n - 9 + 3 * i + j] + h / 2 * (a[3 * j + i] + b[3 * j + i]); } }
  void add(int t, const double *u, int m, double *r, double *H) const { const double *Q = &turn[9 * t], *A = &by[9 * t], E[3] = {FIELD * u[0], FIELD * u[1], FIELD * u[2]}; for (int j = 0; j < 3; j++) { const double *q = Q + 3 * j, v = q[0] * E[0] + q[1] * E[1] + q[2] * E[2], x[3] = {q[2] * E[1] - q[1] * E[2], q[0] * E[2] - q[2] * E[0], q[1] * E[0] - q[0] * E[1]};
      for (int s = j; s < m; s += 3) { r[s] += v; if (H) for (int i = 0; i < 3; i++) { H[s * S + i] = FIELD * q[i]; H[s * S + 3 + i] = ERROR * (x[0] * A[i] + x[1] * A[3 + i] + x[2] * A[6 + i]); } } } } };
// the last few set-ups looked at, so that what was worked out for them is not worked out again; one of them can be held on to
struct Places { Room rooms[4]; int turn_ = 0; const Room *room(const World &W, const double *u, int T) { if (!W.gyro) return nullptr; const double e[3] = {ERROR * u[DRIFT], ERROR * u[DRIFT + 1], ERROR * u[DRIFT + 2]}; Room *r = nullptr; for (Room &q : rooms) if (q.n && !std::memcmp(q.e, e, sizeof e)) r = &q; if (!r) { r = &rooms[turn_ = (turn_ + 1) % 4]; r->n = 0; std::memcpy(r->e, e, sizeof e); } if (r->n < T) r->upto(W.gyro, T); return r; }
  vector<Place> v; long now = 0, used[5] = {}; int held = -1, last = -1; Places() : v(5) { for (Place &p : v) p.fresh = true; }
  Place &at(const World &W, const double *u) { int k = -1; if (W.tab) k = 0; else for (int i = 0; i < 5; i++) if (!v[i].fresh && !std::memcmp(v[i].u + ROOM, u + ROOM, (P - ROOM) * sizeof *u)) k = i; if (k < 0) { for (int i = 0; i < 5; i++) if (i != held && (k < 0 || used[i] < used[k])) k = i; v[k].fresh = true; } v[k].go(W, u); used[k] = ++now; last = k; return v[k]; } };
static inline double within(double x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

// the reading of bends b, and how far off it may be for want of knowing just where the thumb is (its square, more than the noise); Hb: how it changes with each bend; Hs: how it changes with each number of the set-up (or not, if null)
static void feel(Place &p, const double *b, double *r, double *Hb, double *Hs, double *off) {
  int m = p.W.m; if (Hs) std::fill(Hs, Hs + m * P, 0.); for (int j = 0; j < m; j++) { r[j] = p.W.tab ? p.W.mid[j] : 0; off[j] = 0; }
  for (int k = 0; k < 5; k++) { double x = within(b[k]) * (KN - 1); int i = std::min((int)x, KN - 2); double f = x - i; const double *lo = p.knot(k, i, Hs), *hi = p.knot(k, i + 1, Hs); for (int j = 0; j < m; j++) { r[j] += lo[j] + (hi[j] - lo[j]) * f; Hb[j * 5 + k] = (hi[j] - lo[j]) * (KN - 1); } if (!p.W.tab) for (int j = 0; j < m; j++) off[j] += p.soft[k][i][j] * (1 - f) + p.soft[k][i + 1][j] * f;
    if (Hs) for (int e = 0; e < 2; e++) { const Place::Slope &s = p.d[k][i + e]; double share = e ? f : 1 - f; for (int j = 0; j < m; j++) { for (int q = 0; q < K; q++) Hs[j * P + p.at[k][q]] += share * s.own[j][q]; if (s.pushed) for (int q = 0; q < P; q++) Hs[j * P + q] += share * s.all[j][q]; } } } }

// a small symmetric V [m,m] as L times itself, and the log of its determinant; false if it is no longer one that can be. And e divided by it
static bool chol(const double *V, int m, double *L, double &ld) { ld = 0; for (int i = 0; i < m; i++) for (int j = 0; j <= i; j++) { double s = V[i * m + j]; for (int k = 0; k < j; k++) s -= L[i * m + k] * L[j * m + k]; if (i == j) { if (!(s > 0)) return false; L[i * m + i] = std::sqrt(s); ld += std::log(s); } else L[i * m + j] = s / L[j * m + j]; } return true; }
static void solve(const double *L, int m, double *e) { for (int i = 0; i < m; i++) { for (int k = 0; k < i; k++) e[i] -= L[i * m + k] * e[k]; e[i] /= L[i * m + i]; } for (int i = m; i--;) { for (int k = i + 1; k < m; k++) e[i] -= L[k * m + i] * e[k]; e[i] /= L[i * m + i]; } }

// A finger's movement is a run of strokes: from where it rests, one smooth reach of D, begun o readings before reading `at` and lasting exp(lam) seconds; then it stays there until the next.
// The state is, for the five fingers in turn, where the stroke began, D, o, lam; and then the set-up. What is usual: any end from open to closed, a quarter of a second to a second long
constexpr int MOST = 34; constexpr double REST2 = 1e-7, PACE = -.693, PACE2 = .4 * .4, WHEN2 = 1.5 * 1.5, REACH2 = 1, MID2 = .3 * .3, EDGE2 = 1e-4;
struct Stroke { int at; double x0, D, o, lam; };
// how much of a stroke is done, and how the bend changes with its four numbers
static double done(double D, double o, double lam, int since, double g[4]) { double rho = std::exp(-lam) / 25, u = (since + o) * rho, E = u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 + u * (-15 + 6 * u)), s = u <= 0 || u >= 1 ? 0 : 30 * u * u * (1 - u) * (1 - u); g[0] = 1; g[1] = E; g[2] = D * s * rho; g[3] = -D * s * u; return E; }

// One account of the session so far: which finger set off when, and with which set-up. sh and st are where the straight lines are drawn; x, C what is then known now, after the last reading;
// xc, Cc, curc, ec what was known before reading c, so that only the readings since need going over again
struct Story { int ns[5]; Stroke st[5][MOST]; double sh[P]; int c, curc[5]; double xc[S], Cc[S][S], ec; double x[S], C[S][S], e, odd, amiss; };       // odd, amiss: how much it misses the last 6 readings, and the last 60, by (about .7 if it is right)
// what an earlier session taught about the set-up, and how sure of it (all 55 numbers together), if there was one
static double TAUGHT[P][P], LAST[P], LASTC[P][P]; static bool taught_ = false;
static void afresh(Story &a, const double *mean, const double *cov, int free) { a.c = 0; a.ec = 0; std::fill(a.curc, a.curc + 5, -1); std::memset(a.xc, 0, sizeof a.xc); std::memset(a.Cc, 0, sizeof a.Cc); for (int k = 0; k < 5; k++) a.Cc[k][k] = REST2; for (int k = 0; k < free; k++) { a.xc[MV + k] = mean[k]; a.Cc[MV + k][MV + k] = cov[k]; } if (taught_ && free == P) for (int i = ROOM; i < P; i++) for (int j = ROOM; j < P; j++) a.Cc[MV + i][MV + j] = TAUGHT[i][j]; }

struct Line { double r[6], off[6], H[6][S]; };                         // the reading at some point, and how it changes
static void line(Place &p, const double *x, const int *since, Line &l, const Room *room, int t) {
  double b[5], G[5][4], hb[30], hs[6 * P]; for (int k = 0; k < 5; k++) b[k] = x[k] + x[5 + k] * done(x[5 + k], x[10 + k], x[15 + k], since[k], G[k]);
  const World &W = p.W; feel(p, b, l.r, hb, W.tab ? nullptr : hs, l.off); for (int j = 0; j < W.m; j++) { for (int k = 0; k < 5; k++) for (int q = 0; q < 4; q++) l.H[j][5 * q + k] = hb[j * 5 + k] * G[k][q]; if (!W.tab) std::memcpy(l.H[j] + MV, hs + j * P, sizeof(double) * P); } if (room) room->add(t, x + MV, W.m, l.r, l.H[0] + MV); }

// a ring almost touching a sensor reads tens of thousands of uT, and the straight lines drawn are not good to .5 of those; closer still, the simulator's magnet has twelve sides
// a reading given as 1e9 is missing, and may be anything
static inline double rough(double y) { if (y > 9e8) return 1e24; double a = std::fabs(y) / 65000, b = 2 * a * a * a * a; return y * y * 1e-8 * (1 + b * b); }
// for a hand that is not quite the one believed in: what is allowed for besides, as a share (squared) of all that this sensor reads
static double SHARE2 = 0;
static inline double unlike(const double *y, int j) { if (SHARE2 == 0) return 0; const double *q = y + j - j % 3; return SHARE2 * (q[0] * q[0] + q[1] * q[1] + q[2] * q[2]); }

// a Kalman filter's correction of x, C by reading y, the line being drawn at `at`; returns how well it was foreseen (log)
struct Fix { double HC[6][S], L[36], s[6], off; };
static double correct(const Line &l, const double *y, const double *at, double *x, double C[S][S], int m, int N, double noise2, Fix &f) {
  double V[36], e[6], d, Li[6][S]; for (int j = 0; j < m; j += 3) { double *h0 = f.HC[j], *h1 = f.HC[j + 1], *h2 = f.HC[j + 2]; std::fill(h0, h0 + S, 0.); std::fill(h1, h1 + S, 0.); std::fill(h2, h2 + S, 0.);   // three at a time, which is quicker
    for (int k = 0; k < N; k++) { const double a = l.H[j][k], b = l.H[j + 1][k], g = l.H[j + 2][k], *q = C[k]; if (a != 0 || b != 0 || g != 0) for (int c = 0; c < N; c++) { h0[c] += a * q[c]; h1[c] += b * q[c]; h2[c] += g * q[c]; } } }
  for (int j = 0; j < m; j++) { e[j] = y[j] - l.r[j]; for (int k = 0; k < N; k++) e[j] -= l.H[j][k] * (x[k] - at[k]); for (int q = 0; q < m; q++) { double v = j == q ? noise2 + rough(y[j]) + unlike(y, j) + l.off[j] : 0; for (int k = 0; k < N; k++) v += f.HC[j][k] * l.H[q][k]; V[j * m + q] = v; } }
  if (!chol(V, m, f.L, d)) return -1e300; std::memcpy(f.s, e, sizeof e); solve(f.L, m, f.s); f.off = 0; for (int j = 0; j < m; j++) f.off += f.s[j] * e[j];
  for (int j = 0; j < m; j++) { for (int c = 0; c < N; c++) { x[c] += f.HC[j][c] * f.s[j]; double s = f.HC[j][c]; for (int k = 0; k < j; k++) s -= f.L[j * m + k] * Li[k][c]; Li[j][c] = s / f.L[j * m + j]; } }
  for (int j = 0; j < m; j += 3) for (int c = 0; c < N; c++) { const double a = Li[j][c], b = Li[j + 1][c], g = Li[j + 2][c]; double *q = C[c]; for (int k = 0; k < N; k++) q[k] -= a * Li[j][k] + b * Li[j + 1][k] + g * Li[j + 2][k]; } for (int c = 0; c < N; c++) if (C[c][c] < 1e-11) C[c][c] = 1e-11; return -.5 * (f.off + d); }

struct Kept { double H[6][S]; Fix f; }; struct Pin { int k; double G[S], v, e; }; struct Turn { int t, k, j, pin, pins; double x[4], C[4][S], g[4]; };
struct Mark { int c, curc[5]; double xc[S], Cc[S][S], ec; };     // what was known before reading c
struct Work { vector<int> want; vector<Mark> marks; vector<Kept> keep; vector<Turn> turns; vector<Pin> pins; double L[S][S]; int on[S], n; double size, data, near = 0, poor = 0; };      // poor: how badly the last fit ended (over 1: badly). data: how much the readings are missed by, squares over what is allowed. size: of what the readings were allowed to miss by, half the log of its determinant, all together. near: how far one step may go, in usual spreads (0: any distance)
// where finger k's stroke ends is known to be `to`, give or take
static double pinned(double *x, double C[S][S], int N, int k, double to, double give2, Work &w) { w.pins.emplace_back(); Pin &q = w.pins.back(); int j = 5 + k; q.k = k; q.v = C[k][k] + 2 * C[k][j] + C[j][j] + give2; q.e = to - x[k] - x[j]; for (int c = 0; c < N; c++) q.G[c] = C[c][k] + C[c][j]; for (int c = 0; c < N; c++) { x[c] += q.G[c] / q.v * q.e; for (int i = 0; i < N; i++) C[c][i] -= q.G[c] * q.G[i] / q.v; } return -.5 * (q.e * q.e / q.v + std::log(q.v / give2)); }
static double outside(double to) { return to < 0 ? to : to > 1 ? to - 1 : 0; }

// how badly an account does from reading c on: what was known before, the strokes since that are unlikely, the readings missed. Also works out where each stroke begins
static void footing(Story &a, int N, Work &w) { w.n = 0; for (int k = 0; k < 5; k++) if (a.curc[k] >= 0) for (int q = 0; q < 4; q++) w.on[w.n++] = 5 * q + k; for (int i = MV; i < N; i++) w.on[w.n++] = i; for (int i = 0; i < w.n; i++) for (int j = 0; j <= i; j++) { double s = a.Cc[w.on[i]][w.on[j]] + (i == j ? 1e-10 : 0); for (int k = 0; k < j; k++) s -= w.L[i][k] * w.L[j][k]; w.L[i][j] = i == j ? std::sqrt(std::max(s, 1e-12)) : s / w.L[j][j]; } }
static double misfit(Places &all_, const World &W, const double *z, int T, Story &a, double noise2, Work &w) {
  double J = 0, data = 0, r[6], soft[6], hb[30], g[4], b[5], at[S] = {}, v[S]; int cur[5];
  for (int k = 0; k < 5; k++) { cur[k] = a.curc[k]; double x = 0; if (cur[k] >= 0) { const Stroke &s = a.st[k][cur[k]]; x = s.x0; at[k] = s.x0; at[5 + k] = s.D; at[10 + k] = s.o; at[15 + k] = s.lam; }
    for (int j = std::max(0, cur[k]); j < a.ns[k]; j++) { Stroke &s = a.st[k][j]; s.x0 = x; double to = x + s.D, out = outside(to), l = s.lam - PACE; J += out * out / EDGE2; if (j > cur[k]) J += s.D * s.D / REACH2 + (to - .5) * (to - .5) / MID2 + s.o * s.o / WHEN2 + l * l / PACE2; if (j + 1 < a.ns[k]) x += s.D * done(s.D, s.o, s.lam, a.st[k][j + 1].at - s.at, g); } }
  std::memcpy(at + MV, a.sh, sizeof a.sh); for (int i = 0; i < w.n; i++) { v[i] = at[w.on[i]] - a.xc[w.on[i]]; for (int k = 0; k < i; k++) v[i] -= w.L[i][k] * v[k]; v[i] /= w.L[i][i]; J += v[i] * v[i]; }
  Place &p = all_.at(W, a.sh); const Room *room = all_.room(W, a.sh, T); for (int t = a.c; t < T; t++) { for (int k = 0; k < 5; k++) { while (cur[k] + 1 < a.ns[k] && a.st[k][cur[k] + 1].at <= t) cur[k]++; if (cur[k] < 0) b[k] = 0; else { const Stroke &s = a.st[k][cur[k]]; b[k] = s.x0 + s.D * done(s.D, s.o, s.lam, t - s.at, g); } } feel(p, b, r, hb, nullptr, soft); if (room) room->add(t, a.sh, W.m, r, nullptr); for (int j = 0; j < W.m; j++) { double y = z[t * W.m + j], e = y - r[j], v = noise2 + rough(y) + unlike(z + t * W.m, j); const double q = e * e / (v + soft[j]); data += q; J += q + (soft[j] > 0 ? std::log1p(soft[j] / v) : 0); } }
  w.data = data; return J / 2; }

// forwards over the readings from c to T, with straight lines drawn where the account now has them. Leaves x, C, e; from reading `save` on is then all that need be gone over next time
static bool ahead(Places &all_, const World &W, const double *z, int T, Story &a, double noise2, Work &w, int save) {
  const int m = W.m, N = W.N(), c0 = a.c; int cur[5]; std::memcpy(cur, a.curc, sizeof cur); std::memcpy(a.x, a.xc, sizeof a.x); std::memcpy(a.C, a.Cc, sizeof a.C); a.e = a.ec; a.odd = a.amiss = 0; w.size = 0; w.turns.clear(); w.pins.clear(); w.marks.clear(); if ((int)w.keep.size() < T) w.keep.resize(T); Place &p = all_.at(W, a.sh); const Room *room = all_.room(W, a.sh, T);
  double at[S] = {}; std::memcpy(at + MV, a.sh, sizeof a.sh); auto draw = [&](int k) { const Stroke &s = a.st[k][cur[k]]; at[k] = s.x0; at[5 + k] = s.D; at[10 + k] = s.o; at[15 + k] = s.lam; double to = s.x0 + s.D; if (outside(to) != 0) a.e += pinned(a.x, a.C, N, k, to < 0 ? 0 : 1, EDGE2, w); };
  for (int k = 0; k < 5; k++) if (cur[k] >= 0) draw(k); int since[5]; const double usual[4] = {0, REACH2, WHEN2, PACE2}, near2 = w.near * w.near;
  if (near2 > 0) for (int i = 0; i < w.n; i++) { int c = w.on[i]; if (c < 5) continue; double G[S], v = a.C[c][c] + near2 * (c < MV ? usual[c / 5] : 1), e = (at[c] - a.x[c]) / v; std::memcpy(G, a.C[c], sizeof G); for (int j = 0; j < N; j++) { a.x[j] += G[j] * e; double s = G[j] / v; for (int k = 0; k < N; k++) a.C[j][k] -= s * G[k]; } }
  for (int t = c0; t < T; t++) {
    if (std::find(w.want.begin(), w.want.end(), t) != w.want.end()) { w.marks.emplace_back(); Mark &q = w.marks.back(); q.c = t; q.ec = a.e; std::memcpy(q.xc, a.x, sizeof a.x); std::memcpy(q.Cc, a.C, sizeof a.C); std::memcpy(q.curc, cur, sizeof cur); }
    if (t == save && t > c0) { a.c = t; a.ec = a.e; std::memcpy(a.xc, a.x, sizeof a.x); std::memcpy(a.Cc, a.C, sizeof a.C); std::memcpy(a.curc, cur, sizeof cur); }
    for (int k = 0; k < 5; k++) { if (cur[k] + 1 < a.ns[k] && a.st[k][cur[k] + 1].at <= t) { w.turns.emplace_back(); Turn &u = w.turns.back(); u.t = t; u.k = k; u.j = cur[k]; u.pin = w.pins.size(); u.g[0] = 1; u.g[1] = u.g[2] = u.g[3] = 0; double b = a.x[k];
          if (cur[k] >= 0) { const Stroke &s = a.st[k][cur[k]]; double E = done(s.D, s.o, s.lam, t - s.at, u.g); b += E * a.x[5 + k] + u.g[2] * (a.x[10 + k] - s.o) + u.g[3] * (a.x[15 + k] - s.lam); for (int q = 0; q < 4; q++) { u.x[q] = a.x[5 * q + k]; std::memcpy(u.C[q], a.C[5 * q + k], sizeof u.C[q]); } }
          auto &C = a.C; a.x[k] = b; for (int c = 0; c < N; c++) C[k][c] += u.g[1] * C[5 + k][c] + u.g[2] * C[10 + k][c] + u.g[3] * C[15 + k][c]; for (int c = 0; c < N; c++) C[c][k] += u.g[1] * C[c][5 + k] + u.g[2] * C[c][10 + k] + u.g[3] * C[c][15 + k];
          const double v[3] = {REACH2, WHEN2, PACE2}, to[3] = {0, 0, PACE}; for (int q = 1; q < 4; q++) { int i = 5 * q + k; for (int c = 0; c < N; c++) C[i][c] = C[c][i] = 0; C[i][i] = v[q - 1]; a.x[i] = to[q - 1]; if (near2 > 0) { const Stroke &s = a.st[k][cur[k] + 1]; double now = q == 1 ? s.D : q == 2 ? s.o : s.lam, f = 1 / (1 + near2); C[i][i] *= near2 * f; a.x[i] += f * (now - a.x[i]); } } pinned(a.x, C, N, k, .5, MID2, w); cur[k]++; draw(k); u.pins = w.pins.size(); }
      since[k] = cur[k] < 0 ? 0 : t - a.st[k][cur[k]].at; a.C[k][k] += REST2; }
    Line l; Kept &q = w.keep[t]; line(p, at, since, l, room, t); double e = correct(l, z + t * m, at, a.x, a.C, m, N, noise2, q.f); if (!(e > -1e299)) return false; a.e += e; w.size -= e + .5 * q.f.off; if (t >= T - 6) a.odd += q.f.off; if (t >= T - 60) a.amiss += q.f.off; std::memcpy(q.H, l.H, sizeof q.H); }
  a.odd /= std::min(6, T - c0) * m; a.amiss /= std::min(60, T - c0) * m; return std::isfinite(a.e); }

static double slow = 4, HEAT = 0, SHRINK = .3, FLOOR = .005, GROW = 2.5; static int most = 12;
// An account's strokes and set-up fitted together to the readings since c, up to `times` times over, each time with straight lines drawn about where the last fit had them and never further than helps.
// Forwards it is a Kalman filter, backwards Bryson and Frazier's smoother. False if it broke down
static bool fit(Places &all_, const World &W, const double *z, int T, Story &a, double noise2, int times, Work &w, int save, double than = -1e300) {
  const int m = W.m, N = W.N(); footing(a, N, w); double here = misfit(all_, W, z, T, a, noise2, w), hot = 1; const int c0 = a.c;
  auto warmth = [&] { return std::max(1., HEAT * w.data * hot / (m * (T - c0))); }; if (HEAT > 0 && warmth() > 1) { hot = warmth(); here = misfit(all_, W, z, T, a, noise2 * hot, w); }     // the worse it misses, the more blurred its view, and the smoother its way
  const double fair = .75 * m * (T - c0) + 15; w.near = 0;   // a good fit misses by less than this
  for (int it = 0; it < times || (it < most && here > fair) || (it < 2 * most && hot > 1); it++) { if (!ahead(all_, W, z, T, a, noise2 * hot, w, -1)) return false; double back[S] = {}; vector<double> to(w.turns.size() * 4); int e = w.turns.size(), pins = w.pins.size();
    auto unpin = [&](int first) { while (pins > first) { const Pin &q = w.pins[--pins]; double g = q.e; for (int c = 0; c < N; c++) g += q.G[c] * back[c]; g /= q.v; back[q.k] -= g; back[5 + q.k] -= g; } };
    for (int t = T; t-- > c0;) { const Kept &q = w.keep[t]; double v[6]; for (int j = 0; j < m; j++) { v[j] = 0; for (int c = 0; c < N; c++) v[j] += q.f.HC[j][c] * back[c]; } solve(q.f.L, m, v); for (int j = 0; j < m; j++) { double g = q.f.s[j] + v[j]; for (int c = 0; c < N; c++) back[c] -= g * q.H[j][c]; }
      while (e && w.turns[e - 1].t == t) { const Turn &u = w.turns[--e]; unpin(u.pin); for (int c = 1; c < 4; c++) back[5 * c + u.k] = u.g[c] * back[u.k]; if (u.j >= 0) for (int c = 0; c < 4; c++) { double x = u.x[c]; for (int i = 0; i < N; i++) x -= u.C[c][i] * back[i]; to[e * 4 + c] = x; } } }
    Story &q = a; static thread_local Stroke was[5][MOST]; double s0[P]; std::memcpy(was, a.st, sizeof was); std::memcpy(s0, a.sh, sizeof s0); double there = here; bool better = false, full = false;
    auto move = [&](int k, int j, const double *x, double part) { Stroke &s = q.st[k][j]; const Stroke &v = was[k][j]; if (j == q.curc[k]) s.x0 = v.x0 + part * (x[0] - v.x0); s.D = v.D + part * (x[1] - v.D); s.o = std::max(-7., std::min(9., v.o + part * (x[2] - v.o))); s.lam = std::max(-1.6, std::min(.2, v.lam + part * (x[3] - v.lam))); };
    for (double part = 1; part > (w.near > 0 ? .3 : .02) && !better; part *= .4) { full = part == 1; for (size_t i = 0; i < w.turns.size(); i++) if (w.turns[i].j >= 0) move(w.turns[i].k, w.turns[i].j, &to[i * 4], part); for (int k = 0; k < 5; k++) if (a.ns[k]) { double x[4] = {a.x[k], a.x[5 + k], a.x[10 + k], a.x[15 + k]}; move(k, a.ns[k] - 1, x, part); }
      for (int k = 0; k < W.free(); k++) a.sh[k] = std::max(-2.9, std::min(2.9, s0[k] + part * (a.x[MV + k] - s0[k]))); there = misfit(all_, W, z, T, a, noise2 * hot, w); better = there < here; }
    if (!better) { std::memcpy(a.st, was, sizeof was); std::memcpy(a.sh, s0, sizeof s0); misfit(all_, W, z, T, a, noise2 * hot, w); if (here < fair && hot == 1) break; w.near = w.near > 0 ? w.near * SHRINK : .3; if (w.near < FLOOR) { if (hot > 1) { hot = 1; w.near = .3; here = misfit(all_, W, z, T, a, noise2, w); continue; } break; } continue; }     // at a corner of the field: shorter steps, which also go another way
    const double gain = here - there; here = there; if (w.near > 0) w.near = !full ? w.near : w.near < .3 ? w.near * GROW : 0; else if (!full && here > fair) w.near = .3;
    if (hot == 1 && a.ec - here - w.size + slow * gain < than - 40) { w.near = 0; return false; }       // no use going on
    if (hot > 1) { const double now = warmth(); if (now < .8 * hot || gain < .02 * here || gain < 1) { hot = std::min(now, gain < .02 * here || gain < 1 ? .3 * hot : hot); if (hot < 1.5) hot = 1; here = misfit(all_, W, z, T, a, noise2 * hot, w); w.near = 0; } continue; }
    if (gain < .1) break; }
  w.near = 0; w.poor = here / fair; return ahead(all_, W, z, T, a, noise2, w, save); }

// how likely it is that fingers set off when this account says (log): after resting .3 to 2.5 s, short rests likelier; and that none has set off since
static double when(const Story &a, int T) { double s = 0; const double l = std::log(2.5 / .3); for (int k = 0; k < 5; k++) { double end = 0; for (int j = 0; j <= a.ns[k]; j++) { bool open = j == a.ns[k]; double from = open ? T : a.st[k][j].at - a.st[k][j].o, rest = from - end, r = std::min(62.5, std::max(7.5, rest)), v;
      if (!j) v = open ? std::log(std::max(.01, 1 - (r - 7.5) / 55)) : std::log(3 / 55.); else v = open ? std::log(std::max(.01, 1 - std::log(r / 7.5) / l)) : std::log(3 / (r * l)); if (!open) { double d = rest < r ? (r - rest) / 2 : (rest - r) / 6; v -= std::min(8., d * d / 2); end = from + 25 * std::exp(a.st[k][j].lam); } s += v; } } return s; }

// a finger's stroke taken out, or one put in, its later ones still ending where they did
static void drop(Story &a, int k, int j) { if (j + 1 < a.ns[k]) a.st[k][j + 1].D += a.st[k][j].D; for (int i = j; i + 1 < a.ns[k]; i++) a.st[k][i] = a.st[k][i + 1]; a.ns[k]--; }
static void put(Story &a, int k, Stroke s) { int j = a.ns[k]; while (j && a.st[k][j - 1].at > s.at) { a.st[k][j] = a.st[k][j - 1]; j--; } a.st[k][j] = s; a.ns[k]++; if (j + 1 < a.ns[k]) a.st[k][j + 1].D -= s.D; }
static double bend(const Story &a, int k, int at) { double x = 0; for (int j = 0; j < a.ns[k] && a.st[k][j].at < at; j++) x = a.st[k][j].x0 + a.st[k][j].D; return x; }       // where it rests before `at`
static bool rests(const Story &a, int k, int from, int to) { for (int j = 0; j < a.ns[k]; j++) { const Stroke &s = a.st[k][j]; if (s.at - 3 < to && s.at - s.o + 25 * std::exp(s.lam) + 2 > from) return false; } return a.ns[k] + 1 < MOST; }

extern "C" void magnet(double c3, double c5, double c7, double power, const double *second) { C3 = c3; C5 = c5; C7 = c7; POWER = power; SECOND = {second[0], second[1], second[2]}; }
extern "C" void felt(const double *b, const double *u, int m, double spread, const double *tab, const double *mid, double *r, double *Hb, double *Hs, double *off, double soft) { const double was = SOFT; SOFT = soft; Place *p = new Place; p->fresh = true; p->go({m, spread, tab, mid}, u); feel(*p, b, r, Hb, Hs, off); delete p; SOFT = was; }
// Earth's field at reading t as the puck feels it, r [3], and how it changes with the room's six numbers u, H [3][ROOM]: for checks
extern "C" void room(const double *gyro, int t, const double *u, double *r, double *H) { Room q; for (int i = 0; i < 3; i++) q.e[i] = ERROR * u[DRIFT + i]; q.upto(gyro, t + 1); vector<double> h(3 * S); r[0] = r[1] = r[2] = 0; q.add(t, u, 3, r, h.data()); for (int j = 0; j < 3; j++) std::copy(&h[j * S], &h[j * S] + ROOM, H + j * ROOM); }
static void bends(const Story &a, int T, double *b, double *c) { double G[5][4]; for (int k = 0; k < 5; k++) { G[k][0] = 1; G[k][1] = G[k][2] = G[k][3] = 0; b[k] = a.x[k]; if (a.ns[k]) { const Stroke &s = a.st[k][a.ns[k] - 1]; double E = done(s.D, s.o, s.lam, T - 1 - s.at, G[k]); b[k] += E * a.x[5 + k] + G[k][2] * (a.x[10 + k] - s.o) + G[k][3] * (a.x[15 + k] - s.lam); } }
  for (int k = 0; k < 5; k++) for (int l = 0; l < 5; l++) { double v = 0; for (int q = 0; q < 4; q++) for (int w = 0; w < 4; w++) v += G[k][q] * G[l][w] * a.C[5 * q + k][5 * w + l]; c[k * 5 + l] = v; } }

static vector<double> strokes_;                              // the best account's, when last asked: finger, at, D, o, lam
extern "C" int strokes(double *out) { std::copy(strokes_.begin(), strokes_.end(), out); return strokes_.size() / 5; }
// z [T,m]: every `every` readings, the likeliest accounts' bends out_x [marks,n,5+P] (and set-ups), how unsure each is of its bends out_c [marks,n,5,5], and their weights. tell [marks,4]: how good the best is, how many there are, fits, and the best's oddness
extern "C" int follow(const double *z, int T, int m, double spread_, const double *tab, const double *mid, const double *gyro, const double *mean, const double *cov, int n, const double *ways, int seed, int every, double *out_x, double *out_c, double *out_w, double *tell) {
  const World W{m, spread_, tab, mid, gyro}; SHARE2 = ways[18] * ways[18]; const double noise2 = ways[0] * ways[0], trust = ways[1], cut = ways[2]; const int step = (int)ways[3], far = (int)ways[4], starts = tab ? 1 : (int)ways[5], late = (int)ways[6], whole = (int)ways[7], rounds = (int)ways[8], look = (int)ways[9]; slow = ways[10]; const int reach = (int)ways[11]; ::most = (int)ways[12]; const int least = (int)ways[13], few = (int)ways[14]; const bool again = ways[15] > 0; const double amiss = ways[16];
  std::mt19937_64 g(seed); std::normal_distribution<double> gauss; Places p; Work w; const bool loud = std::getenv("LOUD"); const std::time_t began = std::time(nullptr); typedef std::unique_ptr<Story> One; struct Got { double s; One a; bool sure; }; vector<Got> now, next; int marks = 0, last = 0; double fits = 0;
  for (int i = 0; i < starts; i++) { One a(new Story); std::memset(a.get(), 0, sizeof(Story)); afresh(*a, mean, cov, W.free()); for (int k = 0; k < W.free(); k++) a->sh[k] = mean[k] + (i && cov[k] > 0 ? .8 * std::sqrt(cov[k]) * std::max(-2., std::min(2., gauss(g))) : 0); now.push_back({0, std::move(a), true}); }
  auto careful = [](bool yes) { SHRINK = yes ? .15 : .3; FLOOR = yes ? 1e-6 : .005; GROW = yes ? 4 : 2.5; };       // an account's own fit takes ever shorter steps before it gives up; what is only tried does not
  auto ends = [&](const Story &a, int k, int j) { const Stroke &s = a.st[k][j]; return s.at - s.o + 25 * std::exp(s.lam); };
  auto able = [&](const Story &a, int k, int at) { if (at < a.c || a.ns[k] + 1 >= MOST) return false; if (!a.ns[k]) return at >= 6; return at > a.st[k][a.ns[k] - 1].at + 5 && at >= ends(a, k, a.ns[k] - 1) + 3; };
  auto same_again = [](const vector<Got> &v) { vector<Got> r; for (const Got &o : v) r.push_back({o.s, One(new Story(*o.a)), o.sure}); return r; };
  struct Past { int t, last; vector<Got> pool; }; std::deque<Past> past; vector<Got> stash; int stashed = -1, furthest = -1, tries = 0, wide = -1, dug = -100, t = 0;       // the last looks, to go back to when it has lost its way
  while (t < T) { t++; if (t % step && t % every) continue; const bool wider = t <= wide; bool dig = t >= 20 && !now.empty() && now[0].a->amiss > amiss && t - dug >= 6; double before = -1e300; int width = (t <= 75 ? n : std::max(late, n * 75 / t)) * (wider ? 2 : 1); double best = -1e300;
    for (int round = 0; round < rounds; round++) {              // gone over again at once if even the best account misses the last readings: two fingers may have set off, or one gone somewhere unforeseen
    next.clear(); best = -1e300; auto keep = [&](One a, bool sure) { double s = a->e + when(*a, t); if (!std::isfinite(s)) return; if (sure) best = std::max(best, s); next.push_back({s, std::move(a), sure}); };
    vector<Mark> marks_;                                       // a change matters only from reading `at` on: only those are gone over, from what was known then
    const double blurred = ways[17]; auto tried = [&](const Story &from, int at, bool before, auto change, int times, double than) { const Mark *q = nullptr; for (const Mark &v : marks_) if (v.c == at) q = &v; if (!q) return; One a(new Story(from)); a->c = at; a->ec = q->ec; std::memcpy(a->curc, q->curc, sizeof q->curc); std::memcpy(a->xc, q->xc, sizeof q->xc); std::memcpy(a->Cc, q->Cc, sizeof q->Cc); if (before) { for (int k = 0; k < W.free(); k++) a->sh[k] = std::max(-2.9, std::min(2.9, q->xc[MV + k])); for (int k = 0; k < 5; k++) if (q->curc[k] >= 0) { Stroke &s = a->st[k][q->curc[k]]; s.x0 = q->xc[k]; s.D = q->xc[5 + k]; s.o = std::max(-7., std::min(9., q->xc[10 + k])); s.lam = std::max(-1.6, std::min(.2, q->xc[15 + k])); } }
      change(*a); fits++; One was; if ((round & 1) && from.odd > blurred) was = One(new Story(*a));
      bool fine = fit(p, W, z, t, *a, noise2, times, w, -1, than) && a->e + when(*a, t) >= than; if (!fine && was) { fits++; HEAT = .1; fine = fit(p, W, z, t, *was, noise2, times, w, -1) && was->e + when(*was, t) >= than; HEAT = 0; if (fine) a = std::move(was); } if (!fine) return; a->c = from.c; a->ec = from.ec; std::memcpy(a->curc, from.curc, sizeof from.curc); std::memcpy(a->xc, from.xc, sizeof from.xc); std::memcpy(a->Cc, from.Cc, sizeof from.Cc); keep(std::move(a), false); };
    for (size_t i = 0; i < now.size(); i++) { One a = std::move(now[i].a); if (!round && t / whole != last / whole) { if (i >= (size_t)std::max(late, 12) && t > 100) { if (now[i].s < now[0].s - cut / 2) continue; } afresh(*a, mean, cov, W.free()); }
      w.want = {t - 2, t - 5, t - 9, t - 14}; for (int k = 0; k < 5; k++) if (a->ns[k]) w.want.push_back(a->st[k][a->ns[k] - 1].at); fits++; One was(new Story(*a)); careful(true); bool fine = fit(p, W, z, t, *a, noise2, a->odd > 2 ? 4 : 2, w, -1); std::swap(marks_, w.marks);
      if (!fine || w.poor > 1) { fits++; HEAT = .1; const bool too = fit(p, W, z, t, *was, noise2, 4, w, -1); HEAT = 0; if (too && (!fine || was->e > a->e)) { a = std::move(was); std::swap(marks_, w.marks); fine = true; } }        // badly: once more, blurred first
      careful(false);       w.want.clear(); if (!fine) continue; p.held = p.last; const double mine = a->e + when(*a, t); const bool odd = a->odd > 2.2 || (wider && !round && i < (size_t)few), back = i < (size_t)look && (dig || (!round && t / whole != last / whole)); if (mine < best - 2 * cut && !odd) continue; if (round && (dig ? i >= (size_t)look : !odd || i >= (size_t)few)) { keep(std::move(a), true); continue; }
      // one finger more has set off, just now or a little while ago
      for (int k = 0; k < 5; k++) for (int ago : {2, 5, 9, 14}) { if (ago > 5 && (!odd || i >= (size_t)few * 2)) break; int at = t - ago; if (!able(*a, k, at)) continue; tried(*a, at, false, [&](Story &b) { b.st[k][b.ns[k]] = {at, 0, 0, 0, PACE}; b.ns[k]++; }, odd ? 4 : 2, mine - 1); if ((round || wider) && odd) for (double to : {.15, .4, .65, .9}) if (double x0 = bend(*a, k, at); std::fabs(to - x0) > .15) tried(*a, at, false, [&](Story &b) { b.st[k][b.ns[k]] = {at, 0, to - x0, 0, -1}; b.ns[k]++; }, 4, mine - 1); }
      // or a stroke that began a little while ago was another finger's, or goes elsewhere, or never was
      if (i < (size_t)few * 2) for (int k = 0; k < 5; k++) if (a->ns[k]) { const Stroke s = a->st[k][a->ns[k] - 1]; int age = t - s.at; if (s.at < a->c || a->ns[k] - 1 <= a->curc[k] || !(age / step == 2 || age / step == 4 || (!k && age / step == 6) || (odd && age < 25 && age > 3))) continue;
          tried(*a, s.at, true, [&](Story &b) { b.ns[k]--; }, 2, mine - 1);
          for (double to : {.1, .5, .9, .3, .7}) { if (to == .3 && !odd && k) break; if (std::fabs(to - s.x0 - s.D) > (odd || !k ? .1 : .25)) tried(*a, s.at, true, [&](Story &b) { b.st[k][b.ns[k] - 1].D = to - s.x0; }, 4, mine - 3); }
          for (int l = 0; l < 5; l++) if (l != k && able(*a, l, s.at)) { double x0 = a->ns[l] ? a->st[l][a->ns[l] - 1].x0 + a->st[l][a->ns[l] - 1].D : 0; for (double to : {.2, .8}) tried(*a, s.at, true, [&](Story &b) { b.ns[k]--; b.st[l][b.ns[l]++] = {s.at, 0, to - x0, s.o, s.lam}; }, 4, mine - 3); } }
      // now and then every stroke still gone over is thought about again: one too small to have been noticed; one that never was, ends elsewhere or was another finger's; two fingers taken for each other
      if (back) { const int old = std::max(a->c, t > 125 ? t - reach : 6); vector<int> all; for (int at = old; at < t - 5; at += 4) all.push_back(at); w.want = all; for (int k = 0; k < 5; k++) for (int j = 0; j < a->ns[k]; j++) if (a->st[k][j].at >= a->c) w.want.push_back(a->st[k][j].at); bool fine = ahead(p, W, z, t, *a, noise2, w, -1); w.want.clear(); if (!fine) continue; std::swap(marks_, w.marks);
        for (int k = 0; k < 5; k++) for (int at : all) if (rests(*a, k, at, at + 12)) tried(*a, at, false, [&](Story &b) { put(b, k, {at, 0, 0, 0, PACE}); }, 2, mine);
        for (int k = 0; k < 5; k++) for (int j = 0; j < a->ns[k]; j++) { const Stroke s = a->st[k][j]; if (s.at < old || s.at > t - 5) continue; tried(*a, s.at, false, [&](Story &b) { drop(b, k, j); }, 3, mine - 1);
          for (double to : {.1, .3, .5, .7, .9}) if (std::fabs(to - s.x0 - s.D) > .1) tried(*a, s.at, false, [&](Story &b) { double by = to - s.x0 - s.D; b.st[k][j].D += by; if (j + 1 < b.ns[k]) b.st[k][j + 1].D -= by; }, 4, mine);
          for (int l = 0; l < 5; l++) if (l != k) { if (rests(*a, l, s.at, (int)(s.at - s.o + 25 * std::exp(s.lam)))) for (double to : {.2, .8}) tried(*a, s.at, false, [&](Story &b) { drop(b, k, j); put(b, l, {s.at, 0, to - bend(*a, l, s.at), s.o, s.lam}); }, 4, mine);
              tried(*a, s.at, true, [&](Story &b) { int i1 = j, i2 = 0; while (i2 < b.ns[l] && b.st[l][i2].at < s.at) i2++; double x1 = bend(*a, k, s.at), x2 = bend(*a, l, s.at); Stroke one[MOST], two[MOST]; int n1 = b.ns[k] - i1, n2 = b.ns[l] - i2; if (i1 + n2 >= MOST || i2 + n1 >= MOST) return; std::copy(b.st[k] + i1, b.st[k] + b.ns[k], one); std::copy(b.st[l] + i2, b.st[l] + b.ns[l], two);
                std::copy(one, one + n1, b.st[l] + i2); std::copy(two, two + n2, b.st[k] + i1); b.ns[l] = i2 + n1; b.ns[k] = i1 + n2; if (n1) b.st[l][i2].D += x1 - x2; if (n2) b.st[k][i1].D += x2 - x1; }, 5, mine); } } }
      fit(p, W, z, t, *a, noise2, 0, w, std::max(a->c, t - far)); keep(std::move(a), true); }
    if (next.empty()) return -1; auto worse = [](const Got &a, const Got &b) { return a.s < b.s; }; std::make_heap(next.begin(), next.end(), worse);
    // the best go on, once their fit is known to hold for the readings before their last change too; and of those that say the same of the last two seconds only a few
    const int U = std::min(17, t / 3 + 1), alike = (tab ? 1 : t < 25 ? starts : t < 75 ? 4 : 2) * (wider ? 2 : 1); auto trace = [&](const Story &a, float *to) { double q[4]; for (int k = 0; k < 5; k++) { int j = a.ns[k] - 1; for (int u = 0; u < U; u++) { int v = t - 1 - 3 * u; while (j >= 0 && a.st[k][j].at > v) j--; to[u * 5 + k] = 0; if (j >= 0) { const Stroke &s = a.st[k][j]; to[u * 5 + k] = s.x0 + s.D * done(s.D, s.o, s.lam, v - s.at, q); } } } };
    bool lost = true; now.clear(); vector<float> path; while (!next.empty() && (int)now.size() < width) { std::pop_heap(next.begin(), next.end(), worse); Got o = std::move(next.back()); next.pop_back(); if ((int)now.size() >= (wider ? width / 2 : least) && !lost && o.s < now[0].s - cut) break;
      float q[17 * 5]; trace(*o.a, q); int same = 0; for (size_t i = 0; i < now.size() && same < alike; i++) { bool like = true; for (int u = 0; u < U * 5 && like; u++) like = std::fabs(path[i * 85 + u] - q[u]) < .05; same += like; } if (same >= alike) continue;
      if (!o.sure) { fits++; if (!fit(p, W, z, t, *o.a, noise2, 2, w, std::max(o.a->c, t - far))) continue; o.s = o.a->e + when(*o.a, t); if (!std::isfinite(o.s)) continue; o.sure = true; next.push_back(std::move(o)); std::push_heap(next.begin(), next.end(), worse); continue; }
      if (now.empty()) lost = o.a->odd > 2; path.insert(path.end(), q, q + 85); now.push_back(std::move(o)); }
    if (now.empty()) return -1;
    // the last two seconds are missed by more than noise explains: some stroke there is wrong. Thought about again as long as that helps
    if (dig) dug = t; dig = now[0].a->amiss > amiss && (dig ? now[0].s > before + 3 : t >= 20 && t - dug >= 6); before = now[0].s;
    if (!lost && !dig) break; }
    last = t;
    // lost: go back a little, look more widely until past this place, and keep whichever did better. Answers already given stay as they are
    if (t == stashed) { for (Got &o : stash) now.push_back(std::move(o)); stash.clear(); std::stable_sort(now.begin(), now.end(), [](const Got &a, const Got &b) { return a.s > b.s; }); if ((int)now.size() > n) now.resize(n); }
    if (t > furthest) { if (now[0].a->odd < 2) tries = 0; else if (t > furthest + 24) tries = std::min(tries, 1); }
    if (again && now[0].a->odd > 3 && tries < 2 && past.size() > 1) { int to = t - (tries ? 30 : 15); while (past.size() > 1 && past.back().t > to) past.pop_back(); tries++; stash = same_again(now); stashed = t; furthest = std::max(furthest, t); wide = t + 6; now = same_again(past.back().pool); t = past.back().t; last = past.back().last; if (loud) std::fprintf(stderr, "[%d>%d] ", stashed, t); continue; }
    past.push_back({t, last, same_again(now)}); if (past.size() > 14) past.pop_front();
    if (loud && t % 25 == 0) std::fprintf(stderr, "%d:%zu:%.0f:%.1f/%.2f:%lds ", t, now.size(), now[0].s, now[0].a->odd, now[0].a->amiss, (long)(std::time(nullptr) - began));
    if (t % every == 0 && t / every > marks) { double all = 0; for (size_t i = 0; i < now.size(); i++) { double *x = out_x + (marks * n + i) * (5 + P); const Story &a = *now[i].a; bends(a, t, x, out_c + (marks * n + i) * 25); std::memcpy(x + 5, a.sh, sizeof a.sh); all += out_w[marks * n + i] = std::exp((now[i].s - now[0].s) * trust); } for (size_t i = 0; i < now.size(); i++) out_w[marks * n + i] /= all; double *q = tell + marks * 4; q[0] = now[0].s; q[1] = now.size(); q[2] = fits; q[3] = now[0].a->odd; marks++; } }
  strokes_.clear(); for (int k = 0; k < 5; k++) for (int j = 0; j < now[0].a->ns[k]; j++) { const Stroke &s = now[0].a->st[k][j]; for (double v : {(double)k, (double)s.at, s.D, s.o, s.lam}) strokes_.push_back(v); }
  for (int i = 0; i < P; i++) { LAST[i] = now[0].a->x[MV + i]; for (int j = 0; j < P; j++) LASTC[i][j] = now[0].a->C[MV + i][MV + j]; }
  return marks; }
extern "C" void taught(const double *c) { taught_ = c != nullptr; if (c) std::copy(c, c + P * P, &TAUGHT[0][0]); }
extern "C" void learned(double *x, double *c) { std::copy(LAST, LAST + P, x); std::copy(&LASTC[0][0], &LASTC[0][0] + P * P, c); }

// one account whose strokes' beginnings are given, fitted to all its readings: for checks. st [count,5]: finger, at, D, o, lam; u [P] both in and out; the bends as they are now, and how unsure, in now [5] and c [25]
extern "C" double refit(const double *z, int T, int m, double spread_, const double *gyro, double *st, int count, double *u, double *now, double *c, double noise, int times) {
  World W{m, spread_, nullptr, nullptr, gyro}; Places p; Work w; std::unique_ptr<Story> a(new Story); std::memset(a.get(), 0, sizeof(Story)); double mean[P] = {}, one[P]; std::fill(one, one + P, 1.); afresh(*a, mean, one, P); for (int i = 0; i < count; i++) { const double *s = st + i * 5; int k = (int)s[0]; a->st[k][a->ns[k]++] = {(int)s[1], 0, s[2], s[3], s[4]}; }
  std::memcpy(a->sh, u, sizeof a->sh); if (!fit(p, W, z, T, *a, noise * noise, times, w, -1)) return -1e300; std::memcpy(u, a->sh, sizeof a->sh); bends(*a, T, now, c); int seen[5] = {}; for (int i = 0; i < count; i++) { double *s = st + i * 5; const Stroke &v = a->st[(int)s[0]][seen[(int)s[0]]++]; s[2] = v.D; s[3] = v.o; s[4] = v.lam; } return a->e + when(*a, T); }
