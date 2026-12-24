// A lookup that failed and then succeeded on the retry no longer says it failed.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { down, found, listed, setup } from './useAuthorities.lookupHarness';

describe('Try again after a failed lookup', () => {
  it('records what the second lookup found', async () => {
    let up = false;
    const s = setup([await listed('1', 'pending')], async (id) => (up ? found(id) : down));
    act(() => { s.hook.result.current.open('1'); });
    await s.settle();
    expect(s.saved().authorities[0]?.identity).toBe('lookup_failed');
    up = true;
    act(() => { s.hook.result.current.open('1'); });
    await s.settle();
    expect(s.hook.result.current.viewer.status).toBe('ready');
    expect(s.saved().authorities[0]?.identity).toBe('found');
  });
});
