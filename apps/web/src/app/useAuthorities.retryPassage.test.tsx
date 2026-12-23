// A marked passage that could not be read is read again once the judgment has been opened.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { down, found, listed, setup } from './useAuthorities.lookupHarness';

describe('opening a judgment whose first read failed', () => {
  it('reads its marked passage from the text now on screen, with no further lookup', async () => {
    let up = false;
    const s = setup([await listed('1', 'found', true)], async (id) => (up ? found(id) : down), true);
    await s.settle();
    expect(s.hook.result.current.passageStateOf('1', 'p1')).toBe('unreadable');
    up = true;
    const before = s.doc.mock.calls.length;
    act(() => { s.hook.result.current.open('1'); });
    await s.settle();
    expect(s.hook.result.current.viewer.status).toBe('ready');
    expect(s.hook.result.current.passageStateOf('1', 'p1')).toBe('available');
    expect(s.doc.mock.calls.length).toBe(before + 1);
  });
});
