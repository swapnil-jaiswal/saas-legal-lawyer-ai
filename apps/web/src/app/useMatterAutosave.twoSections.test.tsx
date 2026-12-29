// Two tabs of one browser each draft another section of one paper: both answers are kept. The real hook in both tabs,
// one real draft store, the real answer rule. Invented text only.
import 'fake-indexeddb/auto';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, ModelSectionId, SectionRevision } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { editParagraph } from '@arzi/core/paragraphEdit';
import { appendRevision } from '@arzi/core/sections';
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

describe('a second tab drafting a section whose revisions are at the cap', () => {
  const revOf = (rev: number, text: string): SectionRevision => ({
    rev, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: '1',
    paragraphs: [{ id: `${text}-p`, text, factIds: [], basis: null }],
  });
  const factsWith = (count: number, inForce = count): MatterBodyV1 => ({
    ...start,
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: inForce, staleBecause: null,
      revisions: Array.from({ length: count }, (_, i) => revOf(i + 1, `revision ${i + 1}`)) } },
  });
  const rewritten = (paragraphId: string, text: string) => (m: MatterBodyV1): MatterBodyV1 => {
    const out = editParagraph(m, { sectionId: 'facts', paragraphId, text, at: NOW });
    if (!out.ok) throw new Error(out.refused);
    return out.matter;
  };
  const draftOne = (text: string) => (m: MatterBodyV1): MatterBodyV1 =>
    appendRevision(m, 'facts', [{ id: `${text}-p`, text, factIds: [], basis: null }],
      { instruction: null, model: 'invented-model', promptVersion: '1', at: NOW });
  const draftTwo = (first: string, second: string) => (m: MatterBodyV1): MatterBodyV1 =>
    draftOne(second)(draftOne(first)(m));
  const tabsOn = async (body: MatterBodyV1) => {
    const store = await openDraftStore(`two-tabs-cap-${++n}`);
    const record: DraftRecord = { ...opening, body: body as unknown as Record<string, unknown> };
    await store.put(record);
    const mount = () => renderHook(() => useMatterAutosave({ store, deviceId: 'devA', draftId: 'd1', initial: record,
      now: () => NOW, newId: () => `copy-${++n}`, retryMs: 100_000 }));
    const one = mount();
    const two = mount();
    return { store, one, two };
  };
  const lateWhere = async (t: Awaited<ReturnType<typeof tabsOn>>, change: (m: MatterBodyV1) => MatterBodyV1) => {
    const line = t.two.result.current.currentLine();
    await act(async () => { await t.one.result.current.editLine(t.one.result.current.currentLine(), change); });
    await act(async () => { await t.one.result.current.flush(); });
    await act(async () => { await t.two.result.current.reload(); });
    let where = '';
    await act(async () => { where = await t.two.result.current.editLine(line, draftOne('late answer')); });
    return where;
  };

  it('keeps the late answer when one new revision of 20 pushed out the oldest', async () => {
    const t = await tabsOn(factsWith(20));
    expect(await lateWhere(t, draftOne('new one'))).toBe('here');
  });

  it('keeps the late answer when one new revision of 19 did not reach the cap', async () => {
    const t = await tabsOn(factsWith(19));
    expect(await lateWhere(t, draftOne('new one'))).toBe('here');
  });

  it('keeps the late answer when two new revisions at once pushed out the two oldest of 20', async () => {
    const t = await tabsOn(factsWith(20));
    expect(await lateWhere(t, draftTwo('new one', 'new two'))).toBe('here');
  });

  it('keeps the late answer when two new revisions at once pushed out the oldest of 19', async () => {
    const t = await tabsOn(factsWith(19));
    expect(await lateWhere(t, draftTwo('new one', 'new two'))).toBe('here');
  });

  it('still writes it nowhere when a revision from the middle is gone', async () => {
    const t = await tabsOn(factsWith(20));
    const withoutMiddle = (m: MatterBodyV1): MatterBodyV1 => {
      const held = m.sections['facts']!;
      const kept = held.revisions.filter((r) => r.rev !== 10);
      return { ...m, sections: { ...m.sections, facts: { ...held, currentRev: 21,
        revisions: [...kept, revOf(21, 'new one')] } } };
    };
    expect(await lateWhere(t, withoutMiddle)).toBe('gone');
  });

  it('writes the late answer nowhere when the oldest revision in force was rewritten in place at the cap', async () => {
    const t = await tabsOn(factsWith(20, 1));
    expect(await lateWhere(t, rewritten('revision 1-p', 'advocate words here'))).toBe('gone');
    const held = matterOf((await t.store.get('d1'))!.body).sections['facts']!;
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).toContain('advocate words here');
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).not.toContain('late answer');
  });

  it('writes the late answer nowhere when the newest revision was rewritten in place at the cap', async () => {
    const t = await tabsOn(factsWith(20));
    expect(await lateWhere(t, rewritten('revision 20-p', 'advocate words here'))).toBe('gone');
    const held = matterOf((await t.store.get('d1'))!.body).sections['facts']!;
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).toContain('advocate words here');
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).not.toContain('late answer');
  });

  it('writes the late answer nowhere when a new revision pushed out the oldest one in force', async () => {
    const t = await tabsOn(factsWith(20, 1));
    const otherPickedNewest = (m: MatterBodyV1): MatterBodyV1 => {
      const held = m.sections['facts']!;
      return appendRevision({ ...m, sections: { ...m.sections, facts: { ...held, currentRev: 20 } } },
        'facts', [{ id: 'new-p', text: 'new one', factIds: [], basis: null }],
        { instruction: null, model: 'invented-model', promptVersion: '1', at: NOW });
    };
    expect(await lateWhere(t, otherPickedNewest)).toBe('gone');
    const held = matterOf((await t.store.get('d1'))!.body).sections['facts']!;
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).toContain('new one');
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).not.toContain('late answer');
  });

  it('still writes it nowhere when the other tab approved the section', async () => {
    const t = await tabsOn(factsWith(20));
    const approved = (m: MatterBodyV1): MatterBodyV1 => ({
      ...m, sections: { ...m.sections, facts: { ...m.sections['facts']!, status: 'approved' } },
    });
    expect(await lateWhere(t, approved)).toBe('gone');
  });

  it('keeps the late answer when the oldest revision in force stayed and the next one went at the cap', async () => {
    const t = await tabsOn(factsWith(20, 1));
    expect(await lateWhere(t, draftOne('new one'))).toBe('here');
  });

  it('keeps the late answer when the second revision in force stayed and the next one went at the cap', async () => {
    const t = await tabsOn(factsWith(19, 2));
    expect(await lateWhere(t, draftTwo('new one', 'new two'))).toBe('here');
  });

  it('keeps the late answer when the second revision in force went once the other tab had moved on', async () => {
    const t = await tabsOn(factsWith(19, 2));
    const draftThree = (first: string, second: string, third: string) => (m: MatterBodyV1): MatterBodyV1 =>
      draftOne(third)(draftTwo(first, second)(m));
    expect(await lateWhere(t, draftThree('new one', 'new two', 'new three'))).toBe('here');
  });

  const approve = (m: MatterBodyV1): MatterBodyV1 => ({
    ...m, sections: { ...m.sections, facts: { ...m.sections['facts']!, status: 'approved' } },
  });
  const draftThenApprove = (text: string) => (m: MatterBodyV1): MatterBodyV1 => approve(draftOne(text)(m));
  const oneDraftsThenApproves = async (t: Awaited<ReturnType<typeof tabsOn>>) => {
    await act(async () => {
      await t.one.result.current.editLine(t.one.result.current.currentLine(), draftThenApprove('first text'));
    });
    await act(async () => { await t.one.result.current.flush(); });
    await act(async () => { await t.two.result.current.reload(); });
  };

  it('keeps both texts and asks for a new approval when the late answer is for the section the other tab approved', async () => {
    const t = await tabsOn(start);
    const line = t.two.result.current.currentLine();
    await oneDraftsThenApproves(t);
    let where = '';
    await act(async () => { where = await t.two.result.current.editLine(line, draftOne('late answer')); });
    await act(async () => { await t.two.result.current.flush(); });
    expect(where).toBe('here');
    const held = matterOf((await t.store.get('d1'))!.body).sections['facts']!;
    expect(held.status).toBe('drafted');
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).toEqual(['first text', 'late answer']);
  });

  it('keeps the answer when a section approved here is drafted again', async () => {
    const t = await tabsOn(start);
    await oneDraftsThenApproves(t);
    const line = t.one.result.current.currentLine();
    let where = '';
    await act(async () => { where = await t.one.result.current.editLine(line, draftOne('second text')); });
    await act(async () => { await t.one.result.current.flush(); });
    expect(where).toBe('here');
    const held = matterOf((await t.store.get('d1'))!.body).sections['facts']!;
    expect(held.revisions.map((r) => r.paragraphs[0]!.text)).toEqual(['first text', 'second text']);
  });

  it('keeps the approval and the late answer when the other tab drafted and approved one section and the answer is for another', async () => {
    const t = await tabsOn(start);
    const line = t.two.result.current.currentLine();
    await oneDraftsThenApproves(t);
    const draftGrounds = (m: MatterBodyV1): MatterBodyV1 => appendRevision(m, 'grounds',
      [{ id: 'late-grounds-p', text: 'late grounds', factIds: [], basis: null }],
      { instruction: null, model: 'invented-model', promptVersion: '1', at: NOW });
    let where = '';
    await act(async () => { where = await t.two.result.current.editLine(line, draftGrounds); });
    await act(async () => { await t.two.result.current.flush(); });
    expect(where).toBe('here');
    const saved = matterOf((await t.store.get('d1'))!.body);
    expect(saved.sections['facts']?.status).toBe('approved');
    expect(saved.sections['facts']?.revisions.map((r) => r.paragraphs[0]!.text)).toEqual(['first text']);
    expect(saved.sections['grounds']?.revisions.map((r) => r.paragraphs[0]!.text)).toEqual(['late grounds']);
  });
});
