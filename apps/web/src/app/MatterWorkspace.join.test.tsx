// Piece S3B-6 WIRE, my own attacks beside the wiring: the panel mounted on the Export tab, its words in the merged
// catalogue, and the hard cases the brief names. The screens and the core are the REAL joined code; only the store and
// the browser's download are faked. Labels from the real screens: tab "Export", the panel's own button "One PDF for
// e-filing". The annexure labels are the court's data and are never translated.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Annexure, MatterBodyV1, Paragraph, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { UiLang } from '@arzi/core/signaturesNext';

const label = (n: number) => `Annexure A-${n}`;
const annexures: Annexure[] = [
  { id: 'an-1', label: label(1), description: 'Notice to Zorvan Quillfeather', date: null, attached: true, scanned: false },
  { id: 'an-2', label: label(2), description: 'Reply of Mirel Tandakar', date: null, attached: true, scanned: false },
];

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const section = (sectionId: SectionId, paragraphs: Paragraph[]) => ({
  sectionId, status: 'approved' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});

/** A draft that exports: the two sections the gate asks for, and the annexures of the list. */
const exportable = (over: Record<string, unknown> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  // A paper that prints a cause title is held back before download while either side has no named party.
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  annexures,
  sections: {
    facts: section('facts', [para('f1', 'An invented fact of this draft.')]),
    grounds: section('grounds', [para('g1', 'An invented ground of this draft.')]),
  },
  ...over,
}) as MatterBodyV1;

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const mount = (o: { store: ReturnType<typeof fakeStore>['store']; uiLang?: UiLang; title?: string }) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={o.store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response(JSON.stringify({ error: { code: 'internal', message: 'generic', retryable: true } }),
        { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-test'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      uiLang={o.uiLang}
    />,
  );

const openDraft = async (body: Record<string, unknown>, o: { uiLang?: UiLang } = {}) => {
  const s = fakeStore([record({ id: 'd1', title: 'Invented writ' }, body)]);
  mount({ store: s.store, uiLang: o.uiLang });
  await tick(20);
  return s;
};

/** The Export tab is the last one, and a Hindi interface names it in Hindi: press by position, never by word. */
const goExport = async () => {
  const tabs = screen.getAllByRole('tab');
  fireEvent.click(tabs[tabs.length - 1]!);
  await tick(20);
  // The file tools of the check screen sit in its one closed fold: open it to reach them.
  fireEvent.click(screen.getByRole('button', { name: /More checks and settings|और जाँचें और सेटिंग/ }));
  await tick(5);
};

const openPanel = async (lang: UiLang = 'en') => {
  fireEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']![lang] }));
  await tick(5);
  return screen.getByRole('region', { name: pdfJoinWords['pdf_join.open']![lang] });
};

describe('S3B-6: the panel on the Export tab of a draft', () => {
  let clicks: { href: string; download: string }[] = [];
  const urlStatics = {
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    clicks = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: () => 'blob:fake-1' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.getAttribute('href') ?? '', download: this.download });
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
      if (d === undefined) Reflect.deleteProperty(URL, key);
      else Object.defineProperty(URL, key, d);
    }
  });

  it('stays closed on the Export tab and writes nothing into a draft that never opens it', async () => {
    const { rows } = await openDraft(exportable());
    await goExport();
    const toggle = screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']!.en });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText(pdfJoinWords['pdf_join.main_file']!.en)).toBeNull();
    // The drafts list and this tab are the only things touched: the body holds no record of a filing.
    await tick(1500);
    const body = rows.get('d1')?.body as MatterBodyV1 | undefined;
    expect(body === undefined || 'pdf-filing' in body).toBe(false);
  });

  it('opens at the defaults with one box per annexure and says no file is added yet', async () => {
    await openDraft(exportable());
    await goExport();
    const panel = await openPanel();
    expect(within(panel).getByText(/Nothing is uploaded/)).toBeTruthy();
    expect((within(panel).getByRole('button', { name: pdfJoinWords['pdf_join.open']!.en })).getAttribute('aria-expanded')).toBe('true');
    // The paper, then one box for each annexure, in the order the list holds them.
    const boxes = within(panel).getAllByLabelText(/^The file of /);
    expect(boxes).toHaveLength(2);
    expect(within(panel).getByLabelText(`The file of ${label(1)}`)).toBe(boxes[0]);
    expect(within(panel).getByLabelText(`The file of ${label(2)}`)).toBe(boxes[1]);
    expect(within(panel).getByText(pdfJoinWords['pdf_join.check.no_files']!.en)).toBeTruthy();
    expect((within(panel).getByRole('button', { name: pdfJoinWords['pdf_join.download']!.en }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens with no box and offers nothing to make when the draft has no annexure at all', async () => {
    await openDraft(exportable({ annexures: [] }));
    await goExport();
    const panel = await openPanel();
    expect(within(panel).queryAllByLabelText(/^The file of /)).toHaveLength(0);
    expect(within(panel).getAllByRole('listitem')).toHaveLength(1);
    expect((within(panel).getByRole('button', { name: pdfJoinWords['pdf_join.download']!.en }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('brings back the stored order after a reload and says the files must be added again', async () => {
    await openDraft(exportable({
      'pdf-filing': { kind: 'arzi-pdf-filing', version: 1, order: ['an-2', 'an-1'] },
    }));
    await goExport();
    const panel = await openPanel();
    expect(within(panel).getByText(pdfJoinWords['pdf_join.files_lost']!.en)).toBeTruthy();
    const items = within(panel).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByRole('heading', { level: 3 }).textContent).toBe('Invented writ');
    // The order the advocate chose comes back: the second annexure of the list first.
    expect(within(items[1]!).getByRole('heading', { level: 3 }).textContent).toBe(label(2));
    expect(within(items[2]!).getByRole('heading', { level: 3 }).textContent).toBe(label(1));
    // Nothing was chosen, so each annexure is named as missing its file.
    expect(within(panel).getAllByText(new RegExp(`No file is added for ${label(1)}`)).length).toBeGreaterThan(0);
  });

  it('opens a draft with a damaged filing record, writes nothing, and still exports the Word file', async () => {
    const damaged = { kind: 'arzi-pdf-filing', version: 99, order: 'nonsense', pageNumbers: 'yes' };
    const { rows } = await openDraft(exportable({ 'pdf-filing': damaged }));
    await goExport();
    const panel = await openPanel();
    // The screen opens at the contract's defaults and the damaged record is left where it was, untouched.
    expect(within(panel).getByText(/Nothing is uploaded/)).toBeTruthy();
    await tick(1500);
    expect((rows.get('d1')?.body as Record<string, unknown>)['pdf-filing']).toEqual(damaged);
    // The Word export of the same draft still goes to the advocate's own machine. Open points stand on this draft, so
    // the shorter check screen offers "Download anyway" and asks once.
    expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Download anyway' }));
    const ask = screen.getByRole('region', { name: 'Download anyway?' });
    expect(within(ask).getByText('This paper still stands open:')).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }));
    await tick(200);
    expect(clicks).toHaveLength(1);
    expect(clicks[0]!.download).toMatch(/\.docx$/);
  });

  it('reads in Hindi from the merged catalogue, with the labels and the place words resolved', async () => {
    await openDraft(exportable(), { uiLang: 'hi' });
    await goExport();
    const toggle = screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']!.hi });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    await tick(5);
    const panel = screen.getByRole('region', { name: pdfJoinWords['pdf_join.open']!.hi });
    expect(within(panel).getByText(pdfJoinWords['pdf_join.intro']!.hi)).toBeTruthy();
    // The annexure's own label is data: it rides inside the Hindi sentence of its box, never translated.
    // FileButton is one visible button now, so the box's words are read from its button and the remaining labels.
    const named = [
      ...Array.from(panel.querySelectorAll('label')).map((one) => one.textContent ?? ''),
      ...within(panel).getAllByRole('button').map((one) => one.textContent ?? ''),
    ];
    // The Hindi sentence of the box, with the annexure's own label inside it.
    expect(named).toContain(`${label(1)} की फ़ाइल`);
    // No key is drawn anywhere in the panel, in either language.
    for (const one of named) expect(one).not.toMatch(/^[a-z_]+\.[a-z_.]+$/);
    // The five places are resolved from the catalogue area of the page settings, not drawn as keys.
    const options = within(within(panel).getByLabelText(pdfJoinWords['pdf_join.number_place']!.hi)).getAllByRole('option');
    expect(options).toHaveLength(5);
    for (const option of options) expect(option.textContent ?? '').not.toMatch(/^[a-z_]+\.[a-z_]+$/);
  });
});
