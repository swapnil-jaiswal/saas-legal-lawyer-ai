// Pressing Mark twice on one selection marks the passage once.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { found, listed, setup } from './useAuthorities.lookupHarness';

describe('Mark pressed twice', () => {
  it('stores one passage', async () => {
    const s = setup([await listed('1', 'found')], async (id) => found(id));
    act(() => { s.hook.result.current.open('1'); });
    await s.settle();
    act(() => { s.hook.result.current.mark('1', 0, 8); s.hook.result.current.mark('1', 0, 8); });
    await s.settle();
    expect(s.saved().authorities[0]?.passages).toHaveLength(1);
  });
});
