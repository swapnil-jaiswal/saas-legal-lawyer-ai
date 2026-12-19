// The first fact the advocate must confirm before drafting (decision 6.8).
import { describe, expect, it } from 'vitest';
import type { Fact } from '@arzi/core/matter';
import { firstUnconfirmedFact } from './factFocus';

const at = '2026-01-05T09:00:00.000Z';
const fact = (id: string, status: Fact['status']): Fact =>
  ({ id, text: `Fact ${id}`, source: 'interview', status, quote: null, createdAt: at });

describe('firstUnconfirmedFact', () => {
  it('names the first fact that is not confirmed, in list order', () => {
    expect(firstUnconfirmedFact([fact('f1', 'confirmed'), fact('f2', 'proposed'), fact('f3', 'proposed')])).toBe('f2');
    expect(firstUnconfirmedFact([fact('f1', 'proposed'), fact('f2', 'confirmed')])).toBe('f1');
  });

  it('is null when every fact is confirmed or there is no fact at all', () => {
    expect(firstUnconfirmedFact([fact('f1', 'confirmed'), fact('f2', 'confirmed')])).toBeNull();
    expect(firstUnconfirmedFact([])).toBeNull();
  });
});
