// SIMCAP · the GAMBIT prototype over Web Bluetooth. The firmware (simcap repository, src/device/GAMBIT/app.js) speaks
// the Nordic UART service: getData() starts a binary stream of 28-byte packets and must be repeated within 30 s to keep
// it going; stopData() ends it. Packet: 0xAB 0xCD, then ax ay az gx gy gz mx my mz (int16 LE), t (uint32 LE, ms),
// flags, light, battery, temperature + 40. Decoded in the recorded convention: field = (raw Y, −raw X, raw Z) ×
// 100/1024 µT (verified against the 31 December 2025 capture, 2026-12-12 physical-bench note); accelerometer 1/8192 g
// and gyro 8.75 m°/s per count, as the collector stored them.
export const NUS = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e', TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
export const PACKET = 28, SCALE = {mag: 100 / 1024, accel: 1 / 8192, gyro: .00875};
export const NAME_PREFIXES = ['SIMCAP', 'GAMBIT', 'Puck'];
const START = '\x10if(typeof getData==="function")getData();\n', STOP = '\x10if(typeof stopData==="function")stopData();\n';

/** one packet (28 bytes at `o` in `bytes`) as raw counts and physical units */
export function decode(bytes, o = 0) {
  const v = new DataView(bytes.buffer, bytes.byteOffset + o, PACKET), i = (k) => v.getInt16(k, true);
  const raw = [i(2), i(4), i(6), i(8), i(10), i(12), i(14), i(16), i(18)];
  const flags = bytes[o + 24];
  return {
    raw, t: v.getUint32(20, true),
    accel: raw.slice(0, 3).map((x) => x * SCALE.accel),                     // g
    gyro: raw.slice(3, 6).map((x) => x * SCALE.gyro),                       // °/s
    mag: [raw[7] * SCALE.mag, -raw[6] * SCALE.mag, raw[8] * SCALE.mag],     // µT, recorded board convention
    rail: raw.slice(6).some((x) => x <= -32767 || x >= 32767),
    battery: flags & 1 ? bytes[o + 26] : null, temp: bytes[o + 27] - 40,
  };
}

/** finds packets in a byte stream that also carries the firmware's text frames; rejects misaligned ones the way the
 *  collector's parser does (accelerometer magnitude outside 0.5–2.5 g, time running backwards or jumping > 10 s) */
export function packetParser(onPacket) {
  let buf = new Uint8Array(0), lastT = -1, rejected = 0;
  return {
    get rejected() { return rejected; },
    push(chunk) {
      const next = new Uint8Array(buf.length + chunk.length); next.set(buf); next.set(chunk, buf.length); buf = next;
      let k = 0;
      while (k + PACKET <= buf.length) {
        if (buf[k] !== 0xAB || buf[k + 1] !== 0xCD) { k++; continue; }
        const p = decode(buf, k), a = Math.hypot(...p.raw.slice(0, 3)), dt = lastT < 0 ? 0 : p.t - lastT;
        if (a < 4000 || a > 20000 || dt > 10000 || dt < -1000) { rejected++; k++; continue; }
        lastT = p.t; onPacket(p); k += PACKET;
      }
      buf = buf.slice(Math.max(0, Math.min(k, buf.length - (PACKET - 1))));
    },
  };
}

/** asks the user to pick the prototype, then streams: onSample({hostT, ...decode}) for each packet */
export async function connectGambit({onSample, onStatus = () => {}, onClose = () => {}} = {}) {
  if (!navigator.bluetooth) throw Error('this browser has no Web Bluetooth');
  onStatus('choose the prototype…');
  const device = await navigator.bluetooth.requestDevice({filters: NAME_PREFIXES.map((namePrefix) => ({namePrefix})), optionalServices: [NUS]});
  device.addEventListener('gattserverdisconnected', () => { clearInterval(keep); onClose(); });
  onStatus(`connecting to ${device.name ?? 'the prototype'}…`);
  const server = await device.gatt.connect(), service = await server.getPrimaryService(NUS);
  const [rx, tx] = await Promise.all([service.getCharacteristic(RX), service.getCharacteristic(TX)]);
  const parser = packetParser((p) => onSample({hostT: performance.now(), ...p}));
  tx.addEventListener('characteristicvaluechanged', (e) => { const d = e.target.value; parser.push(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)); });
  await tx.startNotifications();
  const write = async (s) => { const b = new TextEncoder().encode(s); for (let i = 0; i < b.length; i += 20) await rx.writeValue(b.slice(i, i + 20)); };
  let keep = null;
  const api = {
    name: device.name ?? 'prototype', parser,
    async start() { await write(START); clearInterval(keep); keep = setInterval(() => write(START).catch(() => {}), 20000); },
    async stop() { clearInterval(keep); keep = null; await write(STOP); },
    disconnect() { clearInterval(keep); if (device.gatt.connected) device.gatt.disconnect(); },
  };
  onStatus(`connected to ${api.name}`);
  return api;
}
