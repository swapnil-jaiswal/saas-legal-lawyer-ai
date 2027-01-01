// Changing an answer in the Questions step marks the sections drafted with it as out of date, in the same edit as the
// answer. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { markForAnswers, type HeldAnswers } from './answerMarks';
import { withSectionAnswer } from '../drafting/answerDelta';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const section = (sectionId: SectionId, model: string | null = 'invented-model'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model, promptVersion: null,
    paragraphs: [{ id: `p-${sectionId}`, text: 'An invented paragraph.', factIds: [], basis: 'records' }] }] });
const SUBSTITUTION = 'substitution_application';
const QUESTION = 'Is setting aside of abatement also sought?';
const DRAFTED = { facts: section('facts'), grounds: section('grounds', null), stay_application: section('stay_application') };
const MARKED = { facts: 'stale', grounds: 'approved', stay_application: 'stale' };
const statuses = (m: MatterBodyV1) => Object.fromEntries(Object.entries(m.sections).map(([k, s]) => [k, s!.status]));
const bodyOf = (row: DraftRecord | undefined): MatterBodyV1 => row?.body as unknown as MatterBodyV1;

const open = async (matter: Partial<MatterBodyV1>, docType?: string) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented', ...(docType === undefined ? {} : { docType }) },
    { ...emptyMatter(), ...matter } as unknown as Record<string, unknown>)]);
  // Every body handed to the store, in order: a new record (a conflict copy) or a write over one.
  const saves: MatterBodyV1[] = [];
  const { put, replaceIf } = fake.store;
  fake.store.put = vi.fn(async (r: DraftRecord) => { saves.push(bodyOf(r)); return put(r); });
  fake.store.replaceIf = vi.fn(async (...args: Parameters<typeof replaceIf>) => {
    saves.push(bodyOf(args[2]));
    return replaceIf(...args);
  });
  let n = 0;
  const element = (over: { uiLang?: 'en' | 'hi'; storedVersions?: string } = {}) => (
    <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
      newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={() => undefined} {...over} />
  );
  const view = render(element());
  const step = (await screen.findAllByRole('button', { name: /Questions about the case/ }, { timeout: 10_000 }))[0]!;
  if (step.getAttribute('aria-expanded') !== 'true') fireEvent.click(step);
  const stored = (): MatterBodyV1 => bodyOf(fake.rows.get('d1'));
  return { ...view, ...fake, element, stored, saves };
};
// The interview asks each topic as its real question above the box, not by the topic name.
const box = () => screen.findByRole('textbox', { name: translate('en', 'stagesix_questions.question.territorial_jurisdiction') });
const type = (node: HTMLElement, value: string) => fireEvent.change(node, { target: { value } });
const settle = async (ms = 1400) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };

describe('a changed answer and the sections drafted with it', () => {
  it('stores the answer and the mark together at every save', async () => {
    const { stored, saves } = await open({ sections: DRAFTED });
    const answer = await box();
    type(answer, 'I');
    await settle();
    type(answer, 'In an invented town.');
    await settle();
    expect(saves.length).toBeGreaterThanOrEqual(2);
    for (const body of saves) expect(statuses(body)).toEqual(MARKED);
    expect(stored().interview[0]?.answer).toBe('In an invented town.');
  });

  it('keeps every letter of fast typing and the mark', async () => {
    const { stored } = await open({ sections: DRAFTED });
    await userEvent.type(await box(), 'Invented town');
    await settle();
    expect(stored().interview[0]?.answer).toBe('Invented town');
    expect(statuses(stored())).toEqual(MARKED);
  });

  it('gives a conflict copy the mark with the answer', async () => {
    const { rows } = await open({ sections: DRAFTED });
    const answer = await box();
    const current = rows.get('d1')!;
    rows.set('d1', { ...current, meta: { ...current.meta, versions: { ...current.meta.versions, other: 1 } },
      body: { ...current.body, bareFacts: 'Written in another tab.' } });
    type(answer, 'In an invented town.');
    await waitFor(() => expect(rows.size).toBe(2), { timeout: 5000 });
    const copy = bodyOf([...rows.values()].find((row) => row.meta.id !== 'd1'));
    expect(copy.interview[0]?.answer).toBe('In an invented town.');
    expect(statuses(copy)).toEqual(MARKED);
  });

  it('leaves no mark for a letter typed and deleted', async () => {
    const { stored } = await open({ sections: DRAFTED });
    const answer = await box();
    type(answer, 'x');
    type(answer, '');
    await settle();
    expect(stored().sections).toEqual(DRAFTED);
  });

  it('leaves no mark for a space or a new line after an answer', async () => {
    const matter: Partial<MatterBodyV1> = { sections: DRAFTED, interview: [{ key: 'territorial_jurisdiction', answer: 'In an invented town.',
      notApplicable: false, answeredAt: NOW }] };
    const { stored } = await open(matter);
    type(await box(), 'In an invented town. \n');
    await settle();
    expect(stored().interview[0]?.answer).toBe('In an invented town. \n');
    expect(stored().sections).toEqual(DRAFTED);
  });

  it('still marks every change of the words of an answer', () => {
    const from = (answer: string, interimRelief: string): MatterBodyV1 => ({ ...emptyMatter(), sections: DRAFTED,
      interview: [{ key: 'territorial_jurisdiction', answer, notApplicable: false, answeredAt: NOW }], stay: { sought: true, interimRelief } });
    const base = from('शहर में order 12', 'Stay it.');
    for (const to of ['शहर में order 13', 'शहर मे order 12', 'शहर में Order 12', 'शहर में order 12.', 'शहरमें order 12',
      'शहर में\norder 12', 'शहर में  order 12', 'में order 12', ''].map((answer) => from(answer, 'Stay it.'))
      .concat(from('शहर में order 12', 'Stay it all.'))) {
      expect(statuses(markForAnswers(null, base, to, 'petition').left)).toEqual(MARKED);
    }
    expect(markForAnswers(null, base, from(' शहर में order 12\n', 'Stay it. '), 'petition').left.sections).toEqual(DRAFTED);
  });

  it('marks for a yes/no question', async () => {
    const { stored } = await open({ sections: { [SUBSTITUTION]: section(SUBSTITUTION as SectionId) } }, SUBSTITUTION);
    const field = (await screen.findAllByText(QUESTION)).find((node) => node.closest('fieldset') !== null)!.closest('fieldset')!;
    fireEvent.click(within(field).getByRole('radio', { name: 'Yes' }));
    await waitFor(() => expect(Object.values(statuses(stored()))).toEqual(['stale']), { timeout: 5000 });
  });

  it('marks nothing when the language is changed', async () => {
    const view = await open({ sections: DRAFTED });
    view.rerender(view.element({ uiLang: 'hi' }));
    await settle(100);
    view.rerender(view.element({ uiLang: 'en' }));
    await settle();
    expect(view.stored().sections).toEqual(DRAFTED);
  });

  it('marks nothing for an answer another tab stored', async () => {
    const view = await open({ sections: DRAFTED });
    await box();
    const current = view.rows.get('d1')!;
    view.rows.set('d1', { ...current, meta: { ...current.meta, versions: { [DEVICE]: 1, other: 2 } },
      body: { ...current.body, interview: [{ key: 'territorial_jurisdiction', answer: 'From another tab.',
        notApplicable: false, answeredAt: NOW }] } });
    view.rerender(view.element({ storedVersions: JSON.stringify({ [DEVICE]: 1, other: 2 }) }));
    await waitFor(async () => expect((await box() as HTMLTextAreaElement).value).toBe('From another tab.'),
      { timeout: 5000 });
    await settle();
    expect(view.stored().sections).toEqual(DRAFTED);
    expect(view.saves).toEqual([]);
  });

  it('gives the sections back on undo of a fact deletion', async () => {
    const fact = { id: 'a1', text: 'The shop stands in an invented lane.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: NOW };
    const facts = section('facts');
    facts.revisions[0]!.paragraphs[0]!.factIds = ['a1'];
    const { stored } = await open({ facts: [fact], sections: { facts } });
    const step = screen.getAllByRole('button', { name: /Check facts and dates/ })[0]!;
    if (step.getAttribute('aria-expanded') !== 'true') await userEvent.click(step);
    const list = await screen.findByRole('list', { name: 'Facts' });
    await userEvent.click(within(list).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(stored().sections.facts?.status).toBe('stale'), { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Undo delete' }));
    await waitFor(() => expect(stored().facts).toEqual([fact]), { timeout: 5000 });
    expect(stored().sections).toEqual({ facts });
  });
});

describe('markForAnswers', () => {
  const base = { ...emptyMatter(), sections: DRAFTED } as MatterBodyV1;
  const answer = (m: MatterBodyV1, delay: string, urgency = ''): MatterBodyV1 => ({ ...m, interview: [
    { key: 'delay', answer: delay, notApplicable: false, answeredAt: NOW },
    { key: 'urgency', answer: urgency, notApplicable: false, answeredAt: NOW }] });
  const edit = (held: HeldAnswers | null, from: MatterBodyV1, to: MatterBodyV1) =>
    markForAnswers(held, from, to, 'petition');

  it('marks only the sections whose request carries the answer', () => {
    expect(statuses(edit(null, base, { ...base, docAnswers: { filed_under: 'An invented rule' } }).left))
      .toEqual({ facts: 'approved', grounds: 'approved', stay_application: 'stale' });
  });

  it('marks every drafted section for the stay question', () => {
    expect(statuses(edit(null, base, { ...base, stay: { ...base.stay, sought: !base.stay.sought } }).left)).toEqual(MARKED);
  });

  it('keeps the mark until both of two changed answers are put back', () => {
    const one = edit(null, base, answer(base, 'x'));
    const two = edit(one, one.left, answer(one.left, 'x', 'y'));
    const back = edit(two, two.left, answer(two.left, '', 'y'));
    expect(statuses(back.left)).toEqual(MARKED);
    expect(edit(back, back.left, answer(back.left, '')).left.sections).toEqual(DRAFTED);
  });

  it('never takes back a mark that came with answers changed elsewhere', () => {
    const here = edit(null, base, answer(base, 'x'));
    // The same draft taken up from another tab: its answers differ, its sections are marked there for a changed fact.
    const elsewhere = answer(here.left, '');
    const typed = edit(here, elsewhere, answer(elsewhere, 'z'));
    expect(statuses(edit(typed, typed.left, answer(typed.left, '')).left)).toEqual(MARKED);
  });

  it('judges a section drafted again by the answers it was drafted with', () => {
    const b = edit(null, base, answer(base, 'B'));
    const redrafted = { ...b.left, sections: { ...b.left.sections, facts: section('facts') } };
    const longer = edit(b, redrafted, answer(redrafted, 'Bx'));
    const again = edit(longer, longer.left, answer(longer.left, 'B'));
    expect(again.left.sections.facts).toEqual(section('facts'));
    // Back to what the other section and the first draft were written with: the redraft was written with B.
    expect(edit(again, again.left, answer(again.left, '')).left.sections.facts?.status).toBe('stale');
  });

  it('keeps the mark when something else changed since', () => {
    const first = edit(null, base, answer(base, 'x'));
    const later = { ...first.left, reliefSought: 'Invented relief.' };
    expect(statuses(edit(first, later, answer(later, '')).left)).toEqual(MARKED);
  });
});

describe('an answer changed while its section was being drafted', () => {
  it('marks the arriving draft for a document type answer', () => {
    const sent = { ...emptyMatter() } as MatterBodyV1;
    const drafted = { ...sent, sections: { stay_application: section('stay_application') } };
    const arrive = (current: MatterBodyV1) =>
      withSectionAnswer(current, sent, drafted, 'stay_application', 'moved')!.sections.stay_application!.status;
    expect(arrive(sent)).toBe('drafted');
    expect(arrive({ ...sent, docAnswers: { filed_under: 'An invented rule' } })).toBe('stale');
  });
});
