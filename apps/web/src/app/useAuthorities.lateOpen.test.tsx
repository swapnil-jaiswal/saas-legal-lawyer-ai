// A judgment that arrives after the advocate has moved on does not take the screen back.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CallResult } from '../contract';
import type { IkDocResponse } from '@arzi/core/api';
import { found, listed, setup } from './useAuthorities.lookupHarness';

const slowFirst = async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const s = setup([await listed('1', 'found'), await listed('2', 'found')],
    async (id): Promise<CallResult<IkDocResponse>> => { if (id === '91') await gate; return found(id); });
  return { s, release: () => release() };
};

describe('a late judgment', () => {
  it('does not replace the judgment opened after it', async () => {
    const { s, release } = await slowFirst();
    act(() => { s.hook.result.current.open('1'); });
    act(() => { s.hook.result.current.open('2'); });
    await s.settle();
    release();
    await s.settle();
    expect(s.hook.result.current.viewer.authorityId).toBe('2');
  });

  it('does not reopen a viewer that was closed', async () => {
    const { s, release } = await slowFirst();
    act(() => { s.hook.result.current.open('1'); });
    act(() => { s.hook.result.current.closeViewer(); });
    release();
    await s.settle();
    expect(s.hook.result.current.viewer.authorityId).toBeNull();
  });
});
