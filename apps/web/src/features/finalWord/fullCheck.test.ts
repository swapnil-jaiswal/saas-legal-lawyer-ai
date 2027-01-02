// The in-page path of the full final Word check with a stand-in comparison, since the real one may still be a stub.
import { describe, expect, it, vi } from 'vitest';
import type { CompareWord, PackageParts, WordCompare } from '@arzi/core/wordFull/types';
import { TOO_LONG_BYTES } from './fullCheckTypes';
import { checkInPage, runFullCheck } from './fullCheck';

const encoder = new TextEncoder();
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const partsWith = (text: string): PackageParts => new Map([['word/document.xml',
  encoder.encode(`<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`)]]
);

const emptyResult = (): WordCompare => ({
  state: 'none',
  items: [],
  parts: [],
  couldNot: [],
  matchPercent: 100,
  unlike: false,
  notes: { numberedParagraphs: 0, oldFonts: [], unusedParts: [], counts: [], notText: [], calculatedFields: 0 },
});

describe('checkInPage', () => {
  it('returns the comparison result and the time it took, with the three steps in order', async () => {
    const result = emptyResult();
    const seen: string[] = [];
    const compare: CompareWord = vi.fn(() => result);
    const outcome = await checkInPage(partsWith('Invented words'), partsWith('Invented words'), compare, {
      onProgress: (progress) => { seen.push(progress.step); },
    });
    expect(outcome.kind).toBe('result');
    if (outcome.kind === 'result') {
      expect(outcome.result).toBe(result);
      expect(outcome.ms).toBeGreaterThanOrEqual(0);
    }
    expect(seen).toEqual(['reading_draft', 'reading_file', 'comparing']);
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it('says could_not when the comparison throws', async () => {
    const compare: CompareWord = () => { throw new Error('invented failure'); };
    expect(await checkInPage(partsWith('Invented words'), partsWith('Invented words'), compare))
      .toEqual({ kind: 'could_not' });
  });

  it('says could_not when a reading is not ok', async () => {
    const compare: CompareWord = vi.fn(() => emptyResult());
    const missing: PackageParts = new Map();
    expect(await checkInPage(missing, partsWith('Invented words'), compare)).toEqual({ kind: 'could_not' });
    expect(compare).not.toHaveBeenCalled();
  });

  it('says stopped when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const compare: CompareWord = vi.fn(() => emptyResult());
    expect(await checkInPage(partsWith('Invented words'), partsWith('Invented words'), compare,
      { signal: controller.signal })).toEqual({ kind: 'stopped' });
    expect(compare).not.toHaveBeenCalled();
  });

  it('says stopped when the signal aborts between the slices', async () => {
    const controller = new AbortController();
    const compare: CompareWord = vi.fn(() => emptyResult());
    const outcome = await checkInPage(partsWith('Invented words'), partsWith('Invented words'), compare, {
      signal: controller.signal,
      onProgress: (progress) => { if (progress.step === 'reading_draft') controller.abort(); },
    });
    expect(outcome).toEqual({ kind: 'stopped' });
    expect(compare).not.toHaveBeenCalled();
  });

  it('says too_long before reading when both files together pass the limit', async () => {
    const compare: CompareWord = vi.fn(() => emptyResult());
    const half = Math.floor(TOO_LONG_BYTES / 2) + 1;
    const draft: PackageParts = new Map([['word/document.xml', new Uint8Array(half)]]);
    const file: PackageParts = new Map([['word/document.xml', new Uint8Array(TOO_LONG_BYTES - half + 1)]]);
    expect(await checkInPage(draft, file, compare)).toEqual({ kind: 'too_long' });
    expect(compare).not.toHaveBeenCalled();
  });
});

describe('runFullCheck without a Worker', () => {
  it('says too_long through the same path', async () => {
    const half = Math.floor(TOO_LONG_BYTES / 2) + 1;
    const draft: PackageParts = new Map([['word/document.xml', new Uint8Array(half)]]);
    const file: PackageParts = new Map([['word/document.xml', new Uint8Array(TOO_LONG_BYTES - half + 1)]]);
    const controller = new AbortController();
    expect(await runFullCheck(draft, file, { signal: controller.signal })).toEqual({ kind: 'too_long' });
  });
});
