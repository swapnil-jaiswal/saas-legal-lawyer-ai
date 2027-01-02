// The confirmation that a cheque notice was compared ends for good with any change of the notice text or the cheque
// amount, through the one path every edit takes: also when the old words come back, here or by Undo.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CHEQUE_SUM_KEY, withChequeDemandConfirmed } from '@arzi/core/chequeSum';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const TEXT = 'You are hereby called upon to pay Rs. 4,000 within 15 days of receipt of this notice.';
const withText = (m: MatterBodyV1, text: string): MatterBodyV1 => ({ ...m, sections: { ...m.sections, notice_body: {
  sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: NOW,
    instruction: null, model: null, promptVersion: null, paragraphs: [{ id: 'nb-1', text, factIds: [], basis: null }] }] } } as never });
const withAmount = (m: MatterBodyV1, amount: string): MatterBodyV1 => ({ ...m, docAnswers: { ...m.docAnswers, cheque_amount: amount } });
const notice = withAmount(withText({ ...emptyMatter(), paperLayout: 2, docTypeId: 'notice_ni_138' }, TEXT), '5000');
const keyOf = (m: MatterBodyV1): unknown => m.docAnswers?.[CHEQUE_SUM_KEY];

const open = () => {
  const stored = record({}, notice as unknown as Record<string, unknown>);
  const fake = fakeStore([stored]);
  const options = { store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: stored, now: () => NOW, newId: () => 'copy-1' };
  const h = renderHook(() => useMatterAutosave(options));
  act(() => { h.result.current.editWith((m) => withChequeDemandConfirmed(m, true)); });
  expect(keyOf(h.result.current.matter)).toBeTypeOf('string');
  return { h, fake };
};

afterEach(cleanup);

describe('the tick of a cheque notice and the autosave', () => {
  it.each([
    ['the text', (m: MatterBodyV1) => withText(m, TEXT.replace('15', '16')), (m: MatterBodyV1) => withText(m, TEXT)],
    ['the amount', (m: MatterBodyV1) => withAmount(m, '5001'), (m: MatterBodyV1) => withAmount(m, '5000')],
  ])('ends for good when %s changes and comes back, and is not stored any more', async (_name, away, back) => {
    for (const way of ['edit', 'editWith'] as const) {
      const { h, fake } = open();
      const go = (change: (m: MatterBodyV1) => MatterBodyV1): void => act(() => {
        if (way === 'edit') h.result.current.edit(change(h.result.current.matter)); else h.result.current.editWith(change);
      });
      go(away); go(back);
      expect(keyOf(h.result.current.matter), way).toBeUndefined();
      await act(async () => { await h.result.current.flush(); });
      expect(keyOf(fake.rows.get('d1')?.body as unknown as MatterBodyV1), way).toBeUndefined();
      cleanup();
    }
  });
  it('stays through a change of anything else', () => {
    const { h } = open();
    const before = keyOf(h.result.current.matter);
    act(() => { h.result.current.editWith((m) => ({ ...m, bareFacts: 'Invented facts.' })); });
    expect(keyOf(h.result.current.matter)).toBe(before);
  });
});
