// A .zip file, written and read with Node alone: a release's archive has to open by double click on any computer, and
// the build has to unpack it on any system without a `tar` or `unzip` command. Deflate or stored, UTF-8 names, no
// zip64 (a release is far below 4 GB), a fixed date so the same files give the same bytes. Tests: test/release.test.mjs.
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (/** @type {Buffer} */ data) => {
  let c = 0xffffffff;
  for (const byte of data) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const DATE = 0x21; // 1 January 1980, the format's first day
const UTF8 = 0x0800;
const LIMIT = 0xffffffff;

/** @typedef {{ name: string, data: Buffer }} Entry */

/** the archive of `entries`, in the order given; names use `/` */
export function zip(/** @type {Entry[]} */ entries) {
  if (entries.length > 0xffff) throw new Error(`too many files for one archive (${entries.length})`);
  /** @type {Buffer[]} */
  const parts = [];
  /** @type {Buffer[]} */
  const directory = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const packed = deflateRawSync(data, { level: 9 });
    const [method, body] = packed.length < data.length ? [8, packed] : [0, data];
    const file = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(UTF8, 6);
    head.writeUInt16LE(method, 8);
    head.writeUInt16LE(0, 10);
    head.writeUInt16LE(DATE, 12);
    head.writeUInt32LE(crc32(data), 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    head.copy(central, 6, 4, 30); // version needed … name length: the same fields, in the same order
    central.writeUInt32LE(offset, 42);
    parts.push(head, file, body);
    directory.push(central, file);
    offset += head.length + file.length + body.length;
    if (offset > LIMIT) throw new Error('the archive would pass 4 GB');
  }
  const size = directory.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

/** the files of an archive written by `zip` (or any plain zip); throws on one it cannot read or whose contents fail their check */
export function unzip(/** @type {Buffer} */ archive) {
  let at = archive.length - 22;
  while (at >= 0 && archive.readUInt32LE(at) !== 0x06054b50) at--; // the end record, before an optional comment
  if (at < 0) throw new Error('not a zip archive');
  const count = archive.readUInt16LE(at + 10);
  let p = archive.readUInt32LE(at + 16);
  /** @type {Entry[]} */
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (archive.readUInt32LE(p) !== 0x02014b50) throw new Error('the zip archive is cut short');
    const method = archive.readUInt16LE(p + 10);
    const crc = archive.readUInt32LE(p + 16);
    const packed = archive.readUInt32LE(p + 20);
    const nameLength = archive.readUInt16LE(p + 28);
    const local = archive.readUInt32LE(p + 42);
    const name = archive.toString('utf8', p + 46, p + 46 + nameLength);
    p += 46 + nameLength + archive.readUInt16LE(p + 30) + archive.readUInt16LE(p + 32);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const body = archive.subarray(start, start + packed);
    if (method !== 0 && method !== 8) throw new Error(`${name}: packed in a way this reader does not know`);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    if (crc32(data) !== crc) throw new Error(`${name}: its contents do not match its checksum`);
    if (!name.endsWith('/')) entries.push({ name, data }); // a folder entry holds nothing
  }
  return entries;
}
