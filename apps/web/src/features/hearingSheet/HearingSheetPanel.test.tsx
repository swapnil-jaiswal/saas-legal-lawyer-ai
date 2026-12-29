import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { HearingSheetPanel } from './HearingSheetPanel';
import { readHearingSheetSetting } from './hearingSheetSetting';

const row = (n: number) => ({ id: `r${n}`, date: `2030-0${n}-01`, dateText: `1.${n}.2030`, event: `Event ${n}`, factIds: [], annexureId: null, quote: null, status: 'confirmed' as const });
const matter: MatterBodyV1 = { ...emptyMatter(), reliefSought: 'Quash the order.', chronology: [1, 2, 3, 4, 5, 6].map(row) };
const writeText = vi.fn();
const print = vi.fn();
const onClose = vi.fn();
const panel = (over: object = {}) => <HearingSheetPanel t={(key, params) => translate('en', key, params)} matter={matter} title="Invented petition" nextDate="2031-05-05" orderNote="Time granted."
  courtName="Invented High Court" labelOf={(n) => `Annexure ${n}`} onClose={onClose} {...over} />;
const sheet = () => screen.getByRole('article', { name: 'Hearing sheet' });
const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  print.mockReset();
  onClose.mockReset();
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  vi.stubGlobal('print', print);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.documentElement.className = ''; });

it('shows the sheet with the five newest dates ticked, and names what the draft lacks', () => {
  render(panel());
  expect(screen.getByRole('heading', { name: 'Hearing sheet' })).toBeTruthy();
  for (const words of ['Invented petition', 'Invented High Court', 'Time granted.', 'Quash the order.', '05.05.2031']) expect(within(sheet()).getByText(words, { exact: false })).toBeTruthy();
  expect(within(sheet()).queryByText(/Event 1/)).toBeNull();
  expect(within(sheet()).getByText(/Event 6/)).toBeTruthy();
  expect(within(sheet()).getByText('Not in this draft: Case number')).toBeTruthy();
  expect(within(sheet()).getByText('More dates in this draft: 1')).toBeTruthy();
  expect(box(/Event 1/).checked).toBe(false);
  expect(box(/Event 6/).checked).toBe(true);
});
it('lets the advocate change the dates, and no more than five at once', () => {
  render(panel());
  expect(box(/Event 1/).disabled).toBe(true);
  fireEvent.click(box(/Event 6/));
  expect(within(sheet()).queryByText(/Event 6/)).toBeNull();
  expect(box(/Event 1/).disabled).toBe(false);
  fireEvent.click(box(/Event 1/));
  expect(within(sheet()).getByText(/Event 1/)).toBeTruthy();
  expect(box(/Event 6/).disabled).toBe(true);
});
it('copies the sheet as plain text and says so, or says that the browser did not allow it', async () => {
  render(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  expect(await screen.findByText('Copied')).toBeTruthy();
  expect(writeText.mock.calls[0]![0]).toContain('Next date: 05.05.2031');
  writeText.mockRejectedValue(new Error('no'));
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/did not allow the copy/);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: undefined }));
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
});
it('prints the sheet alone: the page is marked only while the browser prints', () => {
  const during: string[] = [];
  print.mockImplementation(() => { during.push(document.documentElement.className);
    expect(document.querySelector('body > .hearing-sheet-print')?.textContent).toContain('Quash the order.'); });
  render(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  expect(during).toEqual(['printing-hearing-sheet']);
  act(() => { window.dispatchEvent(new Event('afterprint')); });
  expect(document.documentElement.className).toBe('');
  expect(document.querySelector('.hearing-sheet-print')).toBeNull();
});
it('takes the mark off when the panel goes away while printing, and closes on Close', () => {
  const { unmount } = render(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  unmount();
  expect(document.documentElement.className).toBe('');
  render(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});
it('drops the copied status when the sheet changes after copying', async () => {
  const { rerender } = render(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  expect(await screen.findByText('Copied')).toBeTruthy();
  rerender(panel({ orderNote: 'Changed later.' }));
  expect(screen.queryByText('Copied')).toBeNull();
});
it('shows the day in the date chooser for a row dated only by the date picker', () => {
  const dated = { ...emptyMatter(), chronology: [{ ...row(1), date: '2030-03-01', dateText: '' }] };
  render(panel({ matter: dated }));
  expect(box(/01\.03\.2030: Event 1/)).toBeTruthy();
});
it('shows words of the draft as text and never as markup', () => {
  render(panel({ title: '<b>Bold</b>' }));
  expect(within(sheet()).getByText('<b>Bold</b>')).toBeTruthy();
});
it('is off unless the switch says exactly on', () => {
  expect(readHearingSheetSetting({})).toEqual({ enabled: false });
  expect(readHearingSheetSetting({ VITE_HEARING_SHEET: 'true' })).toEqual({ enabled: false });
  expect(readHearingSheetSetting({ VITE_HEARING_SHEET: ' ON ' })).toEqual({ enabled: true });
});

it('keeps the copied status line on the page at all times, empty until used', async () => {
  const { rerender } = render(panel());
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied'));
  rerender(panel({ orderNote: 'Edited while open.' }));
  expect(screen.getByRole('status').textContent).toBe('');
  expect(screen.getByRole('status')).toBeTruthy();
});
it('shows an edit made while the sheet is open and keeps the chooser in step', () => {
  const { rerender } = render(panel());
  expect(within(sheet()).getByText('Quash the order.')).toBeTruthy();
  const edited: MatterBodyV1 = { ...matter, reliefSought: 'Stay the sale.', chronology: [...matter.chronology, { ...row(7), date: '2030-07-01', dateText: '1.7.2030', event: 'Event 7' }] };
  rerender(panel({ matter: edited }));
  expect(within(sheet()).getByText('Stay the sale.')).toBeTruthy();
  expect(within(sheet()).queryByText('Quash the order.')).toBeNull();
  expect(screen.getByRole('checkbox', { name: /Event 7/ })).toBeTruthy();
  expect(within(sheet()).getByText(/Event 7/)).toBeTruthy();
});
it('puts a hidden name back in the relief, or shows the line in each language when it cannot', () => {
  const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Asha Verma', aliases: [], description: '' }];
  const restored: MatterBodyV1 = { ...matter, parties, reliefSought: 'Quash the order against [[PARTY_1]].' };
  const { rerender } = render(panel({ matter: restored }));
  expect(within(sheet()).getByText('Quash the order against Asha Verma.')).toBeTruthy();
  const lost: MatterBodyV1 = { ...matter, parties, reliefSought: 'Quash the order against [[PARTY_9]].' };
  rerender(panel({ matter: lost }));
  expect(within(sheet()).queryByText(/\[\[PARTY_9\]\]/)).toBeNull();
  expect(within(sheet()).getByText('A hidden name could not be put back')).toBeTruthy();
  rerender(panel({ matter: lost, t: (key: string, params?: Record<string, string | number>) => translate('hi', key, params) }));
  expect(screen.getByText('छिपाया गया नाम वापस नहीं रखा जा सका')).toBeTruthy();
});
it('renders an empty draft with every missing item and no invented words', () => {
  const bare: MatterBodyV1 = { ...emptyMatter() };
  render(panel({ matter: bare, nextDate: null, orderNote: '', title: '', courtName: '' }));
  expect(within(sheet()).getByText('Not in this draft: Case number, Next date, Last order, Key dates, Relief sought')).toBeTruthy();
});
it('puts hidden names back on every line of the sheet and in the copied text, or shows the line in each language', async () => {
  const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Asha Verma', aliases: [], description: '' }];
  const known: MatterBodyV1 = {
    ...matter, parties,
    annexures: [{ id: 'x1', label: 'P-1', description: 'Letter of [[PARTY_1]]', date: null, attached: true, scanned: false }],
    chronology: [{ ...row(1), event: '[[PARTY_1]] met the board.' }],
    caseDetails: { counselFor: '[[PARTY_1]]' },
  };
  const { rerender } = render(panel({ matter: known, title: 'Petition of [[PARTY_1]]' }));
  expect(within(sheet()).getByText('Petition of Asha Verma')).toBeTruthy();
  expect(within(sheet()).getByText(/Asha Verma met the board\./)).toBeTruthy();
  expect(within(sheet()).getByText(/Letter of Asha Verma/)).toBeTruthy();
  expect(within(sheet()).getAllByText('Asha Verma').length).toBeGreaterThanOrEqual(1);
  expect(within(sheet()).queryByText(/\[\[PARTY_1\]\]/)).toBeNull();
  const lost: MatterBodyV1 = { ...known, chronology: [{ ...row(1), event: '[[PARTY_9]] met the board.' }] };
  rerender(panel({ matter: lost, title: 'Petition of [[PARTY_9]]' }));
  expect(within(sheet()).queryByText(/\[\[PARTY_9\]\]/)).toBeNull();
  expect(within(sheet()).getAllByText(/A hidden name could not be put back/).length).toBeGreaterThanOrEqual(2);
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls[0]![0]).toContain('A hidden name could not be put back');
  rerender(panel({ matter: lost, title: 'Petition of [[PARTY_9]]', t: (key: string, params?: Record<string, string | number>) => translate('hi', key, params) }));
  expect(screen.getAllByText(/छिपाया गया नाम वापस नहीं रखा जा सका/).length).toBeGreaterThanOrEqual(2);
  writeText.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'टेक्स्ट के रूप में कॉपी करें' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls[0]![0]).toContain('छिपाया गया नाम वापस नहीं रखा जा सका');
});
it('shows the prayer of the open paper when the draft holds two, and notes a prayer not approved yet in both languages', async () => {
  const sec = (id: string, text: string, status: 'approved' | 'drafted' = 'approved') => ({ sectionId: id, status, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `${id}-1`, text, factIds: [], basis: null }] }] });
  const both: MatterBodyV1 = { ...matter,
    sections: { prayer: sec('prayer', 'Main prayer.'), application_prayer: sec('application_prayer', 'Application prayer.') } as never };
  const { rerender } = render(panel({ matter: both, document: 'criminal_application' }));
  expect(within(sheet()).getByText('Application prayer.')).toBeTruthy();
  expect(within(sheet()).queryByText('Main prayer.')).toBeNull();
  rerender(panel({ matter: both, document: 'petition' }));
  expect(within(sheet()).getByText('Main prayer.')).toBeTruthy();
  const drafted: MatterBodyV1 = { ...matter, sections: { prayer: sec('prayer', 'Draft prayer.', 'drafted') } as never };
  rerender(panel({ matter: drafted }));
  expect(within(sheet()).getByText('Not approved yet')).toBeTruthy();
  rerender(panel({ matter: drafted, t: (key: string, params?: Record<string, string | number>) => translate('hi', key, params) }));
  expect(screen.getByText('अभी स्वीकृत नहीं')).toBeTruthy();
  writeText.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'टेक्स्ट के रूप में कॉपी करें' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls[0]![0]).toContain('अभी स्वीकृत नहीं');
});
it('shows the next date the draft holds and never revives one cleared by hand from the diary', () => {
  const diaryMatter: MatterBodyV1 = { ...matter,
    diary: [{ id: 'e1', hearingDate: '2030-06-01', orderNote: 'Time granted.', nextDate: '2030-06-20', courtOrJudge: '', toDo: '',
      createdAt: '2031-01-01T00:00:00.000Z', updatedAt: '2031-01-01T00:00:00.000Z', removedAt: null }] };
  const { rerender } = render(panel({ matter: diaryMatter, nextDate: null }));
  expect(within(sheet()).queryByText(/20\.06\.2030/)).toBeNull();
  expect(within(sheet()).getByText(/Not in this draft: .*Next date/)).toBeTruthy();
  rerender(panel({ matter: diaryMatter, nextDate: '2030-06-20' }));
  expect(within(sheet()).getByText('20.06.2030')).toBeTruthy();
});
it('puts hidden names back in the tick-box label too, as the sheet line reads, or shows the line of the language', () => {
  const parties = [
    { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Asha Verma', aliases: [], description: '' },
    { id: 'p3', role: 'respondent' as const, order: 2, name: 'Bhanu Rao', aliases: [], description: '' },
  ];
  const dated: MatterBodyV1 = { ...matter, parties, chronology: [{ ...row(1), event: '[[PARTY_1]] met [[PARTY_2]].' }] };
  const { rerender } = render(panel({ matter: dated }));
  expect(box(/Asha Verma met Bhanu Rao\./)).toBeTruthy();
  expect(screen.queryByText(/\[\[/)).toBeNull();
  const lost: MatterBodyV1 = { ...dated, chronology: [{ ...row(1), event: '[[PARTY_9]] met the board.' }] };
  rerender(panel({ matter: lost }));
  expect(box(/1\.1\.2030: A hidden name could not be put back/)).toBeTruthy();
  expect(screen.queryByText(/\[\[/)).toBeNull();
  rerender(panel({ matter: lost, t: (key: string, params?: Record<string, string | number>) => translate('hi', key, params) }));
  expect(box(/छिपाया गया नाम वापस नहीं रखा जा सका/)).toBeTruthy();
  expect(screen.queryByText(/\[\[/)).toBeNull();
});
it('copies the title in the language of the sheet when a hidden name could not be put back', async () => {
  const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Asha Verma', aliases: [], description: '' }];
  render(panel({ matter: { ...matter, parties }, title: 'Petition of [[PARTY_9]]',
    t: (key: string, params?: Record<string, string | number>) => translate('hi', key, params) }));
  fireEvent.click(screen.getByRole('button', { name: 'टेक्स्ट के रूप में कॉपी करें' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  const copied: string = writeText.mock.calls[0]![0];
  expect(copied.split('\n')[0]).toBe('छिपाया गया नाम वापस नहीं रखा जा सका');
  expect(copied).not.toContain('A hidden name could not be put back');
  expect(copied).not.toContain('[[');
});
it('draws the marks of the prayer as the paper does and never copies a raw mark', async () => {
  const sec = (id: string, text: string) => ({ sectionId: id, status: 'approved' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `${id}-1`, text, factIds: [], basis: null }] }] });
  const authorities = [{ authority: { id: 'au1', ikDocId: '', title: 'Asha v. Bhanu', citation: 'Invented Reports 1', court: '', date: null, fetchedAt: '' },
    source: 'search', addedAt: '', identity: 'pending', passages: [] }];
  const marks: MatterBodyV1 = { ...matter, authorities: authorities as never,
    sections: { prayer: sec('prayer', 'Quash it, see {{para:f1}} and {{cite:au1#p1}}.'),
      interim_prayer: sec('interim_prayer', 'Stay until {{para:f1}}.') } as never };
  const renderText = (text: string): string => resolveExportRefs(text, new Map([['f1', '12']]), authorities as never).text;
  render(panel({ matter: marks, renderText }));
  expect(within(sheet()).getByText('Quash it, see 12 and Invented Reports 1.')).toBeTruthy();
  expect(within(sheet()).getByText('Stay until 12.')).toBeTruthy();
  expect(within(sheet()).queryByText(/\{\{/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  const copied: string = writeText.mock.calls[0]![0];
  expect(copied).toContain('Quash it, see 12 and Invented Reports 1.');
  expect(copied).not.toContain('{{');
  expect(copied).not.toContain('}}');
});
it('shows on the screen, in print and in the copied text the citation note of a judgment not checked or not found, in both languages', async () => {
  const one = (id: string, title: string, identity: string, extra: object = {}) => ({
    authority: { id, ikDocId: '', title, citation: `Invented Reports ${id}`, court: '', date: null, fetchedAt: '' },
    source: 'search', addedAt: '', identity, passages: [], ...extra,
  });
  const confirmed = { authorityId: 'au3', paragraphNumber: '7', sourceUrl: 'https://example.com/judgment/7', passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' };
  const authorities = [
    one('au1', 'Asha v. Bhanu', 'not_checked'),
    one('au2', 'Chand v. Dev', 'not_found'),
    one('au5', 'Ila v. Jai', 'details_differ'),
    one('au6', 'Kiran v. Lal', 'lookup_failed'),
    one('au3', 'Ela v. Farid', 'pending', { source: 'manual', manualConfirmation: confirmed }),
    one('au4', 'Gita v. Hari', 'found'),
  ];
  const withJudgments: MatterBodyV1 = { ...matter, authorities: authorities as never };
  const during: string[] = [];
  print.mockImplementation(() => { during.push(document.querySelector('body > .hearing-sheet-print')?.textContent ?? ''); });
  const { rerender } = render(panel({ matter: withJudgments }));
  const shown = () => screen.getByRole('article').textContent ?? '';
  expect(shown()).toContain('Asha v. Bhanu, Invented Reports au1, Citation not yet checked');
  expect(shown()).toContain('Chand v. Dev, Invented Reports au2, Citation not found in the check');
  expect(shown()).toContain('Ila v. Jai, Invented Reports au5, Details differ from the judgment found');
  expect(shown()).toContain('Kiran v. Lal, Invented Reports au6, Citation not yet checked');
  expect(shown()).toMatch(/Ela v\. Farid, Invented Reports au3, paragraph 7(?!.*Citation)/);
  expect(shown()).not.toMatch(/Gita v\. Hari[^\n]*Citation/);
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  expect(during.join('\n')).toContain('Asha v. Bhanu, Invented Reports au1, Citation not yet checked');
  expect(during.join('\n')).toContain('Chand v. Dev, Invented Reports au2, Citation not found in the check');
  expect(during.join('\n')).toContain('Ila v. Jai, Invented Reports au5, Details differ from the judgment found');
  expect(during.join('\n')).not.toMatch(/Gita v\. Hari[^\n]*Citation/);
  act(() => { window.dispatchEvent(new Event('afterprint')); });
  fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  const copied: string = writeText.mock.calls[0]![0];
  expect(copied).toContain('Asha v. Bhanu, Invented Reports au1, Citation not yet checked');
  expect(copied).toContain('Chand v. Dev, Invented Reports au2, Citation not found in the check');
  expect(copied).toContain('Ila v. Jai, Invented Reports au5, Details differ from the judgment found');
  expect(copied).not.toMatch(/Gita v\. Hari[^\n]*Citation/);
  rerender(panel({ matter: withJudgments, t: (key: string, params?: Record<string, string | number>) => translate('hi', key, params) }));
  expect(shown()).toContain('Asha v. Bhanu, Invented Reports au1, उद्धरण की जाँच अभी नहीं हुई');
  expect(shown()).toContain('Chand v. Dev, Invented Reports au2, जाँच में उद्धरण नहीं मिला');
  expect(shown()).toContain('Ila v. Jai, Invented Reports au5, मिले निर्णय से विवरण अलग हैं');
  writeText.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'टेक्स्ट के रूप में कॉपी करें' }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls[0]![0]).toContain('Asha v. Bhanu, Invented Reports au1, उद्धरण की जाँच अभी नहीं हुई');
  expect(writeText.mock.calls[0]![0]).toContain('Chand v. Dev, Invented Reports au2, जाँच में उद्धरण नहीं मिला');
  expect(writeText.mock.calls[0]![0]).toContain('Ila v. Jai, Invented Reports au5, मिले निर्णय से विवरण अलग हैं');
});
it('sets 16 px side padding on the sheet in print and below 480 px, one column for labels and values', async () => {
  const { readFileSync } = await import('node:fs');
  const raw = readFileSync(`${process.cwd()}/apps/web/src/features/hearingSheet/hearingSheet.css`, 'utf8');
  const printBlock = raw.slice(raw.indexOf('@media print'));
  expect(printBlock).toMatch(/\.hearing-sheet-print \.hearing-sheet \{[^}]*padding:\s*0 16px;/);
  const narrow = /@media \(max-width: 479\.98px\) \{([\s\S]*?)\n\}/.exec(raw)?.[1] ?? '';
  expect(narrow).toMatch(/\.hearing-sheet \{[^}]*padding:\s*24px 16px;/);
  expect(narrow).toMatch(/\.hearing-sheet dl \{[^}]*grid-template-columns:\s*1fr;/);
  expect(narrow).toMatch(/\.hearing-sheet dd \{[^}]*grid-column:\s*1;/);
});
