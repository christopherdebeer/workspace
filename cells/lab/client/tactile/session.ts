/**
 * A session: the hand (or the phone, or a recording) feeding the firmware core on the device's
 * own clock. From firmware 0.7.1 the reader runs in the 100 Hz sensor task, one tick per sample
 * on that sample's timestamp (firmware/main/main.c), and so does this.
 *
 * The hand and the phone read in screen axes; the virtual pebble's BMI270 is mounted as the real
 * one is (board.h), so readings are turned into the sensor frame before the core sees them, and
 * the core's board mapping turns them back. Set the firmware's mount wrong (USB `reader mount`)
 * and the text tilts here as it did on the device.
 *
 * It also watches what happens, as a study would: centre captures and losses, stops, reversals,
 * words shown. And it keeps a log in the firmware's own telemetry schema (protocol/telemetry.md),
 * raw readings in the sensor frame, so a simulated session can go through tools/replay.py and a
 * device capture can be replayed here.
 */
import { Core, type Frame, type ReaderState, type Setup } from './core';
import { Hand, NATURAL, sensorFromScreen, type Reading, type Realism, type V3 } from './imu';
import { Operator } from './operator';

export interface SimEvent { t: number; kind: 'centre' | 'lost' | 'stop' | 'reverse'; detail: string }
export interface Metrics {
  words: number; reversals: number; stops: number; maxRate: number; minRate: number; pausedSeconds: number;
  centres: number; losses: number;
}
export interface Observation {
  schema_version: 1; type: 'observation'; device_id: string; role: string; firmware_version: string;
  sequence: number; monotonic_us: number; dropped: 0; acceleration_mps2: V3; angular_velocity_rps: V3; magnetic_field_ut: null;
  reader: Record<string, unknown>; button: false; capacitance: []; pressure: []; quality_flags: 3; provenance: string;
}

export interface Options extends Partial<Setup> { realism?: Realism; seed?: number; firmware?: string }

export class Session {
  readonly hand: Hand;
  frame: Frame = { word: '', status: '', hint: '' };
  state!: ReaderState;
  t = 0;                       // seconds since boot
  events: SimEvent[] = [];
  metrics: Metrics = this.freshMetrics();
  log: Observation[] = [];
  recording = false;
  /** quarter turns from the BMI270 to the screen, as this virtual pebble is built (board.h) */
  readonly physicalMount: number;
  /** when set, readings come from outside at each sample time, instead of the hand: screen axes (the phone) or sensor axes (a capture) */
  source: ((t: number) => Reading) | null = null;
  sourceFrame: 'screen' | 'sensor' = 'screen';
  private latest: Reading;
  private sensor: { accel: V3; gyro: V3 } = { accel: [0, 0, 0], gyro: [0, 0, 0] };
  private sampleAt = 0;
  private sequence = 0;
  private lastRate = 0;
  private lastSign = 0;
  private lastWord = '';
  private wasReady = false;
  private setup: Setup;

  constructor(readonly core: Core, opts: Options = {}) {
    this.hand = new Hand(opts.realism ?? NATURAL, opts.seed ?? 1);
    this.physicalMount = core.boardMount;
    this.setup = { pace: opts.pace ?? 440, invertRoll: opts.invertRoll ?? false, mount: opts.mount ?? this.physicalMount, now: 0 };
    this.firmware = opts.firmware ?? 'sim';
    this.latest = this.hand.step(0.01);
    this.reset(this.setup);
  }
  readonly firmware: string;

  private freshMetrics(): Metrics {
    return { words: 0, reversals: 0, stops: 0, maxRate: 0, minRate: 0, pausedSeconds: 0, centres: 0, losses: 0 };
  }

  /** Boot the device again: as at power-on, with these settings. */
  reset(setup: Partial<Setup> = {}) {
    this.setup = { ...this.setup, ...setup, now: Math.round(this.t * 1000) };
    this.core.init(this.setup);
    const r = this.core.read();
    this.frame = r.frame; this.state = r.state;
    this.events = []; this.metrics = this.freshMetrics(); this.log = [];
    this.lastRate = 0; this.lastSign = 0; this.wasReady = false; this.lastWord = r.frame.word;
    this.sampleAt = this.t;
  }

  recentre() { const r = this.core.recentre(); this.frame = r.frame; this.state = r.state; }
  setMount(q: number) { this.setup.mount = q & 3; this.core.setMount(this.setup.mount); }
  get mount(): number { return this.setup.mount; }

  /** Advance by dt seconds of device time: one reader tick per 100 Hz sample. */
  advance(dt: number) {
    const end = this.t + dt;
    while (this.sampleAt <= end) {
      this.t = this.sampleAt;
      this.latest = this.source ? this.source(this.t) : this.hand.step(0.01);
      this.sensor = this.source && this.sourceFrame === 'sensor'
        ? { accel: this.latest.accel, gyro: this.latest.gyro }
        : { accel: sensorFromScreen(this.latest.accel, this.physicalMount), gyro: sensorFromScreen(this.latest.gyro, this.physicalMount) };
      this.tick();
      this.sampleAt += 0.01;
    }
    this.t = end;
  }

  private tick() {
    const now = Math.round(this.t * 1000);
    const { frame, state } = this.core.tick(now, this.sensor.accel, this.sensor.gyro, true);
    this.observe(frame, state);
    this.frame = frame; this.state = state;
    this.sequence += 1;
    if (this.recording) this.log.push(this.observation(now));
  }

  private emit(kind: SimEvent['kind'], detail: string) { this.events.push({ t: this.t, kind, detail }); }

  private observe(f: Frame, s: ReaderState) {
    const m = this.metrics;
    if (f.word !== this.lastWord) { m.words++; this.lastWord = f.word; }
    if (s.ready && !this.wasReady) { m.centres++; this.emit('centre', `${(s.textDegrees >= 0 ? '+' : '') + s.textDegrees.toFixed(1)}° text`); }
    if (!s.ready && this.wasReady) { m.losses++; this.emit('lost', 'flat, shaken or stale: paused'); }
    this.wasReady = s.ready;
    const sign = Math.sign(s.rate);
    if (sign !== 0 && this.lastSign !== 0 && sign !== this.lastSign) { m.reversals++; this.emit('reverse', f.word); }
    if (sign !== 0) this.lastSign = sign;
    if (s.rate === 0 && this.lastRate !== 0) { m.stops++; this.emit('stop', f.word); }
    if (s.rate === 0) m.pausedSeconds += 0.01;
    this.lastRate = s.rate;
    m.maxRate = Math.max(m.maxRate, s.rate); m.minRate = Math.min(m.minRate, s.rate);
  }

  get reading(): Reading { return this.latest; }

  private observation(now: number): Observation {
    const s = this.state;
    return {
      schema_version: 1, type: 'observation', device_id: 'sim000', role: 'sim-01', firmware_version: this.firmware,
      sequence: this.sequence, monotonic_us: now * 1000, dropped: 0,
      acceleration_mps2: this.sensor.accel.map((v) => +v.toFixed(6)) as V3,
      angular_velocity_rps: this.sensor.gyro.map((v) => +v.toFixed(6)) as V3, magnetic_field_ut: null,
      reader: { ready: s.ready, roll_rad: +s.roll.toFixed(6), pitch_rad: +s.pitch.toFixed(6), rate: +s.rate.toFixed(3),
        text_rotation_rad: +s.textRotation.toFixed(6), word_index: s.wordIndex, dial_active: s.dialActive, mount_quarter_turns: s.mount },
      button: false, capacitance: [], pressure: [], quality_flags: 3, provenance: 'lab-sim',
    };
  }
}

export interface RunOptions extends Options { seconds: number; idle?: boolean; targets?: string[] }

/** A headless session: the scripted operator (or an idle hand) for `seconds`. */
export async function run(bytes: Uint8Array, opts: RunOptions) {
  const core = await Core.load(bytes);
  const s = new Session(core, opts);
  const op = new Operator(opts.targets);
  const startWord = s.state.wordIndex;
  for (let k = 0; k < opts.seconds * 50; k++) {
    if (!opts.idle) { const i = op.next(s.t, s.frame, s.state); s.hand.targetRoll = i.roll; s.hand.targetPitch = i.pitch; }
    s.advance(0.02);
  }
  return {
    metrics: s.metrics, events: s.events, finalRate: s.state.rate, ready: s.state.ready, textDegrees: s.state.textDegrees,
    moved: s.state.wordIndex !== startWord, found: op.found, overshoots: op.overshoots,
  };
}
