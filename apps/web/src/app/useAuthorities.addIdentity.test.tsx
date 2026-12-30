// An added judgment (a search hit) leaves the list at once, but it is never called Found before a lookup answers:
// until then its badge says Not checked yet, like a manual entry, and the button that opens it runs the check.
// Invented data only.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setup } from './useAuthorities.lookupHarness';

describe('the badge of a judgment added from search', () => {
  it('says Not checked yet, never Found, until a lookup answers', async () => {
    const s = setup([], async () => { throw new Error('no lookup is made when a hit is added'); });
    await act(async () => {
      await s.hook.result.current.addHit({ docId: '555', title: 'Invented report 555', court: 'Invented Court',
        date: '2001-01-01', citation: '(2031) 4 ZQX 555', snippet: 'made up words' });
    });
    expect(s.saved().authorities).toHaveLength(1);
    expect(s.saved().authorities[0]?.identity).toBe('not_checked');
  });
});
