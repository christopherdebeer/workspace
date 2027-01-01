/**
 * Minimal, dependency-free ZIP writer (STORED / no compression).
 *
 * A dynamic cell's deployment package is a single `index.js`, so we don't need
 * compression or a third-party library — just a correctly-framed ZIP. Lambda
 * accepts stored (method 0) archives. Keeping this tiny avoids pulling a zip
 * dependency into the control-plane Lambda bundle.
 */
import { Buffer } from 'node:buffer';

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (IEEE 802.3) of a buffer — the checksum ZIP entries require. */
export function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipFileEntry {
  /** Archive path, e.g. "index.js". */
  name: string;
  /**
   * File contents. A string is written as UTF-8; a Buffer is written verbatim.
   *
   * The Buffer arm is what lets a cell ship an ICON. Everything here used to be
   * `string`, and `Buffer.from(content, 'utf8')` on bytes that are not text
   * replaces every invalid sequence with U+FFFD — so a PNG did not arrive
   * corrupted, it arrived LARGER and wrong: measured on drive's icons, 19,203
   * bytes in and 34,465 bytes out. Silently, with a 200 and a content-type that
   * still said image/png.
   */
  content: string | Buffer;
}

/** An entry whose bytes are fetched only when the archive reaches them. */
export interface LazyZipFileEntry {
  name: string;
  content: string | Buffer | (() => Promise<Buffer>);
}

// Fixed DOS timestamp (1980-01-01 00:00:00) for deterministic, reproducible
// archives — the build does not depend on wall-clock time.
const DOS_TIME = 0;
const DOS_DATE = 0x0021; // (1980-1980)<<9 | 1<<5 | 1

const bytesOf = (content: string | Buffer): Buffer => (Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'));

/** The header that goes before an entry's data, and its record for the central directory. */
function entryHeaders(name: string, data: Buffer, offset: number): { local: Buffer; central: Buffer } {
  const nameBuf = Buffer.from(name, 'utf8');
  const crc = crc32(data);
  const size = data.length;

  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0); // local file header signature
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0, 6); // flags
  local.writeUInt16LE(0, 8); // method 0 = stored
  local.writeUInt16LE(DOS_TIME, 10);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(size, 18); // compressed size
  local.writeUInt32LE(size, 22); // uncompressed size
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28); // extra length
  nameBuf.copy(local, 30);

  const central = Buffer.alloc(46 + nameBuf.length);
  central.writeUInt32LE(0x02014b50, 0); // central dir header signature
  central.writeUInt16LE(20, 4); // version made by
  central.writeUInt16LE(20, 6); // version needed
  central.writeUInt16LE(0, 8); // flags
  central.writeUInt16LE(0, 10); // method
  central.writeUInt16LE(DOS_TIME, 12);
  central.writeUInt16LE(DOS_DATE, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(size, 20);
  central.writeUInt32LE(size, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt16LE(0, 30); // extra length
  central.writeUInt16LE(0, 32); // comment length
  central.writeUInt16LE(0, 34); // disk number
  central.writeUInt16LE(0, 36); // internal attrs
  central.writeUInt32LE(0, 38); // external attrs
  central.writeUInt32LE(offset, 42); // local header offset
  nameBuf.copy(central, 46);
  return { local, central };
}

/** The central directory and the end-of-archive record. */
function zipTail(centrals: Buffer[], offset: number): Buffer {
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // end of central directory signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir start disk
  eocd.writeUInt16LE(centrals.length, 8); // entries on this disk
  eocd.writeUInt16LE(centrals.length, 10); // total entries
  eocd.writeUInt32LE(centralDir.length, 12); // central dir size
  eocd.writeUInt32LE(offset, 16); // central dir offset
  eocd.writeUInt16LE(0, 20); // comment length
  return Buffer.concat([centralDir, eocd]);
}

/** Build a STORED (uncompressed) ZIP archive from the given entries. */
export function zipStore(entries: ZipFileEntry[]): Buffer {
  const out: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const data = bytesOf(entry.content);
    const { local, central } = entryHeaders(entry.name, data, offset);
    out.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }
  return Buffer.concat([...out, zipTail(centrals, offset)]);
}

/**
 * The same archive, byte for byte, in pieces: an entry's bytes exist only while it
 * passes through. Up to `ahead` lazy entries are fetched at once, so thousands of
 * small files do not cost one round trip each.
 */
export async function* zipStream(entries: LazyZipFileEntry[], ahead = 16): AsyncGenerator<Buffer> {
  const centrals: Buffer[] = [];
  let offset = 0;
  let next = 0;
  const window: Array<{ name: string; data: Promise<Buffer> }> = [];
  const fill = (): void => {
    while (window.length < ahead && next < entries.length) {
      const { name, content } = entries[next++];
      const data = typeof content === 'function' ? content() : Promise.resolve(bytesOf(content));
      data.catch(() => undefined); // reported when its turn comes, not as an unhandled rejection
      window.push({ name, data });
    }
  };
  for (fill(); window.length; fill()) {
    const head = window.shift()!;
    const data = await head.data;
    const { local, central } = entryHeaders(head.name, data, offset);
    centrals.push(central);
    offset += local.length + data.length;
    yield local;
    yield data;
  }
  yield zipTail(centrals, offset);
}
