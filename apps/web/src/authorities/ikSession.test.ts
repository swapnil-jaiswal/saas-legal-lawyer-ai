import { describe, expect, it, vi } from 'vitest';
import { createIkSessionScope, judgmentLeaks } from './ikSession';

describe('createIkSessionScope', () => {
  it('clears on sign-out and on a change of account, never on the same account again', () => {
    const cache = { clear: vi.fn() };
    const scope = createIkSessionScope(cache);
    scope.accountChanged('sub-a');
    expect(cache.clear).toHaveBeenCalledTimes(0);
    scope.accountChanged('sub-a');
    expect(cache.clear).toHaveBeenCalledTimes(0);
    scope.accountChanged('sub-b');
    expect(cache.clear).toHaveBeenCalledTimes(1);
    scope.accountChanged(null);
    expect(cache.clear).toHaveBeenCalledTimes(2);
    scope.accountChanged('sub-b');
    expect(cache.clear).toHaveBeenCalledTimes(2);
  });
  it('a first sign-in after nothing clears too, so nothing from before can show', () => {
    const cache = { clear: vi.fn() };
    const scope = createIkSessionScope(cache);
    scope.accountChanged(null);
    scope.accountChanged('sub-a');
    expect(cache.clear).toHaveBeenCalledTimes(1);
  });
});

describe('judgmentLeaks', () => {
  const judgment = 'The appellant Quillmere was never served with the notice. ' +
    'The Board of Varnal acted without hearing. Hence the order is set aside and the matter remitted.';
  it('finds nothing in a draft that stores offsets and a digest only', () => {
    const stored = JSON.stringify({ authorities: [{ passages: [{ id: 's1', start: 4, end: 40, sha256: 'a'.repeat(64) }] }] });
    expect(judgmentLeaks(stored, judgment, [])).toEqual([]);
  });
  it('finds a run of the judgment stored anywhere, even with other spacing or escaped', () => {
    const stored = JSON.stringify({ x: 'The Board of Varnal   acted without\nhearing.' });
    expect(judgmentLeaks(stored, judgment, []).length).toBeGreaterThan(0);
  });
  it('allows the passage the advocate confirmed and nothing beyond it', () => {
    const passage = 'The Board of Varnal acted without hearing.';
    expect(judgmentLeaks(JSON.stringify({ q: passage }), judgment, [passage])).toEqual([]);
    expect(judgmentLeaks(JSON.stringify({ q: passage + ' Hence the order is set aside' }), judgment, [passage]).length)
      .toBeGreaterThan(0);
  });
  it('short common words never count as a leak', () => {
    expect(judgmentLeaks(JSON.stringify({ q: 'the order is' }), judgment, [])).toEqual([]);
  });
  it('a Hindi judgment is checked the same way', () => {
    const hi = 'अपीलकर्ता को कभी भी नोटिस नहीं दिया गया और बोर्ड ने सुनवाई के बिना आदेश पारित किया।';
    expect(judgmentLeaks(JSON.stringify({ q: hi.slice(5, 60) }), hi, []).length).toBeGreaterThan(0);
  });
});
