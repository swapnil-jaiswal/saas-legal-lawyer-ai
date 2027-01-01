// An answer about a word of the facts is stored with the draft only while the facts hold the word. Invented words.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { withNotNames } from '@arzi/core/possibleNames';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

afterEach(cleanup);

const body = (bareFacts: string, words: readonly string[] = []): MatterBodyV1 => ({ ...emptyMatter(), bareFacts,
  ...(words.length === 0 ? {} : { nameAnswers: withNotNames({}, words) }) });

const open = (start: MatterBodyV1) => {
  const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, start as unknown as Record<string, unknown>);
  const fake = fakeStore([opening]);
  let n = 0;
  const hook = renderHook(() => useMatterAutosave({ store: fake.store, deviceId: DEVICE, draftId: 'd1',
    initial: opening, now: () => NOW, newId: () => `copy-${++n}`, retryMs: 100_000 }));
  const saved = async (): Promise<string> => {
    await act(async () => { await hook.result.current.flush(); });
    return JSON.stringify(fake.rows.get('d1') as DraftRecord);
  };
  return { hook, saved };
};

it('answer, save, delete the sentence, save: the stored draft no longer holds the word', async () => {
  const { hook, saved } = open(body('Renu signed the receipt. Quill delivered it.'));
  act(() => hook.result.current.edit(body('Renu signed the receipt. Quill delivered it.', ['Renu', 'Quill'])));
  expect(await saved()).toContain('"renu":"not_name"');
  act(() => { hook.result.current.editWith((current) => ({ ...current, bareFacts: 'Quill delivered it.' })); });
  const left = await saved();
  expect(left.toLowerCase()).not.toContain('renu');
  expect(left).toContain('"quill":"not_name"');
});

it('another edit keeps the answers, and so does a longer text that still holds the word', async () => {
  const { hook, saved } = open(body('Renu signed the receipt.', ['Renu']));
  act(() => { hook.result.current.editWith((current) => ({ ...current, reliefSought: 'Invented relief' })); });
  act(() => { hook.result.current.editWith((current) => ({ ...current, bareFacts: 'Renu signed the receipt. It rained.' })); });
  expect(await saved()).toContain('"renu":"not_name"');
});
