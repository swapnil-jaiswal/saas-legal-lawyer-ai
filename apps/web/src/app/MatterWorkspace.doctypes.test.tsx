// An open draft of a document type: the type comes from DraftMeta, inside the workspace the Document tabs, the
// sections, the numbering, Generate and the entry dates follow the definition, and the export is the layout of that
// type. Everything is the REAL joined code (runSection, buildOutgoing, the gate, buildDocument, the .docx writer and
// the ZIP reader); only the browser's save and the model's answer are faked.
// Labels come from the real screens: the Document tab list, the section regions by their definition titles, the
// Entry date fields by their definition labels, "Generate", "Confirm and send", the Export tab and "Download".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import type { UiLang } from '@arzi/core/signaturesNext';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { readZipEntry } from '../export/zip';
import { exportFileName } from '../export/download';
import { DOCX_MIME } from '../contract45';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_PARTS = ['Zorvan', 'Quillfeather'];
const ADDRESSEE_NAME = ['Mirel', 'Tandakar'].join(' ');
const NOTICE = 'notice_tpa_106';
const NOTICE_TITLE = 'Notice under section 106 of the Transfer of Property Act';
const APPEAL = 'second_appeal';
const APPEAL_TITLE = 'Second appeal';
const UNKNOWN = 'later_type';

vi.mock('@arzi/core/templateData', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/templateData')>();
  return real;
});

// Every test here renders the whole workspace and most of them write a real .docx and read it back: measured at 0.6–4.5 s
// each on an idle machine, and the heaviest alone is already over the 5 s default once the processor is busy. The room
// is for that work alone: each step below waits for the state it needs and never counts milliseconds.
vi.setConfig({ testTimeout: 20000 });

// A petition prints a cause title and is held back before download while either side has no named party.
const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'the sender' },
  { id: 'r1', role: 'respondent', order: 2, name: ADDRESSEE_NAME, aliases: [], description: '' },
];
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });
// A section that already holds text: a new draft is not downloaded while any required section has none.
const draftedSection = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'personal_knowledge' }] }],
});

type Call = { url: string; body: string };
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };

/** A relay that answers a draft with one plain paragraph; the answer carries nothing but the masked request's text. */
const modelFetch = (text: string) => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ url, body });
    const request = JSON.parse(body) as { requestId: string; task: string };
    return new Response(JSON.stringify({ task: request.task, requestId: request.requestId, truncated: false, usage,
      drafts, output: { paragraphs: [{ id: 'new-1', text, factIds: [] }], questions: [] } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
  });
  return { impl: impl as unknown as typeof fetch, calls };
};

let idn = 0;
interface MountOptions { store: ReturnType<typeof fakeStore>['store']; fetchImpl: typeof fetch; templates?: CourtTemplate[];
  token?: string | null; accountKey?: string; onClose?: () => void; uiLang?: UiLang; }
const view = (o: MountOptions) =>
  (
    <MatterWorkspace
      draftId="d1"
      store={o.store}
      deviceId={DEVICE}
      templates={o.templates ?? [DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => (o.token === undefined ? 'fake-id-token' : o.token)}
      accountKey={o.accountKey ?? 'sub-0001'}
      fetchImpl={o.fetchImpl}
      now={() => NOW}
      newId={() => `id-${++idn}`}
      onRelayCall={() => undefined}
      onClose={o.onClose ?? (() => undefined)}
      uiLang={o.uiLang}
    />
  );
const mount = (o: MountOptions) => render(view(o));

// Real timers: the workspace's own debounce is left to run, and a blur flushes a pending save at once.
const tick = async (ms = 20) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};
const settle = async (rounds = 8) => {
  for (let n = 0; n < rounds; n++) await tick(50);
};
const bodyOf = (rows: Map<string, DraftRecord>, id = 'd1') => rows.get(id)?.body as Record<string, unknown> | undefined;
const modelCalls = (calls: Call[]) => calls.filter((c) => c.url.endsWith('/v1/model'));

let saved: { blob: Blob; url: string }[] = [];
let clicks: { href: string; download: string }[] = [];
const urlStatics = { create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
  revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL') };

beforeEach(() => {
  saved = [];
  clicks = [];
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
    value: (blob: Blob) => { const url = `blob:fake-${saved.length + 1}`; saved.push({ blob, url }); return url; } });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ href: this.getAttribute('href') ?? '', download: this.download });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
    if (d === undefined) Reflect.deleteProperty(URL, key);
    else Object.defineProperty(URL, key, d);
  }
});

const goTab = async (name: string) => {
  fireEvent.click(screen.getByRole('tab', { name }));
  await tick(20);
};
/** The draft is read and its first screen laid out asynchronously: that first load is the slow part here, so every
 *  test waits for the draft to be open instead of counting milliseconds that a loaded processor does not honour. */
const opened = async (): Promise<void> => {
  await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());
};
const bridgeZip = async (b: Blob): Promise<Uint8Array> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
  reader.onerror = () => reject(reader.error ?? new Error('read failed'));
  reader.readAsArrayBuffer(b);
});
const inflate = async (b: Uint8Array): Promise<Uint8Array> => {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  void writer.write(new Uint8Array(b));
  void writer.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
};
const documentXml = async (blob: Blob): Promise<string> => {
  let bytes: Uint8Array | null = null;
  await act(async () => {
    bytes = await readZipEntry(await bridgeZip(blob), 'word/document.xml', inflate);
  });
  expect(bytes).not.toBeNull();
  return new TextDecoder().decode(bytes!);
};
const partOf = async (blob: Blob, name: string): Promise<string> => {
  let bytes: Uint8Array | null = null;
  await act(async () => {
    bytes = await readZipEntry(await bridgeZip(blob), name, inflate);
  });
  expect(bytes).not.toBeNull();
  return new TextDecoder().decode(bytes!);
};
const wordText = (xml: string): string =>
  [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1] ?? '').join('');
const clickDownload = async () => {
  await act(async () => {
    const button = screen.queryByRole('button', { name: 'Download Word file' })
      ?? screen.getByRole('button', { name: 'Download anyway' });
    fireEvent.click(button);
  });
  // Open points on the shorter screen ask once: confirm the deliberate download.
  const yes = screen.queryByRole('button', { name: 'Yes, download anyway' });
  if (yes !== null) await act(async () => { fireEvent.click(yes); });
  await settle();
};
const flushEdits = async () => {
  fireEvent.blur(screen.getAllByRole('tab')[0]!);
  await tick(300);
};

/** One party in the register, with its role chosen: a party left without a role holds the export gate. */
const addParty = (name: string, role: 'petitioner' | 'respondent' = 'petitioner', address = '') => {
  fireEvent.click(screen.getByRole('button', { name: 'Add party' }));
  // Add party opens the party's sheet with its Name box focused; choose the role and close the sheet after typing.
  fireEvent.change(screen.getByLabelText('Name', { exact: true }), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('Choose the role'), { target: { value: role } });
  if (address !== '') {
    const sheet = screen.getByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Address and other details' }));
    fireEvent.change(within(sheet).getByRole('textbox', { name: /^Address/ }), { target: { value: address } });
  }
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
};

/** The Court box of the Brief's Court and counsel step. The draft's court template stands in the Court line from
 *  the moment the draft opens (draftCourt.ts), so Change beside that line opens the box before anything is typed. */
const changeCourt = (value: string) => {
  // The box may already be open from an earlier edit that has not blurred (the same box stays open while typed).
  if (screen.queryByLabelText('Court') === null) {
    const line = screen.getAllByText(/^Court: /).map((el) => el.closest('p')).find((p) => p !== null);
    const change = line?.id ? document.querySelector(`button[aria-describedby="${line.id}"]`) : null;
    if (change === null) throw new Error('no Change button beside the Court line');
    fireEvent.click(change);
  }
  fireEvent.change(screen.getByLabelText('Court'), { target: { value } });
};

describe('a new draft of another type, from empty to a downloaded file', () => {
  it('a notice: the type is written to the matter and the meta, the date is kept, the section is drafted and the file follows its layout', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: NOTICE },
      { ...emptyMatter(), paperLayout: 2,
        // Every required section but the one drafted here already holds text, or the new draft is held back.
        sections: { notice_body: draftedSection('notice_body', 'Invented body of the notice.') } })]);
    const f = modelFetch('The tenancy is an invented tenancy of a made-up shop.');
    mount({ store, fetchImpl: f.impl });
    await opened();

    // The Document tab list is the definition's own: one tab, named by it, and already chosen.
    await goTab('Draft');
    const docTabs = screen.getByRole('tablist', { name: 'Document' });
    expect(docTabs.querySelectorAll('[role="tab"]')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: NOTICE_TITLE }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: 'Petition' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Stay application' })).toBeNull();
    // The sections are the definition's, in its order, with Generate only where the model writes.
    expect(screen.getByRole('region', { name: 'Subject of the notice' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Body of the notice' })).toBeTruthy();

    // The Entry tab shows the dates this type asks for, and nothing works out a period from them.
    await goTab('Brief');
    // A complete notice prints each side's address: the sender's in the opening sentence and closing block,
    // the addressee's under the addressee's name.
    addParty(NAME_A, 'petitioner', '14 Mall Road, Invented Town');
    addParty(ADDRESSEE_NAME, 'respondent', '22 Station Road, Invented Town');
    expect(screen.getByText('Dates this document type asks for')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Date of the notice'), { target: { value: '2026-03-03' } });
    fireEvent.change(screen.getByLabelText('Date the tenancy began'), { target: { value: '2024-01-01' } });
    expect(screen.getByText(/does not work out limitation/)).toBeTruthy();
    changeCourt('Invented Court Line');
    // A notice is filed under a provision: the Questions step asks it, and the download waits for the answer.
    fireEvent.change(screen.getByLabelText('Filed under (section, order or rule, and the Act)'), {
      target: { value: 'Section 106 of the Transfer of Property Act' },
    });
    await flushEdits();

    // The chosen type is in the matter now, and the tracker's two fields are in the record.
    expect(bodyOf(rows)?.docTypeId).toBe(NOTICE);
    expect(bodyOf(rows)?.dateValues).toEqual({ notice_date: '2026-03-03', tenancy_start_date: '2024-01-01' });
    expect(rows.get('d1')?.meta.docType).toBe(NOTICE);
    expect(rows.get('d1')?.meta.court).toBe('Invented Court Line');

    // Generate shows the exact masked body; it carries the type and the section key the relay expects.
    await goTab('Draft');
    const card = screen.getByRole('region', { name: 'Subject of the notice' });
    fireEvent.click(within(card).getByRole('button', { name: /^Draft this section / }));
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    const shown = panel.querySelector('pre')?.textContent ?? '';
    expect(modelCalls(f.calls)).toHaveLength(0);
    expect(shown).toContain(`"docType":"${NOTICE}"`);
    expect(shown).toContain('"sectionId":"notice_subject"');
    for (const part of NAME_PARTS) expect(shown).not.toContain(part);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    });
    await tick(200);
    await settle();
    const sent = modelCalls(f.calls);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toBe(shown); // byte for byte the body the advocate confirmed
    expect(screen.getByRole('region', { name: 'Subject of the notice' })).toHaveTextContent('invented tenancy');

    // The export panel names this type and keeps its unconfirmed badge in sight.
    await goTab('Check and download');
    const checkPanel = document.getElementById('panel-check') as HTMLElement;
    expect(within(checkPanel).getByText(NOTICE_TITLE)).toBeTruthy();
    expect(screen.getAllByText(/Template not yet confirmed/).length).toBeGreaterThan(1);
    const checks = screen.getByRole('list', { name: 'Export checks' });
    expect(checks.textContent).toContain('Warning');
    // Every check that passed is counted rather than given a row of its own.
    // Every check that passed is counted rather than given a row of its own.
    expect(screen.getByRole('button', { name: /^Show \d+ passed checks$/ })).toBeTruthy();
    // The layout note is the one the version 1 panel draws, in the same words.
    expect(screen.getByText(/has not been confirmed by an advocate yet/)).toBeTruthy();
    const download = (screen.queryByRole('button', { name: 'Download Word file' })
      ?? screen.getByRole('button', { name: 'Download anyway' })) as HTMLButtonElement;
    expect(download.disabled).toBe(false);
    await clickDownload();

    expect(saved).toHaveLength(1);
    expect(saved[0]!.blob.type).toBe(DOCX_MIME);
    const fileName = exportFileName('Invented notice', NOTICE, NOW.slice(0, 10));
    expect(clicks).toEqual([{ href: saved[0]!.url, download: fileName }]);
    const text = wordText(await documentXml(saved[0]!.blob));
    // The file prints the drafted section of this type and its closing advocate block, not a petition's sections.
    expect(text).toContain('invented tenancy');
    expect(text).not.toContain('SYNOPSIS');
    expect(text).not.toContain('GROUNDS');
    // The fixed opening names the sender and addressee; the drafted section text carries no party name.
    expect(text).toContain(NAME_A);
    expect(text).toContain(ADDRESSEE_NAME);
    expect(text).toContain('invented tenancy');
  });

  it('an appeal: its own tab, its own sections and numbering, and a downloaded file in its layout', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented appeal', docType: APPEAL },
      { ...emptyMatter(), paperLayout: 2,
        // Every required section but the one drafted here already holds text, or the new draft is held back.
        sections: {
          facts: draftedSection('facts', 'Invented facts of the appeal.'),
          grounds_of_appeal: draftedSection('grounds_of_appeal', 'Invented grounds of the appeal.'),
          prayer: draftedSection('prayer', 'Invented prayer for relief.'),
        } })]);
    const f = modelFetch('Whether an invented question of law arises for decision.');
    mount({ store, fetchImpl: f.impl });
    await opened();

    addParty(NAME_A, 'petitioner');
    // An appeal prints a cause title, so its second side too is named before the download (decision first-parties).
    addParty(ADDRESSEE_NAME, 'respondent');
    // The appeal cannot be downloaded without the particulars its file requires: the provision it is filed
    // under (the Questions step), the court fee on the memo of appeal (the Court step), the annexure ticked as the
    // impugned order or decree (the Annexures step) and the date of the decree (the Brief step's date fields).
    fireEvent.change(screen.getByLabelText('Date of the decree'), { target: { value: '2026-03-05' } });
    fireEvent.change(screen.getByLabelText('Filed under (section, order or rule, and the Act)'), {
      target: { value: 'Section 100 of the Code of Civil Procedure' },
    });
    fireEvent.change(screen.getByLabelText(/^Court fee paid on the memo of appeal/), { target: { value: 'Rs 5,000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    // A ticked impugned order must be an attached annexure: the gate blocks a ticked one with no copy attached.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Attached' }));
    fireEvent.click(screen.getByLabelText('This is the impugned order or decree'));
    await flushEdits();
    await goTab('Draft');
    expect(screen.getByRole('tab', { name: APPEAL_TITLE }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: 'Petition' })).toBeNull();
    const order = screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'));
    expect(order).toEqual(['Facts', 'Questions of law', 'Grounds of appeal', 'Prayer']);

    const card = screen.getByRole('region', { name: 'Questions of law' });
    fireEvent.click(within(card).getByRole('button', { name: /^Draft this section / }));
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    });
    await tick(200);
    await settle();
    expect(modelCalls(f.calls)).toHaveLength(1);
    expect(modelCalls(f.calls)[0]?.body).toContain(`"docType":"${APPEAL}"`);
    // The label of the paragraph comes from the definition's own numbering rule: the first of its group.
    expect(screen.getByRole('region', { name: 'Questions of law' })).toHaveTextContent('1');

    await goTab('Check and download');
    // The draft header names the type on every tab; the Export panel itself names it too.
    expect(within(document.getElementById('panel-check') as HTMLElement).getByText(APPEAL_TITLE)).toBeTruthy();
    await clickDownload();
    expect(saved).toHaveLength(1);
    const text = wordText(await documentXml(saved[0]!.blob));
    expect(text).toContain('invented question of law');
    // A first appeal has no verification part, and none is invented for it.
    expect(text).not.toContain('VERIFICATION');
  });
});

describe('a version 1 draft', () => {
  it('opens with its two documents, adds no type to the matter or the meta, and drafts a version 1 request', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented writ' },
      matter({ facts: [{ id: 'f1', text: 'Zorvan Quillfeather was dismissed on 3 March 2026.', source: 'bare_facts',
        status: 'confirmed', quote: null, createdAt: NOW }] }))]);
    const f = modelFetch('A paragraph grounded in the confirmed fact.');
    mount({ store, fetchImpl: f.impl });
    await opened();

    await goTab('Draft');
    expect(screen.getByRole('tab', { name: 'Petition' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Stay application' })).toBeTruthy();

    const card = screen.getByRole('region', { name: /^Facts$/ });
    fireEvent.click(within(card).getByRole('button', { name: /^Draft this section / }));
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    const shown = panel.querySelector('pre')?.textContent ?? '';
    // A version 1 request carries no docType at all, exactly as it did before document types existed.
    expect(shown).not.toContain('docType');
    expect(shown).toContain('"sectionId":"facts"');
    expect(JSON.parse(shown)).toMatchObject({ task: 'draft_section', matterId: 'd1', sectionId: 'facts' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });

    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Typed after opening.' } });
    await flushEdits();
    // Neither the type nor a court of the advocate's is invented for a draft that named neither: the type stays
    // out, and the Court box holds the draft's own court template, Allahabad High Court (draftCourt.ts), which is
    // only shown there and is never written into the saved draft or its meta (withoutShownDraftCourt).
    expect(bodyOf(rows)).not.toHaveProperty('docTypeId');
    expect(rows.get('d1')?.meta).not.toHaveProperty('docType');
    expect(rows.get('d1')?.meta).not.toHaveProperty('court');

    await goTab('Check and download');
    // The version 1 panel is the one it always was, with its own document switch.
    expect(screen.getByRole('combobox', { name: 'Document' })).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Document' }) as HTMLSelectElement).value).toBe('petition');
    await clickDownload();
    expect(saved).toHaveLength(1);
    expect(clicks[0]?.download).toBe(exportFileName('Invented writ', 'petition', NOW.slice(0, 10)));
  });

  it('offers no petition in the Document box of a "Stay application only" draft', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented stay', docType: 'stay' },
      matter({ docTypeId: 'stay' }))]);
    mount({ store, fetchImpl: modelFetch('unused.').impl });
    await opened();
    await goTab('Check and download');
    const box = screen.getByRole('combobox', { name: 'Document' }) as HTMLSelectElement;
    expect([...box.options].map((option) => option.value)).toEqual(['stay']);
    await clickDownload();
    expect(clicks[0]?.download).toBe(exportFileName('Invented stay', 'stay', NOW.slice(0, 10)));
  });

  it('offers the optional Filed under field on the companion stay application and saves it', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented writ' })]);
    mount({ store, fetchImpl: modelFetch('unused.').impl });
    await opened();

    await goTab('Draft');
    fireEvent.click(screen.getByRole('tab', { name: 'Stay application' }));
    await tick(20);
    await goTab('Brief');
    const field = screen.getByLabelText('Filed under (section, order or rule, and the Act)');
    fireEvent.change(field, { target: { value: 'Section 22 of the Invented Act' } });
    await flushEdits();
    expect(bodyOf(rows)?.docAnswers).toEqual({ filed_under: 'Section 22 of the Invented Act' });
  });
});

describe('a type this build does not know', () => {
  it('opens read-only in words, loses nothing and offers no export', async () => {
    const body = matter({ bareFacts: 'Text saved by a later version.' , docTypeId: UNKNOWN });
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented later filing', docType: UNKNOWN }, body)]);
    mount({ store, fetchImpl: modelFetch('unused').impl });
    await opened();

    expect(screen.getByRole('alert').textContent).toContain(UNKNOWN);
    expect(screen.queryByRole('tablist', { name: 'Workspace' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Export' })).toBeNull();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    // Nothing was written over it: the stored body is the one it opened with.
    await tick(600);
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(bodyOf(rows)).toEqual(body);
  });
});

describe('a model that has no prompt for the type', () => {
  it('says drafting is not set up, in the app\'s own words, and never in the relay\'s', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: NOTICE }, {})]);
    const plain = 'No drafting prompt is set up for this document type yet.';
    const impl = (async () => new Response(JSON.stringify({ error: { code: 'not_configured', message: plain } }),
      { status: 503, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    mount({ store, fetchImpl: impl });
    await opened();
    addParty(NAME_A);
    await flushEdits();
    await goTab('Draft');
    fireEvent.click(within(screen.getByRole('region', { name: 'Subject of the notice' })).getByRole('button', { name: /^Draft this section / }));
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    });
    await tick(200);
    await settle();
    const alerts = screen.getAllByRole('alert').map((node) => node.textContent ?? '');
    // N5: a code reads as the catalogue's words for it. The relay's own sentence, which speaks to the owner, is absent.
    expect(alerts.some((text) => text.includes('Drafting is not set up for this app yet, so this call was not made.')))
      .toBe(true);
    expect(alerts.some((text) => text.includes(plain))).toBe(false);
  });
});

describe('the account the draft was opened with', () => {
  it('sends nothing and writes nothing for a draft switched to another account', async () => {
    const b64 = (value: unknown): string => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_')
      .replace(/=+$/, '');
    const tokenFor = (sub: string): string => `${b64({ alg: 'none' })}.${b64({ sub })}.signature`;
    const seeded = matter({ docTypeId: NOTICE, bareFacts: 'An invented tenancy.' });
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: NOTICE }, seeded)]);
    const f = modelFetch('This must never arrive.');
    const before = structuredClone(rows.get('d1'));
    mount({ store, fetchImpl: f.impl, token: tokenFor('sub-0002'), accountKey: 'sub-0001' });
    await opened();
    await goTab('Draft');
    fireEvent.click(within(screen.getByRole('region', { name: 'Subject of the notice' })).getByRole('button', { name: /^Draft this section / }));
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    });
    await tick(200);
    await settle();
    expect(modelCalls(f.calls)).toHaveLength(0);
    expect(screen.getAllByText(/Sign in again/).length).toBeGreaterThan(0);
    // The record of the other account is not touched: no section, no meta, no version.
    expect(rows.get('d1')).toEqual(before);
  });
});

describe('the interface language of an open draft', () => {
  it('follows a change of the app language at once, without closing and reopening the draft', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: NOTICE }, matter())]);
    const f = modelFetch('unused');
    const r = render(view({ store, fetchImpl: f.impl, uiLang: 'en' }));
    await opened();
    expect(screen.getByText('Template not yet confirmed')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dates this document type asks for' })).toBeInTheDocument();

    // The same open draft, the app now in Hindi: every new screen of it reads Hindi on the next turn.
    r.rerender(view({ store, fetchImpl: f.impl, uiLang: 'hi' }));
    await tick(20);
    expect(screen.getByText('टेम्पलेट अभी पुष्ट नहीं')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'इस दस्तावेज़ के प्रकार की तिथियाँ' })).toBeInTheDocument();
    expect(screen.queryByText('Template not yet confirmed')).toBeNull();
  });
});

describe('a record that names its type only in its body', () => {
  it('opens read-only with no tab list when that type is one this build does not know', async () => {
    const body = matter({ bareFacts: 'Text saved by a later version.', docTypeId: UNKNOWN });
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented later filing' }, body)]);
    mount({ store, fetchImpl: modelFetch('unused').impl });
    await opened();

    expect(screen.getByRole('alert').textContent).toContain(UNKNOWN);
    // No tabs at all: a tab that points at a panel nothing renders is worse than no tab.
    expect(screen.queryByRole('tablist', { name: 'Workspace' })).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    await tick(600);
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(bodyOf(rows)).toEqual(body);
  });
});

describe('a draft of an unknown type with nothing in it yet', () => {
  it('is never written to, not even when it closes', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented later filing', docType: UNKNOWN }, {})]);
    const view = mount({ store, fetchImpl: modelFetch('unused').impl });
    await opened();
    await tick(600);
    view.unmount();
    await settle();
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(bodyOf(rows)).toEqual({});
  });
});

describe('the tracker fields of a draft', () => {
  it('write a court typed while another meta write is running, without another edit', async () => {
    const FIRST = 'Zq First Invented Court';
    const SECOND = 'Zq Second Invented Court';
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: NOTICE }, matter())]);
    const real = store.replaceIf;
    const original = real.getMockImplementation() as unknown as
      (id: string, expected: Record<string, number> | null, next: DraftRecord) => Promise<boolean>;
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = () => resolve();
    });
    let heldOnce = false;
    real.mockImplementation(async (id, expected, next) => {
      // The tracker's write for the first court is held open, so the second court is typed while it runs.
      if (next.meta.court === FIRST && !heldOnce) {
        heldOnce = true;
        await held;
      }
      return original(id, expected, next);
    });

    mount({ store, fetchImpl: modelFetch('unused').impl });
    await opened();
    changeCourt(FIRST);
    await flushEdits();
    changeCourt(SECOND);
    await flushEdits();
    release();
    await settle();

    expect(heldOnce).toBe(true);
    // The second court is written by the same run, with no further edit: the tracker row never keeps the old court.
    expect(rows.get('d1')?.meta.court).toBe(SECOND);
  });
});

describe('the file of a draft written in Hindi', () => {
  it('carries the Hindi language marks and fonts, and the same draft in English carries them too without changing the Latin font', async () => {
    const hindi = fakeStore([record({ id: 'd1', title: 'Invented Hindi writ' },
      matter({ bareFacts: 'An invented tenancy.', draftLanguage: 'hi', draftNumerals: 'devanagari' }))]);
    mount({ store: hindi.store, fetchImpl: modelFetch('unused').impl });
    await opened();
    await goTab('Check and download');
    await clickDownload();
    expect(saved).toHaveLength(1);
    const styles = await partOf(saved[0]!.blob, 'word/styles.xml');
    // The draft's own language reaches the writer: the Hindi fonts and the complex-script language mark.
    expect(styles).toContain('w:bidi="hi-IN"');
    expect(styles).toContain('w:cs="Mangal"');
    cleanup();

    const english = fakeStore([record({ id: 'd1', title: 'Invented English writ' },
      matter({ bareFacts: 'An invented tenancy.' }))]);
    mount({ store: english.store, fetchImpl: modelFetch('unused').impl });
    await opened();
    await goTab('Check and download');
    await clickDownload();
    expect(saved).toHaveLength(2);
    const plain = await partOf(saved[1]!.blob, 'word/styles.xml');
    // An English file carries the complex-script font and the bidi mark as well, so a Hindi name in it prints well;
    // the Latin text keeps the template's own font and size.
    expect(plain).toContain('w:bidi="hi-IN"');
    expect(plain).toContain('w:cs="Mangal"');
    expect(plain).toContain('w:ascii="Times New Roman"');
  });
});
