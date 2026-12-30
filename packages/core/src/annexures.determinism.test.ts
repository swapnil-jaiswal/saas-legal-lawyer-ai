// The annexure references on 200 seeded drafts stay the same before and after the one matcher.
// Invented names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { annexureReferences } from './annexures';
import { makeMatter, type Shape } from './annexures.speedFixture';

describe('the same references on 200 seeded drafts', () => {
  it('puts back the same labels, places and paragraphs before and after the one matcher', () => {
    let digest = 2166136261;
    const mix = (text: string): void => {
      for (let i = 0; i < text.length; i += 1) {
        digest ^= text.charCodeAt(i);
        digest = Math.imul(digest, 16777619);
      }
      digest ^= 0xff;
      digest = Math.imul(digest, 16777619);
    };
    let total = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const shape: Shape = { paragraphs: 60, annexures: 60, parties: 40, dates: 80, authorities: 50,
        mentions: 1 + (seed % 4) };
      const { matter, labelOf } = makeMatter(seed * 7919, shape);
      const refs = annexureReferences(matter, labelOf);
      total += refs.length;
      mix(JSON.stringify(refs));
    }
    expect(total).toBeGreaterThan(200);
    expect((digest >>> 0).toString(16)).toBe('f6d6211');
  }, 60000);
});
