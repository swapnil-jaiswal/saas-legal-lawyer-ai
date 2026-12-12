import { describe, expect, it, vi } from 'vitest';
import { MAX_ENTRY_BYTES, crc32, readZipEntry, writeZipStore } from './zip';

const enc = (s: string) => new TextEncoder().encode(s);
const DOS_DATE_1980_01_01 = (0 << 9) | (1 << 5) | 1;

// Independent CRC-32 (IEEE, reflected) for the hand-built archives below.
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const refCrc = (d: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of d) c = (TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Our own reader of the writer's output: end record → central directory → local headers.
function inspect(zip: Uint8Array) {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  const count = v.getUint16(eocd + 10, true);
  expect(v.getUint16(eocd + 8, true)).toBe(count);
  expect(v.getUint16(eocd + 20, true)).toBe(0);   // no comment
  const cdSize = v.getUint32(eocd + 12, true);
  const cdOff = v.getUint32(eocd + 16, true);
  expect(cdOff + cdSize).toBe(eocd);
  const entries: { name: string; data: Uint8Array }[] = [];
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const flag = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true);
    const time = v.getUint16(p + 12, true), date = v.getUint16(p + 14, true);
    const crc = v.getUint32(p + 16, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const lho = v.getUint32(p + 42, true);
    expect({ flag, method, time, date }).toEqual({ flag: 0, method: 0, time: 0, date: DOS_DATE_1980_01_01 });
    expect(csize).toBe(usize);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nlen));
    // local header mirrors the central one
    expect(v.getUint32(lho, true)).toBe(0x04034b50);
    expect(v.getUint16(lho + 6, true)).toBe(0);
    expect(v.getUint16(lho + 8, true)).toBe(0);
    expect(v.getUint16(lho + 10, true)).toBe(0);
    expect(v.getUint16(lho + 12, true)).toBe(DOS_DATE_1980_01_01);
    expect(v.getUint32(lho + 14, true)).toBe(crc);
    expect(v.getUint32(lho + 18, true)).toBe(csize);
    expect(v.getUint32(lho + 22, true)).toBe(usize);
    expect(v.getUint16(lho + 26, true)).toBe(nlen);
    const lx = v.getUint16(lho + 28, true);
    expect(new TextDecoder().decode(zip.subarray(lho + 30, lho + 30 + nlen))).toBe(name);
    const start = lho + 30 + nlen + lx;
    const data = zip.slice(start, start + csize);
    expect(refCrc(data)).toBe(crc);
    entries.push({ name, data });
    p += 46 + nlen + xlen + clen;
  }
  expect(p).toBe(eocd);
  return entries;
}

// Hand-built archive for reader tests, so the reader is not checked only against our writer.
type Raw = { name: string; data: Uint8Array; method?: number; crc?: number; size?: number; inCd?: boolean };
function build(raws: Raw[]): Uint8Array {
  const out: number[] = [];
  const cd: number[] = [];
  const u16 = (a: number[], n: number) => a.push(n & 0xff, (n >>> 8) & 0xff);
  const u32 = (a: number[], n: number) => { u16(a, n & 0xffff); u16(a, n >>> 16); };
  let count = 0;
  for (const r of raws) {
    const name = enc(r.name), off = out.length, crc = r.crc ?? refCrc(r.data), m = r.method ?? 0, size = r.size ?? r.data.length;
    u32(out, 0x04034b50); u16(out, 20); u16(out, 0); u16(out, m); u16(out, 0); u16(out, 33);
    u32(out, crc); u32(out, r.data.length); u32(out, size); u16(out, name.length); u16(out, 0);
    out.push(...name, ...r.data);
    if (r.inCd === false) continue;
    count++;
    u32(cd, 0x02014b50); u16(cd, 20); u16(cd, 20); u16(cd, 0); u16(cd, m); u16(cd, 0); u16(cd, 33);
    u32(cd, crc); u32(cd, r.data.length); u32(cd, size); u16(cd, name.length); u16(cd, 0); u16(cd, 0);
    u16(cd, 0); u16(cd, 0); u32(cd, 0); u32(cd, off); cd.push(...name);
  }
  const cdOff = out.length;
  out.push(...cd);
  u32(out, 0x06054b50); u16(out, 0); u16(out, 0); u16(out, count); u16(out, count); u32(out, cd.length); u32(out, cdOff); u16(out, 0);
  return Uint8Array.from(out);
}
const noInflate = async (): Promise<Uint8Array> => { throw new Error('inflate must not be called'); };

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(enc('123456789'))).toBe(0xcbf43926);
  });

  it('is 0 for empty input and unsigned for every input', () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
    const d = Uint8Array.from({ length: 300 }, (_, i) => (i * 37) & 0xff);
    expect(crc32(d)).toBe(refCrc(d));
    expect(crc32(Uint8Array.of(0xff, 0xff, 0xff, 0xff))).toBeGreaterThan(0);
  });
});

describe('writeZipStore', () => {
  it('writes store-only entries with exact headers, offsets and end record', () => {
    const zip = writeZipStore([{ name: '[Content_Types].xml', data: enc('<a/>') }, { name: 'word/document.xml', data: enc('Zorvan & Mirel') }]);
    const got = inspect(zip);
    expect(got.map((e) => e.name)).toEqual(['[Content_Types].xml', 'word/document.xml']);
    expect(new TextDecoder().decode(got[1]?.data)).toBe('Zorvan & Mirel');
  });

  it('has exactly the bytes a store-only ZIP needs, nothing more', () => {
    const entries = [{ name: 'a.xml', data: enc('one') }, { name: 'b/c.xml', data: enc('') }, { name: 'd', data: new Uint8Array(1000) }];
    const zip = writeZipStore(entries);
    const expected = entries.reduce((n, e) => n + 30 + e.name.length + e.data.length + 46 + e.name.length, 22);
    expect(zip.length).toBe(expected);
    expect(inspect(zip).map((e) => e.data.length)).toEqual([3, 0, 1000]);
  });

  it('equal input gives byte-identical output, whenever it runs', () => {
    const entries = [{ name: 'x.txt', data: enc('Quillfeather') }];
    const a = writeZipStore(entries);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2031-07-09T10:11:12Z'));
    try {
      expect(writeZipStore(entries)).toEqual(a);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an empty list is a valid empty archive', () => {
    const zip = writeZipStore([]);
    expect(zip.length).toBe(22);
    expect(inspect(zip)).toEqual([]);
  });

  it('does not change the input bytes', () => {
    const data = enc('Tandakar');
    writeZipStore([{ name: 'n', data }]);
    expect(new TextDecoder().decode(data)).toBe('Tandakar');
  });
});

describe('readZipEntry', () => {
  it('reads stored entries by name from our writer and from a hand-built archive', async () => {
    const zip = writeZipStore([{ name: 'a.xml', data: enc('first') }, { name: 'word/document.xml', data: enc('second') }]);
    expect(new TextDecoder().decode((await readZipEntry(zip, 'word/document.xml', noInflate)) ?? undefined)).toBe('second');
    const hand = build([{ name: 'p.txt', data: enc('Mirel') }]);
    expect(new TextDecoder().decode((await readZipEntry(hand, 'p.txt', noInflate)) ?? undefined)).toBe('Mirel');
  });

  it('gives null for a name that is not in the archive', async () => {
    const zip = writeZipStore([{ name: 'a.xml', data: enc('first') }]);
    expect(await readZipEntry(zip, 'b.xml', noInflate)).toBeNull();
    expect(await readZipEntry(zip, 'A.XML', noInflate)).toBeNull();
  });

  it('walks the central directory, not the local headers', async () => {
    // a stale local entry with the same name precedes the real one and is not in the central directory
    const zip = build([{ name: 'w.xml', data: enc('stale'), inCd: false }, { name: 'w.xml', data: enc('current') }]);
    expect(new TextDecoder().decode((await readZipEntry(zip, 'w.xml', noInflate)) ?? undefined)).toBe('current');
  });

  it('inflates method 8 through the injected inflateRaw and checks the CRC of the result', async () => {
    const plain = enc('Zorvan Quillfeather inflated');
    const compressed = Uint8Array.from([9, 8, 7, 6]);
    const zip = build([{ name: 'word/document.xml', data: compressed, method: 8, crc: refCrc(plain), size: plain.length }]);
    const inflate = vi.fn(async (b: Uint8Array) => { expect(Array.from(b)).toEqual([9, 8, 7, 6]); return plain; });
    expect(new TextDecoder().decode((await readZipEntry(zip, 'word/document.xml', inflate)) ?? undefined)).toBe('Zorvan Quillfeather inflated');
    expect(inflate).toHaveBeenCalledTimes(1);
  });

  it('gives null on a bad CRC, stored or inflated', async () => {
    const d = enc('data');
    expect(await readZipEntry(build([{ name: 'a', data: d, crc: refCrc(d) ^ 1 }]), 'a', noInflate)).toBeNull();
    const zip = build([{ name: 'b', data: Uint8Array.of(1), method: 8, crc: 1234, size: 4 }]);
    expect(await readZipEntry(zip, 'b', async () => d)).toBeNull();
  });

  it('gives null for an unknown method and when inflate fails', async () => {
    expect(await readZipEntry(build([{ name: 'a', data: enc('x'), method: 12 }]), 'a', noInflate)).toBeNull();
    const zip = build([{ name: 'b', data: Uint8Array.of(1), method: 8, crc: 0, size: 0 }]);
    expect(await readZipEntry(zip, 'b', async () => { throw new Error('corrupt'); })).toBeNull();
  });

  it('gives null for a truncated or non-ZIP input, never throws', async () => {
    const zip = writeZipStore([{ name: 'a.xml', data: enc('some longer content here') }]);
    for (const cut of [1, 10, 22, 40, zip.length - 5]) {
      await expect(readZipEntry(zip.slice(0, zip.length - cut), 'a.xml', noInflate)).resolves.toBeNull();
    }
    await expect(readZipEntry(new Uint8Array(0), 'a.xml', noInflate)).resolves.toBeNull();
    await expect(readZipEntry(enc('not a zip file at all, Mirel Tandakar'), 'a.xml', noInflate)).resolves.toBeNull();
  });

  it('gives null when the central directory points past the end of the data', async () => {
    const zip = build([{ name: 'a', data: enc('abc') }]);
    const v = new DataView(zip.buffer);
    v.setUint32(zip.length - 22 + 16, zip.length + 100, true);   // central directory offset beyond the file
    expect(await readZipEntry(zip, 'a', noInflate)).toBeNull();
  });

  // A header that promises gigabytes is refused on the declaration: nothing is inflated, so nothing can expand.
  it('refuses an entry whose declared size is above the cap before anything is inflated', async () => {
    const inflate = vi.fn(async () => new Uint8Array(1));
    for (const size of [MAX_ENTRY_BYTES + 1, 0x7fffffff]) {
      const zip = build([{ name: 'word/document.xml', data: Uint8Array.of(9), method: 8, size }]);
      expect(await readZipEntry(zip, 'word/document.xml', inflate)).toBeNull();
    }
    expect(inflate).not.toHaveBeenCalled();
  });

  it('tells the inflate the declared size, so the stream can stop at it', async () => {
    const zip = build([{ name: 'a.xml', data: Uint8Array.of(1), method: 8, crc: 0, size: 10 }]);
    const inflate = vi.fn(async (_b: Uint8Array, limit: number) => new Uint8Array(limit + 1));
    expect(await readZipEntry(zip, 'a.xml', inflate)).toBeNull();
    expect(inflate).toHaveBeenCalledTimes(1);
    expect(inflate.mock.calls[0]?.[1]).toBe(10);
  });

  it('gives null when the inflate stopped at the cap and returned nothing', async () => {
    const zip = build([{ name: 'a.xml', data: Uint8Array.of(1), method: 8, crc: 0, size: 10 }]);
    expect(await readZipEntry(zip, 'a.xml', async () => null)).toBeNull();
  });

  it('takes a smaller cap from its caller and refuses an entry above it', async () => {
    const plain = enc('under a kilobyte');
    const zip = build([{ name: 'a.xml', data: Uint8Array.of(1), method: 8, crc: refCrc(plain), size: plain.length }]);
    const inflate = vi.fn(async () => plain);
    expect(await readZipEntry(zip, 'a.xml', inflate, 4)).toBeNull();
    expect(inflate).not.toHaveBeenCalled();
    expect(await readZipEntry(zip, 'a.xml', inflate, 4096)).toEqual(plain);
  });
});
