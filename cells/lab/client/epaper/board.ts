/**
 * The board: Meta's status screen and the port's panel driver (core.gen.ts), run a task at a time.
 * This only moves states and pixels in, and what the glass shows out. Its clock is virtual: a
 * refresh returns at once, saying how long it would have taken, and the page plays it back.
 */
export const SIZE = 400;
/** led_state_t, in its order (esp32/main/led_status.h) */
export const STATES = ['BOOT', 'SETUP_IDLE', 'BLE_ADVERTISING', 'BLE_CONNECTED', 'PAIRING_CONFIRM_REQUIRED', 'WIFI_CONNECTING', 'WIFI_CONNECTED',
  'AUTH_OK', 'VM_SWITCHING', 'VM_OK', 'WS_CONNECTED', 'WS_DISCONNECTED', 'UNPAIRED', 'ERROR', 'DEVICE_RELINK_NEEDED', 'DEVICE_WAITING_UNLOCK',
  'DEVICE_REJECTED', 'DEVICE_AUTH_UNAVAILABLE', 'VM_PROOF_MISMATCH', 'ATTESTATION_FAILED'] as const;
export type State = (typeof STATES)[number];
/** The panel's ink codes, as the driver sends them. */
export const INKS: Record<number, [number, number, number]> = { 0: [28, 27, 26], 1: [233, 232, 224], 2: [226, 204, 46], 3: [178, 48, 44], 5: [38, 84, 150], 6: [54, 112, 74] };
const FAULTS = ['', 'the panel has no power', 'the panel was not switched on', 'a controller did not get a whole frame', 'the panel\'s own settings were not read back right', 'a controller was sent too much'];

export interface Outcome {
  /** ms from the start of the refresh until the driver has put the panel to sleep; 0 if nothing was drawn */
  refreshMs: number;
  /** the glass changed */
  shown: boolean;
  /** the pairing prompt is on the glass and will take a press */
  promptOn: boolean;
  promptOff: boolean;
  faults: string[];
  /** the task asked to be woken after this long (a prompt that is not showing yet) */
  retryMs: number;
}
class Asleep { constructor(readonly ms: number) {} }

type X = { memory: WebAssembly.Memory; __stack_pointer: WebAssembly.Global } & Record<`sim_${string}`, (...a: number[]) => number>;

export class Board {
  private x: X;
  /** The firmware's own log lines. */
  onLog: (line: string) => void = () => {};

  constructor(bytes: Uint8Array) {
    const env = {
      sim_print: (p: number, n: number) => this.onLog(new TextDecoder().decode(new Uint8Array(this.x.memory.buffer, p, n))),
      sim_idle: (ms: number) => { throw new Asleep(ms); },
    };
    this.x = new WebAssembly.Instance(new WebAssembly.Module(bytes as BufferSource), { env }).exports as unknown as X;
  }

  /** Power on. The panel keeps nothing here: a new board's glass is white. */
  boot(): boolean { return !!this.x.sim_boot(); }
  state(s: State): void { this.x.sim_state(STATES.indexOf(s)); }
  title(t: string): void {
    const b = new TextEncoder().encode(t).slice(0, 47), m = new Uint8Array(this.x.memory.buffer, this.x.sim_text(), 64);
    m.fill(0); m.set(b); this.x.sim_title();
  }
  unplug(yes: boolean): void { this.x.sim_unplug(+yes); }
  showStatus(): void { this.x.sim_show_status(); }
  wake(): void { this.x.sim_wake(); }
  /** Is there anything for the screen's task to look at? */
  get pending(): boolean { return this.x.sim_pending() > 0; }
  get saysRound(): boolean { return !!this.x.sim_says_round(); }
  get refreshes(): number { return this.x.sim_refreshes(); }
  get wireBytes(): number { return this.x.sim_wire_bytes(); }

  /** Let the screen's task run until it sleeps again. */
  run(): Outcome { return this.watch(() => { this.x.sim_task(); return true; }); }

  /** Draw a 400 × 400 RGBA picture the way a Muse image command does: RGB565 rows, then one refresh. */
  picture(rgba: ArrayLike<number>): Outcome {
    const ROWS = 20;
    for (let y = 0; y < SIZE; y += ROWS) {
      const d = new DataView(this.x.memory.buffer, this.x.sim_rows(), SIZE * ROWS * 2);
      for (let i = 0, j = y * SIZE * 4; i < SIZE * ROWS; i++, j += 4) d.setUint16(i * 2, (rgba[j] >> 3) << 11 | (rgba[j + 1] >> 2) << 5 | rgba[j + 2] >> 3);
      this.x.sim_draw_rows(y, ROWS);
    }
    return this.watch(() => !!this.x.sim_draw_done());
  }

  /** What the glass shows: an ink code for each pixel (a copy). */
  glass(): Uint8Array { return new Uint8Array(this.x.memory.buffer, this.x.sim_visible(), SIZE * SIZE).slice(); }

  private watch(f: () => boolean): Outcome {
    const sp = this.x.__stack_pointer.value, before = this.x.sim_refreshes();
    let retryMs = 0;
    this.x.sim_clear_events();
    // (the task never returns: it goes to sleep by throwing out of the wasm, whose stack is then put back)
    try { f(); } catch (e) { if (!(e instanceof Asleep)) throw e; this.x.__stack_pointer.value = sp; retryMs = Math.max(0, e.ms); }
    const ev = new Int32Array(this.x.memory.buffer, this.x.sim_events(), this.x.sim_event_count() * 3), o: Outcome = { refreshMs: 0, shown: this.x.sim_refreshes() > before, promptOn: false, promptOff: false, faults: [], retryMs };
    let from = -1, to = this.x.sim_now();
    for (let i = 0; i < ev.length; i += 3) {
      if (ev[i] === 1) from = ev[i + 1];
      else if (ev[i] === 2) { o.promptOn = true; to = ev[i + 1]; }
      else if (ev[i] === 3) { o.promptOff = true; o.promptOn = false; }
      else o.faults.push(FAULTS[ev[i + 2]]);
    }
    if (from >= 0) o.refreshMs = to - from;
    return o;
  }
}

/** Pixels drawn in black that the round glass cuts off (the panel is a circle in the 400 × 400). */
export function cutOff(glass: Uint8Array): number {
  let n = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (glass[y * SIZE + x] === 0 && Math.hypot(x - 199.5, y - 199.5) > SIZE / 2) n++;
  return n;
}
