// Two tabs of one browser each draft another section of one paper: both answers are kept. The real hook in both tabs,
// one real draft store, the real answer rule. Invented text only.
import 'fake-indexeddb/auto';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { withSectionAnswer } from '../drafting/answerDelta';
import { openDraftStore } from '../storage/draftStore';
import { matterOf } from './matterBody';
import { useMatterAutosave } from './useMatterAutosave';

const NOW = '2026-12-01T10:00:00.000Z';
const start: MatterBodyV1 = { ...emptyMatter(), bareFacts: 'invented facts' };
const opening: DraftRecord = {
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented writ petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: NOW, updatedAt: NOW, versions: { devA: 1 }, revision: 1, deleted: false,
  },
  body: start as unknown as Record<string, unknown>,
};

/** What a section call answers: what it was given, with one new revision of that section. */
const answer = (sent: MatterBodyV1, id: ModelSectionId, text: string): MatterBodyV1 => {
  const rev = (sent.sections[id]?.revisions.length ?? 0) + 1;
  return { ...sent, sections: { ...sent.sections, [id]: { sectionId: id, status: 'drafted', currentRev: rev, staleBecause: null,
    revisions: [...(sent.sections[id]?.revisions ?? []),
      { rev, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: '1',
        paragraphs: [{ id: `${text}-p`, text, factIds: [], basis: null }] }] } } };
};
const add = (sent: MatterBodyV1, id: ModelSectionId, text: string) => (current: MatterBodyV1): MatterBodyV1 =>
  withSectionAnswer(current, sent, answer(sent, id, text), id, 'meanwhile') ?? current;

let n = 0;
afterEach(cleanup);

const twoTabs = async () => {
  const store = await openDraftStore(`two-tabs-${++n}`);
  await store.put(opening);
  const mount = () => renderHook(() => useMatterAutosave({ store, deviceId: 'devA', draftId: 'd1', initial: opening,
    now: () => NOW, newId: () => `copy-${++n}`, retryMs: 100_000 }));
  const one = mount();
  const two = mount();
  const words = async (id: ModelSectionId) =>
    matterOf((await store.get('d1'))!.body).sections[id]?.revisions.map((r) => r.paragraphs[0]!.text) ?? [];
  return { store, one, two, words };
};

/** Tab one's answer lands and is saved, and tab two is told the store changed. */
const oneAnswers = async (t: Awaited<ReturnType<typeof twoTabs>>, change: (m: MatterBodyV1) => MatterBodyV1) => {
  await act(async () => { await t.one.result.current.editLine(t.one.result.current.currentLine(), change); });
  await act(async () => { await t.one.result.current.flush(); });
  await act(async () => { await t.two.result.current.reload(); });
};

describe('a second tab drafting another section of the same paper', () => {
  it('keeps its own answer', async () => {
    const t = await twoTabs();
    const line = t.two.result.current.currentLine();
    await oneAnswers(t, add(start, 'facts', 'the facts paragraph'));
    let where = '';
    await act(async () => { where = await t.two.result.current.editLine(line, add(start, 'grounds', 'the grounds paragraph')); });
    await act(async () => { await t.two.result.current.flush(); });
    expect(where).toBe('here');
    expect(await t.words('facts')).toEqual(['the facts paragraph']);
    expect(await t.words('grounds')).toEqual(['the grounds paragraph']);
  });

  it('keeps both texts when both tabs drafted the same section', async () => {
    const t = await twoTabs();
    const line = t.two.result.current.currentLine();
    await oneAnswers(t, add(start, 'facts', 'first text'));
    await act(async () => { await t.two.result.current.editLine(line, add(start, 'facts', 'second text')); });
    await act(async () => { await t.two.result.current.flush(); });
    expect(await t.words('facts')).toEqual(['first text', 'second text']);
  });

  const moved: [string, (m: MatterBodyV1) => MatterBodyV1][] = [
    ['the facts were changed', (m) => ({ ...m, bareFacts: 'other facts' })],
    ['the parties were changed', (m) => ({ ...m, parties: [...m.parties, { id: 'x', name: 'Invented Person' } as never] })],
    ['the relief was changed', (m) => ({ ...m, reliefSought: 'another relief' })],
    ['a section on screen is gone', (m) => ({ ...m, sections: {} })],
    ['a paragraph on screen was rewritten in place', (m) => {
      const held = m.sections['facts']!;
      return { ...m, sections: { ...m.sections, facts: { ...held,
        revisions: held.revisions.map((r) => ({ ...r, paragraphs: r.paragraphs.map((p) => ({ ...p, text: 'rewritten' })) })) } } };
    }],
  ];
  it.each(moved)('writes the late answer nowhere when %s elsewhere', async (_name, change) => {
    const t = await twoTabs();
    await oneAnswers(t, add(start, 'facts', 'held text'));
    const line = t.two.result.current.currentLine();
    await oneAnswers(t, change);
    let where = '';
    await act(async () => { where = await t.two.result.current.editLine(line, add(start, 'grounds', 'late')); });
    expect(where).toBe('gone');
  });
});
