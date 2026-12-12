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
//     onClose(): void;                 // the "Close" button; pending edits are flushed first
//   }
// Everything else is the REAL joined code: runExtract, runSection, runChecks, the core functions, the screens and a
// memory-only judgment cache made per workspace. Tabs (role tab): "Entry", "Preview", "Sections", "Questions",
// "Authorities". Autosave: idle 1 s, flush on blur of an edited field, on visibilitychange to hidden and on leave
// (Close or unmount). Search errors and fetch failures of a judgment show "Lookup failed".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { contextText, propositionFor, sha256Hex } from '@arzi/core/checks';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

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
  onRelayCall?: () => void; onClose?: () => void; token?: string | null; accountKey?: string }) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={o.store}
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
    for (const t of ['Entry', 'Preview', 'Sections', 'Questions', 'Authorities']) expect(screen.getByRole('tab', { name: t })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('aria-selected')).toBe('true');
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
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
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

  it('Send shows the preview first; only Confirm and send calls the relay, with no party name in the body', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = extractFetch();
    const onRelayCall = vi.fn();
    mount({ store, fetchImpl: f.impl, onRelayCall });
    await new Promise((r) => setTimeout(r, 20));
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: `${NAME_A} was dismissed by ${NAME_B} on 3 March 2026.` } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('aria-selected')).toBe('true');
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    const sent = f.calls.filter((c) => c.url.includes('/v1/model'));
    expect(sent).toHaveLength(1);
    for (const c of f.calls) {
      expect(c.body).not.toContain('Zorvan');
      expect(c.body).not.toContain('Quillfeather');
      expect(c.body).not.toContain('Mirel');
      expect(c.body).not.toContain('Tandakar');
    }
    expect(JSON.parse(sent[0]!.body).matterId).toBe('d1');
    expect(onRelayCall).toHaveBeenCalled();
    await act(async () => {
      fireEvent.blur(screen.getAllByRole('tab')[0]!);
      await new Promise((r) => setTimeout(r, 1300));
    });
    const facts = bodyOf(rows)?.facts ?? [];
    expect(facts.some((x) => x.text.includes(NAME_A))).toBe(true); // real names only after unmasking
  });

  it('an empty party register never reaches fetch', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ parties: [], bareFacts: `${NAME_A} was dismissed.` }))]);
    const f = extractFetch();
    mount({ store, fetchImpl: f.impl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    if (!send.disabled) {
      await act(async () => {
        fireEvent.click(send);
      });
      const confirm = screen.queryByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement | null;
      if (confirm && !confirm.disabled) {
        await act(async () => {
          fireEvent.click(confirm);
          await new Promise((r) => setTimeout(r, 30));
        });
      }
    }
    expect(f.calls.filter((c) => c.url.includes('/v1/'))).toHaveLength(0);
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
  const gateText = () => screen.getByRole('region', { name: 'Download check' }).textContent ?? '';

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
      await waitFor(() => expect(gateText()).toContain('Download allowed'), { timeout: 5000 });
      expect(screen.queryAllByText('Lapsed')).toHaveLength(0);
      // Still current after the checks and the fingerprints have been computed again from the same text.
      await act(async () => { await new Promise((r) => setTimeout(r, 800)); });
      expect(screen.queryAllByText('Lapsed')).toHaveLength(0);
      expect(screen.getAllByText('Confirmed')).toHaveLength(expected);
      expect(gateText()).toContain('Download allowed');
    }
  }, 40_000);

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

  it('a 502 on search shows Lookup failed', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter())]);
    const f = ikFetch(502);
    mount({ store, fetchImpl: f.impl });
    await openAuthorities();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Search Indian Kanoon'), { target: { value: 'dismissal without notice' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getAllByText(/Lookup failed/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Not found/)).toBeNull();
  });

  it('an unconfirmed occurrence blocks the download; Confirm stores confirmedAt with ids and hashes and opens it', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, await authMatter('none'))]);
    const f = ikFetch();
    mount({ store, fetchImpl: f.impl });
    await openAuthorities();
    expect(gateText()).toContain('Download blocked');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
      await new Promise((r) => setTimeout(r, 1500));
    });
    await waitFor(() => expect(gateText()).toContain('Download allowed'), { timeout: 5000 });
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
    await waitFor(() => expect(gateText()).toContain('Download allowed'), { timeout: 5000 });
    expect(screen.queryByText('Lapsed')).toBeNull();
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
      fireEvent.click(screen.getByRole('tab', { name: 'Sections' }));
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
    const { store } = fakeStore([record({ id: 'd1' }, m)]);
    mount({ store, fetchImpl: ikFetch().impl });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Sections' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Generate' })[0]!);
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    // The Authorities tab was never opened, so this session holds no text for the marked passage.
    expect(panel.textContent).toContain('1 marked passage is not included because it has not been read in this session');
    expect(panel.querySelector('pre')?.textContent ?? '').not.toContain(PASSAGE);
  });

  it('disables "Confirm and send" with the reason while the facts are being read', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, matter({ bareFacts: `${NAME_A} was dismissed.` }))]);
    let release: (value: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => { release = resolve; });
    mount({ store, fetchImpl: (async () => held) as unknown as typeof fetch });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Sections' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Generate' })[0]!);
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    expect(panel.textContent).toContain('The facts are being read out of the order');
    expect((screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { release(new Response('{}', { status: 500 })); });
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
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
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
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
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
    const entry = screen.getByRole('tab', { name: 'Entry' });
    expect(entry.getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(list, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('aria-selected')).toBe('true');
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
      fireEvent.click(screen.getByRole('tab', { name: 'Sections' }));
      await new Promise((r) => setTimeout(r, 20));
    });
  };

  it('Generate shows the exact body, sends nothing, and Confirm and send sends that body', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, withFact())]);
    const f = sectionFetch();
    mount({ store, fetchImpl: f.impl });
    await openSections();

    fireEvent.click(screen.getAllByRole('button', { name: 'Generate' })[0]!);
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    const shown = panel.querySelector('pre')?.textContent ?? '';
    expect(shown.length).toBeGreaterThan(0);
    expect(f.calls).toHaveLength(0);
    for (const name of ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar']) expect(shown).not.toContain(name);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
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
    fireEvent.click(screen.getAllByRole('button', { name: 'Generate' })[0]!);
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
    fireEvent.click(screen.getAllByRole('button', { name: 'Generate' })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Entry' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: `${NAME_A} was dismissed and later reinstated.` } });
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Sections' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByText(/changed after this preview/)).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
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
    const fetchImpl = (async () => held) as unknown as typeof fetch;
    mount({ store, fetchImpl });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
      await new Promise((r) => setTimeout(r, 20));
    });

    // Typing in Entry while the extraction is open.
    fireEvent.click(screen.getByRole('tab', { name: 'Entry' }));
    const typed = `${NAME_A} was dismissed. ${NAME_B} signed the order.`;
    await act(async () => {
      fireEvent.change(bareFacts(), { target: { value: typed } });
      await new Promise((r) => setTimeout(r, 20));
    });

    await act(async () => {
      release(new Response(JSON.stringify({ task: 'extract', requestId: 'r1', truncated: false, usage, drafts,
        output: { facts: [{ text: '[[PARTY_1]] was dismissed.', quote: '[[PARTY_1]] was dismissed.' }], chronology: [], questions: [] } }),
      { status: 200, headers: { 'content-type': 'application/json' } }));
      await new Promise((r) => setTimeout(r, 1400));
    });

    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe(typed);
    expect(bodyOf(rows)?.bareFacts).toBe(typed);
    expect(bodyOf(rows)?.facts.map((row) => row.text)).toEqual(['Zorvan Quillfeather was dismissed.']);
  });
});
