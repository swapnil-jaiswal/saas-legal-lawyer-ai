// The kept suggestions of fact texts are forgotten on demand (sign-out, another draft), and their count is bounded.
import { describe, expect, it } from 'vitest';
import { clearFactDetailCache, detailGaps, factDetailCacheSize } from './factDetails';
import type { DetailFact } from './factDetails';

const fact = (id: string, text: string): DetailFact => ({ id, text, status: 'confirmed' });

describe('the fact suggestion cache', () => {
  it('keeps a read text and forgets every one when cleared, with the same answer after', () => {
    clearFactDetailCache();
    const input = { facts: [fact('f1', 'Shri Zorvan Quillfeather lives in village Exampur.')], draft: 'The petitioner lives nearby.' };
    const first = detailGaps(input);
    expect(factDetailCacheSize()).toBeGreaterThan(0);
    clearFactDetailCache();
    expect(factDetailCacheSize()).toBe(0);
    expect(detailGaps(input)).toEqual(first);
  });

  it('reuses a kept text: reading the same fact again keeps one entry and gives the same answer', () => {
    clearFactDetailCache();
    const input = { facts: [fact('f1', 'Shri Zorvan Quillfeather lives in village Exampur.')], draft: 'The petitioner lives nearby.' };
    const first = detailGaps(input);
    const kept = factDetailCacheSize();
    expect(kept).toBe(1);
    expect(detailGaps(input)).toEqual(first);
    expect(factDetailCacheSize()).toBe(kept);
    clearFactDetailCache();
  });

  it('never keeps more than 64 texts', () => {
    clearFactDetailCache();
    for (let i = 0; i < 150; i += 1) {
      detailGaps({ facts: [fact(`f${i}`, `Shri Zorvan Quill${i} lives in village Exampur ${i}.`)], draft: 'The petitioner lives nearby.' });
      expect(factDetailCacheSize()).toBeLessThanOrEqual(64);
    }
    clearFactDetailCache();
  });

  it('keeps every fact of a draft with more than 64, so none is read again, and gives the same answer', () => {
    clearFactDetailCache();
    const facts = Array.from({ length: 200 }, (_, i) => fact(`f${i}`, `Shri Zorvan Quill${i} lives in village Exampur ${i}.`));
    const input = { facts, draft: 'The petitioner lives nearby.' };
    const first = detailGaps(input);
    expect(factDetailCacheSize()).toBe(200);
    expect(detailGaps(input)).toEqual(first);
    expect(factDetailCacheSize()).toBe(200);
    clearFactDetailCache();
  });
});
