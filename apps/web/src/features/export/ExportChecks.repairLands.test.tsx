// Every repair button of the checks screen and every Compare button keeps the place it names: a table over every
// case-detail line, every check id that offers a repair, and the Compare take buttons. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { AFFIDAVIT_OPENING_SECTIONS, DETAIL_LABELS } from '@arzi/core/printedTexts';
import { firstAndSecondSide } from '@arzi/core/partySides';
import { messageFor, messageIn } from '@arzi/core/messages';
import type { MessageKey } from '@arzi/core/signatures45';
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { CONFLICT_COPY_SUFFIX } from '@arzi/core/conflictCopies';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { ComparePanel } from '../compare/ComparePanel';
import { ExportChecks, repairOf, repairsOf } from './ExportChecks';

afterEach(cleanup);

const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`;
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail });
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] });
// A stop of the cheque amount exists in new drafts only, where the row never claims that the sums are equal.
const checkName = (id: ExportGateItemId): string =>
  UI_CATALOGUE[`export_panel.check.${id === 'cheque_demand_amount' ? 'cheque_compare' : id}`]?.en ?? '';

/** The repair arguments one press of the row's Fix this link hands to the workspace. */
const pressFix = (id: ExportGateItemId, detail: readonly string[], blocks?: (line: string) => boolean): unknown[] => {
  const onRepair = vi.fn();
  const view = render(<ExportChecks gate={gateOf([item(id, 'block', detail)])} gateText={gateText}
    blocksDetail={blocks} onRepair={onRepair} />);
  const row = screen.getAllByText(checkName(id)).find((node) => node.closest('.check-verdict') === null)?.closest('li');
  const button = within(row as HTMLElement).getByRole('button', { name: /^Fix this in / });
  fireEvent.click(button);
  view.unmount();
  return onRepair.mock.calls[0] ?? [];
};

// Every side word the gate can write for the missing first or second side of a shipped paper type.
const sideWords = new Map<string, 'petitioner' | 'respondent'>();
for (const definition of ALL_DEFINITIONS) {
  const pair = firstAndSecondSide(definition);
  if (pair === null) continue;
  sideWords.set(pair.first.side, pair.first.role);
  sideWords.set(pair.second.side, pair.second.role);
}

const CASE_DETAILS: readonly string[] = [
  ...DETAIL_LABELS.map((one) => one.label),
  'stay application number',
];

const OPENING_FIELDS = ['age', 'parentage', 'address'] as const;
const OPENING_DETAILS: readonly (readonly [string, string])[] =
  OPENING_FIELDS.map((field) => [`Affidavit opening, line 1, deponent ${field}`, `party-detail:deponent:${field}`] as const);
// Every shipped paper type that can print an affidavit opening line on a new-layout draft (the gate leaves the
// petition and stay screens out, which report their blanks through the notes count).
const AFFIDAVIT_PAPERS: readonly string[] = ALL_DEFINITIONS
  .filter((definition) => definition.id !== 'petition' && definition.id !== 'stay'
    && definition.sections.some((section) => AFFIDAVIT_OPENING_SECTIONS.includes(section.key)))
  .map((definition) => definition.id);

const PARTY_DETAILS: readonly (readonly [string, string])[] = [
  ...[...sideWords.entries()].map(([word, role]) => [word, `party-add:${role}`] as const),
  ['sender address', 'party-detail:petitioner:address'],
  ['addressee address', 'party-detail:respondent:address'],
  ['deponent age', 'party-detail:deponent:age'],
  ['deponent parentage', 'party-detail:deponent:parentage'],
  ['deponent address', 'party-detail:deponent:address'],
  ['1 party whose role is not printed', 'party-detail:unprinted:role'],
  ['2 parties whose role is not printed', 'party-detail:unprinted:role'],
];

describe('the case details repair opens the fold that holds each blank', () => {
  it.each(CASE_DETAILS)('the court detail %s opens the Case fold', (detail) => {
    expect(repairOf(item('details_missing', 'block', [detail]))).toEqual({ target: 'entry', fold: 'case' });
    expect(pressFix('details_missing', [detail], () => true)).toEqual(['entry', 'case']);
  });

  it.each(PARTY_DETAILS)('the party detail %s opens the Parties fold at %s', (detail, field) => {
    expect(repairOf(item('details_missing', 'block', [detail]))).toEqual({ target: 'entry', fold: 'parties' });
    expect(pressFix('details_missing', [detail], () => true)).toEqual(['entry', 'parties', field]);
  });

  it('the s.138 notice sender address and addressee address open Parties at the Address box', () => {
    const pair = ['sender address', 'addressee address'];
    expect(repairsOf(item('details_missing', 'block', pair), () => true)).toEqual([{ target: 'entry', fold: 'parties' }]);
    expect(pressFix('details_missing', pair, () => true)).toEqual(['entry', 'parties', 'party-detail:petitioner:address']);
  });

  it('each affidavit opening line blank in the case details opens Parties at its box', () => {
    for (const [detail, field] of [
      ['Affidavit opening, line 1, deponent age', 'party-detail:deponent:age'],
      ['Affidavit opening, line 1, deponent parentage', 'party-detail:deponent:parentage'],
      ['Affidavit opening, line 1, deponent address', 'party-detail:deponent:address'],
    ] as const) {
      expect(repairOf(item('details_missing', 'block', [detail]))).toEqual({ target: 'entry', fold: 'parties' });
      expect(pressFix('details_missing', [detail], () => true)).toEqual(['entry', 'parties', field]);
    }
  });

  it.each(OPENING_DETAILS)('the affidavit opening detail %s opens Parties at %s on every line', (detail, field) => {
    for (const line of [1, 3]) {
      const prefixed = detail.replace('line 1', `line ${String(line)}`);
      expect(repairOf(item('details_missing', 'block', [prefixed]))).toEqual({ target: 'entry', fold: 'parties' });
      expect(pressFix('details_missing', [prefixed], () => true)).toEqual(['entry', 'parties', field]);
    }
  });

  it('has affidavit opening paper types to cover', () => {
    expect(AFFIDAVIT_PAPERS.length).toBeGreaterThan(3);
  });

  it.each(AFFIDAVIT_PAPERS)('%s: each affidavit opening blank opens Parties at its box', (paper) => {
    expect(AFFIDAVIT_PAPERS).toContain(paper);
    for (const field of OPENING_FIELDS) {
      const detail = `Affidavit opening, line 1, deponent ${field}`;
      expect(repairOf(item('details_missing', 'block', [detail]))).toEqual({ target: 'entry', fold: 'parties' });
      expect(pressFix('details_missing', [detail], () => true))
        .toEqual(['entry', 'parties', `party-detail:deponent:${field}`]);
    }
  });

  it('a plain deponent particular and its affidavit opening line make one Parties repair', () => {
    const detail = ['deponent age', 'Affidavit opening, line 1, deponent age'];
    expect(repairsOf(item('details_missing', 'block', detail), () => true)).toEqual([{ target: 'entry', fold: 'parties' }]);
    expect(pressFix('details_missing', detail, () => true)).toEqual(['entry', 'parties', 'party-detail:deponent:age']);
  });

  it('the plain and prefixed deponent pair shows one repair button in Hindi', () => {
    const onRepair = vi.fn();
    const detail = ['deponent age', 'Affidavit opening, line 2, deponent age'];
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', detail)])} gateText={gateText}
      onRepair={onRepair} />);
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? '';
    const tab = UI_CATALOGUE['workspace.tab.entry']?.hi ?? '';
    const heading = UI_CATALOGUE['export_panel.check.details_missing']?.hi ?? '';
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement;
    const buttons = within(row).getAllByRole('button', { name: fixIn.replace('{tab}', tab) });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(onRepair.mock.calls[0]?.slice(0, 3)).toEqual(['entry', 'parties', 'party-detail:deponent:age']);
  });

  it.each(OPENING_FIELDS)('the affidavit opening deponent %s line reads its repair in Hindi', (field) => {
    const onRepair = vi.fn();
    const detail = `Affidavit opening, line 1, deponent ${field}`;
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', [detail])])} gateText={gateText}
      onRepair={onRepair} />);
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? '';
    const tab = UI_CATALOGUE['workspace.tab.entry']?.hi ?? '';
    const heading = UI_CATALOGUE['export_panel.check.details_missing']?.hi ?? '';
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement;
    const text = row.textContent ?? '';
    expect(text).toMatch(/शपथपत्र की शुरुआत/);
    expect(text).not.toContain('Affidavit opening');
    fireEvent.click(within(row).getByRole('button', { name: fixIn.replace('{tab}', tab) }));
    expect(onRepair.mock.calls[0]?.slice(0, 3)).toEqual(['entry', 'parties', `party-detail:deponent:${field}`]);
  });

  it('the Revisionist detail opens the Parties fold at the petitioner side', () => {
    expect(repairOf(item('details_missing', 'block', ['revisionist']))).toEqual({ target: 'entry', fold: 'parties' });
  });

  it('the Revisionist detail opens Parties at the petitioner side', () => {
    expect(repairOf(item('details_missing', 'block', ['revisionist']))).toEqual({ target: 'entry', fold: 'parties' });
    expect(pressFix('details_missing', ['revisionist'], () => true))
      .toEqual(['entry', 'parties', 'party-add:petitioner']);
  });

  it('the Revisionist detail reads in Hindi on the row and hands the petitioner side', () => {
    const onRepair = vi.fn();
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', ['revisionist'])])} gateText={gateText}
      onRepair={onRepair} />);
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? '';
    const tab = UI_CATALOGUE['workspace.tab.entry']?.hi ?? '';
    const heading = UI_CATALOGUE['export_panel.check.details_missing']?.hi ?? '';
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement;
    const text = row.textContent ?? '';
    expect(text).toContain('पुनरीक्षणकर्ता');
    expect(text).not.toContain('revisionist');
    fireEvent.click(within(row).getByRole('button', { name: fixIn.replace('{tab}', tab) }));
    expect(onRepair.mock.calls[0]?.slice(0, 3)).toEqual(['entry', 'parties', 'party-add:petitioner']);
  });

  it.each([...sideWords.keys()])('the %s detail reads its repair in Hindi', (detail) => {
    const onRepair = vi.fn();
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', [detail])])} gateText={gateText}
      onRepair={onRepair} />);
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? '';
    const tab = UI_CATALOGUE['workspace.tab.entry']?.hi ?? '';
    const heading = UI_CATALOGUE['export_panel.check.details_missing']?.hi ?? '';
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li');
    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: fixIn.replace('{tab}', tab) }));
    expect(typeof onRepair.mock.calls[0]?.[0]).toBe('string');
    expect(onRepair.mock.calls[0]?.[1]).toBe('parties');
  });

  it('shows every details_missing label in Hindi on the row', () => {
    const onRepair = vi.fn();
    const details = [...CASE_DETAILS, ...PARTY_DETAILS.map(([word]) => word),
      ...OPENING_DETAILS.map(([label]) => label), 'revisionist'];
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', details)])} gateText={gateText}
      onRepair={onRepair} />);
    const heading = UI_CATALOGUE['export_panel.check.details_missing']?.hi ?? '';
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li');
    const text = (row as HTMLElement).textContent ?? '';
    expect(text).not.toMatch(/sender|addressee|deponent|advocate name|court\b|Affidavit opening|revisionist/i);
    expect(text).toMatch(/[\u0900-\u097F]/);
  });
});

// Every check id: the repair it gives and the arguments one press of its Fix this button hands over.
type RepairRow = readonly [ExportGateItemId, readonly string[], { target: string; fold?: string } | undefined,
  readonly unknown[] | null];

const REPAIR_ROWS: readonly RepairRow[] = [
  ['citations', ['List of dates, row 3'], { target: 'authorities' }, ['authorities']],
  ['sworn_basis', ['Grounds'], { target: 'sections' }, ['sections', undefined, undefined, 'sworn:Grounds']],
  ['revision_missing', ['Grounds'], { target: 'sections' }, ['sections', undefined, undefined, 'revision:Grounds']],
  ['annexures', ['ann-1'], { target: 'export' }, ['export']],
  ['impugned_order_missing', ['Impugned order or decree'], { target: 'entry', fold: 'annexures' }, ['entry', 'annexures']],
  ['appeal_particulars', ['Court fee paid on the memo of appeal'], { target: 'entry', fold: 'case' }, ['entry', 'case']],
  ['filed_under_missing', ['Filed under'], { target: 'entry' }, ['entry', 'questions']],
  ['required_answer_missing', ['Some question'], { target: 'entry' }, ['entry', 'questions']],
  ['required_date_missing', ['Date of filing'], { target: 'entry', fold: 'case' }, ['entry', 'case']],
  ['party_role_missing', ['Choose a role for Invented Person'], { target: 'entry', fold: 'parties' },
    ['entry', 'parties', undefined, 'partyrole:Choose a role for Invented Person']],
  ['party_side_missing', ['No respondent is named yet'], { target: 'entry', fold: 'parties' }, ['entry', 'parties']],
  ['sections_missing', ['grounds'], { target: 'sections' }, ['sections', undefined, undefined, 'section:grounds']],
  ['verification_missing', ['verification'], { target: 'sections' },
    ['sections', undefined, undefined, 'verification:verification']],
  ['dates_unconfirmed', ['2026-12-01'], { target: 'entry', fold: 'facts' }, ['entry', 'facts']],
  ['import_pending', [], { target: 'entry', fold: 'import' }, ['entry', 'import']],
  ['refs_missing', ['Grounds: 2 references'], { target: 'sections' },
    ['sections', undefined, undefined, 'refs:Grounds: 2 references']],
  ['token_unknown', ['Some place'], { target: 'entry', fold: 'parties' },
    ['entry', 'parties', undefined, 'place:Some place']],
  ['placeholder_left', ['Some place'], { target: 'sections' },
    ['sections', undefined, undefined, 'place:Some place']],
  ['cheque_demand_missing', [], { target: 'sections' }, ['sections']],
  ['cheque_demand_unclear', [], { target: 'sections' }, ['sections']],
  ['cheque_demand_amount', [], { target: 'entry', fold: 'questions' }, ['entry', 'questions']],
  ['counter_paragraphs_unanswered', [], { target: 'sections' }, ['sections']],
];

const NO_REPAIR: readonly ExportGateItemId[] = [
  'earlier_petition', 'verification_numbers', 'dates_not_printed', 'format_unconfirmed', 'registry_defects',
  'doctype_unknown', 'template_invalid', 'notice_side_words', 'notice_court_words', 'register_undecided',
  'register_redraft', 'register_unread',
];

describe('every other repair id lands on its named place', () => {
  it.each(REPAIR_ROWS)('%s gives the repair and the button call expected', (id, detail, expected, call) => {
    expect(repairOf(item(id, 'block', detail))).toEqual(expected);
    expect(pressFix(id, detail)).toEqual(call);
  });

  it.each(NO_REPAIR)('%s offers no Fix this link', (id) => {
    expect(repairsOf(item(id, 'block', []))).toEqual([]);
    render(<ExportChecks gate={gateOf([item(id, 'block', [])])} gateText={gateText} onRepair={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /^Fix this in / })).toBeNull();
  });

  it('an earlier petition stop with both named places offers the Case details and Brief answer repairs', () => {
    const detail = ['Case details, earlier petition', 'Earlier proceedings, written answer'];
    expect(repairsOf(item('earlier_petition', 'block', detail))).toEqual([
      { target: 'entry', fold: 'case' },
      { target: 'entry', fold: 'questions' },
    ]);
    expect(repairsOf(item('earlier_petition', 'block', ['Earlier proceedings, row 1']))).toEqual([
      { target: 'entry', fold: 'questions' },
    ]);
    expect(repairsOf(item('earlier_petition', 'block', ['Case details, earlier petition']))).toEqual([
      { target: 'entry', fold: 'case' },
    ]);
  });

  it('a placeholder or name code at a party place keeps the place table', () => {
    for (const id of ['placeholder_left', 'token_unknown'] as const) {
      expect(repairOf(item(id, 'block', ['Party register, row 1, address']))).toEqual({ target: 'entry', fold: 'parties' });
      expect(pressFix(id, ['Party register, row 1, address']))
        .toEqual(['entry', 'parties', undefined, 'place:Party register, row 1, address']);
    }
  });

  it('the red panel Repair in Brief button hands the same arguments for a blocked details row', () => {
    const onRepair = vi.fn();
    render(<ExportChecks gate={gateOf([item('details_missing', 'block', ['sender address'])])} gateText={gateText}
      onRepair={onRepair} />);
    const panel = document.querySelector('.check-verdict') as HTMLElement;
    fireEvent.click(within(panel).getByRole('button', { name: /^Repair in / }));
    expect(onRepair.mock.calls[0]?.slice(0, 3)).toEqual(['entry', 'parties', 'party-detail:petitioner:address']);
  });
});

describe('every repair button text and message exists in English and Hindi', () => {
  const BTN_KEYS = [
    'design_x.export.fix_in', 'design_m.repair_in', 'export_panel.action.add_demand',
    'export_panel.action.open_demand_days', 'export_panel.action.open_notice_body',
    'export_panel.action.open_paragraph', 'export_panel.open_citation_question',
    'parties.side_missing.add_side', 'parties.side_missing.add_side_an', 'parties.side_missing.yes_role',
    'compare.take',
  ];

  it.each(BTN_KEYS)('%s has English and Hindi words', (key) => {
    const entry = UI_CATALOGUE[key];
    expect(entry?.en.trim().length, key).toBeGreaterThan(0);
    expect(entry?.hi.trim().length, key).toBeGreaterThan(0);
    expect(entry?.hi, key).not.toBe(entry?.en);
    expect(entry?.hi, key).toMatch(/[\u0900-\u097F]/);
  });

  const MESSAGE_IDS: readonly ExportGateItemId[] = [...REPAIR_ROWS.map(([id]) => id), ...NO_REPAIR, 'details_missing'];

  it.each(MESSAGE_IDS)('%s has a message in messages.ts and messagesHi.ts', (id) => {
    const key = id as MessageKey;
    const en = messageFor(key);
    const hi = messageIn('hi', key);
    expect(en.trim().length, id).toBeGreaterThan(10);
    expect(hi.trim().length, id).toBeGreaterThan(10);
    expect(hi, id).not.toBe(en);
    expect(hi, id).toMatch(/[\u0900-\u097F]/);
  });

  it('every check name used beside a repair button is in both catalogues', () => {
    for (const id of [...REPAIR_ROWS.map(([one]) => one), ...NO_REPAIR, 'details_missing'] as ExportGateItemId[]) {
      const key = `export_panel.check.${id}`;
      expect(UI_CATALOGUE[key]?.en.trim().length, key).toBeGreaterThan(0);
      expect(UI_CATALOGUE[key]?.hi.trim().length, key).toBeGreaterThan(0);
    }
  });
});

// ComparePanel: a conflict copy of a draft with two sections; each take button belongs to the paragraph it shows.
const AT = '2026-12-13T10:00:00.000Z';
const TITLE = 'Invented compare petition';
const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);
const rev = (n: number, paragraphs: readonly { id: string; text: string }[]): SectionDraft['revisions'][number] => ({
  rev: n, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: paragraphs.map((one) => ({ id: one.id, text: one.text, factIds: [], basis: null })),
});
const sectionOf = (sectionId: 'grounds' | 'facts', paragraphs: readonly { id: string; text: string }[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null, revisions: [rev(1, paragraphs)],
});
const matterOf = (sections: MatterBodyV1['sections']): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});
const recordOf = (id: string, title: string, body: MatterBodyV1): DraftRecord => ({
  schemaVersion: 1,
  meta: { id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { [id]: 1 }, revision: 1, deleted: false },
  body: body as unknown as Record<string, unknown>,
});
const storeOf = (records: DraftRecord[]): DraftStore => ({
  list: async () => records.map((one) => one.meta),
  get: async (id) => records.find((one) => one.meta.id === id) ?? null,
  put: async () => undefined,
  replaceIf: async () => true,
  remove: async () => true,
  all: async () => records,
});
const catalogue = [
  { id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
    requiresFacts: false, contextFrom: [] },
  { id: 'facts' as const, document: 'petition' as const, title: 'Facts', source: 'model' as const,
    requiresFacts: false, contextFrom: [] },
];

describe('every Compare button takes the paragraph it names', () => {
  const draft = matterOf({
    grounds: sectionOf('grounds', [{ id: 'g1', text: 'The notice was served twice.' }]),
    facts: sectionOf('facts', [{ id: 'f1', text: 'The order was passed on the first day.' }]),
  });
  const copy = matterOf({
    grounds: sectionOf('grounds', [{ id: 'g1', text: 'The notice was served once.' }, { id: 'g2', text: 'An invented further ground.' }]),
    facts: sectionOf('facts', [{ id: 'f1', text: 'The order was passed on the second day.' }, { id: 'f2', text: 'An invented further fact.' }]),
  });
  const records = [recordOf('d1', TITLE, draft), recordOf('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copy)];

  const mountCompare = (hindi = false) => {
    const onTake = vi.fn();
    const props = { t: hindi ? ((key: string, params?: Readonly<Record<string, string | number>>): string =>
      translate('hi', key, params)) : t, store: storeOf(records), draftId: 'd1', draftTitle: TITLE, matter: draft,
      catalogue, onTakeParagraph: onTake };
    const view = hindi ? renderHindi(<ComparePanel {...props} />) : render(<ComparePanel {...props} />);
    return { onTake, view };
  };

  it.each([
    ['grounds', 'An invented further ground.'],
    ['facts', 'An invented further fact.'],
  ] as const)('a take button in %s sends that section and its own paragraph: %s', async (sectionId, text) => {
    const { onTake } = mountCompare();
    if (sectionId === 'facts') {
      const picker = await screen.findByRole('combobox', { name: 'Section' });
      fireEvent.change(picker, { target: { value: 'facts' } });
    }
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }));
    const buttons = await screen.findAllByRole('button', { name: 'Take this paragraph into the draft' });
    const button = buttons.find((one) => (one.closest('li')?.textContent ?? '').includes(text));
    expect(button, `take button for ${text}`).toBeDefined();
    onTake.mockClear();
    fireEvent.click(button!);
    expect(onTake).toHaveBeenCalledTimes(1);
    const [sentSection, sentParagraph] = onTake.mock.calls[0] as [string, { text: string }];
    expect(sentSection).toBe(sectionId);
    expect(sentParagraph.text).toBe(text);
  });

  it('reads each take button in Hindi and sends the same paragraph', async () => {
    const { onTake } = mountCompare(true);
    fireEvent.click(await screen.findByRole('radio', { name: /टकराव प्रति/ }));
    const buttons = await screen.findAllByRole('button', { name: 'यह अनुच्छेद मसौदे में लें' });
    const button = buttons.find((one) => (one.closest('li')?.textContent ?? '').includes('An invented further ground.'));
    expect(button).toBeDefined();
    fireEvent.click(button!);
    expect(onTake.mock.calls[0]?.[0]).toBe('grounds');
    expect((onTake.mock.calls[0]?.[1] as { text: string } | undefined)?.text).toBe('An invented further ground.');
  });
});
