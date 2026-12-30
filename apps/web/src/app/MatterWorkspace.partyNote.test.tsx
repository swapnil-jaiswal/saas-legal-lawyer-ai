// A party name mark is a note before the download, never a stop: it stands beside any other reason, and ends when the
// old name is gone from the text. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter, markStale } from '@arzi/core/matterOps';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { markRestingOn } from '@arzi/core/caseFlags';
import { notesBeforeDownload } from '@arzi/core/notesBeforeDownload';
import { PARTY_NAME_REASON, reasonsOf } from '@arzi/core/staleReasons';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { markForParties } from './partyMarks';
import { markForAnswers } from './answerMarks';
import { staleWords } from '../features/sections/staleReason';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const BOTH = `a fact changed | ${PARTY_NAME_REASON}`;
const party = (name: string): Party => ({ id: 'a', role: 'petitioner', order: 1, name, aliases: [], description: '' });
const section = (text: string, over: Partial<SectionDraft> = {}, id: SectionId = 'facts'): SectionDraft =>
  ({ sectionId: id, status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: NOW,
    instruction: null, model: 'invented-model', promptVersion: null,
    paragraphs: [{ id: 'p', text, factIds: ['f1'], basis: 'records' }] }], ...over });
const draft = (name: string, text: string, over: Partial<SectionDraft> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), parties: [party(name)], sections: { facts: section(text, over) } });
const stale = (reason: string): Partial<SectionDraft> => ({ status: 'stale', staleBecause: reason });
const rename = (m: MatterBodyV1, name: string) => markForParties(null, m, { ...m, parties: [party(name)] });

describe('the note before the download', () => {
  const notes = (reason: string) => notesBeforeDownload({ matter: draft('Mirel', 'Ilvar came.', stale(reason)),
    document: 'petition', template: null }).filter((note) => note.kind.startsWith('section_'));

  it('names the section once', () => {
    expect(notes(PARTY_NAME_REASON)).toMatchObject([{ kind: 'section_party', sectionId: 'facts', place: 'Facts' }]);
  });

  it('says the other reason as well', () => {
    expect(notes(BOTH)).toMatchObject([{ kind: 'section_party' }, { kind: 'section_stale', detail: 'a fact changed' }]);
  });
});

describe('two reasons', () => {
  it('keeps the older reason before the party one, and gives it back', () => {
    const base = draft('Ilvar', 'Ilvar came.', stale('a fact changed'));
    const marked = rename(base, 'Mirel');
    expect(marked.left.sections.facts?.staleBecause).toBe(BOTH);
    expect(markForParties(marked, marked.left, { ...marked.left, parties: base.parties }).left.sections)
      .toEqual(base.sections);
  });

  it('leaves the case register reason exactly as it stands', () => {
    const base = draft('Ilvar', 'Ilvar came.', stale(CASE_STALE_REASON));
    expect(rename(base, 'Mirel').left.sections).toEqual(base.sections);
  });

  it('adds a fact reason to a party mark, and lets the case register take its place', () => {
    const base = draft('Mirel', 'Ilvar came.', stale(PARTY_NAME_REASON));
    expect(markStale(base, ['f1'], 'a fact changed').sections.facts?.staleBecause).toBe(BOTH);
    expect(markRestingOn(base as unknown as Parameters<typeof markRestingOn>[0], 'date', 'x').sections?.facts?.staleBecause)
      .toBe(CASE_STALE_REASON);
  });

  it('lets a changed answer mark and unmark beside a party mark', () => {
    const base = draft('Mirel', 'Ilvar came.', stale(PARTY_NAME_REASON));
    const to = { ...base, interview: [{ key: 'delay' as const, answer: 'Invented.', notApplicable: false,
      answeredAt: NOW }] };
    const marked = markForAnswers(null, base, to, 'petition');
    // A changed answer marks the section "an answer changed" since 9c5ced58, beside the party mark.
    expect(marked.left.sections.facts?.staleBecause).toBe(`an answer changed | ${PARTY_NAME_REASON}`);
    expect(markForAnswers(marked, marked.left, { ...marked.left, interview: [{ ...to.interview[0]!, answer: '' }] }, 'petition')
      .left.sections).toEqual(base.sections);
  });

  it('shows both, and never the id of a question', () => {
    const t = (key: string) => translate('en', key);
    expect(staleWords(BOTH, t)).toContain('a fact changed');
    expect(staleWords(BOTH, t)).toContain('correct the name, then approve');
    expect(staleWords(`answered question q1 | ${PARTY_NAME_REASON}`, t)).not.toContain('q1');
  });
});

describe('a longer way of writing a name is no change', () => {
  const after = (from: string, to: string, text: string): string =>
    reasonsOf(rename(draft(from, text), to).left.sections.facts!.staleBecause).includes(PARTY_NAME_REASON)
      ? 'marked' : 'left';

  it.each(['Sh.', 'Shri', 'Sri.', 'Miss', 'Kumari', 'Km.', 'Adv.', 'Advocate', 'Capt.', 'Col.', 'Maj.', 'Lt.', 'Justice',
    'Er.', 'CA', 'श्रीमान', 'सुश्री', 'कुमारी', 'अधिवक्ता', 'The', 'Late Sh.', 'Lt. Col.'])('before it: %s', (title) => {
    expect(after('Ramesh Kumar', `${title} Ramesh Kumar`, 'Ramesh Kumar came.')).toBe('left');
  });

  it.each(['& Ors.', '&amp; Ors.', 'and Ors', '& Anr.', 'and another', 'and others', '(minor)', 'minor', 'aged 45',
    'aged about 45 years', 'C/o Mirel', 'व अन्य', 'और अन्य', 'एवं अन्य', 'आयु 45 वर्ष'])('after it: %s', (tail) => {
    expect(after('Ramesh Kumar', `Ramesh Kumar ${tail}`, 'Ramesh Kumar came.')).toBe('left');
  });

  it('still marks another name behind the same title', () => {
    expect(after('Sh. Ramesh Kumar', 'Sh. Ramesh Verma', 'Ramesh Kumar came.')).toBe('marked');
  });

  it.each([
    ['The Secretary, Ministry of Roads', 'The Secretary, Ministry of Ports', 'The Secretary, Ministry of Roads came.', 'marked'],
    ['The Secretary, Ministry of Roads', 'The Secretary, Ministry of Ports', 'The Secretary, Ministry of Ports came.', 'left'],
    ['District Magistrate, Zorland', 'District Magistrate, Quillpur', 'The District Magistrate, Zorland came.', 'marked'],
    ['District Magistrate, Zorland', 'District Magistrate', 'The District Magistrate, Zorland came.', 'left'],
    ['District Magistrate, Zorland', 'Mirel Tand', 'The District Magistrate came.', 'marked'],
    ['Tand, Quill & Co.', 'Tand, Brenmoor & Co.', 'Tand, Quill & Co. came.', 'marked'],
    ['Tand, Quill & Co.', 'Mirel Brenmoor', 'Tand came.', 'left'],
    ['Ilvar Quill, aged 45 years', 'Ilvar Quill, aged 46 years', 'Ilvar Quill came.', 'left'],
    ['Ilvar Quill, Zorland, s/o Mirel', 'Ilvar Quill, Zorland', 'Ilvar Quill, Zorland came.', 'left'],
    ['राम कुमार तथा अन्य', 'श्याम कुमार', 'राम कुमार आए।', 'marked'],
  ])('reads what stands after a comma: %s to %s', (from, to, text, state) => {
    expect(after(from, to, text)).toBe(state);
  });

  it('marks for one of two offices taken out', () => {
    const two = draft('The Secretary, Ministry of Roads', 'The Secretary, Ministry of Roads came.');
    const first = two.parties[0]!;
    const from = { ...two, parties: [first, { ...first, id: 'other', order: 2, name: 'The Secretary, Ministry of Ports' }] };
    const held = markForParties(null, from, { ...from, parties: [from.parties[1]!] });
    expect(held.left.sections.facts!.status).toBe('stale');
  });

  it.each([['Kumari Devi', 'Devi came.'], ['Justice Quill', 'Quill came.'], ['कुमारी देवी', 'देवी आई।']])(
    'keeps the title in %s, where one word alone would be left', (name, text) => {
      expect(after(name, 'Mirel Tand', text)).toBe('left');
      expect(after(name, 'Mirel Tand', `${name} came.`)).toBe('marked');
    });

  it.each([['Shiv Kumar', 'Kumar'], ['Capital Traders', 'Traders'], ['Anderson Quill', 'Quill'],
    ['Theodor Quill', 'Quill'], ['Minor Engineering Works', 'Engineering Works'], ['Ramesh Anderson', 'Ramesh'],
    ['Zorvan Minorca', 'Zorvan']])('does not cut into %s', (name, rest) => {
    expect(after(name, rest === 'Ramesh' || rest === 'Zorvan' ? `${rest} Quill` : `Mirel ${rest}`, `${name} came.`))
      .toBe('marked');
  });
});

const settle = async (ms = 1400) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };
const open = async (body: MatterBodyV1) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented' }, body as unknown as Record<string, unknown>)]);
  render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => 'id-new'} onRelayCall={() => undefined} onClose={() => undefined} />);
  await settle(100);
  return (): SectionDraft => ((fake.rows.get('d1') as DraftRecord).body as unknown as MatterBodyV1).sections.facts!;
};
const renameInSheet = async (name: string) => {
  fireEvent.click(document.getElementById('party-edit-a')!);
  const sheet = screen.getByRole('dialog');
  fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: name } });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
  await settle();
};
const typeParagraph = async (text: string) => {
  fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
  fireEvent.click(screen.queryByRole('button', { name: 'Reading view' }) ?? document.body);
  const card = () => within(screen.getByRole('region', { name: 'Facts' }));
  fireEvent.click(card().getByRole('button', { name: /^Edit paragraph/ }));
  fireEvent.change(card().getByRole('textbox'), { target: { value: text } });
  fireEvent.click(card().getByRole('button', { name: /^Save/ }));
  await settle();
};

describe('a paragraph corrected by hand', () => {
  it('ends the party mark once no old name is left', async () => {
    const stored = await open(draft('Ilvar Brenmoor', 'Ilvar Brenmoor came.'));
    await renameInSheet('Mirel Tandakar');
    expect(stored().staleBecause).toBe(PARTY_NAME_REASON);
    await typeParagraph('Ilvar Brenmoor went.');
    expect(stored().staleBecause).toBe(PARTY_NAME_REASON);
    await typeParagraph('Mirel Tandakar went.');
    expect(stored()).toMatchObject({ status: 'drafted', staleBecause: null });
  });

  it('keeps a mark whose old name is no longer known', async () => {
    const stored = await open(draft('Mirel Tandakar', 'Ilvar Brenmoor came.', stale(PARTY_NAME_REASON)));
    await typeParagraph('Mirel Tandakar came.');
    expect(stored()).toMatchObject({ status: 'stale', staleBecause: PARTY_NAME_REASON });
  });

  it('marks an old name typed in', async () => {
    const stored = await open(draft('Ilvar Brenmoor', 'The order is bad.'));
    await renameInSheet('Mirel Tandakar');
    expect(stored().status).toBe('approved');
    await typeParagraph('Ilvar Brenmoor says the order is bad.');
    expect(stored()).toMatchObject({ status: 'stale', staleBecause: PARTY_NAME_REASON });
  });
});
