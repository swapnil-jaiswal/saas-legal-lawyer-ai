// The whole-package reader of the full final Word check: every entry, one failing entry at a time, and the limits.
import { describe, expect, it, vi } from 'vitest';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { crc32, writeZipStore } from '../../export/zip';
import type { InflateRawFn } from '../../export/zip';
import { MAX_PACKAGE_BYTES, unzipAll } from './unzipAll';

const encoder = new TextEncoder();
const bytesOf = (text: string): Uint8Array => encoder.encode(text);

const zlibInflate: InflateRawFn = async (bytes, limit) => {
  const out = new Uint8Array(inflateRawSync(bytes));
  return out.length > limit ? null : out;
};

/** One deflated entry, written here so the deflate path can be read with node's inflate in the test. */
const writeDeflated = (name: string, data: Uint8Array): Uint8Array => {
  const nameBytes = encoder.encode(name);
  const compressed = new Uint8Array(deflateRawSync(data));
  const crc = crc32(data);
  const localLength = 30 + nameBytes.length + compressed.length;
  const centralLength = 46 + nameBytes.length;
  const out = new Uint8Array(localLength + centralLength + 22);
  const view = new DataView(out.buffer);
  let p = 0;
  view.setUint32(p, 0x04034b50, true);
  view.setUint16(p + 4, 20, true);
  view.setUint16(p + 8, 8, true);
  view.setUint32(p + 14, crc, true);
  view.setUint32(p + 18, compressed.length, true);
  view.setUint32(p + 22, data.length, true);
  view.setUint16(p + 26, nameBytes.length, true);
  out.set(nameBytes, p + 30);
  out.set(compressed, p + 30 + nameBytes.length);

  p = localLength;
  view.setUint32(p, 0x02014b50, true);
  view.setUint16(p + 4, 20, true);
  view.setUint16(p + 6, 20, true);
  view.setUint16(p + 10, 8, true);
  view.setUint32(p + 16, crc, true);
  view.setUint32(p + 20, compressed.length, true);
  view.setUint32(p + 24, data.length, true);
  view.setUint16(p + 28, nameBytes.length, true);
  view.setUint32(p + 42, 0, true);
  out.set(nameBytes, p + 46);

  p = localLength + centralLength;
  view.setUint32(p, 0x06054b50, true);
  view.setUint16(p + 8, 1, true);
  view.setUint16(p + 10, 1, true);
  view.setUint32(p + 12, centralLength, true);
  view.setUint32(p + 16, localLength, true);
  return out;
};

const findBytes = (haystack: Uint8Array, needle: Uint8Array): number => {
  outer: for (let at = 0; at + needle.length <= haystack.length; at += 1) {
    for (let j = 0; j < needle.length; j += 1) if (haystack[at + j] !== needle[j]) continue outer;
    return at;
  }
  return -1;
};

describe('unzipAll', () => {
  it('reads stored entries, lists every name, and leaves out a folder entry', async () => {
    const xml = bytesOf('<w:document/>');
    const styles = bytesOf('<w:styles/>');
    const zip = writeZipStore([
      { name: 'word/', data: new Uint8Array(0) },
      { name: 'word/document.xml', data: xml },
      { name: 'word/styles.xml', data: styles },
    ]);
    const neverInflate: InflateRawFn = vi.fn(async () => { throw new Error('invented inflate call'); });
    const map = await unzipAll(zip, neverInflate);
    expect(map).not.toBeNull();
    const expected = (bytes: Uint8Array | null | undefined): number[] => Array.from(bytes ?? []);
    expect(map?.has('word/')).toBe(false);
    expect([...(map?.keys() ?? [])]).toEqual(['word/document.xml', 'word/styles.xml']);
    expect(expected(map?.get('word/document.xml'))).toEqual(Array.from(xml));
    expect(expected(map?.get('word/styles.xml'))).toEqual(Array.from(styles));
    expect(neverInflate).not.toHaveBeenCalled();
  });

  it('reads a deflated entry through the inflate given', async () => {
    const xml = bytesOf('<w:document><w:body>Invented words</w:body></w:document>');
    const zip = writeDeflated('word/document.xml', xml);
    const map = await unzipAll(zip, zlibInflate);
    expect(map).not.toBeNull();
    expect(Array.from(map?.get('word/document.xml') ?? [])).toEqual(Array.from(xml));
  });

  it('returns null when the directory cannot be read', async () => {
    const zip = writeZipStore([{ name: 'word/document.xml', data: bytesOf('invented') }]);
    const cut = zip.slice(0, zip.length - 10);
    expect(await unzipAll(cut, zlibInflate)).toBeNull();
    const broken = Uint8Array.from(zip);
    for (let at = 0; at + 4 <= broken.length; at += 1) {
      if (broken[at] === 0x50 && broken[at + 1] === 0x4b && broken[at + 2] === 0x01 && broken[at + 3] === 0x02) {
        broken[at + 3] = 0x09;
        break;
      }
    }
    expect(await unzipAll(broken, zlibInflate)).toBeNull();
  });

  it('gives null for the one entry that fails and keeps the other entries', async () => {
    const first = bytesOf('invented first entry words');
    const second = bytesOf('invented second entry words');
    const zip = writeZipStore([
      { name: 'word/first.xml', data: first },
      { name: 'word/second.xml', data: second },
    ]);
    const at = findBytes(zip, second);
    expect(at).toBeGreaterThanOrEqual(0);
    zip[at] = (zip[at] ?? 0) ^ 0xff;
    const map = await unzipAll(zip, zlibInflate);
    expect(map).not.toBeNull();
    expect(Array.from(map?.get('word/first.xml') ?? [])).toEqual(Array.from(first));
    expect(map?.get('word/second.xml')).toBeNull();
  });

  it('refuses the whole package when the declared sizes pass the limit', async () => {
    const zip = writeZipStore([
      { name: 'word/one.xml', data: bytesOf('one') },
      { name: 'word/two.xml', data: bytesOf('two') },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let patched = 0;
    for (let at = 0; at + 46 <= zip.length; at += 1) {
      if (view.getUint32(at, true) !== 0x02014b50) continue;
      view.setUint32(at + 24, Math.floor(MAX_PACKAGE_BYTES / 2) + 1024, true);
      patched += 1;
    }
    expect(patched).toBe(2);
    const inflate = vi.fn(zlibInflate);
    expect(await unzipAll(zip, inflate)).toBeNull();
    expect(inflate).not.toHaveBeenCalled();
  });

  it('gives null for an entry whose declared size passes the entry limit', async () => {
    const data = bytesOf('invented words');
    const zip = writeZipStore([
      { name: 'word/huge.xml', data },
      { name: 'word/small.xml', data },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const at = findBytes(zip, new Uint8Array([0x50, 0x4b, 0x01, 0x02]));
    expect(at).toBeGreaterThanOrEqual(0);
    view.setUint32(at + 24, 21 * 1024 * 1024, true);
    const map = await unzipAll(zip, zlibInflate);
    expect(map?.get('word/huge.xml')).toBeNull();
    expect(Array.from(map?.get('word/small.xml') ?? [])).toEqual(Array.from(data));
  });

  it('refuses a package with two entries of one name: the later copy, with other words, must not pass unseen', async () => {
    const zip = writeZipStore([
      { name: 'word/document.xml', data: bytesOf('<w:t>The order of Kestrov stands.</w:t>') },
      { name: 'word/document.xml', data: bytesOf('<w:t>The order of Quillon stands.</w:t>') },
    ]);
    expect(await unzipAll(zip, zlibInflate)).toBeNull();
  });
});
