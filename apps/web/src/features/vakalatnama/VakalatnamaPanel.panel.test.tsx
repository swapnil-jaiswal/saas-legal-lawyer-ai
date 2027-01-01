import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { VakalatnamaFields, VakalatnamaGap } from '@arzi/core/vakalatnama/contract';
import { vakalatnamaWords } from '@arzi/core/i18n-areas/vakalatnama';
import { UiLangProvider } from '../../i18n/language';
import { VakalatnamaPanel } from './VakalatnamaPanel';
import type { VakalatnamaCore } from './VakalatnamaPanel';

type SaveResult = 'saved' | 'no_template' | 'failed';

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
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const download = () => screen.getByRole('button', { name: 'Download the vakalatnama (Word)' });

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

it('shows the heading, the intro, the two notes and a Close button', () => {
  render(panel());
  expect(screen.getByRole('region', { name: 'Vakalatnama' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Vakalatnama', level: 2 })).toBeTruthy();
  expect(screen.getByText(/Arzi fills in this short paper from the draft/)).toBeTruthy();
  const notes = screen.getAllByRole('note').map((note) => note.textContent ?? '');
  expect(notes).toHaveLength(2);
  expect(notes[0]).toMatch(/A lawyer has not yet confirmed this wording/);
  expect(notes[1]).toMatch(/Check the court fee, the advocates' welfare stamp/);
  expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
});

it('lists each party to tick, and writes the ticked ids in register order', () => {
  fields = { ...EMPTY, clients: ['p2'] };
  render(panel());
  expect(box('Invented Petitioner').checked).toBe(false);
  expect(box('Invented Respondent').checked).toBe(true);
  fireEvent.click(box('Invented Petitioner'));
  expect(write).toHaveBeenLastCalledWith(matter, 'clients', ['p1', 'p2']);
  expect(onFields).toHaveBeenLastCalledWith({ 'vakalatnama.clients': 'p1,p2' });
  fireEvent.click(box('Invented Respondent'));
  expect(write).toHaveBeenLastCalledWith(matter, 'clients', []);
});

it('says to add the parties first when the draft has none', () => {
  clients.mockReturnValue([]);
  render(panel());
  expect(screen.getByText('Add the parties to the draft first.')).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: 'Invented Petitioner' })).toBeNull();
});

it('keeps the advocates as typed, with spaces and new lines, and shows what is stored', () => {
  fields = { ...EMPTY, advocates: 'Stored Advocate' };
  render(panel());
  const advocates = screen.getByRole('textbox', { name: 'Advocates (one on each line)' }) as HTMLTextAreaElement;
  expect(advocates.value).toBe('Stored Advocate');
  const typed = '  Invented Advocate, 12/345 \n\nSecond Advocate  ';
  fireEvent.change(advocates, { target: { value: typed } });
  expect(write).toHaveBeenLastCalledWith(matter, 'advocates', typed);
  expect(onFields).toHaveBeenLastCalledWith({ 'vakalatnama.advocates': typed });
});

it('writes each text box under its own key, as typed', () => {
  render(panel());
  const boxes: [string, string][] = [
    ['Your address for service', 'address'],
    ['Mobile', 'mobile'],
    ['E-mail (optional)', 'email'],
    ['Who signs for a company or an office? (optional)', 'signatory'],
    ['Place', 'place'],
  ];
  for (const [label, key] of boxes) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: ' Typed  value ' } });
    expect(write).toHaveBeenLastCalledWith(matter, key, ' Typed  value ');
  }
  expect(screen.getByText('Name and designation')).toBeTruthy();
});

it('writes the date as a date and says it in words under the box', () => {
  fields = { ...EMPTY, date: '2026-10-13' };
  render(panel());
  expect(screen.getByText('13 October 2026')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-02' } });
  expect(write).toHaveBeenLastCalledWith(matter, 'date', '2026-11-02');
});

it('leaves the extra powers and the witness line off until they are ticked', () => {
  render(panel());
  const group = screen.getByRole('group', { name: 'Extra powers (off unless you tick them)' });
  expect(within(group).getByText("Take the client's clear instructions before you use this power.")).toBeTruthy();
  expect(box('Settle, compromise or withdraw the case').checked).toBe(false);
  fireEvent.click(box('Settle, compromise or withdraw the case'));
  expect(write).toHaveBeenLastCalledWith(matter, 'settle', true);
  fireEvent.click(box('Receive money for the client'));
  expect(write).toHaveBeenLastCalledWith(matter, 'money', true);
  fireEvent.click(box('Add a line for a witness'));
  expect(write).toHaveBeenLastCalledWith(matter, 'witness', true);
});

it('names the blanks that will print, and says nothing when there are none', () => {
  gaps.mockReturnValue(['place', 'date']);
  const { unmount } = render(panel());
  expect(screen.getByText('These will print as a blank line: Place, Date.')).toBeTruthy();
  unmount();
  gaps.mockReturnValue([]);
  render(panel());
  expect(screen.queryByText(/These will print as a blank line/)).toBeNull();
});

it('names the court, bench and case number blank lines in English and Hindi', () => {
  gaps.mockReturnValue(['court', 'bench', 'case_number']);
  const { unmount } = render(panel());
  expect(screen.getByText('These will print as a blank line: Court, Bench, Case number.')).toBeTruthy();
  unmount();
  const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
  render(
    <UiLangProvider value="hi">
      <VakalatnamaPanel t={hi} matter={matter} core={core} onFields={onFields} save={save} onClose={onClose} />
    </UiLangProvider>,
  );
  expect(screen.getByText('ये हाथ से भरने के लिए खाली रेखा के रूप में छपेंगे: न्यायालय, न्यायपीठ, मुकदमा संख्या।')).toBeTruthy();
});

it('says Downloaded when the paper is saved, in a polite status line', async () => {
  render(panel());
  const status = screen.getByRole('status');
  expect(status).toHaveAttribute('aria-live', 'polite');
  fireEvent.click(download());
  expect(await screen.findByText('Downloaded.')).toBeTruthy();
  expect(save).toHaveBeenCalledTimes(1);
});

it('says why a paper was not made, with a court template or a failure', async () => {
  render(panel());
  save.mockResolvedValueOnce('no_template');
  fireEvent.click(download());
  expect(await screen.findByText('Choose a court template for this draft first.')).toBeTruthy();
  save.mockResolvedValueOnce('failed');
  fireEvent.click(download());
  expect(await screen.findByText('The file could not be made. Try again.')).toBeTruthy();
  save.mockRejectedValueOnce(new Error('disk'));
  fireEvent.click(download());
  expect(await screen.findByText('The file could not be made. Try again.')).toBeTruthy();
});

it('disables the download button while a save runs', async () => {
  let finish: (result: SaveResult) => void = () => undefined;
  save.mockReturnValueOnce(new Promise<SaveResult>((resolve) => { finish = resolve; }));
  render(panel());
  fireEvent.click(download());
  expect(download()).toBeDisabled();
  await act(async () => { finish('saved'); });
  expect(download()).toBeEnabled();
  expect(await screen.findByText('Downloaded.')).toBeTruthy();
});

it('closes on Close', () => {
  render(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('shows the panel in Hindi, with the Hindi download line', () => {
  const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
  render(
    <UiLangProvider value="hi">
      <VakalatnamaPanel t={hi} matter={matter} core={core} onFields={onFields} save={save} onClose={onClose} />
    </UiLangProvider>,
  );
  expect(screen.getByRole('heading', { name: 'वकालतनामा', level: 2 })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'वकालतनामा डाउनलोड करें (Word)' })).toBeTruthy();
  expect(screen.getByRole('group', { name: 'कौन हस्ताक्षर करे?' })).toBeTruthy();
});

it('has a Hindi and an English line for every vakalatnama word, each under the vakalatnama prefix', () => {
  const entries = Object.entries(vakalatnamaWords);
  expect(entries.length).toBeGreaterThan(20);
  for (const [key, words] of entries) {
    expect(key.startsWith('vakalatnama.'), key).toBe(true);
    expect(words.en.trim(), key).not.toBe('');
    expect(words.hi, key).toMatch(/[\u0900-\u097F]/);
    expect(words.en, key).not.toMatch(/[\u0900-\u097F]/);
    expect(words.hi, key).not.toBe(words.en);
  }
  expect(translate('en', 'vakalatnama.open')).toBe('Vakalatnama');
});

it('keeps the screen Hindi side words for a plain petition in the tick list', () => {
  const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
  const petition: MatterBodyV1 = { ...matter, docTypeId: 'petition' };
  clients.mockReturnValue([
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ]);
  render(
    <UiLangProvider value="hi">
      <VakalatnamaPanel t={hi} matter={petition} core={core} onFields={onFields} save={save} onClose={onClose} />
    </UiLangProvider>,
  );
  expect(screen.getByText('(याचिकाकर्ता)')).toBeTruthy();
  expect(screen.getByText('(प्रत्यर्थी)')).toBeTruthy();
  expect(screen.queryByText('(प्रतिवादी)')).toBeNull();
});

it('shows a replication side in Hindi, never the English side word, in the tick list', () => {
  const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
  const replication: MatterBodyV1 = { ...matter, docTypeId: 'replication' };
  render(
    <UiLangProvider value="hi">
      <VakalatnamaPanel t={hi} matter={replication} core={core} onFields={onFields} save={save} onClose={onClose} />
    </UiLangProvider>,
  );
  expect(screen.getByText('(वादी)')).toBeTruthy();
  expect(screen.getByText('(प्रतिवादी)')).toBeTruthy();
  expect(screen.queryByText('(Plaintiff)')).toBeNull();
  expect(screen.queryByText('(Defendant)')).toBeNull();
});
