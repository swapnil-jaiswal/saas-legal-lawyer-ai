import { describe, expect, it, vi } from 'vitest';
import { writeDocx } from './docxPackage';
import type { ZipEntry } from '../contract45';

const CT = '[Content_Types].xml';
const XML = (s: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><x>${s}</x>`;
const full = (): [string, string][] => [
  ['_rels/.rels', XML('rels')],
  ['word/document.xml', XML('Zorvan Quillfeather ₹ नमस्ते')],
  [CT, XML('types')],
  ['word/styles.xml', XML('styles')],
  ['word/_rels/document.xml.rels', XML('doc rels')],
];
const fakeZip = () => {
  const calls: ZipEntry[][] = [];
  const out = Uint8Array.of(80, 75, 5, 6);
  const zip = vi.fn((entries: readonly ZipEntry[]) => { calls.push([...entries]); return out; });
  return { zip, calls, out };
};

describe('writeDocx', () => {
  it('puts [Content_Types].xml first, then the other parts in map order', () => {
    const z = fakeZip();
    writeDocx(new Map(full()), { zip: z.zip });
    expect(z.zip).toHaveBeenCalledTimes(1);
    expect(z.calls[0]?.map((e) => e.name)).toEqual([CT, '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']);
  });

  it('adds nothing and drops nothing; names have no leading slash', () => {
    const z = fakeZip();
    writeDocx(new Map(full()), { zip: z.zip });
    const names = z.calls[0]?.map((e) => e.name) ?? [];
    expect(names.length).toBe(5);
    expect([...names].sort()).toEqual(full().map(([n]) => n).sort());
    for (const n of names) expect(n.startsWith('/'), n).toBe(false);
  });

  it('encodes every part as UTF-8 without a BOM, text kept exactly', () => {
    const z = fakeZip();
    writeDocx(new Map(full()), { zip: z.zip });
    for (const e of z.calls[0] ?? []) {
      expect(Array.from(e.data.slice(0, 3)), e.name).not.toEqual([0xef, 0xbb, 0xbf]);
      expect(new TextDecoder('utf-8', { fatal: true }).decode(e.data)).toBe(new Map(full()).get(e.name));
    }
    const doc = z.calls[0]?.find((e) => e.name === 'word/document.xml');
    expect(doc?.data).toEqual(new TextEncoder().encode(XML('Zorvan Quillfeather ₹ नमस्ते')));
  });

  it('returns the bytes from the injected zip writer', () => {
    const z = fakeZip();
    expect(writeDocx(new Map(full()), { zip: z.zip })).toBe(z.out);
  });

  for (const missing of ['word/document.xml', CT, '_rels/.rels']) {
    it(`throws before writing when ${missing} is missing`, () => {
      expect(writeDocx(new Map(full()), { zip: fakeZip().zip })).toBeInstanceOf(Uint8Array);   // the full map is fine
      const z = fakeZip();
      expect(() => writeDocx(new Map(full().filter(([n]) => n !== missing)), { zip: z.zip })).toThrow();
      expect(z.zip).not.toHaveBeenCalled();
    });
  }
});
