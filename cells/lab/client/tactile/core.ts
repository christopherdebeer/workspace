/**
 * The Tactile reader, as the device runs it: firmware/main/afterword.c compiled to WebAssembly
 * (devtools/tactile-core.mjs), behind the firmware's own board mapping (board.h). This wrapper
 * only moves numbers in and strings out; every decision about speed, the centre and the upright
 * text is the firmware's.
 */
export interface Frame { word: string; status: string; hint: string }
export interface ReaderState {
  roll: number; pitch: number; rate: number; ready: boolean; dialActive: boolean;
  /** absolute text counter-rotation, radians, and as drawn (degrees, quarter-degree steps) */
  textRotation: number; textDegrees: number;
  wordIndex: number; anchor: number; mount: number;
}
export interface Setup { pace: number; invertRoll: boolean; mount: number; now: number }

type Exports = {
  memory: WebAssembly.Memory;
  sim_accel(): number; sim_gyro(): number; sim_frame(): number; sim_state(): number; sim_frame_field(): number;
  sim_board_mount(): number; sim_set_mount(q: number): void; sim_mount(): number;
  sim_init(pace: number, ir: number, mount: number, now: number): void;
  sim_tick(now: number, live: number): void; sim_recentre(): void;
  aw_set_pace_ms(ms: number): number; aw_pace_ms(): number; aw_set_roll_inverted(r: number): void;
};

export class Core {
  private constructor(private x: Exports) {}

  static async load(bytes: Uint8Array): Promise<Core> {
    const noop = () => {};
    const { instance } = await WebAssembly.instantiate(new WebAssembly.Module(bytes as BufferSource), { env: { sim_print: noop, sim_assert_failed: noop } }).then((instance) => ({ instance }));
    return new Core(instance.exports as unknown as Exports);
  }

  /** Synchronous: the core is ~15 KB, well under the browsers' main-thread compile limit. */
  static loadSync(bytes: Uint8Array): Core {
    const noop = () => {};
    const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes as BufferSource), { env: { sim_print: noop, sim_assert_failed: noop } });
    return new Core(instance.exports as unknown as Exports);
  }

  private text(ptr: number, max = 96): string {
    const b = new Uint8Array(this.x.memory.buffer, ptr, max);
    const end = b.indexOf(0);
    return new TextDecoder().decode(b.subarray(0, end < 0 ? max : end));
  }

  /** Quarter turns from the BMI270's axes to the screen's, as built (board.h). */
  get boardMount(): number { return this.x.sim_board_mount(); }

  init(s: Setup): void { this.x.sim_init(s.pace, +s.invertRoll, s.mount, s.now >>> 0); }

  /** One reader tick: specific force in m/s², angular velocity in rad/s, both in the BMI270's sensor frame. */
  tick(now: number, accel: ArrayLike<number>, gyro: ArrayLike<number>, live: boolean): { frame: Frame; state: ReaderState } {
    new Float32Array(this.x.memory.buffer, this.x.sim_accel(), 3).set(accel);
    new Float32Array(this.x.memory.buffer, this.x.sim_gyro(), 3).set(gyro);
    this.x.sim_tick(now >>> 0, +live);
    return this.read();
  }

  recentre() { this.x.sim_recentre(); return this.read(); }
  setPace(ms: number): boolean { return !!this.x.aw_set_pace_ms(ms); }
  pace(): number { return this.x.aw_pace_ms(); }
  setInvertRoll(on: boolean) { this.x.aw_set_roll_inverted(+on); }
  /** What the firmware believes about the mount (USB `reader mount`); the reader recentres. */
  setMount(q: number) { this.x.sim_set_mount(q); }

  read(): { frame: Frame; state: ReaderState } {
    const f = this.x.sim_frame(), n = this.x.sim_frame_field();
    const s = new Float32Array(this.x.memory.buffer, this.x.sim_state(), 10);
    return {
      frame: { word: this.text(f, n), hint: this.text(f + n, n), status: this.text(f + 2 * n, n) },
      state: {
        roll: s[0], pitch: s[1], rate: s[2], ready: !!s[3], dialActive: !!s[4],
        textRotation: s[5], textDegrees: s[6], wordIndex: s[7], anchor: s[8], mount: s[9],
      },
    };
  }
}
