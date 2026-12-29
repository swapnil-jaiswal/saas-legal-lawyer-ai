// An added judgment (a search hit) leaves the list at once with what the search itself said about it, never staying
// at "Checking" waiting for a lookup nothing starts. Invented data only.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setup } from './useAuthorities.lookupHarness';

describe('the badge of a judgment added from search', () => {
  it('is decided from the search hit itself, never left at Checking', async () => {
    const s = setup([], async () => { throw new Error('no lookup is made for a new hit'); });
    await act(async () => {
      await s.hook.result.current.addHit({ docId: '555', title: 'Invented report 555', court: 'Invented Court',
        date: '2001-01-01', citation: '(2031) 4 ZQX 555', snippet: 'made up words' });
    });
    expect(s.saved().authorities).toHaveLength(1);
    expect(s.saved().authorities[0]?.identity).toBe('found');
  });
});
