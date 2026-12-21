// The holder of a Due list's typed dates: Discard never lets go of a draft while a write of it is on its way, in
// either order the write comes back (review 17, Major 3), and a write still waiting its turn is simply dropped.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDueDatesPending } from './dueDatesPending';
import type { DraftDatesPatch } from './DraftDatesFields';

type Send = (id: string, patch: DraftDatesPatch) => Promise<boolean>;

const NOTE = 'Invented order: reply in two weeks';

const heldSend = (): { send: ReturnType<typeof vi.fn<Send>>; answer: (at: number, stored: boolean) => void } => {
  const answers: ((stored: boolean) => void)[] = [];
  const send = vi.fn<Send>(() => new Promise<boolean>((resolve) => { answers.push(resolve); }));
  return { send, answer: (at, stored) => answers[at]!(stored) };
};

// A failed first write, then Try again (an empty change) still on its way.
const failedThenRetrying = async () => {
  const { send, answer } = heldSend();
  const hook = renderHook(() => useDueDatesPending('account-a', send));
  act(() => { hook.result.current.write('d1', { orderNote: NOTE }); });
  expect(hook.result.current.writingOf('d1')).toBe(true);
  await act(async () => { answer(0, false); });
  expect(hook.result.current.failedOf('d1')).toBe(true);
  expect(hook.result.current.writingOf('d1')).toBe(false);
  act(() => { hook.result.current.write('d1', {}); });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith('d1', { orderNote: NOTE });
  expect(hook.result.current.writingOf('d1')).toBe(true);
  // Discard while the retry is on its way is refused and changes nothing.
  let letGo = true;
  act(() => { letGo = hook.result.current.discard('d1'); });
  expect(letGo).toBe(false);
  expect(hook.result.current.typedOf('d1')).toEqual({ orderNote: NOTE });
  expect(hook.result.current.failedOf('d1')).toBe(true);
  return { send, answer, hook };
};

describe('useDueDatesPending: Discard and a write on its way', () => {
  it('retry not stored: the typed note and the failure are still there, and Discard then lets go with nothing sent', async () => {
    const { send, answer, hook } = await failedThenRetrying();
    await act(async () => { answer(1, false); });
    expect(hook.result.current.writingOf('d1')).toBe(false);
    expect(hook.result.current.failedOf('d1')).toBe(true);
    expect(hook.result.current.typedOf('d1')).toEqual({ orderNote: NOTE });
    let letGo = false;
    act(() => { letGo = hook.result.current.discard('d1'); });
    expect(letGo).toBe(true);
    expect(hook.result.current.typedOf('d1')).toBeUndefined();
    expect(hook.result.current.failedOf('d1')).toBe(false);
    await act(async () => { await Promise.resolve(); });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('retry stored: the failure is gone and the stored note is what the sheet shows, never a discarded one', async () => {
    const { send, answer, hook } = await failedThenRetrying();
    act(() => { hook.result.current.setOpen('d1'); });
    await act(async () => { answer(1, true); });
    expect(hook.result.current.writingOf('d1')).toBe(false);
    expect(hook.result.current.failedOf('d1')).toBe(false);
    expect(hook.result.current.saved).toBe('d1');
    expect(hook.result.current.typedOf('d1')).toEqual({ orderNote: NOTE });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('drops a write still waiting its turn behind another draft: it is never sent', async () => {
    const { send, answer } = heldSend();
    const hook = renderHook(() => useDueDatesPending('account-a', send));
    act(() => { hook.result.current.write('d1', { orderNote: 'first' }); });
    act(() => { hook.result.current.write('d2', { orderNote: NOTE }); });
    expect(hook.result.current.writingOf('d2')).toBe(true);
    let letGo = false;
    act(() => { letGo = hook.result.current.discard('d2'); });
    expect(letGo).toBe(true);
    expect(hook.result.current.writingOf('d2')).toBe(false);
    expect(hook.result.current.typedOf('d2')).toBeUndefined();
    await act(async () => { answer(0, true); });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith('d1', { orderNote: 'first' });
    expect(hook.result.current.writingOf('d1')).toBe(false);
  });

  it('says a write is on its way only for the account in front', () => {
    const { send } = heldSend();
    const hook = renderHook(({ scope }) => useDueDatesPending(scope, send), { initialProps: { scope: 'account-a' } });
    act(() => { hook.result.current.write('d1', { orderNote: NOTE }); });
    expect(hook.result.current.writingOf('d1')).toBe(true);
    hook.rerender({ scope: 'account-b' });
    expect(hook.result.current.writingOf('d1')).toBe(false);
  });
});

const flush = async (): Promise<void> => {
  await act(async () => {
    for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
  });
};

// A stored date is never sent again by a later change of another field: with the Dates sheet open, save 24 December,
// then another tab saves 25 December, then Urgent is toggled in the first sheet. The toggle sends Urgent alone.
describe('useDueDatesPending: a field whose save was acknowledged leaves the outgoing queue', () => {
  it('sends only Urgent after the stored date, so a newer date saved elsewhere stays', async () => {
    const sent: DraftDatesPatch[] = [];
    const send = vi.fn(async (_id: string, patch: DraftDatesPatch) => { sent.push(patch); return true; });
    const hook = renderHook(() => useDueDatesPending('account-a', send));
    act(() => { hook.result.current.setOpen('d1'); });
    act(() => { hook.result.current.write('d1', { dueDate: '2026-12-24' }); });
    await flush();
    expect(sent).toEqual([{ dueDate: '2026-12-24' }]);
    // Another tab stores 25 December; this holder is told nothing of it.
    act(() => { hook.result.current.write('d1', { urgent: true }); });
    await flush();
    expect(sent).toEqual([{ dueDate: '2026-12-24' }, { urgent: true }]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(hook.result.current.failedOf('d1')).toBe(false);
    expect(hook.result.current.writingOf('d1')).toBe(false);
    expect(hook.result.current.saved).toBe('d1');
  });

  it('keeps a field not yet acknowledged on the next write, sent once', async () => {
    const { send, answer } = heldSend();
    const hook = renderHook(() => useDueDatesPending('account-a', send));
    act(() => { hook.result.current.setOpen('d2'); });
    act(() => { hook.result.current.write('d2', { dueDate: '2026-12-24' }); });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith('d2', { dueDate: '2026-12-24' });
    // Urgent is typed while the date is still on its way: it waits its turn.
    act(() => { hook.result.current.write('d2', { urgent: true }); });
    expect(send).toHaveBeenCalledTimes(1);
    // The date was not stored: the next write carries it once more, with Urgent.
    await act(async () => { answer(0, false); });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith('d2', { dueDate: '2026-12-24', urgent: true });
    await act(async () => { answer(1, true); });
    expect(hook.result.current.failedOf('d2')).toBe(false);
    expect(hook.result.current.typedOf('d2')).toEqual({ dueDate: '2026-12-24', urgent: true });
    // Now both are acknowledged: a later note is sent alone.
    act(() => { hook.result.current.write('d2', { orderNote: NOTE }); });
    await flush();
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenLastCalledWith('d2', { orderNote: NOTE });
  });

  it('keeps a value typed again while its earlier write is on its way', async () => {
    const { send, answer } = heldSend();
    const hook = renderHook(() => useDueDatesPending('account-a', send));
    act(() => { hook.result.current.setOpen('d1'); });
    act(() => { hook.result.current.write('d1', { dueDate: '2026-12-24' }); });
    act(() => { hook.result.current.write('d1', { dueDate: '2026-12-25' }); });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith('d1', { dueDate: '2026-12-24' });
    await act(async () => { answer(0, true); });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith('d1', { dueDate: '2026-12-25' });
    await act(async () => { answer(1, true); });
    act(() => { hook.result.current.write('d1', { urgent: true }); });
    await flush();
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenLastCalledWith('d1', { urgent: true });
  });
});
