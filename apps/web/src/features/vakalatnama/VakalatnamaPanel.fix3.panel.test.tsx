import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { VakalatnamaFields, VakalatnamaGap } from '@arzi/core/vakalatnama/contract';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';
import type { RunExport } from '../../contract45';
import { hindiPartyLabel } from '@arzi/core/hindiPrint';
import { draftToolsFor, saveVakalatnama } from '../../app/DraftTools';
import { UiLangProvider } from '../../i18n/language';
import { VakalatnamaPanel } from './VakalatnamaPanel';
import type { VakalatnamaCore } from './VakalatnamaPanel';

type SaveResult = 'saved' | 'no_template' | 'failed' | 'hidden_name';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Petitioner', aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Invented Respondent', aliases: [], description: '' },
  { id: 'p3', role: 'proforma_respondent', order: 3, name: 'Invented Proforma', aliases: [], description: '' },
];
const EMPTY: VakalatnamaFields = {
  clients: [], advocates: '', address: '', mobile: '', email: '', signatory: '', signatoryFor: '', place: '', date: '',
  settle: false, money: false, witness: false, clientKinds: {},
};
const matter: MatterBodyV1 = emptyMatter();

// The fields the fake core reads back. Set per test before the panel renders.
let fields: VakalatnamaFields = EMPTY;
const read = vi.fn(() => fields);
const write = vi.fn((_matter: MatterBodyV1, key: string, value: unknown) => ({ [`vakalatnama.${key}`]: String(value) }));
const gaps = vi.fn((): VakalatnamaGap[] => []);
const clients = vi.fn((): Party[] => parties);
const core = { read, write, gaps, clients } as unknown as VakalatnamaCore;
const onFields = vi.fn();
const save = vi.fn((): Promise<SaveResult> => Promise.resolve('saved'));
const onClose = vi.fn();

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
const panel = () => <VakalatnamaPanel t={t} matter={matter} core={core} onFields={onFields} save={save} onClose={onClose} />;
const download = () => screen.getByRole('button', { name: 'Download the vakalatnama (Word)' });
const signFor = () => screen.queryByLabelText('Who does this person sign for?');

beforeEach(() => {
  fields = { ...EMPTY };
  read.mockClear();
  write.mockClear();
  gaps.mockReturnValue([]);
  clients.mockReturnValue(parties);
  onFields.mockReset();
  onClose.mockReset();
  save.mockReset().mockResolvedValue('saved');
});
afterEach(() => { cleanup(); });

it('shows the role after each name in the tick list and keeps the name as the box name', () => {
  render(panel());
  expect(screen.getByRole('checkbox', { name: 'Invented Petitioner' })).toBeTruthy();
  expect(screen.getByText('(petitioner)')).toBeTruthy();
  expect(screen.getByText('(respondent)')).toBeTruthy();
  expect(screen.getByText('(proforma respondent)')).toBeTruthy();
});

it('names a person to be added by that name, not as another party', () => {
  clients.mockReturnValue([{ id: 'n1', role: 'other_person', order: 5, name: 'Invented Trust', aliases: [], description: '' }]);
  render(panel());
  expect(screen.getByRole('checkbox', { name: 'Invented Trust' })).toBeTruthy();
  expect(screen.getByText('(person to be added)')).toBeTruthy();
});

it('asks who the signatory signs for when two clients are ticked, with an empty first choice and the ticked clients', () => {
  fields = { ...EMPTY, clients: ['p1', 'p2'], signatory: 'Om Velkar, Director' };
  render(panel());
  const select = signFor() as HTMLSelectElement | null;
  expect(select?.tagName).toBe('SELECT');
  const options = Array.from(select?.options ?? []).map((option) => [option.value, option.textContent]);
  expect(options).toEqual([['', ''], ['p1', 'Invented Petitioner'], ['p2', 'Invented Respondent']]);
  fireEvent.change(select as HTMLSelectElement, { target: { value: 'p2' } });
  expect(onFields).toHaveBeenCalledWith({ 'vakalatnama.signatoryFor': 'p2' });
});

it('asks the same when one client is ticked and no client is chosen for the signatory', () => {
  fields = { ...EMPTY, clients: ['p1'], signatory: 'Om Velkar, Director', signatoryFor: '' };
  render(panel());
  expect(signFor()).not.toBeNull();
});

it('does not ask once the one ticked client is the one the signatory signs for, or with no signatory typed', () => {
  fields = { ...EMPTY, clients: ['p1'], signatory: 'Om Velkar, Director', signatoryFor: 'p1' };
  const { unmount } = render(panel());
  expect(signFor()).toBeNull();
  unmount();
  fields = { ...EMPTY, clients: ['p1', 'p2'], signatory: '' };
  render(panel());
  expect(signFor()).toBeNull();
});

it('says in its own sentence, not in the blank-line list, that the signatory is not printed yet', () => {
  fields = { ...EMPTY, clients: ['p1', 'p2'], signatory: 'Om Velkar, Director' };
  gaps.mockReturnValue(['signatory_for', 'address']);
  render(panel());
  expect(screen.getByText('Choose who this person signs for. Until then the name is not printed.')).toBeTruthy();
  const list = screen.getByText(/These will print as a blank line/).textContent ?? '';
  expect(list).toContain('Address for service');
  expect(list).not.toContain('Who signs');
});

it('says a hidden name still in the paper in the words the ordinary export uses', async () => {
  fields = { ...EMPTY, clients: ['p1'] };
  save.mockResolvedValue('hidden_name');
  render(panel());
  fireEvent.click(download());
  expect(await screen.findByText(translate('en', 'vakalatnama.hidden_name'))).toBeTruthy();
  expect(translate('en', 'vakalatnama.hidden_name')).toMatch(/A masked name was never put back/);
});

it('is not offered for a legal notice and stays for a petition or an application', () => {
  const tools = ['hearing_sheet', 'vakalatnama'] as const;
  expect(draftToolsFor(tools, 'notice_tpa_106')).toEqual(['hearing_sheet']);
  expect(draftToolsFor(tools, 'petition')).toEqual(['hearing_sheet', 'vakalatnama']);
  expect(draftToolsFor(tools, undefined)).toEqual(['hearing_sheet', 'vakalatnama']);
});

it('tells the panel a hidden name still in the paper apart from any other refusal', async () => {
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  const withToken = (name: string): MatterBodyV1 => ({ ...emptyMatter(), bareFacts: 'Draft words',
    parties: [{ id: 'p1', role: 'petitioner', order: 1, name, aliases: [], description: '' }],
    fieldValues: { 'vakalatnama.advocates': 'Invented Mira' } });
  const input = (m: MatterBodyV1): Parameters<RunExport>[0] => {
    let count = 0;
    return { fileName: 'Invented writ.docx', gateInput: {} as Parameters<RunExport>[0]['gateInput'],
      build: { matter: m, document: 'petition', template, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented writ',
        labels: new Map(), now: '2026-12-23T09:00:00.000Z', newId: () => `n${(count += 1)}`,
        values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null } } };
  };
  const steps = {
    parts: vi.fn<(doc: CaseDocument) => unknown>(() => ({})),
    save: vi.fn<(file: { fileName: string }) => void>(),
    gate: vi.fn(() => ({ canExport: true, items: [], blockedBy: [] })),
    buildDocument: vi.fn(() => { throw new Error('the draft is not built'); }),
    write: () => new Uint8Array([1]),
  } as unknown as Parameters<RunExport>[1];
  const hidden = withToken('{{PARTY_1}}');
  expect(await saveVakalatnama(hidden, input(hidden), steps)).toBe('hidden_name');
  expect(await saveVakalatnama(withToken('Invented Rohan'), input(withToken('Invented Rohan')), steps)).toBe('saved');
});

it('says a party in the document’s own word, in the screen language', () => {
  const appeal: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'first_appeal' };
  const { unmount } = render(<VakalatnamaPanel t={t} matter={appeal} core={core} onFields={onFields} save={save} onClose={onClose} />);
  expect(screen.getByText('(appellant)')).toBeTruthy();
  expect(screen.getByText('(respondent)')).toBeTruthy();
  unmount();
  render(<UiLangProvider value="hi"><VakalatnamaPanel t={(key, params) => translate('hi', key, params)} matter={appeal} core={core}
    onFields={onFields} save={save} onClose={onClose} /></UiLangProvider>);
  expect(screen.getByText(`(${hindiPartyLabel('Appellant')})`)).toBeTruthy();
  expect(screen.getByText('(प्रतिवादी)')).toBeTruthy();
  expect(screen.queryByText('(प्रत्यर्थी)')).toBeNull();
});

// Decision: Applicant and Opposite party have Hindi words in the catalogue, from the vakalatnama's own pair.
it('names the document type own role in the Hindi screen, in the Hindi word its side label has in the catalogue', () => {
  const misc: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'misc_application' };
  render(<UiLangProvider value="hi"><VakalatnamaPanel t={(key, params) => translate('hi', key, params)} matter={misc} core={core}
    onFields={onFields} save={save} onClose={onClose} /></UiLangProvider>);
  expect(translate('hi', 'doctype.side.criminal_application.applicant')).toBe('आवेदक');
  expect(translate('hi', 'doctype.side.criminal_application.opposite_party')).toBe('प्रत्यर्थी');
  expect(screen.getByText('(आवेदक)')).toBeTruthy();
  expect(screen.getByText('(प्रत्यर्थी)')).toBeTruthy();
  expect(screen.queryByText(`(${translate('hi', 'workspace.role.petitioner')})`)).toBeNull();
  expect(screen.queryByText('(applicant)')).toBeNull();
  expect(screen.queryByText('(opposite party)')).toBeNull();
});
