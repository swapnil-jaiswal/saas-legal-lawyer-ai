import { afterEach, describe, expect, it, vi } from 'vitest';
import { readImportFile } from './readImportFile';

afterEach(() => vi.unstubAllGlobals());

const fakeFile = (bytes: Uint8Array, name: string, type: string, size = bytes.length) => {
  const arrayBuffer = vi.fn(async () => bytes.slice().buffer);
  const other = vi.fn(() => { throw new Error('only File.arrayBuffer may be used'); });
  const f = { name, type, size, lastModified: 0, arrayBuffer, text: other, stream: other, slice: other, bytes: other };
  return { file: f as unknown as File, arrayBuffer, other };
};

describe('readImportFile', () => {
  it('refuses a file above maxBytes before reading anything', async () => {
    const f = fakeFile(new Uint8Array(11), 'big.txt', 'text/plain');
    await expect(readImportFile(f.file, 10)).resolves.toEqual({ tooLarge: true });
    expect(f.arrayBuffer).not.toHaveBeenCalled();
  });

  it('refuses by the declared size, even if the content would be small', async () => {
    const f = fakeFile(new Uint8Array(1), 'big.docx', 'application/octet-stream', 5_000_000);
    await expect(readImportFile(f.file, 4_999_999)).resolves.toEqual({ tooLarge: true });
    expect(f.arrayBuffer).not.toHaveBeenCalled();
  });

  it('reads a file of exactly maxBytes with File.arrayBuffer, copying name and mime, pasted null', async () => {
    const data = new TextEncoder().encode('Zorvan Quillfeather');
    const f = fakeFile(data, 'notes.txt', 'text/plain');
    const r = await readImportFile(f.file, data.length);
    if ('tooLarge' in r) throw new Error('expected the file to be read');
    expect({ ...r, bytes: Array.from(r.bytes ?? []) }).toEqual({ fileName: 'notes.txt', mime: 'text/plain', bytes: Array.from(data), pasted: null });
    expect(r.bytes).toBeInstanceOf(Uint8Array);
    expect(f.arrayBuffer).toHaveBeenCalledTimes(1);
    expect(f.other).not.toHaveBeenCalled();
  });

  it('an empty file is bytes of length 0, not null', async () => {
    const f = fakeFile(new Uint8Array(0), 'empty.txt', 'text/plain');
    const r = await readImportFile(f.file, 100);
    expect('tooLarge' in r).toBe(false);
    if ('tooLarge' in r) return;
    expect(r.bytes).toBeInstanceOf(Uint8Array);
    expect(r.bytes?.length).toBe(0);
    expect(r.pasted).toBeNull();
  });

  it('sends nothing anywhere', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const xhr = vi.fn();
    vi.stubGlobal('XMLHttpRequest', xhr);
    const f = fakeFile(Uint8Array.of(1, 2, 3), 'Mirel.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const r = await readImportFile(f.file, 10);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    expect(r).toMatchObject({ fileName: 'Mirel.docx', bytes: Uint8Array.of(1, 2, 3) });
  });
});
