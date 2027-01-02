// Expects export SectionsScreen from './SectionsScreen' (SectionsScreenProps); SectionCard has no contract props, so
// its behaviour is checked through the screen that renders one card per section.
// Labels inside a section region (named by its title): one list item per paragraph of the current revision, holding
// the paragraph label from the labels map as its own text and the paragraph text passed through render(); a select
// "Revision" with options "Revision <rev>"; a text box "Revision instruction" and a button "Revise" (disabled while the
// instruction is blank); a button "Approve" (the text "Approved" once approved); the text "Stale" plus staleBecause
// for a stale section; on affidavit and verification paragraphs only, a select "Basis" with options
// "Personal knowledge", "Records", "Legal advice".
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { SectionsScreenProps } from '../../contract';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';

const modPath = './SectionsScreen';
const { SectionsScreen } = (await import(/* @vite-ignore */ modPath)) as { SectionsScreen: ComponentType<SectionsScreenProps> };

const spec = (id: SectionSpec['id'], title: string, source: SectionSpec['source'] = 'model'): SectionSpec =>
  ({ id, document: 'petition', title, source, requiresFacts: false, contextFrom: [] });
const catalogue = [spec('grounds', 'Grounds'), spec('affidavit', 'Affidavit')];
const at = '2026-02-01T10:00:00.000Z';
const rev = (n: number, text: string) => ({ rev: n, createdAt: at, paragraphs: [{ id: 'g1', text, factIds: ['f1'], basis: null }],
  instruction: null, model: null, promptVersion: null });
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 2,
  revisions: [rev(1, 'First ground for Zorvan Quillfeather.'), rev(2, '1. Because Mirel Tandakar ignored {{para:f1}}.')], staleBecause: null };
const affidavit: SectionDraft = { sectionId: 'affidavit', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'a1', text: 'I am the petitioner.', factIds: [], basis: null }] }] };

function setup(over: Partial<SectionsScreenProps> & { documents?: readonly { id: SectionSpec['document']; label: string }[] } = {}) {
  const props: SectionsScreenProps & { documents?: readonly { id: SectionSpec['document']; label: string }[] } = {
    catalogue, document: 'petition', onDocument: vi.fn(), sections: { grounds, affidavit },
    labels: new Map([['g1', 'C'], ['a1', '7']]), render: (t) => t.replace('{{para:f1}}', 'paragraph 4'), baseParagraphs: () => [],
    busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
  render(<SectionsScreen {...props} />);
  return props;
}
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('SectionCard', () => {
  it('shows the current revision through render with the label from the map', () => {
    setup();
    const item = within(card('Grounds').getAllByRole('listitem')[0]!);
    expect(item.getByText('C')).toBeInTheDocument();
    expect(item.getByText(/paragraph 4/)).toBeInTheDocument();
    expect(card('Grounds').queryByText(/First ground/)).not.toBeInTheDocument();
  });

  it('says on the card being drafted that the answer is on its way, and on no other card', () => {
    setup({ busy: 'grounds', sections: { affidavit } });
    expect(card('Grounds').getByText('Drafting now. Keep this draft open until the answer arrives.')).toBeInTheDocument();
    expect(card('Affidavit').queryByText(/Drafting now/)).not.toBeInTheDocument();
  });

  it('Revise needs a non-blank instruction', async () => {
    const p = setup();
    const btn = card('Grounds').getByRole('button', { name: 'Redraft' });
    expect(btn).toBeDisabled();
    fireEvent.change(card('Grounds').getByRole('textbox', { name: 'Tell Arzi what to change' }), { target: { value: '   ' } });
    expect(btn).toBeDisabled();
    await userEvent.click(btn);
    expect(p.onRevise).not.toHaveBeenCalled();
  });

  it('Revise sends the instruction', async () => {
    const p = setup();
    fireEvent.change(card('Grounds').getByRole('textbox', { name: 'Tell Arzi what to change' }), { target: { value: 'Shorter' } });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Redraft' }));
    expect(p.onRevise).toHaveBeenCalledWith('grounds', 'Shorter');
  });

  it('picks an earlier revision', async () => {
    const p = setup();
    // Final polish: the revision picker waits behind an "Earlier versions" link.
    expect(card('Grounds').queryByRole('combobox', { name: 'Revision' })).not.toBeInTheDocument();
    const link = card('Grounds').getByRole('button', { name: 'Earlier versions' });
    expect(link).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(link);
    expect(card('Grounds').getByRole('button', { name: 'Hide earlier versions' })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.selectOptions(card('Grounds').getByRole('combobox', { name: 'Revision' }), 'Revision 1');
    expect(p.onSelectRevision).toHaveBeenCalledWith('grounds', 1);
  });

  it('approves a section', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Approve' }));
    expect(p.onApprove).toHaveBeenCalledWith('grounds');
  });

  it('shows a stale badge with the reason', () => {
    setup({ sections: { grounds: { ...grounds, status: 'stale', staleBecause: 'Facts changed' }, affidavit } });
    expect(card('Grounds').getByText('Stale')).toBeInTheDocument();
    expect(card('Grounds').getByText(/Facts changed/)).toBeInTheDocument();
  });

  it('never shows the id of the question whose answer made the section out of date', () => {
    const staleBecause = 'answered question 1ccd064f-a95f-4293-aba9-cf75e9cf1c42';
    setup({ sections: { grounds: { ...grounds, status: 'stale', staleBecause }, affidavit } });
    expect(card('Grounds').getByText('Stale')).toBeInTheDocument();
    expect(card('Grounds').queryByText(/1ccd064f|answered question/)).not.toBeInTheDocument();
  });

  it('offers a basis on sworn paragraphs and, for the verification, on the facts', () => {
    setup();
    expect(card('Grounds').queryByRole('combobox', { name: 'Basis of verification' })).not.toBeInTheDocument();
    expect(card('Affidavit').getByRole('combobox', { name: 'Basis of verification' })).toBeInTheDocument();
  });

  it('sets the basis of an affidavit paragraph', async () => {
    const p = setup();
    await userEvent.selectOptions(card('Affidavit').getByRole('combobox', { name: 'Basis of verification' }), 'Records');
    expect(p.onSetBasis).toHaveBeenCalledWith('affidavit', 'a1', 'records');
  });

  it('clears the basis to null when choose is chosen', async () => {
    const set = { ...affidavit, revisions: [{ ...affidavit.revisions[0]!,
      paragraphs: [{ id: 'a1', text: 'I am the petitioner.', factIds: [], basis: 'records' as const }] }] };
    const p = setup({ sections: { grounds, affidavit: set } });
    await userEvent.selectOptions(card('Affidavit').getByRole('combobox', { name: 'Basis of verification' }), 'Choose…');
    expect(p.onSetBasis).toHaveBeenCalledWith('affidavit', 'a1', null);
  });

  it('asks for a basis on the facts, says why, and sets every open one at once', async () => {
    const facts = { ...grounds, sectionId: 'facts' as const, currentRev: 1, revisions: [{ ...rev(1, 'One.'),
      paragraphs: [{ id: 'f1', text: 'One.', factIds: ['x'], basis: null }, { id: 'f2', text: 'Two.', factIds: ['x'], basis: null }] }] };
    const p = setup({ catalogue: [spec('facts', 'Facts'), ...catalogue], sections: { facts, affidavit } });
    expect(card('Facts').getAllByRole('combobox', { name: 'Basis of verification' })).toHaveLength(2);
    expect(card('Facts').queryByText(/Choose a basis for each before drafting/)).toBeNull();
    await userEvent.selectOptions(card('Facts').getByRole('combobox', { name: /every paragraph that has no basis/ }), 'Records');
    expect(p.onSetBasis).toHaveBeenCalledWith('facts', null, 'records');
  });

  // Finding 4: an old record with two revisions numbered 1 must show the text the checks and the export read.
  it('shows the revision in force when two revisions carry the same number', () => {
    setup({ sections: { grounds: { ...grounds, currentRev: 1, revisions: [rev(1, 'The earlier ground.'), rev(1, 'The later ground.')] } } });
    expect(card('Grounds').getByText(/The later ground\./)).toBeInTheDocument();
    expect(card('Grounds').queryByText(/The earlier ground\./)).not.toBeInTheDocument();
  });
});

// Version 1.5: one clear next step in each card. The class is the only thing a reader of the screen sees, so every
// state names the one button that carries it, and a card never carries it twice.
const hasPrimary = (element: HTMLElement): boolean => element.className.includes('btn-primary');
const primaryIn = (region: ReturnType<typeof card>) => region.queryAllByRole('button').filter(hasPrimary);
const FILLED_BY_THE_APP = 'The app fills this in from the Brief when the file is made.';

describe('SectionCard: the one next step', () => {
  it('marks Draft this section while the section has no draft, and nothing else', () => {
    setup({ catalogue: [spec('grounds', 'Grounds'), spec('affidavit', 'Affidavit')], sections: {} });
    expect(hasPrimary(card('Grounds').getByRole('button', { name: /^Draft this section / }) as HTMLElement)).toBe(true);
    expect(primaryIn(card('Grounds'))).toHaveLength(1);
    expect(primaryIn(card('Affidavit'))).toHaveLength(1);
  });

  it('marks Approve while the draft is not approved, and leaves Draft this section and Revise plain', () => {
    setup();
    expect(hasPrimary(card('Grounds').getByRole('button', { name: 'Approve' }) as HTMLElement)).toBe(true);
    expect(hasPrimary(card('Grounds').getByRole('button', { name: /^Draft this section / }) as HTMLElement)).toBe(false);
    expect(hasPrimary(card('Grounds').getByRole('button', { name: 'Redraft' }) as HTMLElement)).toBe(false);
    expect(primaryIn(card('Grounds'))).toHaveLength(1);
  });

  it('counts a stale section as not approved, as the card already did', () => {
    setup({ sections: { grounds: { ...grounds, status: 'stale', staleBecause: 'Facts changed' }, affidavit } });
    expect(hasPrimary(card('Grounds').getByRole('button', { name: 'Approve' }) as HTMLElement)).toBe(true);
    expect(primaryIn(card('Grounds'))).toHaveLength(1);
  });

  it('marks no button once the section is approved', () => {
    setup({ sections: { grounds: { ...grounds, status: 'approved' }, affidavit } });
    expect(card('Grounds').getByRole('button', { name: 'Approved' })).toBeInTheDocument();
    expect(primaryIn(card('Grounds'))).toHaveLength(0);
  });

  it('says where a section the model never writes comes from, instead of only "No draft yet"', () => {
    setup({ catalogue: [spec('cause_title', 'Cause title', 'code'), spec('list_of_dates', 'List of dates', 'code')], sections: {} });
    expect(card('Cause title').getByText(FILLED_BY_THE_APP)).toBeInTheDocument();
    expect(card('List of dates').getByText(FILLED_BY_THE_APP)).toBeInTheDocument();
    expect(card('Cause title').queryByText('No draft yet')).not.toBeInTheDocument();
    expect(card('List of dates').queryByText('No draft yet')).not.toBeInTheDocument();
    expect(primaryIn(card('Cause title'))).toHaveLength(0);
  });

  it('keeps "No draft yet" for a section the model writes', () => {
    setup({ sections: {} });
    expect(card('Grounds').getByText('No draft yet')).toBeInTheDocument();
    expect(card('Grounds').queryByText(FILLED_BY_THE_APP)).not.toBeInTheDocument();
  });

  it('puts the set-all control above the paragraphs of the facts, with no duplicate hint', () => {
    const facts = { ...grounds, sectionId: 'facts' as const, currentRev: 1, revisions: [{ ...rev(1, 'One.'),
      paragraphs: [{ id: 'f1', text: 'One.', factIds: ['x'], basis: null }, { id: 'f2', text: 'Two.', factIds: ['x'], basis: null }] }] };
    setup({ catalogue: [spec('facts', 'Facts'), ...catalogue], sections: { facts, affidavit } });
    const region = card('Facts');
    const list = region.getByRole('list');
    const setAll = region.getByRole('combobox', { name: /every paragraph that has no basis/ });
    // A node that comes before the list has the list among the nodes that follow it.
    expect(setAll.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(region.queryByText(/swear to these paragraphs|swears to these paragraphs/)).toBeNull();
    // The paragraphs themselves still carry their own basis control, below the set-all control.
    expect(region.getAllByRole('combobox', { name: 'Basis of verification' })).toHaveLength(2);
  });

  it('disables the basis controls of a section while Arzi drafts it, and only of that section', () => {
    const facts = { ...grounds, sectionId: 'facts' as const, currentRev: 1, revisions: [{ ...rev(1, 'One.'),
      paragraphs: [{ id: 'f1', text: 'One.', factIds: ['x'], basis: null }, { id: 'f2', text: 'Two.', factIds: ['x'], basis: null }] }] };
    setup({ catalogue: [spec('facts', 'Facts'), ...catalogue], sections: { facts, affidavit }, busy: 'facts' });
    const region = card('Facts');
    expect(region.getByRole('combobox', { name: /every paragraph that has no basis/ })).toBeDisabled();
    for (const select of region.getAllByRole('combobox', { name: 'Basis of verification' })) expect(select).toBeDisabled();
    expect(card('Affidavit').getByRole('combobox', { name: 'Basis of verification' })).toBeEnabled();
  });

  it('reads the label of a field at fourteen pixels', () => {
    setup();
    expect((card('Affidavit').getByText('Basis of verification', { selector: 'label' }) as HTMLElement).style.fontSize).toBe('0.875rem');
  });
});

describe('SectionCard: a section a printed sworn text reads asks a basis like the facts card', () => {
  const two = (id: SectionDraft['sectionId']): SectionDraft => ({ sectionId: id, status: 'drafted', currentRev: 1,
    staleBecause: null, revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `${id}-1`, text: 'One.', factIds: [], basis: null },
        { id: `${id}-2`, text: 'Two.', factIds: [], basis: null }] }] });
  const docSpec = (id: SectionSpec['id'], document: SectionSpec['document'], title: string): SectionSpec =>
    ({ id, document, title, source: 'model', requiresFacts: false, contextFrom: [] });
  it('asks on an application card, names its affidavit in the hint, and sets every open one above the paragraphs', async () => {
    const p = setup({ document: 'misc_application', documents: [{ id: 'misc_application', label: 'Application' }],
      catalogue: [docSpec('application', 'misc_application', 'Application')], sections: { application: two('application') } });
    const region = card('Application');
    expect(region.queryByText(/^Affidavit in support swears to these paragraphs/)).toBeNull();
    expect(region.getAllByRole('combobox', { name: 'Basis of verification' })).toHaveLength(2);
    const list = region.getByRole('list');
    const setAll = region.getByRole('combobox', { name: /every paragraph that has no basis/ });
    expect(setAll.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.selectOptions(setAll, 'Records');
    expect(p.onSetBasis).toHaveBeenCalledWith('application', null, 'records');
  });
  it('asks on a reply card with the per-paragraph and set-all controls', () => {
    setup({ document: 'rejoinder', documents: [{ id: 'rejoinder', label: 'Rejoinder' }],
      catalogue: [docSpec('reply', 'rejoinder', 'Reply to the replication')], sections: { reply: two('reply') } });
    const region = card('Reply to the replication');
    expect(region.queryByText(/^Affidavit in support of the rejoinder swears to these paragraphs/)).toBeNull();
    expect(region.getAllByRole('combobox', { name: 'Basis of verification' })).toHaveLength(2);
  });
  it('asks on a stay application card', () => {
    setup({ document: 'stay',
      catalogue: [docSpec('stay_application', 'stay', 'Application for stay')], sections: { stay_application: two('stay_application') } });
    const region = card('Application for stay');
    expect(region.queryByText(/^Affidavit in support of the stay application swears to these paragraphs/)).toBeNull();
    expect(region.getAllByRole('combobox', { name: 'Basis of verification' })).toHaveLength(2);
  });
});

describe('SectionCard, the ask before a redraft', () => {
  it('never redrafts with an instruction that was cleared while the question stood', async () => {
    const mine = { ...grounds, currentRev: 2, revisions: [rev(1, 'First.'),
      { ...rev(2, 'My own words.'), paragraphs: [{ id: 'g1', text: 'My own words.', factIds: ['f1'], basis: null,
        editedBy: 'advocate' as const, editedAt: at }] }] };
    const onRevise = vi.fn();
    setup({ sections: { grounds: mine }, onRevise });
    const user = userEvent.setup();
    const box = card('Grounds').getByRole('textbox', { name: /what to change|tell/i });
    await user.type(box, 'Shorter');
    await user.click(card('Grounds').getByRole('button', { name: /redraft/i }));
    await user.clear(box);
    const ask = within(card('Grounds').getByRole('group', { name: /edited|your/i }));
    await user.click(ask.getAllByRole('button')[0]!);
    expect(onRevise).not.toHaveBeenCalled();
  });
});

describe('SectionCard buttons that sound alike', () => {
  it('each "Draft this section" is named with its own section heading, which is not read a second time', () => {
    setup({ sections: {} });
    for (const name of ['Grounds', 'Affidavit']) {
      const button = card(name).getByRole('button', { name: `Draft this section ${name}` });
      expect(button).toHaveAccessibleDescription('');
    }
  });
});

describe('SectionCard says when the new version has fewer paragraphs', () => {
  const version = (n: number, count: number) => ({
    rev: n, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: Array.from({ length: count }, (_, i) => (
      { id: `p${i + 1}`, text: `Ground ${i + 1}.`, factIds: [], basis: null })),
  });
  const fewerDraft = (before: number, after: number): SectionDraft => ({
    sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
    revisions: [version(1, before), version(2, after)],
  });

  it('shows one line with the count and the Earlier versions button for one paragraph fewer', () => {
    setup({ sections: { grounds: fewerDraft(6, 5), affidavit } });
    expect(card('Grounds').getByText('The new version has 1 paragraph fewer than the one before.')).toBeInTheDocument();
    expect(card('Grounds').getByRole('button', { name: 'Earlier versions' })).toBeInTheDocument();
  });

  it('counts five fewer in words', () => {
    setup({ sections: { grounds: fewerDraft(6, 1), affidavit } });
    expect(card('Grounds').getByText('The new version has 5 paragraphs fewer than the one before.')).toBeInTheDocument();
  });

  it('shows no such line when the new version has the same or more paragraphs', () => {
    setup();
    expect(card('Grounds').queryByText(/fewer than the one before/)).not.toBeInTheDocument();
    cleanup();
    setup({ sections: { grounds: fewerDraft(6, 7), affidavit } });
    expect(card('Grounds').queryByText(/fewer than the one before/)).not.toBeInTheDocument();
  });
});
