// A party renamed or removed after a section was drafted: the text keeps the old name, so it is marked out of date in
// the same edit as the register, and the file is held back. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party, PartyRole, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { exportGate, PARTY_NAME_REASON } from '@arzi/core/exportGate';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { markForParties, type HeldNames } from './partyMarks';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const party = (id: string, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role: 'petitioner', order: 1, name, aliases: [], description: '', ...over });
const section = (sectionId: SectionId, text: string, model: string | null = 'invented-model'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model, promptVersion: null,
    paragraphs: [{ id: `p-${sectionId}`, text, factIds: [], basis: 'records' }] }] });
const draft = (parties: Party[], text: string): MatterBodyV1 =>
  ({ ...emptyMatter(), parties, sections: { facts: section('facts', text) } });

/** Each register in turn, as the sheet saves them letter by letter; the facts section's state after the last. */
const run = (text: string, ...registers: Party[][]): SectionDraft => {
  const [first, ...rest] = registers as [Party[], ...Party[][]];
  let held: HeldNames | null = null;
  let body = draft(first, text);
  for (const parties of rest) {
    held = markForParties(held, body, { ...body, parties });
    body = held.left;
  }
  return body.sections.facts!;
};
const one = (...names: string[]): Party[][] => names.map((name) => [party('a', name)]);

describe('markForParties', () => {
  it.each([
    ['a rename', 'Ilvar Brenmoor came.', 'Ilvar Brenmoor', 'Mirel Tandakar'],
    ['capitals, as the paper prints', 'ILVAR BRENMOOR came.', 'Ilvar Brenmoor', 'Mirel Tandakar'],
    ['several spaces', 'Ilvar  \u00a0Brenmoor came.', 'Ilvar Brenmoor', 'Ilvar'],
    ['a decomposed letter', 'Rene\u0301 Quill came.', 'Ren\u00e9 Quill', 'Mirel'],
    ['a nukta letter', '\u095bोया आई।', 'ज\u093cोया', 'सीमा'],
    ['a Hindi name', 'रमेश को हटाया गया।', 'रमेश', 'रमेशा'],
    ['a two letter name', 'Om came.', 'Om', 'Omar'],
    ['a two letter name in capitals', 'AL came.', 'Al', 'Alok'],
  ])('marks for %s', (_why, text, old, now) => {
    expect(run(text, ...one(old, now))).toMatchObject({ status: 'stale', staleBecause: PARTY_NAME_REASON });
  });

  it.each([
    ['another word', 'The order is bad.', 'Ilvar Brenmoor', 'Mirel'],
    ['part of a word', 'Ramesh came.', 'Ram', 'Shyam'],
    ['a Hindi word with a vowel sign', 'रामा आए।', 'राम', 'श्याम'],
    ['et al.', 'Quill et al. came.', 'Al', 'Alok'],
    ['one letter', 'A shop was shut.', 'A', 'Alok'],
    ['case and spaces only', 'Ilvar Brenmoor came.', 'Ilvar Brenmoor', 'ilvar  brenmoor '],
    ['the same letter composed otherwise', 'Ren\u00e9 came.', 'Ren\u00e9', 'Rene\u0301'],
  ])('leaves %s alone', (_why, text, old, now) => {
    expect(run(text, ...one(old, now)).status).toBe('approved');
  });

  it('never searches for a half-typed name', () => {
    expect(run('The order is bad.', ...one('Ilvar', 'T', 'Th', 'The', 'Ther', 'Theresa')).status).toBe('approved');
  });

  it('keeps the mark through a longer name and then another', () => {
    const registers = one('Ramesh Kumar', 'Ramesh Kumar Singh', 'uresh Kumar Singh', 'Suresh Kumar Singh');
    expect(run('Ramesh Kumar came.', ...registers).status).toBe('stale');
  });

  it('gives the section back when the name is put back', () => {
    expect(run('Ilvar came.', ...one('Ilvar', 'Ilva', 'Ilvar'))).toEqual(section('facts', 'Ilvar came.'));
  });

  it('keeps the mark when something else changed since', () => {
    const base = draft([party('a', 'Ilvar')], 'Ilvar came.');
    const marked = markForParties(null, base, { ...base, parties: [party('a', 'Ilva')] });
    const later = { ...marked.left, reliefSought: 'Invented relief.' };
    expect(markForParties(marked, later, { ...later, parties: base.parties }).left.sections.facts?.status).toBe('stale');
  });

  it.each([['a fact changed'], [null]])('gives a section already out of date the reason that holds the file (%s)', (reason) => {
    const base = draft([party('a', 'Ilvar')], 'Ilvar came.');
    base.sections.facts = { ...base.sections.facts!, status: 'stale', staleBecause: reason };
    const marked = markForParties(null, base, { ...base, parties: [party('a', 'Ilva')] });
    expect(marked.left.sections.facts).toMatchObject({ status: 'stale', staleBecause: PARTY_NAME_REASON });
    // The name put back: the older mark stands again, with its own reason.
    expect(markForParties(marked, marked.left, { ...marked.left, parties: base.parties }).left.sections).toEqual(base.sections);
  });

  it('leaves the reason of the case register, which holds the file itself', () => {
    const base = draft([party('a', 'Ilvar')], 'Ilvar came.');
    base.sections.facts = { ...base.sections.facts!, status: 'stale', staleBecause: CASE_STALE_REASON };
    expect(markForParties(null, base, { ...base, parties: [] }).left.sections).toEqual(base.sections);
  });

  it('does not mark again what was drafted or approved while the sheet stayed open', () => {
    const before = [party('a', 'Ilvar')];
    const moved = [party('a', 'Ilvar', { role: 'respondent' })];
    const base = draft(before, 'The petitioner Ilvar came.');
    const marked = markForParties(null, base, { ...base, parties: moved });
    const redrafted = { ...marked.left, sections: { facts: section('facts', 'The respondent Ilvar came.') } };
    const address = [{ ...moved[0]!, address: 'Invented Lane' }];
    const next = markForParties(marked, redrafted, { ...redrafted, parties: address });
    expect(next.left.sections.facts?.status).toBe('approved');
    // Moved back, the name is right again by the register the sheet opened with.
    expect(markForParties(next, next.left, { ...next.left, parties: before }).left.sections.facts?.status).toBe('approved');
  });

  it('marks a section typed by hand', () => {
    const base = draft([party('a', 'Ilvar')], '');
    base.sections.facts = section('facts', 'Ilvar came.', null);
    expect(markForParties(null, base, { ...base, parties: [] }).left.sections.facts?.status).toBe('stale');
  });

  it('reads past a longer name that another party still carries', () => {
    const two = [party('a', 'Ram Kumar'), party('b', 'Ram Kumar Singh')];
    const left = [party('b', 'Ram Kumar Singh')];
    expect(run('Ram Kumar Singh came.', two, left).status).toBe('approved');
    expect(run('Ram Kumar met Ram Kumar Singh.', two, left).status).toBe('stale');
  });

  it('marks a removed or changed other spelling, and not one kept elsewhere', () => {
    const before = [party('a', 'Ilvar Brenmoor', { aliases: ['Illu'] })];
    expect(run('Illu came.', before, [party('a', 'Ilvar Brenmoor')]).status).toBe('stale');
    expect(run('Illu came.', before, [party('a', 'Ilvar Brenmoor', { aliases: ['Illoo'] })]).status).toBe('stale');
    expect(run('Illu came.', before, [party('a', 'Illu')]).status).toBe('approved');
  });

  it('marks a party moved to the other side, and not a reorder or an address', () => {
    const before = [party('a', 'Ilvar'), party('b', 'Mirel', { role: 'respondent', order: 2 })];
    const moved = (role: PartyRole): Party[] => [{ ...before[0]!, role }, before[1]!];
    expect(run('The petitioner Ilvar came.', before, moved('respondent')).status).toBe('stale');
    expect(run('The petitioner Ilvar came.', before, moved('respondent'), before).status).toBe('approved');
    expect(run('The order is bad.', before, moved('respondent')).status).toBe('approved');
    expect(run('Mirel came.', before, [before[0]!, { ...before[1]!, role: 'proforma_respondent' }]).status)
      .toBe('approved');
    expect(run('Ilvar met Mirel.', before, [{ ...before[1]!, order: 1 }, { ...before[0]!, order: 2 }]).status)
      .toBe('approved');
    expect(run('Ilvar met Mirel.', before, [{ ...before[0]!, address: 'Invented Lane' }, before[1]!]).status)
      .toBe('approved');
  });

  it('does not search for a party added in the open sheet', () => {
    expect(run('The order is bad.', ...[[], [party('n', '')], [party('n', 'The')], [party('n', 'Theresa')]])
      .status).toBe('approved');
  });
});

const MADE_UP = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1;
describe('the file is held back', () => {
  it.each([['facts', 'petition'], ['stay_application', 'stay'], ['affidavit', 'petition']] as const)(
    'for a %s section marked for a name (%s)', (id, document) => {
      const marked: SectionDraft = { ...section(id, 'Invented.'), status: 'stale', staleBecause: PARTY_NAME_REASON };
      const gate = (sections: MatterBodyV1['sections']) => exportGate({ matter: { ...emptyMatter(), sections },
        template: MADE_UP, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
        annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document });
      expect(gate({ [id]: marked }).blockedBy).toContain('party_name_changed');
      expect(gate({ [id]: section(id, 'Invented.') }).items.map((item) => item.id)).not.toContain('party_name_changed');
    });
});

const open = async (parties: Party[], text: string) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented' },
    { ...emptyMatter(), parties, sections: { facts: section('facts', text) } } as unknown as Record<string, unknown>)]);
  render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => 'id-new'} onRelayCall={() => undefined} onClose={() => undefined} />);
  await settle(100);
  const stored = (): MatterBodyV1 => (fake.rows.get('d1') as DraftRecord).body as unknown as MatterBodyV1;
  return { stored };
};
const settle = async (ms = 1400) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };
const sheet = () => screen.getByRole('dialog');
const editRow = () => fireEvent.click(document.getElementById('party-edit-a')!);
const typeName = (value: string) => fireEvent.change(within(sheet()).getByRole('textbox', { name: 'Name' }),
  { target: { value } });
const closeSheet = () => fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));

describe('the party sheet of a drafted paper', () => {
  it('stores the rename and the mark together, and unmarks when the name is put back', async () => {
    const { stored } = await open([party('a', 'Ilvar Brenmoor')], 'Ilvar Brenmoor came.');
    editRow();
    typeName('Ilvar Brenmoo');
    await settle();
    expect(stored().sections.facts).toMatchObject({ status: 'stale', staleBecause: PARTY_NAME_REASON });
    typeName('Ilvar Brenmoor');
    await settle();
    expect(stored().sections.facts?.status).toBe('approved');
  });

  it('takes the names afresh each time the sheet opens', async () => {
    const { stored } = await open([party('a', 'Ilvar Brenmoor')], 'Ilvar Brenmoor came.');
    editRow();
    typeName('Mirel Tandakar');
    closeSheet();
    editRow();
    typeName('Ilvar Brenmoor');
    await settle();
    expect(stored().sections.facts?.status).toBe('stale');
  });
});
