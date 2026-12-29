// What a delete is checked against: the versions of the words the OPEN editor shows. An editor that was closed while
// its read of the store was still waiting says nothing about them any more. Invented text only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { shownVersions, useMatterAutosave } from './useMatterAutosave';

const body = (bareFacts: string): Record<string, unknown> =>
  ({ ...emptyMatter(), bareFacts }) as unknown as Record<string, unknown>;
const opening = (): DraftRecord => record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, body('start'));
const newer = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1, 'dev-other': 1 }, revision: 2 }, body('words of the other laptop'));
const NOW_FN = (): string => NOW;
const NEW_ID = (): string => 'copy-1';
const mount = (store: DraftStore) => {
  const options = { store, deviceId: DEVICE, draftId: 'd1', initial: opening(), now: NOW_FN, newId: NEW_ID };
  return renderHook(() => useMatterAutosave(options));
};

afterEach(cleanup);

it('a read that a closed editor was still waiting for does not count as shown by the editor opened after it', async () => {
  const fake = fakeStore([opening()]);
  const waiting: (() => void)[] = [];
  let hold = true;
  const store: DraftStore = { ...fake.store, get: async (id: string) => {
    if (hold) await new Promise<void>((go) => { waiting.push(go); });
    return fake.store.get(id);
  } };
  const first = mount(store);
  let read: Promise<void> = Promise.resolve();
  act(() => { read = first.result.current.reload(); });
  first.unmount();
  expect(shownVersions('d1')).toBeUndefined();
  hold = false;
  const second = mount(store);
  expect(shownVersions('d1')).toEqual({ [DEVICE]: 1 });
  fake.rows.set('d1', newer());
  await act(async () => { waiting.forEach((go) => go()); await read; });
  expect(second.result.current.matter.bareFacts).toBe('start');
  expect(shownVersions('d1')).toEqual({ [DEVICE]: 1 });
  // The open editor reads the store itself: now the newer words are on screen and counted.
  await act(async () => { await second.result.current.reload(); });
  expect(second.result.current.matter.bareFacts).toBe('words of the other laptop');
  expect(shownVersions('d1')).toEqual({ [DEVICE]: 1, 'dev-other': 1 });
  second.unmount();
  expect(shownVersions('d1')).toBeUndefined();
});
