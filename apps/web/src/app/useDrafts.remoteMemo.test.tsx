// A draft deleted on another device leaves no client questions memo behind on this one.
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const deviceIdFor = () => DEVICE;
const now = () => NOW;
const memo = JSON.stringify({ ticks: { q1: true }, opening: null });

describe('useDrafts clears the client questions memo of a draft deleted elsewhere', () => {
  it('removes the memo of a draft that is gone and keeps one of a draft still there', async () => {
    window.localStorage.setItem('arzi.clientQuestionsMemo.sub-0001.gone', memo);
    window.localStorage.setItem('arzi.clientQuestionsMemo.sub-0001.kept', memo);
    const { store } = fakeStore([record({ id: 'kept' }), record({ id: 'gone', deleted: true })]);
    const openStore = async () => store;
    const startSync = fakeStartSync().startSync;
    const newId = () => 'new-1';

    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    expect(window.localStorage.getItem('arzi.clientQuestionsMemo.sub-0001.gone')).toBeNull();
    expect(window.localStorage.getItem('arzi.clientQuestionsMemo.sub-0001.kept')).toBe(memo);
  });
});
