// Workspace props (chosen here; the contract owns only the comment above PasteEntryProps). MatterWorkspace.tsx exports
//   export function MatterWorkspace(p: MatterWorkspaceProps)
//   interface MatterWorkspaceProps {
//     draftId: string;                 // the DraftMeta.id opened from the drafts list; also the matterId sent to the relay
//     store: DraftStore;               // the signed-in account's store (MatterBodyV1 in record.body)
//     deviceId: DeviceId;              // versions are bumped on this device (bumpVersion) before every replaceIf
//     templates: readonly CourtTemplate[]; // template data; body.templateId selects one, absent selects DEFAULT_TEMPLATE
//     relayBaseUrl: string; getIdToken(): string | null;
//     fetchImpl: typeof fetch;         // the ONLY way out: model and ik clients are built on it (createModelClient,
//                                      // createIkClient), every body made by buildOutgoing
//     now(): IsoDateTime; newId(): string;
//     onRelayCall(): void;             // after every finished /v1/model or /v1/ik call: App refreshes /v1/me
//     onClose(): void;                 // the "Back to drafts" button; pending edits are flushed first
//   }
// Everything else is the REAL joined code: runExtract, runSection, runChecks, the core functions, the screens and a
// memory-only judgment cache made per workspace. Tabs (role tab): "Entry", "Preview", "Sections", "Questions",
// "Authorities". Autosave: idle 1 s, flush on blur of an edited field, on visibilitychange to hidden and on leave
// (Close or unmount). Search errors and fetch failures of a judgment show "Lookup failed".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftStore } from '../contract';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { contextText, propositionFor, sha256Hex } from '@arzi/core/checks';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { Fact, Paragraph, Question, SectionId } from '@arzi/core/matter';
import { messageFor } from '@arzi/core/messages';
import { crc32, readZipEntry } from '../export/zip';
import { exportFileName } from '../export/download';
import { DOCX_MIME } from '../contract45';

// Stage 4 (P4-WEB-WIRING). The workspace resolves its CourtTemplateV1 from the draft's templateId through
// loadCatalogue(COURT_TEMPLATE_DATA) and resolveTemplate (default DEFAULT_COURT_TEMPLATE_ID). The shipped data is
// kept and one MADE-UP template, 'tpl-zeta', is added here; every court-format value asserted below is set in it.
// Labels from the real screens: tab "Export"; ExportPanel "Paper size", "Download", "Not confirmed";
// ImportPanel "Import text", "Paste text", "Import pasted text", "Choose a file", "Keep imported text",
// "Discard imported text". Messages come from messages.ts (messageFor), never written here.
// Only the browser's save is faked: URL.createObjectURL / URL.revokeObjectURL and the click of an <a download>.
vi.mock('@arzi/core/templateData', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/templateData')>();
  const raw = structuredClone(real.COURT_TEMPLATE_DATA[0]) as Record<string, unknown> & {
    paper: { options: { size: string }[] }; sectionTitles: Record<string, string>; annexures: Record<string, unknown> };
  raw.id = 'tpl-zeta';
  raw.name = 'Zeta format (made up)';
  raw.revision = 7;
  raw.paper.options = raw.paper.options.map((o: { size: string }) =>
    (o.size === 'A4' ? { ...o, widthMm: 201, heightMm: 287 } : { ...o, widthMm: 207, heightMm: 341 }));
  raw.sectionTitles = { ...raw.sectionTitles, facts: 'ZETA FACTS HEADING', grounds: 'ZETA GROUNDS HEADING' };
  raw.annexures = { ...raw.annexures, labelPattern: 'Zeta-{n}' };
  return { ...real, COURT_TEMPLATE_DATA: [...real.COURT_TEMPLATE_DATA, raw] };
});

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

type Call = { url: string; body: string };
const fakeFetch = (answer: (url: string, body: unknown) => { status: number; json: unknown }) => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ url, body });
    const a = answer(url, body === '' ? null : JSON.parse(body));
    return new Response(JSON.stringify(a.json), { status: a.status, headers: { 'content-type': 'application/json' } });
  });
  return { impl: impl as unknown as typeof fetch, calls };
};
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
const attribution = { text: 'Source attribution', url: 'https://example.com/source' };
const permissions = { allowModelTransfer: true, allowSessionCache: true };
const errorBody = (code: string) => ({ error: { code, message: 'generic', retryable: true } });

let idn = 0;
const mount = (o: { store: ReturnType<typeof fakeStore>['store']; fetchImpl?: typeof fetch; templates?: CourtTemplate[];
  onRelayCall?: () => void; onClose?: () => void; token?: string | null; accountKey?: string;
  storedVersions?: string; onStored?: () => void }) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={o.store}
      {...(o.storedVersions === undefined ? {} : { storedVersions: o.storedVersions })}
      {...(o.onStored === undefined ? {} : { onStored: o.onStored })}
      deviceId={DEVICE}
      templates={o.templates ?? [DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => o.token ?? 'fake-id-token'}
      accountKey={o.accountKey ?? 'sub-0001'}
      fetchImpl={o.fetchImpl ?? fakeFetch(() => ({ status: 500, json: errorBody('internal') })).impl}
      now={() => NOW}
      newId={() => `id-${++idn}`}
      onRelayCall={o.onRelayCall ?? (() => undefined)}
      onClose={o.onClose ?? (() => undefined)}
    />,
  );

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const bareFacts = () => screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
const bodyOf = (rows: Map<string, DraftRecord>, id = 'd1') => rows.get(id)?.body as MatterBodyV1 | undefined;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MatterWorkspace: opening and autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('opens an empty body {} on the Entry tab and offers all five tabs', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, {})]);
    mount({ store });
    await tick(10);
    for (const t of ['Brief', 'Draft', 'Authorities', 'Check and download']) expect(screen.getByRole('tab', { name: t })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
    expect(bareFacts().value).toBe('');
    expect(store.replaceIf).not.toHaveBeenCalled();
  });

  it('debounces typing into one save and makes each written record the new base', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    mount({ store });
    await tick(10);
    fireEvent.change(bareFacts(), { target: { value: 'A' } });
    await tick(300);
    fireEvent.change(bareFacts(), { target: { value: 'AB' } });
    await tick(500);
    expect(store.replaceIf).not.toHaveBeenCalled();
    await tick(1200);
    expect(store.replaceIf).toHaveBeenCalledTimes(1);
    expect(bodyOf(rows)?.bareFacts).toBe('AB');
    expect(rows.get('d1')?.meta.versions[DEVICE]).toBe(2);
    fireEvent.change(bareFacts(), { target: { value: 'ABC' } });
    await tick(1500);
    expect(store.replaceIf).toHaveBeenCalledTimes(2);
    await expect(store.replaceIf.mock.results[1]?.value).resolves.toBe(true);
    expect(bodyOf(rows)?.bareFacts).toBe('ABC');
    expect(rows.size).toBe(1); // the editor's own saves never refuse each other: no conflict copy
  });

  it('skips a save whose body equals base', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: 'same' }))]);
    mount({ store });
    await tick(10);
    fireEvent.change(bareFacts(), { target: { value: 'changed' } });
    fireEvent.change(bareFacts(), { target: { value: 'same' } });
    await tick(2000);
    fireEvent.blur(bareFacts());
    await tick(10);
    expect(store.replaceIf).not.toHaveBeenCalled();
  });

  it('flushes at once on blur, on tab hide and on leaving', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    const onClose = vi.fn();
    const view = mount({ store, onClose });
    await tick(10);
    fireEvent.change(bareFacts(), { target: { value: 'typed then blurred' } });
    fireEvent.blur(bareFacts());
    await tick(10);
    expect(bodyOf(rows)?.bareFacts).toBe('typed then blurred');

    fireEvent.change(bareFacts(), { target: { value: 'typed then hidden' } });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    fireEvent(document, new Event('visibilitychange'));
    await tick(10);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    expect(bodyOf(rows)?.bareFacts).toBe('typed then hidden');

    fireEvent.change(bareFacts(), { target: { value: 'typed then closed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await tick(10);
    expect(bodyOf(rows)?.bareFacts).toBe('typed then closed');
    expect(onClose).toHaveBeenCalled();

    view.unmount();
    expect(rows.size).toBe(1);
  });

  it('flushes typed text when the workspace unmounts', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    const view = mount({ store });
    await tick(10);
    fireEvent.change(bareFacts(), { target: { value: 'typed then left' } });
    view.unmount();
    await tick(10);
    expect(bodyOf(rows)?.bareFacts).toBe('typed then left');
  });

  describe('a refused save follows the three-body rule', () => {
    const background = (rows: Map<string, DraftRecord>, change: (r: DraftRecord) => DraftRecord) => {
      const cur = rows.get('d1')!;
      const next = change(cur);
      rows.set('d1', { ...next, meta: { ...next.meta, versions: { ...cur.meta.versions, 'device-other': 1 }, revision: cur.meta.revision + 1 } });
    };

    it('fresh equal to edited: adopts fresh, no copy', async () => {
      const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
      mount({ store });
      await tick(10);
      background(rows, (r) => ({ ...r, body: { ...(r.body as MatterBodyV1), bareFacts: 'both wrote this' } }));
      fireEvent.change(bareFacts(), { target: { value: 'both wrote this' } });
      await tick(1500);
      expect(rows.size).toBe(1);
      expect(bodyOf(rows)?.bareFacts).toBe('both wrote this');
      expect(rows.get('d1')?.meta.versions['device-other']).toBe(1);
    });

    it('only meta moved (a background sync): rebases the edit onto fresh, no copy, typed text kept', async () => {
      const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
      mount({ store });
      await tick(10);
      background(rows, (r) => ({ ...r, meta: { ...r.meta, status: 'ready' } }));
      fireEvent.change(bareFacts(), { target: { value: 'typed during sync' } });
      await tick(1500);
      expect(rows.size).toBe(1);
      expect(bodyOf(rows)?.bareFacts).toBe('typed during sync');
      expect(rows.get('d1')?.meta.status).toBe('ready');
      expect(rows.get('d1')?.meta.versions['device-other']).toBe(1);
      fireEvent.change(bareFacts(), { target: { value: 'typed during sync, more' } });
      await tick(1500);
      expect(rows.size).toBe(1);
      expect(bodyOf(rows)?.bareFacts).toBe('typed during sync, more');
    });

    it('a true difference: exactly one conflict copy holds the typed text, the editor continues on fresh', async () => {
      const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented writ' }, matter())]);
      mount({ store });
      await tick(10);
      background(rows, (r) => ({ ...r, body: { ...(r.body as MatterBodyV1), reliefSought: 'written elsewhere' } }));
      fireEvent.change(bareFacts(), { target: { value: 'mine' } });
      await tick(1500);
      fireEvent.change(bareFacts(), { target: { value: 'mine and more' } });
      await tick(1500);
      const copies = [...rows.values()].filter((r) => r.meta.id !== 'd1');
      expect(copies).toHaveLength(1);
      expect(copies[0]?.meta.title).toBe('Invented writ (conflict copy)');
      expect((copies[0]?.body as MatterBodyV1).bareFacts).toBe('mine');
      expect(bodyOf(rows)?.reliefSought).toBe('written elsewhere');
      expect(bareFacts().value).toBe('mine and more');
      expect(bodyOf(rows)?.bareFacts).toBe('mine and more');
    });
    it('says which text is which: the saved one on screen, the editor’s own one in the copy', async () => {
      const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented writ' }, matter())]);
      mount({ store });
      await tick(10);
      background(rows, (r) => ({ ...r, body: { ...(r.body as MatterBodyV1), bareFacts: 'written elsewhere' } }));
      fireEvent.change(bareFacts(), { target: { value: 'mine' } });
      await tick(1500);

      // The advocate is told, and is on the text that was already saved; the typed text is in the one copy.
      expect(screen.getByText(/Your version was kept as a conflict copy/)).toBeTruthy();
      expect(bareFacts().value).toBe('written elsewhere');
      expect(bodyOf(rows)?.bareFacts).toBe('written elsewhere');
      const copies = [...rows.values()].filter((r) => r.meta.id !== 'd1');
      expect(copies).toHaveLength(1);
      expect((copies[0]?.body as MatterBodyV1).bareFacts).toBe('mine');
    });
  });

  it('takes the template from the draft templateId, not a constant', async () => {
    const other: CourtTemplate = { ...DEFAULT_TEMPLATE, id: 'tpl-other', annexure: { pattern: 'Exhibit-{n}', style: 'arabic' } };
    const annexures = [{ id: 'a1', label: '', description: 'Invented order copy', date: null, attached: true, scanned: false }];
    const { store } = fakeStore([record({ id: 'd1' }, matter({ templateId: 'tpl-other', annexures }))]);
    mount({ store, templates: [DEFAULT_TEMPLATE, other] });
    await tick(10);
    expect(screen.getAllByText(/Exhibit-1/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Annexure No\. 1/)).toBeNull();
  });
});

describe('MatterWorkspace: sending to the model', () => {
  const extractFetch = () =>
    fakeFetch((url, body) => {
      if (url.endsWith('/v1/model')) {
        const req = body as { requestId: string; maskedText: string };
        const line = req.maskedText.split('\n').find((l) => l.includes('dismissed')) ?? req.maskedText;
        return { status: 200, json: { task: 'extract', requestId: req.requestId, truncated: false, usage, drafts,
          output: { facts: [{ text: line.trim(), quote: line.trim() }], chronology: [], questions: [] } } };
      }
      return { status: 404, json: errorBody('not_found') };
    });

  it('Check what will be sent shows the preview first; only Confirm and send calls the relay, with no party name in the body', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = extractFetch();
    const onRelayCall = vi.fn();
    mount({ store, fetchImpl: f.impl, onRelayCall });
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: `${NAME_A} was dismissed by ${NAME_B} on 3 March 2026.` } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    expect(screen.getByRole('dialog')).toBeTruthy();
    // The sheet's heading names what the advocate is about to see: the text that will be sent.
    expect(screen.getByRole('dialog').querySelector('h2')?.textContent).toBe('This is what will be sent');
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    });
    const sent = () => f.calls.filter((c) => c.url.includes('/v1/model'));
    await waitFor(() => expect(sent()).toHaveLength(1));
    for (const c of f.calls) {
      expect(c.body).not.toContain('Zorvan');
      expect(c.body).not.toContain('Quillfeather');
      expect(c.body).not.toContain('Mirel');
      expect(c.body).not.toContain('Tandakar');
    }
    expect(JSON.parse(sent()[0]!.body).matterId).toBe('d1');
    expect(onRelayCall).toHaveBeenCalled();
    fireEvent.blur(screen.getAllByRole('tab')[0]!);
    await waitFor(() => expect((bodyOf(rows)?.facts ?? []).some((x) => x.text.includes(NAME_A))).toBe(true), { timeout: 5000 });
    const facts = bodyOf(rows)?.facts ?? [];
    expect(facts.some((x) => x.text.includes(NAME_A))).toBe(true); // real names only after unmasking
  });

  // Finding 1.2: Try again after a failed extraction opens the Preview again and sends nothing by itself, even when
  // text was added after the failure.
  it('Try again after a failed extraction opens the Preview and sends nothing itself', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: 'The plot was sold in March.' }))]);
    const f = fakeFetch((url) => (url.endsWith('/v1/model')
      ? { status: 503, json: errorBody('upstream_timeout') }
      : { status: 404, json: errorBody('not_found') }));
    mount({ store, fetchImpl: f.impl });
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    expect(screen.getByRole('dialog')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    const phone = ['98765', '43210'].join(' ');
    const aadhaar = ['2345', '6789', '0123'].join(' ');
    fireEvent.change(bareFacts(), {
      target: { value: `The plot was sold in March. Client mobile ${phone}, Aadhaar ${aadhaar}.` },
    });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(1);
    // Both numbers are hidden in the text that would go, so nothing says they are not masked.
    const masked = screen.getByRole('region', { name: 'Masked text' }).textContent ?? '';
    expect(masked).toMatch(/Client mobile \[\[PARTY_\d+\]\], Aadhaar \[\[PARTY_\d+\]\]\./);
    expect(masked).not.toContain(phone);
    expect(masked).not.toContain(aadhaar);
    expect(screen.queryByText(/It is not masked/)).toBeNull();
  });

  it('hides a surname left in the facts through the register before sending', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = extractFetch();
    mount({ store, fetchImpl: f.impl });
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: `${NAME_A} was dismissed; Tandakar signed the order.` } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    expect(screen.getByText(/Part of a party's name is still visible: Tandakar\./)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    });
    expect(screen.queryByRole('button', { name: 'Hide Tandakar' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).not.toContain('Tandakar');
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 20));
    });
    const sent = f.calls.filter((c) => c.url.endsWith('/v1/model'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).not.toContain('Tandakar');
    expect(sent[0]!.body).toContain('[[PARTY_2]]');
    fireEvent.blur(screen.getAllByRole('tab')[0]!);
    await waitFor(() => expect(bodyOf(rows)?.parties.find((party) => party.id === 'p2')?.aliases).toContain('Tandakar'), { timeout: 5000 });
  });

  it('an empty party register never reaches fetch', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ parties: [], bareFacts: `${NAME_A} was dismissed.` }))]);
    const f = extractFetch();
    mount({ store, fetchImpl: f.impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const send = screen.getByRole('button', { name: 'Check what will be sent' }) as HTMLButtonElement;
    if (!send.disabled) {
      await act(async () => {
        fireEvent.click(send);
      });
      const confirm = screen.queryAllByRole('button', { name: 'Confirm and send' })[0] as
        HTMLButtonElement | undefined;
      if (confirm && !confirm.disabled) {
        await act(async () => {
          fireEvent.click(confirm);
          await new Promise((r) => setTimeout(r, 30));
        });
      }
    }
    expect(f.calls.filter((c) => c.url.includes('/v1/'))).toHaveLength(0);
  });

  it('takes the added facts line away when the advocate opens the Entry tab it names', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = extractFetch();
    mount({ store, fetchImpl: f.impl });
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: `${NAME_A} was dismissed on 3 March 2026.` } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText(/fact was added\. Open Check facts and dates to check it\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Check facts and dates' })).toBeTruthy();
    await act(async () => {
      // The Entry tab it names is the facts step of Brief now; the button opens it.
      fireEvent.click(screen.getByRole('button', { name: 'Open Check facts and dates' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByText(/fact was added/)).toBeNull();
  });
});

describe('MatterWorkspace: authorities and the download gate', () => {
  const DOC_TEXT = 'First paragraph of the invented judgment.\n\nA dismissal without notice is void.\n\nLast paragraph.';
  const PASSAGE = 'A dismissal without notice is void.';
  const start = DOC_TEXT.indexOf(PASSAGE);
  const PARA = 'The order is void for want of notice. {{cite:a1#ps1}}';
  const docMeta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court', date: '2001-01-01', citations: ['(2001) 1 INV 1'] };

  const authMatter = async (confirm: 'none' | 'current' | 'lapsed') => {
    const passageHash = await sha256Hex(contextText(PASSAGE));
    const m = matter({
      authorities: [{
        authority: { id: 'a1', ikDocId: '4242', title: docMeta.title, citation: '(2001) 1 INV 1', court: docMeta.court, date: '2001-01-01', fetchedAt: NOW },
        source: 'search', addedAt: NOW, passages: [{ id: 'ps1', start, end: start + PASSAGE.length, sha256: passageHash }],
      } as MatterBodyV1['authorities'][number]],
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'g1', text: PARA, factIds: [], basis: null }] }] } },
    });
    if (confirm !== 'none') {
      const paragraphHash = await sha256Hex(contextText(confirm === 'lapsed' ? 'An older wording. {{cite:a1#ps1}}' : PARA));
      const propositionHash = await sha256Hex(contextText(propositionFor(PARA, PARA.indexOf('{{cite'))));
      m.confirmations = [{ key: 'g1:a1#ps1:0', passageId: 'ps1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242',
        confirmedAt: NOW, paragraphHash, propositionHash, passageHash }];
    }
    return m;
  };
  const ikFetch = (status = 200) =>
    fakeFetch((url, body) => {
      if (status !== 200) return { status, json: errorBody('upstream_error') };
      if (url.endsWith('/v1/ik/search')) return { status: 200, json: { attribution, costMicroUsd: 1, permissions, hits: [] } };
      if (url.endsWith('/v1/ik/meta')) return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta } };
      if (url.endsWith('/v1/ik/doc')) return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta, text: DOC_TEXT } };
      if (url.endsWith('/v1/ik/fragment')) return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, fragments: [PASSAGE] } };
      if (url.endsWith('/v1/model')) {
        const req = body as { requestId: string };
        return { status: 200, json: { task: 'support_check', requestId: req.requestId, truncated: false, usage, drafts,
          output: { verdict: 'supports', reason: 'matches' } } };
      }
      return { status: 404, json: errorBody('not_found') };
    });
  const openAuthorities = async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
      await new Promise((r) => setTimeout(r, 200));
    });
  };
  const gateText = () => screen.getByRole('region', { name: 'Citation checks' }).textContent ?? '';

  /** The same one authority and passage, in a paragraph of the caller's choosing, with an optional confirmation. */
  const authMatterFor = async (para: string, confirmed?: string) => {
    const m = await authMatter('none');
    m.sections.grounds!.revisions[0]!.paragraphs[0]!.text = para;
    if (confirmed !== undefined) {
      const at = confirmed.indexOf('{{cite');
      m.confirmations = [{ key: 'g1:a1#ps1:0', passageId: 'ps1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242',
        confirmedAt: NOW, paragraphHash: await sha256Hex(contextText(confirmed)),
        propositionHash: await sha256Hex(contextText(propositionFor(confirmed, at))),
        passageHash: await sha256Hex(contextText(PASSAGE)) }];
    }
    return m;
  };

  // The three places a marker can stand: inside the sentence, after its full stop, and twice after it. The
  // proposition must be one string in each case, the one both the row shows and the confirmation hashes.
  const MARKER_SHAPES = [
    'The order is void {{cite:a1#ps1}} for want of notice.',
    'The order is void for want of notice. {{cite:a1#ps1}}',
    'The order is void for want of notice. {{cite:a1#ps1}} {{cite:a1#ps1}}',
  ];

  it('confirms a citation whatever the marker position, and the confirmation stays current', async () => {
    for (const para of MARKER_SHAPES) {
      cleanup();
      const { store } = fakeStore([record({ id: 'd1' }, await authMatterFor(para))]);
      mount({ store, fetchImpl: ikFetch().impl });
      // Opening the tab runs the free local checks by itself, so the rows are there before the confirm.
      await openAuthorities();
      const list = screen.getByRole('list', { name: 'Citation checks' });
      const expected = (para.match(/\{\{cite:/g) ?? []).length;
      await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(expected));
      await waitFor(() => expect(within(list).getAllByText(/^Overall: Found$/)).toHaveLength(expected));

      for (const button of within(list).getAllByRole('button', { name: 'Confirm' })) {
        await act(async () => {
          fireEvent.click(button);
          await new Promise((r) => setTimeout(r, 400));
        });
      }
      // The support check was never run, so the confirmation opens the gate only on the advocate's word: the checks
      // warn that support could not be checked and never read as passed.
      await waitFor(() => expect(gateText()).toContain('the app could not check whether the passage'), { timeout: 5000 });
      expect(gateText()).not.toContain('Citation checks passed');
      expect(screen.queryAllByText('Lapsed')).toHaveLength(0);
      // Still current after the checks and the fingerprints have been computed again from the same text.
      await act(async () => { await new Promise((r) => setTimeout(r, 800)); });
      expect(screen.queryAllByText('Lapsed')).toHaveLength(0);
      expect(screen.getAllByText('Confirmed')).toHaveLength(expected);
      expect(gateText()).toContain('the app could not check whether the passage');
    }
  }, 40_000);

  it('sends no support check that began before another device hid a word in its sentence', async () => {
    cleanup();
    const place = 'Zentapur school';
    const stored = await authMatterFor(`The order of the ${place} is void for want of notice. {{cite:a1#ps1}}`);
    const fake = fakeStore([record({ id: 'd1' }, stored)]);
    const f = ikFetch();
    const view = (storedVersions: string) => (
      <MatterWorkspace draftId="d1" store={fake.store} storedVersions={storedVersions} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001" fetchImpl={f.impl}
        now={() => NOW} newId={() => `id-${++idn}`} onRelayCall={() => undefined} onClose={() => undefined} />
    );
    const { rerender } = render(view('1'));
    await openAuthorities();
    // The free checks of the opened tab end first: a press while they run is refused, and then nothing would be tested.
    await waitFor(() => expect(screen.getByText(/^Overall: Found$/)).toBeTruthy(), { timeout: 10_000 });
    const press = () => screen.getByRole('button', { name: 'Check support' }) as HTMLButtonElement;
    await waitFor(() => expect(press().disabled).toBe(false), { timeout: 10_000 });
    // The run takes its names when it begins and then reads the passage's fingerprint; it is held there.
    let open = (): void => undefined;
    const wait = new Promise<void>((done) => { open = done; });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const held = vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (...args) => { await wait; return digest(...args); });
    try {
      await act(async () => { fireEvent.click(press()); });
      await waitFor(() => expect(held).toHaveBeenCalled(), { timeout: 10_000 });
      expect(press().disabled, 'the support check is running').toBe(true);
      // A sync stores a register that hides the place, and the editor takes it up while the run waits.
      const row = fake.rows.get('d1')!;
      fake.rows.set('d1', { ...row, meta: { ...row.meta, versions: { ...row.meta.versions, other: 1 } },
        body: { ...stored, parties: [...parties, { id: 'h9', role: 'other_person', order: 3, name: place, aliases: [], description: '', hidden: true }] } as unknown as DraftRecord['body'] });
      rerender(view('2'));
      await act(async () => { await new Promise((done) => setTimeout(done, 200)); });
      await act(async () => { open(); });
      // The run is over: the button can be pressed again.
      await waitFor(() => expect(press().disabled).toBe(false), { timeout: 10_000 });
    } finally {
      held.mockRestore();
    }
    expect(f.calls.filter((call) => call.url.endsWith('/v1/model'))).toHaveLength(0);
    for (const call of f.calls) expect(call.body).not.toContain('Zentapur');
  }, 60_000);

  it('lapses the confirmation when one word of that sentence changes', async () => {
    cleanup();
    const confirmed = 'The order is void for want of notice. {{cite:a1#ps1}}';
    const edited = 'The order is void for want of notice today. {{cite:a1#ps1}}';
    const { store } = fakeStore([record({ id: 'd1' }, await authMatterFor(edited, confirmed))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await openAuthorities();
    await waitFor(() => expect(screen.getAllByText('Lapsed').length).toBeGreaterThan(0));
    expect(gateText()).toContain('Download blocked');
  });

  it('a 502 on search says the answer could not be used, and never Not found', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = ikFetch(502);
    mount({ store, fetchImpl: f.impl });
    await openAuthorities();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Search Indian Kanoon'), { target: { value: 'dismissal without notice' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    // N5: the relay's own message is never shown. A service error is told in the advocate's words, and is never
    // dressed up as Not found.
    expect(screen.getAllByText('The answer that came back could not be used, so nothing was added to your list.')
      .length).toBeGreaterThan(0);
    expect(screen.queryByText(/Not found/)).toBeNull();
  });

  it('an unconfirmed occurrence blocks the download; Confirm stores confirmedAt with ids and hashes and opens it', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    const f = ikFetch();
    mount({ store, fetchImpl: f.impl });
    await openAuthorities();
    expect(gateText()).toContain('Download blocked');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(bodyOf(rows)?.confirmations ?? []).toHaveLength(1), { timeout: 5000 });
    // Support was never checked, so the open gate stands on the advocate's word and warns, never reads as passed.
    await waitFor(() => expect(gateText()).toContain('the app could not check whether the passage supports it'), { timeout: 5000 });
    expect(gateText()).not.toContain('Citation checks passed');
    const c = bodyOf(rows)?.confirmations ?? [];
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ key: 'g1:a1#ps1:0', passageId: 'ps1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242', confirmedAt: NOW });
    for (const h of [c[0]!.paragraphHash, c[0]!.propositionHash, c[0]!.passageHash]) expect(h).toMatch(/^[0-9a-f]{64}$/);
    for (const x of f.calls) for (const n of ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar']) expect(x.body).not.toContain(n);
  });

  it('a stored confirmation stays current when the missing judgment text is fetched again unchanged', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('current'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await openAuthorities();
    // Support was never checked: the stored confirmation stays current and the gate warns instead of reading passed.
    await waitFor(() => expect(gateText()).toContain('the app could not check whether the passage supports it'), { timeout: 5000 });
    expect(gateText()).not.toContain('Citation checks passed');
    await waitFor(() => expect(screen.queryByText('Lapsed')).toBeNull(), { timeout: 5000 });
  });

  it('a confirmation lapses when its paragraph was edited, and the gate blocks', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('lapsed'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await openAuthorities();
    // The state is decided once the stored hashes are compared; until then the row says so and the gate is shut.
    expect(gateText()).toContain('Download blocked');
    expect((await screen.findAllByText('Lapsed')).length).toBeGreaterThan(0);
    expect(gateText()).toContain('Download blocked');
  });

  it('fetches a judgment once per session and never stores its text', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    const f = ikFetch();
    mount({ store, fetchImpl: f.impl });
    await openAuthorities();
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(f.calls.filter((c) => c.url.endsWith('/v1/ik/doc')).length).toBeLessThanOrEqual(1);
    expect(JSON.stringify([...rows.values()])).not.toContain('First paragraph of the invented judgment');
  });

  // The preview says what it leaves out, and one call at a time, through the real workspace wiring.
  it('says in the preview which marked passage it left out, and the body carries no passage text', async () => {
    const m = await authMatterFor('The order is void for want of notice. {{cite:a1#ps1}}');
    // The section needs a confirmed fact to be generated (it cannot be drafted from an empty fact list).
    m.facts = [{ id: 'f1', text: 'Zorvan Quillfeather was dismissed.', source: 'bare_facts', status: 'confirmed',
      quote: null, createdAt: NOW }];
    const { store } = fakeStore([record({ id: 'd1' }, m)]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    // The Authorities tab was never opened, so this session holds no text for the marked passage.
    expect(panel.textContent).toContain('1 marked passage is not included because it has not been read in this session');
    expect(panel.querySelector('pre')?.textContent ?? '').not.toContain(PASSAGE);
  });

  it('disables "Confirm and send" with the reason while the facts are being read', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: `${NAME_A} was dismissed.`,
      facts: [{ id: 'f1', text: 'Zorvan Quillfeather was dismissed.', source: 'bare_facts', status: 'confirmed',
        quote: null, createdAt: NOW }] }))]);
    let release: (value: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => { release = resolve; });
    mount({ store, fetchImpl: (async () => held) as unknown as typeof fetch });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    expect(panel.textContent).toContain('The facts are being read out of the order');
    expect((screen.getAllByRole('button', { name: 'Confirm and send' })[0]! as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { release(new Response('{}', { status: 500 })); });
  });

  it('opens the authority from its navy citation on the paper, with "Back to Grounds ¶1" above the judgment', async () => {
    cleanup();
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    // "View citations" is the way from the draft to the citations it holds.
    expect(screen.getByRole('button', { name: 'View citations' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const link = within(sheet).getByRole('button', { name: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]' });
    expect(link.style.textDecoration).toBe('underline');
    await act(async () => {
      fireEvent.click(link);
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    // The judgment opens with its marked passage drawn as one mark.
    await waitFor(() => expect(document.querySelector('.mark-passage')?.textContent).toBe(PASSAGE));
    const back = screen.getByRole('button', { name: 'Back to Grounds ¶1' });
    await act(async () => {
      fireEvent.click(back);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
  });

  it('links a citation in a roman-numbered ground back to its paragraph number', async () => {
    cleanup();
    const m = await authMatter('none');
    m.groundsNumbering = 'roman';
    m.sections.grounds!.revisions[0]!.paragraphs = [
      { id: 'g1', text: 'Invented ground one.', factIds: [], basis: null },
      { id: 'g2', text: 'The order is void for want of notice. {{cite:a1#ps1}}', factIds: [], basis: null },
    ];
    const { store } = fakeStore([record({ id: 'd1' }, m)]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const link = within(sheet).getByRole('button', { name: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]' });
    await act(async () => {
      fireEvent.click(link);
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(screen.getByRole('button', { name: 'Back to Grounds ¶2' })).toBeTruthy();
  });

  it('shows the printed paragraph label when the numbering is not arabic', async () => {
    cleanup();
    const roman: CourtTemplate = {
      ...DEFAULT_TEMPLATE,
      numbering: { facts: { group: 'body', style: 'lower_roman' }, grounds: { group: 'body', style: 'lower_roman' } },
    };
    const m = await authMatter('none');
    m.sections.facts = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'f1', text: 'The facts are stated in the petition.', factIds: [], basis: null }] }] };
    const { store } = fakeStore([record({ id: 'd1' }, m)]);
    mount({ store, fetchImpl: ikFetch().impl, templates: [roman] });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const link = within(sheet).getByRole('button', { name: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]' });
    await act(async () => {
      fireEvent.click(link);
      await new Promise((r) => setTimeout(r, 200));
    });
    // Grounds follows the one fact in the same numbering group, so its paragraph is number 2 and not 1.
    expect(await screen.findByRole('button', { name: 'Back to Grounds ¶2' })).toBeTruthy();
  });

  it('on a phone the reading view holds one row: the two-part switch and Outline, with View citations in the outline sheet', async () => {
    cleanup();
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    // A phone opens the cards; the switch there is the one row above them.
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    const bar = document.querySelector('.paper-sheet__bar');
    expect(bar).not.toBeNull();
    expect(within(bar as HTMLElement).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Reading', 'Edit', 'Outline']);
    // No second switch above the paper, and no loose "View citations" link: it lives inside the outline sheet.
    expect(screen.getAllByRole('button', { name: 'Reading view' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'View citations' })).toBeNull();
    await act(async () => {
      fireEvent.click(within(bar as HTMLElement).getByRole('button', { name: 'Outline' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const dialog = within(screen.getByRole('dialog', { name: 'Outline' }));
    await act(async () => {
      fireEvent.click(dialog.getByRole('button', { name: 'View citations' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
  });

  it('opens the passage a citation cites, not the first marked one, and Back gives the focus to that citation', async () => {
    cleanup();
    const LAST = 'Last paragraph.';
    const m = await authMatter('none');
    const lastStart = DOC_TEXT.indexOf(LAST);
    m.authorities[0]!.passages.push({ id: 'ps2', start: lastStart, end: lastStart + LAST.length, sha256: await sha256Hex(contextText(LAST)) });
    m.sections.grounds!.revisions[0]!.paragraphs[0]!.text = 'The order is void for want of notice. {{cite:a1#ps2}}';
    const { store } = fakeStore([record({ id: 'd1' }, m)]);
    mount({ store, fetchImpl: ikFetch().impl });
    const scrolled: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) { scrolled.push(this); };
    try {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
        fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
        await new Promise((r) => setTimeout(r, 20));
      });
      fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
      const link = within(screen.getByRole('article', { name: 'Reading view' }))
        .getByRole('button', { name: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]' });
      await act(async () => {
        fireEvent.click(link);
        await new Promise((r) => setTimeout(r, 200));
      });
      await waitFor(() => expect(document.querySelectorAll('.mark-passage')).toHaveLength(2));
      await waitFor(() => expect(scrolled.some((el) => el.classList.contains('mark-passage'))).toBe(true));
      const marksScrolled = scrolled.filter((el) => el.classList.contains('mark-passage'));
      expect(marksScrolled.map((el) => el.textContent)).not.toContain(PASSAGE);
      expect(marksScrolled.at(-1)?.textContent).toBe(LAST);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Back to Grounds ¶1' }));
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
      const again = within(screen.getByRole('article', { name: 'Reading view' }))
        .getByRole('button', { name: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]' });
      expect(document.activeElement).toBe(again);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('"Edit paragraph" opens the editor in place on the paper, and Escape gives the focus back to that button', async () => {
    cleanup();
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    const sheet = () => screen.getByRole('article', { name: 'Reading view' });
    // Nothing is open on the paper until the advocate asks.
    expect(within(sheet()).queryByRole('textbox')).toBeNull();
    await act(async () => {
      fireEvent.click(within(sheet()).getByRole('button', { name: /^Edit paragraph/ }));
      await new Promise((r) => setTimeout(r, 20));
    });
    // The paper stays, and the editor stands in the paragraph's place on it, focused on the stored words.
    const box = within(sheet()).getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe(PARA);
    // One editor for the paragraph on the whole Draft screen: the hidden card holds none.
    expect(Array.from(document.querySelectorAll('textarea')).filter((el) => el.value === PARA)).toHaveLength(1);
    expect(within(sheet()).queryByRole('button', { name: /^Edit paragraph/ })).toBeNull();
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Escape' });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(within(sheet()).queryByRole('textbox')).toBeNull();
    const back = within(sheet()).getByRole('button', { name: /^Edit paragraph/ });
    expect(document.activeElement).toBe(back);
    // A later visit to the paper does not jump to that paragraph again.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    // Closed on the paper, it is closed on the card too.
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const later = within(sheet()).getByRole('button', { name: /^Edit paragraph/ });
    expect(document.activeElement).not.toBe(later);
  });

  it('carries an open editor and its typed words between the paper and the card, never mounting two', async () => {
    cleanup();
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const paragraphBoxes = () => screen.queryAllByRole('textbox', { name: 'Paragraph text' });
    const TYPED = 'My own words, typed on the card.';
    // Opened on the card in Edit sections, with words typed in it.
    fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Grounds' })).getByRole('button', { name: 'Edit' }));
    expect(paragraphBoxes()).toHaveLength(1);
    fireEvent.change(paragraphBoxes()[0]!, { target: { value: TYPED } });
    // The Reading view: the same editor, with the same words, now on the paper; the card's is closed.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(paragraphBoxes()).toHaveLength(1);
    const onPaper = within(screen.getByRole('article', { name: 'Reading view' }))
      .getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
    expect(onPaper.value).toBe(TYPED);
    expect(document.querySelectorAll('textarea[id]').length).toBe(new Set(Array.from(document.querySelectorAll('textarea'))
      .map((el) => el.id)).size);
    // The unsaved words are still known to the workspace after the hand-over: a change of stage asks about them.
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    // And back to the cards: the words come with it, one editor still.
    fireEvent.change(onPaper, { target: { value: `${TYPED} More.` } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole('article', { name: 'Reading view' })).toBeNull();
    expect(paragraphBoxes()).toHaveLength(1);
    expect((paragraphBoxes()[0] as HTMLTextAreaElement).value).toBe(`${TYPED} More.`);
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeTruthy();
    // Discarded, the words and the editor go, on the card and on the paper, and the stage changes.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    expect(paragraphBoxes()).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    expect(paragraphBoxes()).toHaveLength(0);
    expect(within(screen.getByRole('article', { name: 'Reading view' })).getAllByText(/The order is void/).length).toBeGreaterThan(0);
  });

  it('opens the Authorities stage from "View citations" in the Draft stage', async () => {
    cleanup();
    const { store } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'View citations' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    // Opened this way, the judgment has no way back to a paragraph above it.
    expect(screen.queryByRole('button', { name: /^Back to .*¶/ })).toBeNull();
  });
});

describe('MatterWorkspace: export and import (stage 4)', () => {
  const ZETA_STAGE2: CourtTemplate = { ...DEFAULT_TEMPLATE, id: 'tpl-zeta',
    annexure: { pattern: 'Zeta-{n}', style: DEFAULT_TEMPLATE.annexure.style } };
  const ZETA_PAPER = { A4: { widthMm: 201, heightMm: 287 }, legal: { widthMm: 207, heightMm: 341 } };
  const twips = (mm: number) => Math.round((mm / 25.4) * 1440);
  const IMPORTED = `${NAME_A} was dismissed by an invented order of 3 March 2026.`;

  const para = (id: string, text: string, basis: Paragraph['basis'] = 'records'): Paragraph => ({ id, text, factIds: [], basis });
  const section = (sectionId: SectionId, paragraphs: Paragraph[]) => ({
    sectionId, status: 'approved' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
  });
  const exportable = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => matter({
    templateId: 'tpl-zeta',
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench' },
    sections: {
      facts: section('facts', [para('f1', `${NAME_A} served the respondent for ten years.`)]),
      grounds: section('grounds', [para('g1', 'As stated in paragraph {{para:f1}}, the order is void.')]),
    },
    ...over,
  });

  let saved: { blob: Blob; url: string }[] = [];
  let clicks: { href: string; download: string }[] = [];
  let revoked: string[] = [];
  const urlStatics = { create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'), revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL') };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    saved = [];
    clicks = [];
    revoked = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { const url = `blob:fake-${saved.length + 1}`; saved.push({ blob, url }); return url; } });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: (url: string) => { revoked.push(url); } });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.getAttribute('href') ?? '', download: this.download });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
      if (d === undefined) Reflect.deleteProperty(URL, key);
      else Object.defineProperty(URL, key, d);
    }
  });

  const relay = () => fakeFetch(() => ({ status: 500, json: errorBody('internal') }));
  const open = async (body: MatterBodyV1, meta: Parameters<typeof record>[0] = {}) => {
    const s = fakeStore([record({ id: 'd1', title: 'Invented writ', ...meta }, body)]);
    const f = relay();
    const view = mount({ store: s.store, fetchImpl: f.impl, templates: [DEFAULT_TEMPLATE, ZETA_STAGE2] });
    await tick(20);
    return { ...s, f, view };
  };
  const goTab = async (name: string) => {
    fireEvent.click(screen.getByRole('tab', { name }));
    await tick(20);
  };
  const settle = async (rounds = 10) => {
    for (let n = 0; n < rounds; n++) await tick(50);
  };
  // The screen names its download "Download Word file" while nothing stands open, and "Download anyway" while
  // something does; the deliberate one asks once, and "Yes, download anyway" is the press that makes the file.
  const downloadButton = () => screen.getByRole('button', { name: /^(Download Word file|Download anyway)$/ }) as HTMLButtonElement;
  // The shorter check screen offers "Download Word file" when nothing stands open, and "Download anyway" with one
  // confirm while open points stand. A test names the control its state must show.
  const openPointsButton = (): HTMLButtonElement => {
    expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull();
    return screen.getByRole('button', { name: 'Download anyway' }) as HTMLButtonElement;
  };
  const clickDownload = async () => {
    const button = openPointsButton();
    expect(button.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(button);
    });
    const ask = screen.getByRole('region', { name: 'Download anyway?' });
    expect(within(ask).getByText('This paper still stands open:')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }));
    });
    const yes = screen.queryByRole('button', { name: 'Yes, download anyway' });
    if (yes !== null) {
      await act(async () => {
        fireEvent.click(yes);
      });
    }
    await settle();
  };
  const openPagePanel = () => {
    const fold = screen.queryByRole('button', { name: 'More checks and settings', hidden: true });
    if (fold !== null && fold.getAttribute('aria-expanded') === 'false') fireEvent.click(fold);
    const button = screen.getByRole('button', { name: 'Page settings of this draft' });
    if (button.getAttribute('aria-expanded') === 'false') fireEvent.click(button);
  };
  const pageMargins = async (): Promise<string> => {
    const xml = await documentXml(saved[0]!.blob);
    return /<w:pgMar[^/]*\/>/.exec(xml)?.[0] ?? '';
  };
  const blobBytes = (b: Blob): Promise<Uint8Array> => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsArrayBuffer(b);
  });
  const inflate = async (b: Uint8Array): Promise<Uint8Array> => {
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter();
    void w.write(new Uint8Array(b));
    void w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  };
  const documentXml = async (blob: Blob): Promise<string> => {
    let bytes: Uint8Array | null = null;
    await act(async () => {
      bytes = await readZipEntry(await blobBytes(blob), 'word/document.xml', inflate);
    });
    expect(bytes).not.toBeNull();
    return new TextDecoder().decode(bytes!);
  };
  const paragraphTexts = (xml: string): string[] =>
    [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(''));
  const relayCalls = (f: { calls: Call[] }) => f.calls.filter((c) => c.url.includes('/v1/'));
  const pageText = () => document.body.textContent ?? '';
  const storedText = (rows: Map<string, DraftRecord>) => JSON.stringify([...rows.values()].map((r) => r.body));
  const flushEdits = async () => {
    fireEvent.blur(screen.getAllByRole('tab')[0]!);
    await tick(2000);
  };

  it('offers the four stages, and the Import panel under Upload the order in the order step', async () => {
    await open(exportable());
    for (const t of ['Brief', 'Draft', 'Authorities', 'Check and download']) expect(screen.getByRole('tab', { name: t })).toBeTruthy();
    // The Import panel sits under "Upload the order" in the order box of the order step: pressing it reveals the panel.
    fireEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    expect(screen.getByRole('region', { name: 'Import text' })).toBeTruthy();
    expect(screen.getByLabelText('Paste text')).toBeTruthy();
  });

  it('exports a .docx from the draft template: labels and cross references agree, the file name stays local, no relay call', async () => {
    const { f } = await open(exportable());
    await goTab('Check and download');
    // the template shown is the draft's own (made-up) one, with its revision, in the one sentence on the layout
    expect(pageText()).toContain('The layout "Zeta format (made up)" (revision 7) has not been confirmed by an advocate yet.');
    const fileName = exportFileName('Invented writ', 'petition', NOW.slice(0, 10));
    expect(pageText()).toContain(fileName);
    expect(openPointsButton().disabled).toBe(false);
    await clickDownload();

    expect(saved).toHaveLength(1);
    expect(saved[0]!.blob.type).toBe(DOCX_MIME);
    expect(clicks).toEqual([{ href: saved[0]!.url, download: fileName }]);
    expect(revoked).toEqual([saved[0]!.url]);

    const xml = await documentXml(saved[0]!.blob);
    const paras = paragraphTexts(xml);
    expect(paras.some((p) => p.includes('ZETA FACTS HEADING'))).toBe(true);
    const g1 = paras.find((p) => p.includes('the order is void')) ?? '';
    const label = /As stated in paragraph (.+), the order is void\./.exec(g1)?.[1] ?? '';
    expect(label.trim()).not.toBe('');
    expect(label).not.toContain('{{');
    const f1 = paras.find((p) => p.includes('served the respondent for ten years')) ?? '';
    expect(f1.startsWith(label)).toBe(true);
    expect(xml).not.toMatch(/\{\{(para|cite):/);
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${twips(ZETA_PAPER.A4.widthMm)}"`));

    expect(relayCalls(f)).toHaveLength(0);
    for (const c of f.calls) expect(c.body).not.toContain(fileName);
  });

  it('keeps the paper choice in DraftMeta, across tabs, and the file uses it', async () => {
    const { rows } = await open(exportable(), { paperSize: 'A4' });
    await goTab('Check and download');
    fireEvent.change(screen.getByLabelText('Paper size'), { target: { value: 'legal' } });
    await tick(20);
    await flushEdits();
    expect(rows.get('d1')?.meta.paperSize).toBe('legal');
    expect(rows.size).toBe(1);
    await goTab('Brief');
    await goTab('Check and download');
    expect((screen.getByLabelText('Paper size') as HTMLSelectElement).value).toBe('legal');
    await clickDownload();
    expect(saved).toHaveLength(1);
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${twips(ZETA_PAPER.legal.widthMm)}"`));
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:h="${twips(ZETA_PAPER.legal.heightMm)}"`));
  });

  // Review n21 (M2): the margin write flushes the pending body edit first, and that save moves storedVersions; the
  // reload it starts must not put the older stored margins back over the ones just typed, and the stored record is
  // republished to the screen and the drafts list.
  it('keeps the margins typed here when the flush sets off a reload, and republishes the stored record', async () => {
    const fake = fakeStore([record({ id: 'd1', title: 'Invented writ' }, exportable())]);
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => { release = done; });
    let hold = true;
    const store: DraftStore = {
      ...fake.store,
      replaceIf: vi.fn(async (id, expected, next) => {
        if (hold && next.meta.marginsByDoc !== undefined) { hold = false; await held; }
        return fake.store.replaceIf(id, expected, next);
      }),
    };
    const versions = (): string => JSON.stringify(fake.rows.get('d1')?.meta.versions ?? {});
    const onStored = vi.fn();
    const view = (v: string) => (
      <MatterWorkspace draftId="d1" store={store} storedVersions={v} onStored={onStored} deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE, ZETA_STAGE2]} relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'} accountKey="sub-0001" fetchImpl={relay().impl}
        now={() => NOW} newId={() => 'id-x'} onRelayCall={() => undefined} onClose={() => undefined} />
    );
    const { rerender } = render(view(versions()));
    await tick(20);
    await goTab('Check and download');
    const top = (): HTMLInputElement => {
      const el = screen.getAllByLabelText('Top').find((node) => node.tagName === 'INPUT');
      if (el === undefined) throw new Error('no Top margin field');
      return el as HTMLInputElement;
    };
    fireEvent.change(top(), { target: { value: '1.2' } });
    // The margin write is held in the store while the drafts list reports the save the flush just made.
    await tick(20);
    rerender(view('{"device-test-1":2}'));
    await tick(20);
    // The typed margin is still on the screen, not the older stored value the reload read.
    expect(top().value).toBe('1.2');
    release();
    await tick(50);
    expect(fake.rows.get('d1')?.meta.marginsByDoc?.petition?.topIn).toBe(1.2);
    expect(top().value).toBe('1.2');
    expect(onStored).toHaveBeenCalled();
  });

  it('the page settings panel reads the margins kept in DraftMeta as this draft own values', async () => {
    await open(exportable(), { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    expect(screen.queryByText('This draft prints with the standard values.')).toBeNull();
    expect(screen.getByText('This draft prints with the standard values and the changes made here.')).toBeInTheDocument();
    expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('30.48');
  });

  it('a margin edited in the page settings panel updates the DraftMeta override and the exported file', async () => {
    const { rows } = await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    fireEvent.change(top, { target: { value: '50.8' } });
    fireEvent.blur(top);
    await settle();
    expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('50.8');
    expect(rows.get('d1')?.meta.marginsByDoc?.petition?.topIn).toBe(2);
    await clickDownload();
    expect(saved).toHaveLength(1);
    const xml = await documentXml(saved[0]!.blob);
    const pgMar = /<w:pgMar[^/]*\/>/.exec(xml)?.[0] ?? '';
    expect(pgMar).toContain(`w:top="${twips(50.8)}"`);
  });

  it('Back to the standard values clears the DraftMeta override and the page settings', async () => {
    const { rows } = await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    fireEvent.click(screen.getByRole('button', { name: 'Back to the standard values' }));
    await settle();
    expect(screen.getByText('This draft prints with the standard values.')).toBeInTheDocument();
    expect(screen.queryByText('This draft prints with the standard values and the changes made here.')).toBeNull();
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toBeUndefined();
    expect((rows.get('d1')?.body as Record<string, unknown>).pageSettings).toBeUndefined();
    await clickDownload();
    expect(saved).toHaveLength(1);
    const pgMar = await pageMargins();
    expect(pgMar).toContain(`w:top="${twips(38.1)}"`);
    expect(pgMar).toContain(`w:bottom="${twips(25.4)}"`);
    expect(pgMar).toContain(`w:left="${twips(44.45)}"`);
    expect(pgMar).toContain(`w:right="${twips(12.7)}"`);
  });

  it('editing the petition margin in the panel keeps the stay application on its own values', async () => {
    const { rows } = await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    fireEvent.change(top, { target: { value: '50.8' } });
    fireEvent.blur(top);
    await settle();
    const docSelect = screen.getAllByLabelText('Document')
      .find((el) => el.tagName === 'SELECT' && [...(el as HTMLSelectElement).options].some((o) => o.value === 'stay'));
    if (docSelect === undefined) throw new Error('no document select');
    fireEvent.change(docSelect, { target: { value: 'stay' } });
    await settle();
    expect(screen.getByText('This draft prints with the standard values.')).toBeInTheDocument();
    expect(screen.queryByText('This draft prints with the standard values and the changes made here.')).toBeNull();
    const stayTop = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    expect(stayTop.value).toBe('');
    expect(stayTop.placeholder).toBe('38.1');
    expect(rows.get('d1')?.meta.marginsByDoc?.stay).toBeUndefined();
  });

  it('clearing a margin field sets that side to the standard value in the panel, DraftMeta and exported file', async () => {
    const { rows } = await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1.5, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    const bottom = screen.getByLabelText('Bottom margin (mm)') as HTMLInputElement;
    expect(bottom.value).toBe('38.1');
    fireEvent.change(bottom, { target: { value: '' } });
    fireEvent.blur(bottom);
    await settle();
    expect((screen.getByLabelText('Bottom margin (mm)') as HTMLInputElement).value).toBe('25.4');
    expect(rows.get('d1')?.meta.marginsByDoc?.petition?.bottomIn).toBe(1);
    await clickDownload();
    expect(saved).toHaveLength(1);
    expect(await pageMargins()).toContain(`w:bottom="${twips(25.4)}"`);
  });

  it('an out-of-range margin typed after a cleared field keeps the standard value the clear stored', async () => {
    const { rows } = await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    fireEvent.change(top, { target: { value: '' } });
    fireEvent.change(top, { target: { value: '80' } });
    fireEvent.blur(top);
    await settle();
    expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('38.1');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter 0.25 to 3 inches.');
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual({
      topIn: 1.5, bottomIn: 1, leftIn: 1, rightIn: 1,
    });
    await clickDownload();
    expect(saved).toHaveLength(1);
    expect(await pageMargins()).toContain(`w:top="${twips(38.1)}"`);
  });

  it('a typed margin outside 0.25 to 3 in keeps the previous valid DraftMeta override', async () => {
    const { rows } = await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    openPagePanel();
    const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    fireEvent.change(top, { target: { value: '80' } });
    fireEvent.blur(top);
    await settle();
    expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('30.48');
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual({
      topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1,
    });
    await clickDownload();
    expect(saved).toHaveLength(1);
    const pgMar = await pageMargins();
    expect(pgMar).toContain(`w:top="${twips(30.48)}"`);
    expect(pgMar).toContain(`w:left="${twips(25.4)}"`);
  });

  it('the page settings panel opens by default when the draft own margins are in DraftMeta', async () => {
    await open(exportable(), { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
    await goTab('Check and download');
    fireEvent.click(screen.getByRole('button', { name: 'More checks and settings' }));
    const button = screen.getByRole('button', { name: 'Page settings of this draft' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('30.48');
  });

  it.each(['80', '5'])('a typed margin of %s mm outside 0.25 to 3 in says why beside the field and keeps the override',
    async (typed) => {
      const { rows } = await open(exportable(),
        { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
      await goTab('Check and download');
      openPagePanel();
      const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
      fireEvent.change(top, { target: { value: typed } });
      fireEvent.blur(top);
      await settle();
      expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('30.48');
      expect(screen.getByRole('alert')).toHaveTextContent('Enter 0.25 to 3 inches.');
      expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual({
        topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1,
      });
    });

  it.each([['8', '80'], ['76', '76.5']])(
    'typing a margin out of range one character at a time (%s then %s) keeps the previous DraftMeta override and says why',
    async (first, second) => {
      const { rows } = await open(exportable(),
        { marginsByDoc: { petition: { topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1 } } });
      await goTab('Check and download');
      openPagePanel();
      const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
      fireEvent.change(top, { target: { value: first } });
      fireEvent.change(top, { target: { value: second } });
      fireEvent.blur(top);
      await settle();
      expect((screen.getByLabelText('Top margin (mm)') as HTMLInputElement).value).toBe('30.48');
      expect(screen.getByRole('alert')).toHaveTextContent('Enter 0.25 to 3 inches.');
      expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual({
        topIn: 1.2, bottomIn: 1, leftIn: 1, rightIn: 1,
      });
      await clickDownload();
      expect(saved).toHaveLength(1);
      expect(await pageMargins()).toContain(`w:top="${twips(30.48)}"`);
    });

  it('keeps a body page settings margin of 5 mm or 80 mm without a range alarm when there is no DraftMeta override', async () => {
    await open(exportable({
      pageSettings: { kind: 'arzi-draft-page', version: 1, setId: null, setName: null, fromSet: {}, own: { topMm: 5 } },
    } as unknown as Partial<MatterBodyV1>));
    await goTab('Check and download');
    openPagePanel();
    const top = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    expect(top.value).toBe('5');
    expect(top).toHaveAttribute('aria-invalid', 'false');
    expect(document.getElementById(`${top.id}-problem`)).toBeNull();
    fireEvent.change(top, { target: { value: '80' } });
    fireEvent.blur(top);
    await settle();
    const after = screen.getByLabelText('Top margin (mm)') as HTMLInputElement;
    expect(after.value).toBe('80');
    expect(after).toHaveAttribute('aria-invalid', 'false');
    expect(document.getElementById(`${after.id}-problem`)).toBeNull();
  });

  it('the page settings panel stays folded when the DraftMeta override equals the standard values', async () => {
    await open(exportable(),
      { marginsByDoc: { petition: { topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 } } });
    await goTab('Check and download');
    fireEvent.click(screen.getByRole('button', { name: 'More checks and settings' }));
    const button = screen.getByRole('button', { name: 'Page settings of this draft' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  // Review n21 (M3): a stored margin outside 0.25 to 3 in is named on the petition/stay export screen too, as it is
  // on the document type screens, never silently dropped.
  it('names a stored margin outside 0.25 to 3 in on the petition export screen', async () => {
    await open(exportable(), { margins: { topIn: 3.15, bottomIn: 1, leftIn: 1, rightIn: 1 } });
    await goTab('Check and download');
    expect(screen.getAllByText('A saved margin of 3.15 in was outside 0.25 to 3 in, so the court default is used.').length)
      .toBeGreaterThan(0);
  });

  it('a stored legacy document with paperSize A4 stays on A4 through the shipped template and export', async () => {
    // A real stored record always carries a valid paperSize ('A4' or 'legal'); a draft made before the legal
    // default keeps the A4 it stored, through the shipped template and the real export path.
    const legacy = exportable({ templateId: DEFAULT_TEMPLATE.id });
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented legacy writ', paperSize: 'A4' }, legacy)]);
    const f = relay();
    mount({ store, fetchImpl: f.impl, templates: [DEFAULT_TEMPLATE, ZETA_STAGE2] });
    await tick(20);
    await goTab('Check and download');
    expect((screen.getByLabelText('Paper size') as HTMLSelectElement).value).toBe('A4');
    expect(pageText()).not.toContain('Zeta format (made up)');
    await clickDownload();
    expect(saved).toHaveLength(1);
    expect(rows.get('d1')?.meta.paperSize).toBe('A4');
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${twips(210)}"`));
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:h="${twips(297)}"`));
  });

  it('an unconfirmed citation blocks the download: no file, no URL, no click, no relay call', async () => {
    const body = exportable({
      authorities: [{
        authority: { id: 'a1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk', citation: '(2001) 1 INV 1',
          court: 'Invented High Court', date: '2001-01-01', fetchedAt: NOW },
        source: 'search', addedAt: NOW, passages: [{ id: 'ps1', start: 0, end: 10, sha256: '0'.repeat(64) }],
      } as MatterBodyV1['authorities'][number]],
      sections: {
        facts: section('facts', [para('f1', `${NAME_A} served the respondent for ten years.`)]),
        grounds: section('grounds', [para('g1', 'The order is void for want of notice. {{cite:a1#ps1}}')]),
      },
    });
    const { f } = await open(body);
    await goTab('Check and download');
    expect(pageText()).toContain(messageFor('citations'));
    expect(downloadButton().disabled).toBe(true);
    await act(async () => { fireEvent.click(downloadButton()); });
    expect(saved).toHaveLength(0);
    expect(clicks).toHaveLength(0);
    expect(relayCalls(f)).toHaveLength(0);
  });

  it('an unknown templateId opens with the default template and a fallback warning, never a blocked draft', async () => {
    await open(exportable({ templateId: 'tpl-gone', bareFacts: 'Restored from an invented backup.' }));
    expect(bareFacts().value).toBe('Restored from an invented backup.');
    await goTab('Check and download');
    expect(pageText()).toContain(messageFor('template_fallback'));
    expect(pageText()).not.toContain('Zeta format (made up)');
    expect(openPointsButton().disabled).toBe(false);
    await clickDownload();
    expect(saved).toHaveLength(1);
  });

  it('pasted text stays pending (not stored, export blocked) until kept; kept text is stored, locally only', async () => {
    const { rows, f } = await open(exportable());
    fireEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    fireEvent.change(screen.getByLabelText('Paste text'), { target: { value: IMPORTED } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Import pasted text' }));
    });
    await settle();
    expect(pageText()).toContain(messageFor('imported'));
    expect(screen.getByRole('button', { name: 'Keep imported text' })).toBeTruthy();
    await flushEdits();
    expect(storedText(rows)).not.toContain('invented order of 3 March 2026');

    await goTab('Check and download');
    expect(pageText()).toContain('Press "Keep imported text"');
    expect(pageText()).not.toContain(messageFor('import_pending'));
    expect(downloadButton().disabled).toBe(true);

    await goTab('Brief');   // nothing lost between tabs: the question is still open
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Keep imported text' }));
    });
    await settle();
    await flushEdits();
    expect(storedText(rows)).toContain('invented order of 3 March 2026');
    expect(screen.queryByRole('button', { name: 'Keep imported text' })).toBeNull();

    await goTab('Check and download');
    expect(openPointsButton().disabled).toBe(false);
    expect(relayCalls(f)).toHaveLength(0);
  });

  it('discarding pending text leaves the draft as it was and clears the block', async () => {
    const { rows } = await open(exportable({ bareFacts: 'Typed before the import.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    fireEvent.change(screen.getByLabelText('Paste text'), { target: { value: IMPORTED } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Import pasted text' }));
    });
    await settle();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Discard imported text' }));
    });
    await settle();
    await flushEdits();
    expect(storedText(rows)).not.toContain('invented order of 3 March 2026');
    expect(bareFacts().value).toBe('Typed before the import.');
    expect(screen.queryByRole('button', { name: 'Keep imported text' })).toBeNull();
    await goTab('Check and download');
    expect(pageText()).not.toContain(messageFor('import_pending'));
    expect(pageText()).not.toContain('Press "Keep imported text"');
    expect(openPointsButton().disabled).toBe(false);
  });

  it('reads a typed .docx (deflated, as Word writes it) in the browser and keeps it on request', async () => {
    const enc = new TextEncoder();
    const xml = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
      + '<w:p><w:r><w:t>Invented docx paragraph about the order.</w:t></w:r></w:p></w:body></w:document>';
    const name = enc.encode('word/document.xml');
    const plain = enc.encode(xml);
    const cs = new CompressionStream('deflate-raw');
    const cw = cs.writable.getWriter();
    void cw.write(new Uint8Array(plain));
    void cw.close();
    const packed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    const local = new Uint8Array(30 + name.length + packed.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, 8, true); lv.setUint32(14, crc32(plain), true);
    lv.setUint32(18, packed.length, true); lv.setUint32(22, plain.length, true); lv.setUint16(26, name.length, true);
    local.set(name, 30); local.set(packed, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(10, 8, true);
    cv.setUint32(16, crc32(plain), true); cv.setUint32(20, packed.length, true); cv.setUint32(24, plain.length, true);
    cv.setUint16(28, name.length, true); central.set(name, 46);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true);
    ev.setUint32(12, central.length, true); ev.setUint32(16, local.length, true);
    const file = new File([local, central, end], 'invented-order.docx',
      { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });

    const { rows, f } = await open(exportable());
    fireEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [file] } });
    });
    // The browser unpacks the file on its own time, which the fake clock does not move.
    for (let n = 0; n < 400 && !pageText().includes(messageFor('imported')); n += 1) {
      await act(async () => { await new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); }); });
      await tick(5);
    }
    expect(pageText()).toContain(messageFor('imported'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Keep imported text' }));
    });
    await settle();
    await flushEdits();
    expect(storedText(rows)).toContain('Invented docx paragraph about the order.');
    expect(storedText(rows)).not.toContain('invented-order.docx');   // the file name stays out of the draft
    expect(relayCalls(f)).toHaveLength(0);
  });

  it('shows a typed document-type answer in the Export document-details list', async () => {
    await open(matter({
      docTypeId: 'writ_rejoinder_affidavit',
      docAnswers: { new_facts: 'Invented new fact raised in the counter affidavit' },
    }));
    await goTab('Check and download');
    const details = screen.getAllByRole('region', { name: 'Document type' })
      .find((one) => one.tagName === 'SECTION' && within(one).queryByText('Does the counter affidavit raise any new fact that must be answered?') !== null);
    expect(details).toBeDefined();
    expect(within(details as HTMLElement).getByText('Invented new fact raised in the counter affidavit')).toBeInTheDocument();
  });

  it('typed text survives a visit to the Export tab, in the facts and in the paste box', async () => {
    await open(exportable());
    fireEvent.change(bareFacts(), { target: { value: 'Typed, not yet saved.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    fireEvent.change(screen.getByLabelText('Paste text'), { target: { value: 'Pasted, not yet imported.' } });
    await goTab('Check and download');
    await goTab('Brief');
    expect(bareFacts().value).toBe('Typed, not yet saved.');
    expect((screen.getByLabelText('Paste text') as HTMLTextAreaElement).value).toBe('Pasted, not yet imported.');
  });
});

describe('MatterWorkspace: the account it was opened with', () => {
  const b64 = (value: unknown): string => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const idTokenFor = (sub: string): string => `${b64({ alg: 'none' })}.${b64({ sub })}.signature`;

  const extractAnswer = () =>
    fakeFetch((url, body) => {
      const req = body as { requestId: string };
      return { status: 200, json: { task: 'extract', requestId: req.requestId, truncated: false, usage, drafts,
        output: { facts: [], chronology: [], questions: [] } } };
    });

  it('sends nothing when the session now belongs to another account', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: `${NAME_A} was dismissed.` }))]);
    const f = extractAnswer();
    mount({ store, fetchImpl: f.impl, token: idTokenFor('sub-0002'), accountKey: 'sub-0001' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(f.calls.filter((c) => c.url.includes('/v1/'))).toHaveLength(0);
    expect(screen.getAllByText(/Sign in again/).length).toBeGreaterThan(0);
  });

  it('writes nothing when the answer arrives after the workspace closed', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: `${NAME_A} was dismissed.` }))]);
    let release: (value: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const fetchImpl = (async () => held) as unknown as typeof fetch;
    const view = mount({ store, fetchImpl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 20));
    });
    view.unmount();
    await act(async () => {
      release(new Response(JSON.stringify({ task: 'extract', requestId: 'r1', truncated: false, usage, drafts,
        output: { facts: [{ text: 'A fact typed by the model.', quote: 'A fact typed by the model.' }], chronology: [], questions: [] } }),
      { status: 200, headers: { 'content-type': 'application/json' } }));
      await new Promise((r) => setTimeout(r, 50));
    });
    const stored = rows.get('d1')!.body as MatterBodyV1;
    expect(stored.facts).toHaveLength(0);
  });
});

describe('MatterWorkspace: the tab list follows the keyboard rules', () => {
  it('moves with the arrow keys, Home and End, and keeps one tab stop', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter())]);
    mount({ store });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const list = screen.getByRole('tablist', { name: 'Workspace' });
    const brief = screen.getByRole('tab', { name: 'Brief' });
    expect(brief.getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(list, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Check and download' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Check and download' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('MatterWorkspace: a section is previewed before it is sent', () => {
  const sectionFetch = () => fakeFetch((url, body) => {
    const req = body as { requestId: string; task: string };
    return { status: 200, json: { task: req.task, requestId: req.requestId, truncated: false, usage, drafts,
      output: { paragraphs: [{ id: 'mp1', text: 'A paragraph grounded in the confirmed fact.', factIds: ['f1'] }], questions: [] } } };
  });

  const withFact = () => matter({
    bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
    facts: [{ id: 'f1', text: 'Zorvan Quillfeather was dismissed on 3 March 2026.', source: 'bare_facts' as const,
      status: 'confirmed' as const, quote: null, createdAt: NOW }],
  });

  const openSections = async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
  };

  it('Generate shows the exact body, sends nothing, and Confirm and send sends that body', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, withFact())]);
    const f = sectionFetch();
    mount({ store, fetchImpl: f.impl });
    await openSections();

    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    const shown = panel.querySelector('pre')?.textContent ?? '';
    expect(shown.length).toBeGreaterThan(0);
    expect(f.calls).toHaveLength(0);
    for (const name of ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar']) expect(shown).not.toContain(name);

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 30));
    });
    const sent = f.calls.filter((c) => c.url.endsWith('/v1/model'));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toBe(shown); // exactly the body the advocate saw, byte for byte
  });

  it('Cancel sends nothing', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, withFact())]);
    const f = sectionFetch();
    mount({ store, fetchImpl: f.impl });
    await openSections();
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole('region', { name: 'What will be sent' })).toBeNull();
    expect(f.calls).toHaveLength(0);
  });

  it('a change of the matter after the preview makes it out of date and needs a new one', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, withFact())]);
    const f = sectionFetch();
    mount({ store, fetchImpl: f.impl });
    await openSections();
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: `${NAME_A} was dismissed and later reinstated.` } });
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByText(/changed after this preview/)).toBeTruthy();
    const confirm = screen.getAllByRole('button', { name: 'Confirm and send' })[0]! as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Make the preview again' })).toBeTruthy();
    expect(f.calls).toHaveLength(0);
  });
});

describe('MatterWorkspace: typing while a call runs is never replaced', () => {
  it('keeps the typed facts on screen and in the store when the extraction answer lands later', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: `${NAME_A} was dismissed.` }))]);
    let release: (value: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => {
      release = resolve;
    });
    let requestId = '';
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      requestId = (JSON.parse(String(init?.body)) as { requestId: string }).requestId;
      return held;
    }) as unknown as typeof fetch;
    mount({ store, fetchImpl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 20));
    });

    // Typing in Entry while the extraction is open.
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    const typed = `${NAME_A} was dismissed. ${NAME_B} signed the order.`;
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: typed } });
      await new Promise((r) => setTimeout(r, 20));
    });

    await act(async () => {
      release(new Response(JSON.stringify({ task: 'extract', requestId, truncated: false, usage, drafts,
        output: { facts: [{ text: '[[PARTY_1]] was dismissed.', quote: '[[PARTY_1]] was dismissed.' }], chronology: [], questions: [] } }),
      { status: 200, headers: { 'content-type': 'application/json' } }));
    });

    await waitFor(() => {
      expect(bodyOf(rows)?.bareFacts).toBe(typed);
      expect(bodyOf(rows)?.facts.map((row) => row.text)).toEqual(['Zorvan Quillfeather was dismissed.']);
    }, { timeout: 5000 });
    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe(typed);
  });
});

// Choosing Not set on a paragraph stores null, never an empty text: the download gate then sees no basis, the card
// shows the gap, and the draft opens again.
describe('MatterWorkspace: the basis can be cleared back to not set', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('stores null when the affidavit paragraph basis is set to Not set', async () => {
    const affidavit = {
      sectionId: 'affidavit' as const, status: 'approved' as const, currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'a1', text: 'I am the petitioner.', factIds: [], basis: 'records' as const }] }],
    };
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter({ sections: { affidavit } }))]);
    mount({ store });
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    const card = within(screen.getByRole('region', { name: 'Affidavit' }));
    fireEvent.change(card.getByRole('combobox', { name: 'Basis of verification' }), { target: { value: '' } });
    await tick(2000);
    expect(bodyOf(rows)?.sections.affidavit?.revisions[0]?.paragraphs[0]?.basis).toBeNull();
  });
});

// Finding 5: a fact removed (or changed) must mark every section whose paragraphs in force rest on it, or an
// approved section is left approved on text that no longer has its fact behind it.
describe('MatterWorkspace: a fact removed or changed marks the sections that rest on it (finding 5)', () => {
  const fact = (id: string, text: string): Fact =>
    ({ id, text, source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW });
  const grounds = {
    sectionId: 'grounds' as const, status: 'approved' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'Because the notice was served by hand.', factIds: ['fa1'], basis: null }] }],
  };
  const open = async (body: MatterBodyV1) => {
    const s = fakeStore([record({ id: 'd1' }, body)]);
    mount({ store: s.store });
    await tick(20);
    return s;
  };
  const goTab = async (name: string) => {
    fireEvent.click(screen.getByRole('tab', { name }));
    await tick(20);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('deleting the only fact behind an approved section marks it stale, with the reason', async () => {
    await open(matter({ facts: [fact('fa1', 'The notice was delivered on Tuesday.')], sections: { grounds } }));
    await goTab('Draft');
    expect(within(screen.getByRole('region', { name: 'Grounds' })).getByRole('button', { name: 'Approved' })).toBeTruthy();

    await goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the facts step is already shown.
    expect(screen.getByRole('button', { name: /^Check facts and dates/ }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(screen.getByRole('region', { name: 'Facts' })).getByRole('button', { name: 'Delete' }));
    await tick(20);

    await goTab('Draft');
    const card = within(screen.getByRole('region', { name: 'Grounds' }));
    expect(card.getByText('Stale')).toBeTruthy();
    expect(card.getByText('a fact changed')).toBeTruthy();
  });

  it('changing the text of that fact also marks it stale', async () => {
    await open(matter({ facts: [fact('fa1', 'The notice was delivered on Tuesday.')], sections: { grounds } }));
    await goTab('Draft');
    expect(screen.queryByText('Stale')).toBeNull();

    await goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the facts step is already shown.
    expect(screen.getByRole('button', { name: /^Check facts and dates/ }).getAttribute('aria-expanded')).toBe('true');
    const box = within(screen.getByRole('region', { name: 'Facts' })).getByLabelText('Fact') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'The notice was delivered by hand.' } });
    await tick(20);

    await goTab('Draft');
    expect(within(screen.getByRole('region', { name: 'Grounds' })).getByText('Stale')).toBeTruthy();
  });

  it('deleting a fact no section rests on leaves the approved section approved', async () => {
    await open(matter({ facts: [fact('fa1', 'A fact in the grounds.'), fact('fa2', 'A fact nothing rests on.')],
      sections: { grounds } }));
    await goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the facts step is already shown.
    expect(screen.getByRole('button', { name: /^Check facts and dates/ }).getAttribute('aria-expanded')).toBe('true');
    const rows = within(screen.getByRole('region', { name: 'Facts' })).getAllByLabelText('Fact') as HTMLTextAreaElement[];
    expect(rows).toHaveLength(2);
    fireEvent.click(within(rows[1]!.closest('li') as HTMLElement).getByRole('button', { name: 'Delete' }));
    await tick(20);

    await goTab('Draft');
    expect(screen.queryByText('Stale')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Grounds' })).getByRole('button', { name: 'Approved' })).toBeTruthy();
  });

  it('writes the empty fact list and the stale mark to the store', async () => {
    const { rows } = await open(matter({ facts: [fact('fa1', 'The notice was delivered on Tuesday.')], sections: { grounds } }));
    await goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the facts step is already shown.
    expect(screen.getByRole('button', { name: /^Check facts and dates/ }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(screen.getByRole('region', { name: 'Facts' })).getByRole('button', { name: 'Delete' }));
    await tick(1200);
    expect(bodyOf(rows)?.facts).toEqual([]);
    expect(bodyOf(rows)?.sections.grounds).toMatchObject({ status: 'stale', staleBecause: 'a fact changed' });
  });
});

describe('the number of an annexure that was removed', () => {
  it('stays used in the saved draft, so a paper added after reopening takes the next one', async () => {
    const row = (id: string, n: number) => ({ id, label: `Annexure No. ${n}`, description: `Paper ${n}`, date: null, attached: true, scanned: false });
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented' },
      matter({ bareFacts: 'See the papers (1), (2) and (3).', annexures: [row('a1', 1), row('a2', 2), row('a3', 3)] }))]);
    const first = mount({ store });
    await screen.findByRole('button', { name: 'Add annexure' });
    const remove = screen.getAllByRole('button', { name: 'Remove' })
      .filter((button) => button.closest('li')?.textContent?.includes('Annexure No. 3'));
    fireEvent.click(remove[0]!);
    await waitFor(() => expect(bodyOf(rows)?.annexures).toHaveLength(2), { timeout: 4000 });
    expect(bodyOf(rows)?.annexureNumberUsed).toBe(3);
    first.unmount();
    mount({ store });
    fireEvent.click(await screen.findByRole('button', { name: 'Add annexure' }));
    await waitFor(() => expect(bodyOf(rows)?.annexures.map((a) => a.label))
      .toEqual(['Annexure No. 1', 'Annexure No. 2', 'Annexure No. 4']), { timeout: 4000 });
  });
});

// A word the advocate hides lives in the register with hidden: true, so the one mask map covers it on every path. It is
// never a party: the register, the preview notice and the send preview are all given the real parties only. Every
// hidden word here is made through the preview, as the advocate makes it.
describe('MatterWorkspace: a word the advocate hides', () => {
  const ZENT = 'Zentapur school';
  const text = `${NAME_A} met ${NAME_B} at the ${ZENT}.`;

  const openWith = async (body: MatterBodyV1) => {
    const fake = fakeStore([record({ id: 'd1' }, body)]);
    mount({ store: fake.store });
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });
    return fake;
  };
  // The register's own panel: the rows of named parties, never the hidden words.
  const register = (): HTMLElement => {
    const found = document.getElementById('party-register');
    if (found === null) throw new Error('no party register on the screen');
    return found;
  };
  const registerNames = (): string[] =>
    [...register().querySelectorAll('.party-row__name')].map((node) => node.textContent ?? '');
  const saved = async (rows: Map<string, DraftRecord>) => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1300)); });
    return bodyOf(rows)?.parties ?? [];
  };
  const goTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
  // The one place the text names is offered under the preview; hiding it is the advocate's own press.
  const hidePlace = async (body: MatterBodyV1 = matter({ bareFacts: text })) => {
    const fake = await openWith(body);
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toContain(ZENT);
    fireEvent.click(screen.getByRole('button', { name: `Hide ${ZENT}` }));
    return fake;
  };

  it('never draws a hidden word in the party register', async () => {
    await hidePlace();
    goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the parties step is already shown.
    expect(screen.getByRole('button', { name: /^Parties/ }).getAttribute('aria-expanded')).toBe('true');
    expect(registerNames()).toEqual([NAME_A, NAME_B]);
    expect(within(register()).queryByText(ZENT)).toBeNull();
  });

  it('keeps the hidden words when the register is edited', async () => {
    const { rows } = await hidePlace();
    goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the parties step is already shown.
    expect(screen.getByRole('button', { name: /^Parties/ }).getAttribute('aria-expanded')).toBe('true');
    // Each row's Edit opens the sheet that holds the party's one Name box.
    fireEvent.click(within(register()).getAllByRole('button', { name: 'Edit' })[0]!);
    const first = screen.getByLabelText('Name', { exact: true }) as HTMLInputElement;
    expect(first.value).toBe(NAME_A);
    fireEvent.change(first, { target: { value: 'Zorvan Quillfeather Rao' } });
    fireEvent.blur(first);
    const parties2 = await saved(rows);
    expect(parties2.map((party) => party.name)).toEqual(['Zorvan Quillfeather Rao', NAME_B, ZENT]);
    expect(parties2.filter((party) => party.hidden === true)).toHaveLength(1);
    expect(parties2.map((party) => party.order)).toEqual([1, 2, 3]);
  });

  it('keeps them when every party is removed from the register', async () => {
    const { rows } = await hidePlace();
    goTab('Brief');
    // On the narrow layout (jsdom) the steps are stacked, all open at first: the parties step is already shown.
    expect(screen.getByRole('button', { name: /^Parties/ }).getAttribute('aria-expanded')).toBe('true');
    // Remove lives in the party's sheet (final polish): each row's Edit opens it.
    const removeFirst = () => {
      const name = registerNames()[0]!;
      fireEvent.click(within(register()).getAllByRole('button', { name: 'Edit' })[0]!);
      const sheet = within(screen.getByRole('dialog', { name }));
      // Remove asks once: the first press opens the confirm step, the second deletes the party.
      fireEvent.click(sheet.getByRole('button', { name: 'Remove' }));
      fireEvent.click(sheet.getByRole('button', { name: 'Remove' }));
    };
    removeFirst();
    removeFirst();
    expect(registerNames()).toEqual([]);
    const parties2 = await saved(rows);
    expect(parties2.map((party) => party.name)).toEqual([ZENT]);
    expect(parties2[0]?.hidden).toBe(true);
  });

  it('hides a place from the preview, keeps it in the register and shows it again', async () => {
    const { rows } = await hidePlace();
    const masked = screen.getByRole('region', { name: 'Masked text' }).textContent ?? '';
    expect(masked).not.toContain('Zentapur');
    expect(masked).toContain('[[PARTY_3]]');
    // The preview was made again, so the one next step is open again at once.
    expect((screen.getAllByRole('button', { name: 'Confirm and send' })[0]! as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('button', { name: `Show again: ${ZENT}` })).toBeTruthy();

    const hiddenParties = await saved(rows);
    expect(hiddenParties.map((party) => [party.name, party.hidden === true]))
      .toEqual([[NAME_A, false], [NAME_B, false], [ZENT, true]]);

    fireEvent.click(screen.getByRole('button', { name: `Show again: ${ZENT}` }));
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toContain(ZENT);
    expect(screen.queryByRole('button', { name: `Show again: ${ZENT}` })).toBeNull();
    expect(await saved(rows)).toHaveLength(2);
  });

  it('sends nothing made before a word was hidden on another device, even before this editor heard of it', async () => {
    const fake = fakeStore([record({ id: 'd1' }, matter({ bareFacts: text }))]);
    let sent = 0;
    const inner = fakeFetch(() => ({ status: 500, json: errorBody('internal') })).impl;
    mount({ store: fake.store, fetchImpl: ((...args: Parameters<typeof fetch>) => { sent += 1; return inner(...args); }) as typeof fetch });
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toContain(ZENT);
    // The other device's record lands in the store. No sync notice reaches this editor.
    const row = [...fake.rows.values()][0]!;
    const body = row.body as unknown as MatterBodyV1;
    fake.rows.set(row.meta.id, { ...row, meta: { ...row.meta, versions: { ...row.meta.versions, other: 1 } },
      body: { ...body, parties: [...parties, { id: 'h9', role: 'other_person', order: 3, name: ZENT, aliases: [], description: '', hidden: true }] } as unknown as DraftRecord['body'] });
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!); await new Promise((done) => setTimeout(done, 60)); });
    expect(sent).toBe(0);
    // N5: the refusal is told in the advocate's words, never in a message built for the owner.
    expect(await screen.findByText('A real name could still be read in the text, so nothing was sent.')).toBeTruthy();
    // Confirm closes the sheet; the stored register is on the screen now, so the preview opened again shows the word
    // hidden and the next press sends it hidden.
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Masked text' }).textContent).not.toContain(ZENT));
  });

  it('gives a name added from the text an order number of its own', async () => {
    // One party is registered: the name the text holds is offered, and it must not take a number a party has.
    const { rows } = await hidePlace(matter({ parties: [parties[1]!], bareFacts: text }));
    // The sheet holds the preview's own list of names; the order step behind it offers the same name too.
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: `Add ${NAME_A} to register` }));
    const parties2 = await saved(rows);
    expect(parties2.map((party) => party.name)).toEqual([NAME_B, NAME_A, ZENT]);
    expect(new Set(parties2.map((party) => party.order)).size).toBe(3);
    // The party keeps its own number, and the others come after it.
    expect(parties2.map((party) => party.order)).toEqual([2, 3, 4]);
    expect(parties2.filter((party) => party.hidden === true)).toHaveLength(1);
  });

  it('gives it one when the stored numbers are not 1..n', async () => {
    // A stored register numbered 1 and 3: counting the parties would give the new name a number that is taken.
    const { rows } = await openWith(matter({
      parties: [{ ...parties[0]!, name: 'Rovan Tandakar', order: 1 }, { ...parties[1]!, order: 3 }],
      bareFacts: `${NAME_A} signed the order.`,
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: `Add ${NAME_A} to register` }));
    const parties2 = await saved(rows);
    expect(parties2.map((party) => party.order)).toEqual([1, 3, 4]);
    expect(parties2.map((party) => party.name)).toEqual(['Rovan Tandakar', NAME_B, NAME_A]);
  });

  it('leaves every party its token when a word is hidden and shown again, whatever order the register is stored in', async () => {
    const stored = [parties[1]!, parties[0]!];   // respondent (2) stored before petitioner (1)
    const before = buildMaskMapFromParties(stored).entries;
    const { rows } = await hidePlace(matter({ parties: stored, bareFacts: text }));
    const tokens = (list: Party[]) => buildMaskMapFromParties(list).entries.filter((entry) => entry.hidden !== true);
    expect(tokens(await saved(rows))).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: `Show again: ${ZENT}` }));
    expect(tokens(await saved(rows))).toEqual(before);
  });
});

// HX2 on the real screens: no confirmed fact stops a section that needs one and points to the Entry tab; every
// paragraph left out says why and points to the Questions tab; a citation taken out is counted in the status and
// warns in the export checks; a section's result line does not stand on the Questions and Export tabs.
describe('MatterWorkspace HX2: facts, left-out reasons and citations on the real screens', () => {
  const confirmedFact = (): Fact => ({ id: 'f1', text: 'Zorvan Quillfeather was dismissed on 3 March 2026.',
    source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW });
  const modelFetch = (output: unknown) => fakeFetch((url, body) => {
    if (!url.endsWith('/v1/model')) return { status: 404, json: errorBody('not_found') };
    const req = body as { requestId: string; task: string };
    return { status: 200, json: { task: req.task, requestId: req.requestId, truncated: false, usage, drafts, output } };
  });
  const openTab = async (name: string) => {
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name }));
      await new Promise((r) => setTimeout(r, 20));
    });
  };

  it('shows the line and a "Check the facts" button instead of a preview when no fact is confirmed', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = modelFetch({ paragraphs: [], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    const factsCard = screen.getByRole('region', { name: 'Facts' });
    expect(factsCard.textContent).toContain('Confirm at least one fact in the Brief step "Check facts and dates" first.');
    expect(within(factsCard).getByRole('button', { name: /^Draft this section / })).toBeDisabled();
    await act(async () => {
      fireEvent.click(within(factsCard).getByRole('button', { name: /^Check the facts / }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
    expect(f.calls).toHaveLength(0);
  });

  it('leaves the verification possible with no confirmed fact', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = modelFetch({ paragraphs: [], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    const verification = screen.getByRole('region', { name: 'Verification' });
    expect(within(verification).getByRole('button', { name: /^Draft this section / })).not.toBeDisabled();
    await act(async () => {
      fireEvent.click(within(verification).getByRole('button', { name: /^Draft this section / }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('region', { name: 'What will be sent' })).toBeTruthy();
    expect(f.calls).toHaveLength(0);
  });

  it('says why every paragraph was left out and opens the Questions tab; hides the line there and on Export', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()] }))]);
    const f = modelFetch({ paragraphs: [{ id: 'new-1', text: 'The petitioner paid Rs 9,00,000 as costs.',
      factIds: ['f1'] }], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    const reason = 'A paragraph was left out because it gave an amount that your facts do not hold. See the questions in the Draft stage.';
    expect(screen.getByText(reason)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open the questions' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByText(reason)).toBeNull();
    await openTab('Check and download');
    expect(screen.queryByText(reason)).toBeNull();
  });

  it('says that a paragraph was left out also when another one came', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()] }))]);
    const f = modelFetch({ paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] was dismissed.', factIds: ['f1'] },
      { id: 'new-2', text: 'The petitioner paid Rs 9,00,000 as costs.', factIds: ['f1'] }], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText(/The section was drafted\..*A paragraph was left out because it gave an amount that your facts do not hold/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open the questions' })).toBeTruthy();
  });

  it('counts a citation taken out in the status and warns in the export checks', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()] }))]);
    const f = modelFetch({ paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] was dismissed. (2019) 4 XYZ 210.',
      factIds: ['f1'] }], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText(/1 citation was taken out and the question waits in the Draft stage/)).toBeTruthy();
    await openTab('Check and download');
    expect(screen.getByText(/A citation was taken out and its question is still open in the Draft stage/)).toBeTruthy();
  });

  it('opens the question from its check in Check and download, with the panel open and the question focused', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()] }))]);
    const f = modelFetch({ paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] was dismissed. (2019) 4 XYZ 210.',
      factIds: ['f1'] }], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
      await new Promise((r) => setTimeout(r, 20));
    });
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    await openTab('Check and download');
    // The citation check sits inside the closed "More checks and settings" fold on the shorter check screen.
    const fold = screen.getByRole('button', { name: 'More checks and settings' });
    if (fold.getAttribute('aria-expanded') === 'false') fireEvent.click(fold);
    const question = screen.getByText(/A citation was removed because it is not on the authorities list/);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open the question' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/A citation was removed because it is not on the authorities list/)).toBeInTheDocument();
    expect(question.closest('li')).toHaveFocus();
  });

  it('does not leave "Nothing new came back" standing on the Questions panel and on Check', async () => {
    const openQuestion: Question = { id: 'q1', origin: 'extraction', sectionId: null, text: 'Was the notice served?',
      factKey: null, status: 'open', answer: null, createdAt: NOW, answeredAt: null };
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()], questions: [openQuestion] }))]);
    const f = modelFetch({ paragraphs: [], questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText(/Nothing new came back/)).toBeTruthy();
    // The Questions tab is the Questions panel of Draft now: opening it hides the section line.
    fireEvent.click(screen.getByRole('button', { name: 'More questions (1)' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByText(/Nothing new came back/)).toBeNull();
    await openTab('Check and download');
    expect(screen.queryByText(/Nothing new came back/)).toBeNull();
  });

  it('takes the drafted line away when the advocate acts on the section and approves it', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()] }))]);
    const f = modelFetch({ paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] was dismissed.', factIds: ['f1'] }],
      questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText(/The section was drafted\. Read it before you approve it\./)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Approve' })[0]!);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByText(/The section was drafted/)).toBeNull();
  });

  it('shows "The section was drafted" only in Draft: never on Brief or on Authorities', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ facts: [confirmedFact()] }))]);
    const f = modelFetch({ paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] was dismissed.', factIds: ['f1'] }],
      questions: [] });
    mount({ store, fetchImpl: f.impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await openTab('Draft');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText(/The section was drafted\. Read it before you approve it\./)).toBeTruthy();
    await openTab('Brief');
    expect(screen.queryByText(/The section was drafted/)).toBeNull();
    await openTab('Authorities');
    expect(screen.queryByText(/The section was drafted/)).toBeNull();
    // Back in Draft, the place it named is opened again, so the line already read is cleared and not said again.
    await openTab('Draft');
    expect(screen.queryByText(/The section was drafted/)).toBeNull();
  });
});
