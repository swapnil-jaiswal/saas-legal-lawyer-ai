// What the drafts list does when the store refuses a write, and when the open draft cannot be saved before a sign-in
// leaves the page. What the code should do: a refused write is said, never silently passed on; a draft is never
// shown as saved or deleted when the store did not take it; the page stays when the open draft is not stored.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDrafts } from './useDrafts';
import type { OneSignIn } from '../contractAuth';
import { readClientQuestionsMemo, saveClientQuestionsMemo } from '../features/clientQuestions/clientQuestionsMemo';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const CHANGE_NOT_SAVED = 'Your change was not saved. Your draft is as it was before. Try again.';
const NEW_DRAFT_LOST = 'Your new draft could not be saved. Try again.';
const DELETE_FAILED = 'The draft could not be deleted. Try again.';
const OPEN_DRAFT_NOT_SAVED = 'Your open draft could not be saved. Try again.';

// Built once, outside the hook, so the options are the same on every render.
const deviceIdFor = () => DEVICE;
const now = () => NOW;

const openHook = async (opts: {
  flush?: () => Promise<boolean>;
  oneSignIn?: OneSignIn;
  askUnsaved?: (proceed: () => void, refuse: () => void, leaves?: boolean) => void;
} = {}) => {
  const shared = fakeStore([record({ id: 'd1', versions: { [DEVICE]: 1 } }, { text: 'typed' })]);
  const sync = fakeStartSync();
  let seq = 0;
  const newId = () => `new-${++seq}`;
  // Built once, outside the hook's render callback, so the options are the same on every render.
  const options = {
    accountKey: 'sub-0001',
    email: 'advocate@example.com',
    openStore: async () => shared.store,
    deviceIdFor,
    startSync: sync.startSync,
    now,
    newId,
    ...(opts.flush === undefined ? {} : { flushOpenDraft: opts.flush }),
    ...(opts.oneSignIn === undefined ? {} : { oneSignIn: opts.oneSignIn }),
    ...(opts.askUnsaved === undefined ? {} : { askUnsaved: opts.askUnsaved }),
  };
  const hook = renderHook(() => useDrafts(options));
  await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
  return { shared, hook };
};

describe('the drafts list when the store refuses a write', () => {
  it('says the change was not saved and leaves the draft as it was when the store fails the write', async () => {
    const { shared, hook } = await openHook();
    shared.store.replaceIf.mockRejectedValueOnce(new Error('store offline'));

    let ok = true;
    await act(async () => { ok = await hook.result.current.updateMeta('d1', { status: 'ready' }); });

    expect(ok).toBe(false);
    expect(hook.result.current.notice).toBe(CHANGE_NOT_SAVED);
    expect(shared.rows.get('d1')?.meta.status).not.toBe('ready');
  });

  it('says a new draft was not made, and gives no id, when the store refuses the new record', async () => {
    const { shared, hook } = await openHook();
    shared.store.put.mockRejectedValueOnce(new Error('store full'));
    const before = shared.rows.size;

    let id: string | null = 'unset';
    await act(async () => { id = await hook.result.current.createDraft({ title: 'Invented plea', paperSize: 'A4' }); });

    expect(id).toBeNull();
    expect(hook.result.current.notice).toBe(NEW_DRAFT_LOST);
    expect(shared.rows.size).toBe(before);
  });

  it('says the delete failed and keeps the draft in the list when the store refuses the tombstone', async () => {
    const { shared, hook } = await openHook();
    shared.store.remove.mockRejectedValueOnce(new Error('store offline'));

    await act(() => hook.result.current.removeDraft('d1'));

    expect(hook.result.current.notice).toBe(DELETE_FAILED);
    expect(shared.rows.get('d1')?.meta.deleted).toBe(false);
    expect(hook.result.current.drafts?.find((d) => d.id === 'd1')?.deleted).toBe(false);
  });

  it('forgets the client questions memo of a deleted draft and keeps another account\'s', async () => {
    const memo = { ticks: { a: true }, opening: 'Namaste' };
    saveClientQuestionsMemo('sub-0001', 'd1', memo);
    saveClientQuestionsMemo('sub-0002', 'd1', memo);
    const { hook } = await openHook();

    await act(async () => { await hook.result.current.removeDraft('d1'); });

    expect(readClientQuestionsMemo('sub-0001', 'd1')).toBeNull();
    expect(readClientQuestionsMemo('sub-0002', 'd1')).toEqual(memo);
    window.localStorage.clear();
  });
});

describe('the open draft before a sign-in leaves the page', () => {
  it('keeps the page here and says the open draft is not saved when its save fails', async () => {
    const begin = vi.fn();
    const oneSignIn = { mode: () => 'redirect', driveGranted: () => false, begin } as unknown as OneSignIn;
    const flush = vi.fn(async () => {
      throw new Error('store offline');
    });
    const { hook } = await openHook({ flush, oneSignIn });
    await act(async () => { hook.result.current.open('d1'); });

    await act(async () => { hook.result.current.connectDrive(); });

    await waitFor(() => expect(hook.result.current.notice).toBe(OPEN_DRAFT_NOT_SAVED));
    expect(flush).toHaveBeenCalledTimes(1);
    expect(begin).not.toHaveBeenCalled();
  });

  it('asks the unsaved question as a leave, so an answer still on its way is asked about too', async () => {
    const begin = vi.fn();
    const oneSignIn = { mode: () => 'redirect', driveGranted: () => false, begin } as unknown as OneSignIn;
    const asked: (boolean | undefined)[] = [];
    const askUnsaved = vi.fn((proceed: () => void, _refuse: () => void, leaves?: boolean) => {
      asked.push(leaves);
      proceed();
    });
    const { hook } = await openHook({ flush: vi.fn(async () => true), oneSignIn, askUnsaved });
    await act(async () => { hook.result.current.open('d1'); });

    await act(async () => { hook.result.current.connectDrive(); });

    expect(askUnsaved).toHaveBeenCalledTimes(1);
    expect(asked).toEqual([true]);
    await waitFor(() => expect(begin).toHaveBeenCalledWith({ drive: true }));
  });
});
