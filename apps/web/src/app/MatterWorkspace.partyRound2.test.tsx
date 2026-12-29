// Second round on party marks: how a mark ends, a draft that lands, an earlier version chosen, a sheet left open, sides,
// spellings that are one name, and ordinary words. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { PARTY_NAME_REASON } from '@arzi/core/staleReasons';
import { editParagraph, snapshotOf, undoEdit } from '@arzi/core/paragraphEdit';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { markForParties, type HeldNames } from './partyMarks';
import { withSectionAnswer } from '../drafting/answerDelta';
import { withOldNamesHeld } from '../drafting/partyNames';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const party = (id: string, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role: 'petitioner', order: 1, name, aliases: [], description: '', ...over });
const rev = (n: number, text: string) => ({ rev: n, createdAt: NOW, instruction: null, model: 'invented-model',
  promptVersion: null, paragraphs: [{ id: 'p', text, factIds: [], basis: 'records' as const }] });
const section = (text: string, over: Partial<SectionDraft> = {}): SectionDraft =>
  ({ sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null, revisions: [rev(1, text)], ...over });
const HELD = { status: 'stale', staleBecause: PARTY_NAME_REASON } as const;
const draft = (parties: Party[], text: string, over: Partial<SectionDraft> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), parties, sections: { facts: section(text, over) } });

const run = (text: string, ...registers: Party[][]): string => {
  const [first, ...rest] = registers as [Party[], ...Party[][]];
  let held: HeldNames | null = null;
  let body = draft(first, text);
  for (const parties of rest) {
    held = markForParties(held, body, { ...body, parties });
    body = held.left;
  }
  return body.sections.facts!.status;
};
const one = (...names: string[]): Party[][] => names.map((name) => [party('a', name)]);

describe('how a party mark ends', () => {
  it('stays through a hand edit and its undo', () => {
    const base = draft([], 'Ilvar came.', HELD);
    const edited = editParagraph(base, { sectionId: 'facts', paragraphId: 'p', text: 'Mirel came.', at: NOW });
    if (!edited.ok) throw new Error('refused');
    expect(edited.matter.sections.facts).toMatchObject(HELD);
    expect(undoEdit(edited.matter, 'facts', 'p', edited.before).sections.facts).toMatchObject(HELD);
  });

  it('leaves another reason as before', () => {
    const base = draft([], 'Ilvar came.', { status: 'stale', staleBecause: 'a fact changed' });
    expect(undoEdit(base, 'facts', 'p', { ...snapshotOf(base.sections.facts!.revisions[0]!.paragraphs[0]!),
      text: 'Ilvar went.' }).sections.facts).toMatchObject({ status: 'drafted', staleBecause: null });
  });
});

describe('a draft that lands', () => {
  const land = (now: Party[], sent: Party[], text: string, opened?: Party[], existing?: Partial<SectionDraft>) => {
    const request = { ...emptyMatter(), parties: sent };
    const answer = { ...request, sections: { facts: section(text, { status: 'drafted' }) } };
    const current = { ...request, parties: now,
      sections: existing === undefined ? {} : { facts: section('Older text.', existing) } };
    return withSectionAnswer(current, request, answer, 'facts', 'moved', undefined, undefined, opened)!.sections.facts;
  };
  const OLD = [party('a', 'Ilvar')];
  const NEW = [party('a', 'Mirel')];

  it('takes the party reason for a name changed while it was drafted', () => {
    expect(land(NEW, OLD, 'Ilvar came.')).toMatchObject({ status: 'stale', staleBecause: `moved | ${PARTY_NAME_REASON}` });
    expect(land(NEW, OLD, 'The order is bad.')).toMatchObject({ status: 'stale', staleBecause: 'moved' });
  });

  it('takes it for a name the draft was opened with', () => {
    expect(land(NEW, NEW, 'Ilvar came.', OLD)).toMatchObject(HELD);
    expect(land(NEW, NEW, 'Mirel came.', OLD, HELD)).toMatchObject({ status: 'drafted', staleBecause: null });
  });

  it('drops a held mark when no old name is known any more', () => {
    const cora = [party('a', 'Cora')];
    expect(land(cora, cora, 'Ilvar came again.', cora, HELD)).toMatchObject({ status: 'drafted', staleBecause: null });
  });

  it('takes a name the register stood at in an earlier opening of the sheet', () => {
    const seen = [party('a', 'Ilvar'), party('a', 'Brin')];
    expect(land(NEW, NEW, 'Brin came.', seen, HELD)).toMatchObject(HELD);
  });

  it('does not read a side changed before the request as a wrong name', () => {
    const moved = [party('a', 'Ilvar', { role: 'respondent' })];
    expect(land(moved, moved, 'The respondent Ilvar came.', OLD)?.status).toBe('drafted');
  });
});

describe('a name the advocate has let stand', () => {
  const NOW_IN = [party('a', 'Mirel')];
  const OPENED = [party('a', 'Ilvar')];
  const land = (existing: SectionDraft): SectionDraft | undefined => {
    const request = { ...emptyMatter(), parties: NOW_IN, sections: { facts: existing } };
    const answer = { ...request, sections: { facts: { ...existing, currentRev: 2, status: 'drafted' as const,
      revisions: [...existing.revisions, rev(2, 'Ilvar came again.')] } } };
    return withSectionAnswer(request, request, answer, 'facts', 'moved', undefined, undefined, OPENED)!.sections.facts;
  };

  it('does not hold the next draft again after Approve, and does before it', () => {
    expect(land(section('Ilvar came.'))).toMatchObject({ status: 'drafted', staleBecause: null });
    expect(land(section('Ilvar came.', HELD))).toMatchObject(HELD);
    expect(land(section('Mirel came.'))).toMatchObject(HELD);
  });

  it('holds text that brings the old name back after the corrected text was approved', () => {
    const back = draft(NOW_IN, 'Ilvar came.');
    expect(withOldNamesHeld(back, 'facts', OPENED, section('Mirel came.')).sections.facts).toMatchObject(HELD);
    expect(withOldNamesHeld(back, 'facts', OPENED, section('Ilvar went.')).sections.facts?.status).toBe('approved');
  });

  it('holds an approved section that still carries the reason of the case register', () => {
    const back = draft(NOW_IN, 'Ilvar came.', { staleBecause: CASE_STALE_REASON });
    expect(withOldNamesHeld(back, 'facts', OPENED, section('Mirel came.')).sections.facts).toMatchObject(HELD);
  });

  it('still holds an earlier version after a side moved', () => {
    const moved = draft([party('a', 'Ilvar', { role: 'respondent' })], 'The petitioner Ilvar came.');
    expect(withOldNamesHeld(moved, 'facts', OPENED, section('The respondent Ilvar came.')).sections.facts)
      .toMatchObject(HELD);
  });
});

describe('a sheet left open', () => {
  it('never searches a half-typed name after a section changed', () => {
    const first = draft([party('a', 'Theresa')], 'Theresa came.');
    const half = markForParties(null, first, { ...first, parties: [party('a', 'The')] });
    const landed = { ...half.left, sections: { ...half.left.sections, grounds: section('The order is bad.') } };
    const next = markForParties(half, landed, { ...landed, parties: [party('a', 'Ther')] });
    expect(next.left.sections.grounds?.status).toBe('approved');
  });

  it('leaves what was approved alone for the names already wrong, until one is right again', () => {
    const first = draft([party('a', 'Ilvar')], 'Ilvar came.');
    const marked = markForParties(null, first, { ...first, parties: [party('a', 'Mirel')] });
    const approved = { ...marked.left, sections: { facts: { ...marked.left.sections.facts!, status: 'approved' as const } } };
    const same = markForParties(marked, approved, { ...approved, parties: [party('a', 'Mirela')] });
    expect(same.left.sections.facts?.status).toBe('approved');
    const back = markForParties(same, same.left, { ...same.left, parties: first.parties });
    const again = markForParties(back, back.left, { ...back.left, parties: [party('a', 'Mirel')] });
    expect(again.left.sections.facts?.status).toBe('stale');
  });
});

describe('sides', () => {
  const two = [party('a', 'Ilvar'), party('b', 'Mirel', { role: 'respondent', order: 2 })];
  it('marks names swapped between the two sides', () => {
    const swapped = [party('a', 'Mirel'), party('b', 'Ilvar', { role: 'respondent', order: 2 })];
    expect(run('Ilvar came.', two, swapped)).toBe('stale');
  });
  it('reads an other person or an unchosen role as any side', () => {
    expect(run('Ilvar came.', two, [{ ...two[0]!, role: 'deponent' }, two[1]!])).toBe('approved');
    expect(run('Ilvar came.', two, [{ ...two[0]!, role: 'other_person', roleChosen: false }, two[1]!])).toBe('approved');
  });
});

describe('one name written another way', () => {
  it.each([
    ['a soft hyphen', 'Il\u00advar Brenmoor came.', 'Ilvar Brenmoor'],
    ['a curly apostrophe', 'D\u2019Quill came.', "D'Quill"],
    ['a hyphen for a space', 'Anne-Lise Quill came.', 'Anne Lise Quill'],
    ['a line break', 'Ilvar\nBrenmoor came.', 'Ilvar Brenmoor'],
    ['initials closed up', 'R.K. Quillon came.', 'R K Quillon'],
    ['initials spaced', 'R K Quillon came.', 'R.K. Quillon'],
    ['bold marks', '**Ilvar** Brenmoor came.', 'Ilvar Brenmoor'],
    ['a bracket marker', 'Ilvar [[x]]Brenmoor came.', 'Ilvar Brenmoor'],
    ['an honorific in the register', 'Ilvar Brenmoor came.', 'Shri Ilvar Brenmoor'],
    ['M/s', 'Quillon Traders came.', 'M/s. Quillon Traders'],
    ['a relation in the register', 'Ilvar Brenmoor came.', 'Ilvar Brenmoor s/o Mirel Tandakar'],
    ['a Hindi honorific and relation', 'रमेश कुमार आया।', 'श्री रमेश कुमार पुत्र सुरेश'],
    ['a joined postposition', 'रमेश कुमारने कहा।', 'रमेश कुमार'],
  ])('finds the name past %s', (_why, text, name) => {
    expect(run(text, ...one(name, 'Zorvan Quillfeather'))).toBe('stale');
  });

  it.each([['Ilvar', 'Shri Ilvar'], ['R.K. Quillon', 'R. K. Quillon'], ['Ilvar', 'Ilvar s/o Mirel']])(
    'is no change from %s to %s', (from, to) => {
      expect(run(`${from} came.`, ...one(from, to))).toBe('approved');
    });
});

describe('ordinary words', () => {
  it.each([['State', 'It begs to state.'], ['Will', 'He will file.']])('finds %s only as a name is written', (name, text) => {
    expect(run(text, ...one(name, 'Zorvan'))).toBe('approved');
    expect(run(`${name.toUpperCase()} came.`, ...one(name, 'Zorvan'))).toBe('stale');
  });

  it.each([['State', 'State of Zorland'], ['Zorland', 'Zorland Municipal Council'], ['ज़ोरलैंड', 'ज़ोरलैंड राज्य']])(
    'leaves %s made longer into the institution %s', (from, to) => {
      expect(run(`${from} came.`, ...one(from, to))).toBe('approved');
    });

  it.each([
    ['Ilvar Quill', 'Ilvar Quill (D) through LRs'], ['Ilvar Quill', 'Ilvar Quill (deceased) through his heirs'],
    ['Ilvar Quill', 'Ilvar Quill @ Illu'], ['Ilvar Quill', 'Ilvar Quill alias Illu'], ['Ilvar Quill', 'Ilvar Quill, aged 45 years'],
    ['Ilvar Quill', 'Ilvar Quill son of Mirel'], ['District Collector', 'District Collector, Zorland'],
    ['Quill Traders', 'Quill Traders through its proprietor Mirel'], ['Quill Society', 'Quill Society Zorland'],
    ['इल्वर क्विल', 'इल्वर क्विल उर्फ इल्लू'], ['क्विल ट्रेडर्स', 'क्विल ट्रेडर्स द्वारा प्रोपराइटर'],
  ])('leaves %s alone when it becomes %s', (old, now) => {
    expect(run(`${old} came.`, ...one(old, now))).toBe('approved');
  });

  it("still marks a person's name made longer", () => {
    expect(run('Ramesh Kumar came.', ...one('Ramesh Kumar', 'Ramesh Kumar Singh'))).toBe('stale');
  });
});

describe('an earlier version chosen after a rename', () => {
  it('holds the section', async () => {
    const body = { ...emptyMatter(), parties: [party('a', 'Ilvar Brenmoor')], sections: { facts: {
      sectionId: 'facts' as SectionId, status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [rev(1, 'Ilvar Brenmoor came.'), rev(2, 'The order is bad.')] } } };
    const fake = fakeStore([record({ id: 'd1', title: 'Invented' }, body as unknown as Record<string, unknown>)]);
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
      newId={() => 'id-new'} onRelayCall={() => undefined} onClose={() => undefined} />);
    const settle = async (ms = 1400) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };
    const stored = (): MatterBodyV1 => (fake.rows.get('d1') as DraftRecord).body as unknown as MatterBodyV1;
    await settle(100);
    fireEvent.click(document.getElementById('party-edit-a')!);
    const sheet = screen.getByRole('dialog');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: 'Mirel Tandakar' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await settle();
    expect(stored().sections.facts?.status).toBe('drafted');
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
    const card = screen.getByRole('region', { name: 'Facts' });
    fireEvent.click(within(card).getByRole('button', { name: /earlier versions/i }));
    fireEvent.change(within(card).getByRole('combobox', { name: /version|revision/i }), { target: { value: '1' } });
    await settle();
    expect(stored().sections.facts).toMatchObject({ currentRev: 1, ...HELD });
  });
});
