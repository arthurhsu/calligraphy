/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Big-endian binary writer and SFNT container packer with OpenType checksums.
 */

export class ByteWriter {
  private buf: Buffer;
  private pos: number = 0;

  constructor(initialCapacity: number = 256) {
    this.buf = Buffer.alloc(Math.max(16, initialCapacity));
  }

  get length(): number {
    return this.pos;
  }

  private ensure(extra: number): void {
    const needed = this.pos + extra;
    if (needed <= this.buf.length) return;
    let next = this.buf.length * 2;
    while (next < needed) next *= 2;
    const grown = Buffer.alloc(next);
    this.buf.copy(grown, 0, 0, this.pos);
    this.buf = grown;
  }

  writeUInt8(v: number): void {
    this.ensure(1);
    this.buf.writeUInt8(v & 0xff, this.pos);
    this.pos += 1;
  }

  writeInt8(v: number): void {
    this.ensure(1);
    this.buf.writeInt8(v, this.pos);
    this.pos += 1;
  }

  writeUInt16(v: number): void {
    this.ensure(2);
    this.buf.writeUInt16BE(v & 0xffff, this.pos);
    this.pos += 2;
  }

  writeInt16(v: number): void {
    this.ensure(2);
    this.buf.writeInt16BE(v, this.pos);
    this.pos += 2;
  }

  writeUInt32(v: number): void {
    this.ensure(4);
    this.buf.writeUInt32BE(v >>> 0, this.pos);
    this.pos += 4;
  }

  writeInt32(v: number): void {
    this.ensure(4);
    this.buf.writeInt32BE(v | 0, this.pos);
    this.pos += 4;
  }

  writeInt64(v: bigint): void {
    this.ensure(8);
    this.buf.writeBigInt64BE(v, this.pos);
    this.pos += 8;
  }

  writeFixed(v: number): void {
    this.writeInt32(Math.round(v * 65536));
  }

  writeTag(tag: string): void {
    if (tag.length !== 4) {
      throw new Error(`OpenType tag must be 4 ASCII chars, got "${tag}".`);
    }
    this.ensure(4);
    this.buf.write(tag, this.pos, 4, 'ascii');
    this.pos += 4;
  }

  writeBytes(data: Uint8Array): void {
    this.ensure(data.length);
    Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(this.buf, this.pos);
    this.pos += data.length;
  }

  writeAscii(str: string): void {
    const bytes = Buffer.from(str, 'ascii');
    this.writeBytes(bytes);
  }

  pad4(): void {
    const rem = this.pos & 3;
    if (rem !== 0) {
      const pad = 4 - rem;
      this.ensure(pad);
      this.buf.fill(0, this.pos, this.pos + pad);
      this.pos += pad;
    }
  }

  toBuffer(): Buffer {
    return Buffer.from(this.buf.subarray(0, this.pos));
  }
}

export function calcTableChecksum(data: Buffer): number {
  const paddedLen = (data.length + 3) & ~3;
  let sum = 0;
  for (let i = 0; i < paddedLen; i += 4) {
    const b0 = i < data.length ? data[i]! : 0;
    const b1 = i + 1 < data.length ? data[i + 1]! : 0;
    const b2 = i + 2 < data.length ? data[i + 2]! : 0;
    const b3 = i + 3 < data.length ? data[i + 3]! : 0;
    const word = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    sum = (sum + word) >>> 0;
  }
  return sum;
}

export function packSfnt(sfntVersion: number, tables: ReadonlyMap<string, Buffer>): Buffer {
  const tags = Array.from(tables.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const numTables = tags.length;
  const maxPow2 = highestPowerOf2(numTables);
  const searchRange = maxPow2 * 16;
  const entrySelector = Math.round(Math.log2(maxPow2));
  const rangeShift = numTables * 16 - searchRange;

  // Ensure head.checkSumAdjustment is zero before computing checksums.
  const entries = tags.map((tag) => {
    const src = tables.get(tag)!;
    const data = tag === 'head' ? Buffer.from(src) : src;
    if (tag === 'head') {
      data.writeUInt32BE(0, 8);
    }
    return { tag, data, checksum: calcTableChecksum(data), offset: 0 };
  });

  const headerSize = 12 + numTables * 16;
  let offset = headerSize;
  for (const e of entries) {
    e.offset = offset;
    offset += (e.data.length + 3) & ~3;
  }

  const out = Buffer.alloc(offset);
  out.writeUInt32BE(sfntVersion >>> 0, 0);
  out.writeUInt16BE(numTables, 4);
  out.writeUInt16BE(searchRange, 6);
  out.writeUInt16BE(entrySelector, 8);
  out.writeUInt16BE(rangeShift, 10);

  let dirPos = 12;
  let headOffset = -1;
  for (const e of entries) {
    out.write(e.tag, dirPos, 4, 'ascii');
    out.writeUInt32BE(e.checksum >>> 0, dirPos + 4);
    out.writeUInt32BE(e.offset >>> 0, dirPos + 8);
    out.writeUInt32BE(e.data.length >>> 0, dirPos + 12);
    dirPos += 16;
    e.data.copy(out, e.offset);
    if (e.tag === 'head') {
      headOffset = e.offset;
    }
  }

  if (headOffset >= 0) {
    const totalSum = calcTableChecksum(out);
    const adjustment = (0xb1b0afba - totalSum) >>> 0;
    out.writeUInt32BE(adjustment, headOffset + 8);
  }

  return out;
}

export function highestPowerOf2(n: number): number {
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
}
