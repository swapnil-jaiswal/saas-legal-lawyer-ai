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
