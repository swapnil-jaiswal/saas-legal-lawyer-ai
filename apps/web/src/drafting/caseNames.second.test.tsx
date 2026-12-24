// Second pass on the case register guard: a linked paper with no register state, chained reading previews, a
// blocked reading panel, a failed case record read, the support check's save, and case search.
// Invented names only; Latin, Hindi spelling and a different case.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelRequest, SupportCheckRequest } from '@arzi/core/api';
import { matterOf, paperFact, personOf } from '@arzi/core/caseFixtures';
import type { CasePerson } from '@arzi/core/caseTypes';
import { translate } from '@arzi/core/i18n';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import { maskDocument } from '@arzi/core/reading/docMask';
import { appendRevision, buildSectionRequest } from '@arzi/core/sections';
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput } from '@arzi/core/grounding';
import { stripUnlisted, validateCiteMarkers } from '@arzi/core/citations';
import { propositionFor } from '@arzi/core/checks';
import type { MatterBodyV1, SectionSpec } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { ReadDocument } from '@arzi/core/reading/contract';
import type { BuildOutgoing, ChecksCore, DraftingCore, DraftingDeps, IkClient, JudgmentCache, ModelClient,
  OutgoingBody, RunChecks } from '../contract';
import { readingShared, useReading } from '../app/useReading';
import { askFlow } from '../features/reading/askFlow';
import { useDrafting } from '../app/useDrafting';
import type { DraftingOptions } from '../app/useDrafting';
import { useAuthorities } from '../app/useAuthorities';
import type { AuthoritiesOptions } from '../app/useAuthorities';
import { MatterWorkspace } from '../app/MatterWorkspace';
import { DEVICE, NOW, fakeStore, record } from '../app/appFakes';
import { runChecks } from '../authorities/runChecks';
import { CasePage } from '../features/caseRegister/CasePage';
import { CasePanel } from '../app/caseHost/CasePanel';
import { guardRequest } from './caseNameGuard';
import { buildOutgoing } from './outgoing';
import { runExtract } from './runExtract';
import { runSection } from './runSection';

const AT = '2031-03-01T10:00:00.000Z';
const NAMES = /mirel|tandakar|मिरेल|टंडाकर/i;
const people: CasePerson[] = [personOf('p2', 'Mirel Tandakar')];
const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const caseField = { caseRegister: { version: 1 as const, state: 'in' as const, links: [] } };
const linked = { caseLink: { root: 'c1', sourceDraftId: 'c1' } };
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };

const draftingCore: DraftingCore = {
  buildMaskMapFromParties, maskDeep, unmaskDeep, findUnmasked, buildSectionRequest,
  parseSectionOutput, parseExtractOutput, enforceGrounding, groundExtraction,
  validateCiteMarkers, stripUnlisted, appendRevision, catalogue: [] as SectionSpec[],
};
const checksCore: ChecksCore = {
  citeOccurrences: (ps) => ps.flatMap((p) => [...p.text.matchAll(/\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g)]
    .map((x, n) => ({ key: `${p.id}:${x[1]}#${x[2]}:${n}`, paragraphId: p.id, authorityId: x[1] ?? '',
      passageId: x[2] ?? '', start: x.index, end: x.index + x[0].length }))),
  propositionFor,
  identityFromMeta: (_c, r) => ({ identity: r.kind === 'found' ? 'found' : r.kind === 'not_found' ? 'not_found' : 'lookup_failed',
    differingFields: [] }),
  compareQuotation: () => ({ exact: true, firstDifferenceAt: null }),
  extractQuotations: () => [],
  parseSupportOutput: (raw) => raw as never,
  maskDeep, findUnmasked, buildMaskMapFromParties,
};
const build: BuildOutgoing = (op, request, map) => buildOutgoing(op, request, map);
const ids = () => {
  let n = 0;
  return () => `id-${++n}`;
};

afterEach(cleanup);

describe('point 1: a linked paper with no caseRegister state is still guarded', () => {
  const matterWith = (text: string): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [visible],
    facts: [paperFact('f1', text)], ...linked });

  it('hides a hidden case name in a section request', async () => {
    const sent: string[] = [];
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, truncated: false,
        output: { paragraphs: [], questions: [] }, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const deps: DraftingDeps = { client: { call } as ModelClient, build, core: draftingCore, now: () => AT, newId: ids() };
    const result = await runSection({ matterId: 'm1', matter: matterWith('The order names Mirel Tandakar.'),
      sectionId: 'facts', instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null, people }, deps);
    expect(result.ok).toBe(true);
    expect(sent[0]).not.toMatch(NAMES);
  });

  it('hides a hidden case name in an extract request', async () => {
    const sent: string[] = [];
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as { requestId: string };
      return { ok: true as const, data: { task: 'extract' as const, requestId: req.requestId, truncated: false,
        output: { facts: [], chronology: [], questions: [] }, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...linked,
      impugnedOrder: { text: 'Mirel Tandakar shall vacate the shop.', date: '2031-01-05', authority: 'Tehsildar', reference: 'R-1' } });
    const deps: DraftingDeps = { client: { call } as ModelClient, build, core: draftingCore, now: () => AT, newId: ids() };
    const result = await runExtract({ matterId: 'm1', matter, people }, deps);
    expect(result.ok).toBe(true);
    expect(sent[0]).not.toMatch(NAMES);
  });

  it('shows the guarded preview and saves the added name through applyGuardedMatter', () => {
    const applied: MatterBodyV1[] = [];
    const runSectionFn = vi.fn(async () => ({ ok: true as const, matter: matterWith('x'), usage, addedQuestions: 0 }));
    let n = 0;
    const options: DraftingOptions = {
      matterId: 'd1', matter: matterWith('The order names Mirel Tandakar.'), template: DEFAULT_TEMPLATE, runSectionFn,
      runExtractFn: vi.fn(async () => ({ ok: true as const, matter: matterWith('x'), usage, addedQuestions: 0 })),
      core: draftingCore, client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here', people,
      applyGuardedMatter: (guarded) => { applied.push(guarded); return true; },
    };
    const t = renderHook(() => useDrafting(options));
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.json).not.toMatch(NAMES);
    expect(applied).toHaveLength(1);
  });
});

describe('point 2: a linked paper is held while the host is still loading, an unlinked one is not', () => {
  const grounds = () => ({ sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'The order was passed without notice.', factIds: [], basis: 'records' as const }] }] });

  const mount = (isLinked: boolean) => {
    const matter = matterOf({ docTypeId: 'petition', parties: [visible],
      facts: [paperFact('f1', 'Zorvan Quillfeather was dismissed.')], sections: { grounds: grounds() },
      ...(isLinked ? linked : {}) });
    const fake = fakeStore([record({ id: 'd1' }, matter)]);
    const calls: string[] = [];
    const relay = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/v1/model')) {
        return new Response(JSON.stringify({ error: { code: 'bad_request', message: 'x', retryable: false } }), { status: 400 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    let n = 0;
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'token-test'} accountKey="sub-0001" fetchImpl={relay}
      now={() => NOW} newId={() => `id-${++n}`} onRelayCall={() => undefined} onClose={() => undefined} caseRegisterOn />);
    return calls;
  };

  const redraft = async (): Promise<void> => {
    const wait = async (ms = 30) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
    await wait();
    fireEvent.click(await screen.findByRole('tab', { name: 'Draft' }));
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
    await wait();
    const region = within(screen.getByRole('region', { name: 'Grounds' }));
    fireEvent.change(region.getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } });
    fireEvent.click(region.getByRole('button', { name: 'Redraft' }));
    await wait();
  };

  it('shows the blocked message and sends no model request while the host is loading', async () => {
    const calls = mount(true);
    await redraft();
    expect(screen.getAllByText(/still loading or could not be read/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('region', { name: 'What will be sent' })).toBeNull();
    expect(calls.some((url) => url.endsWith('/v1/model'))).toBe(false);
  });

  it('holds a paper with no case link too: other papers of a case may have been made from it', async () => {
    const calls = mount(false);
    await redraft();
    expect(screen.getAllByText(/still loading or could not be read/).length).toBeGreaterThan(0);
    expect(calls.some((url) => url.endsWith('/v1/model'))).toBe(false);
  });
});

describe('point 3: reading shows the block message instead of doing nothing', () => {
  const doc = (text: string): ReadDocument => ({ name: 'notice.pdf', source: 'pdf',
    pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] });
  const BLOCKED = translate('en', 'case_register.send_unread');

  const setup = () => {
    const posts: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/me')) return new Response('{}', { status: 200 });
      posts.push(typeof init?.body === 'string' ? init.body : '');
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField });
    askFlow.clear();
    readingShared.reset();
    const h = renderHook(() => useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMapFromParties(matter.parties), readings: [], onReadings: () => undefined,
      caseBlockedMessage: BLOCKED, now: () => AT, newUuid: () => '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
    }));
    return { h, posts };
  };

  it('shows the message on Run, Retry and Ask, and Ask answers false', async () => {
    const { h, posts } = setup();
    act(() => { h.result.current.onRun({ doc: doc('Notice to Mirel Tandakar.'), docHidden: [], task: 'summary' }); });
    expect(h.result.current.noticeKey).toBe(BLOCKED);
    act(() => { h.result.current.retryNotice(); });
    expect(h.result.current.noticeKey).toBe(BLOCKED);
    let taken = true;
    act(() => { taken = h.result.current.onAsk('who?', 'r1'); });
    expect(taken).toBe(false);
    expect(h.result.current.noticeKey).toBe(BLOCKED);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posts).toHaveLength(0);
  });
});

describe('point 4: a case record that failed to read offers Try again', () => {
  it('CasePage offers Try again and calls onReload', () => {
    const onReload = vi.fn();
    const state = { record: null, papers: [], lastSyncedAt: null, busy: false,
      error: translate('en', 'case_register.error.not_read'), change: async () => false };
    render(<CasePage t={(key, params) => translate('en', key, params)} today="2031-03-02" state={state as never}
      now={() => AT} deviceId="dev-a" newId={() => 'id-1'} onOpenPaper={() => undefined}
      onWritePaperState={async () => false} onReload={onReload} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('CasePanel offers Try again for a record that failed to read and calls reload', () => {
    const reload = vi.fn();
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...linked });
    const error = translate('en', 'case_register.error.not_read');
    const t = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
    const host = { t, today: '2031-03-02', deviceId: 'dev-a', now: () => AT, newId: () => 'id-1', caseId: 'c1',
      reload, openPaper: vi.fn(), filed: false,
      state: { record: null, papers: [], lastSyncedAt: null, busy: false, error, change: async () => false },
      withStore: vi.fn(), readDrafts: async () => [], writeDraft: async () => false };
    const paper = { draftId: 'd1', title: 'Invented paper d1', filed: false, matter,
      edit: () => true, flush: async () => true };
    render(<CasePanel host={host as never} paper={paper} open guard={(action) => action()}
      onOpen={() => undefined} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('point 5: the reading preview chains baseMap and invalidates on register change', () => {
  const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField });
  const doc = (text: string): ReadDocument => ({ name: 'notice.pdf', source: 'pdf',
    pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] });
  const baseMap = { entries: [
    { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
    { original: '24110 12345', token: '[[PARTY_3]]', hidden: true as const },
  ] };

  it('keeps the chained baseMap and adds the guard names after it', () => {
    const guardTexts = (texts: readonly string[]) => buildMaskMapFromParties(
      guardRequest({ matter, people, build: () => texts, newId: ids() }).matter.parties);
    const h = renderHook(() => useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: (async () => new Response('{}', { status: 200 })) as typeof fetch,
      maskMap: buildMaskMapFromParties(matter.parties), readings: [], onReadings: () => undefined,
      guardTexts, now: () => AT,
    }));
    const preview = h.result.current.preview(doc('A call came from 2411012345 about Mirel Tandakar.'), [], baseMap);
    expect(preview.pages[0]?.text).not.toMatch(NAMES);
    expect(preview.pages[0]?.text).not.toContain('2411012345');
    expect(preview.maskMap.entries.find((entry) => /zorvan/i.test(entry.original))?.token).toBe('[[PARTY_1]]');
    const added = preview.maskMap.entries.find((entry) => /mirel/i.test(entry.original));
    expect(added).toBeDefined();
    const number = Number(/\[\[PARTY_(\d+)\]\]/.exec(added?.token ?? '')?.[1] ?? 0);
    expect(number).toBeGreaterThan(3);
  });

  it('with no case people gives the same preview text as chaining baseMap by hand', () => {
    const h = renderHook(() => useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: (async () => new Response('{}', { status: 200 })) as typeof fetch,
      maskMap: buildMaskMapFromParties(matter.parties), readings: [], onReadings: () => undefined, now: () => AT,
    }));
    const ref = doc('A call came from 2411012345.');
    const got = h.result.current.preview(ref, [], baseMap);
    const want = maskDocument(ref, baseMap, []).pages[0]?.text;
    expect(got.pages[0]?.text).toBe(want);
    expect(got.pages[0]?.text).not.toContain('2411012345');
  });

  it('drops the shown preview when the register changes', () => {
    const common = { relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: (async () => new Response('{}', { status: 200 })) as typeof fetch,
      readings: [], onReadings: () => undefined, now: () => AT };
    const h = renderHook((p: { maskMap: ReturnType<typeof buildMaskMapFromParties> }) =>
      useReading({ ...common, maskMap: p.maskMap }), { initialProps: { maskMap: buildMaskMapFromParties(matter.parties) } });
    const first = h.result.current.preview;
    h.rerender({ maskMap: buildMaskMapFromParties([...matter.parties, { ...visible, id: 'pb', order: 2, name: 'Quenby Sorrel' }]) });
    expect(h.result.current.preview).not.toBe(first);
  });
});

describe('point 6: the support check saves and reports a name the guard adds', () => {
  const HELD = 'No order of eviction can be passed without giving the occupant a fair hearing first';
  const TEXT = `The petitioner Mirel Tandakar was not heard.\n\n${HELD}.`;
  const P_START = TEXT.indexOf(HELD);
  const P_END = P_START + HELD.length;
  const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
    permissions: { allowModelTransfer: true, allowSessionCache: true } };
  const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };

  it('applies the guarded matter and reports the added name', async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(HELD));
    const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const sent: string[] = [];
    const ik = {
      search: vi.fn(), fragment: vi.fn(),
      meta: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta } })),
      doc: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta, text: TEXT } })),
    } as unknown as IkClient;
    const modelCall = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as SupportCheckRequest;
      return { ok: true as const, data: { task: 'support_check' as const, requestId: req.requestId, truncated: false,
        output: { verdict: 'supports', reason: 'it says so' }, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField,
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
          paragraphs: [{ id: 'g1', text: 'Mirel Tandakar was evicted without any hearing {{cite:a1#p1}}.', factIds: [], basis: null }] }] } },
      authorities: [{ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1',
        court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
        passages: [{ id: 'p1', start: P_START, end: P_END, sha256: sha }] }] as never });
    const applied: MatterBodyV1[] = [];
    const named: string[][] = [];
    await runChecks({ matterId: 'm1', matter, people,
      applyGuardedMatter: (guarded) => { applied.push(guarded); return true; },
      onGuardedNames: (names) => { named.push([...names]); } },
    { ik, cache: { get: () => undefined, set: () => undefined, clear: () => undefined } as never,
      model: { call: modelCall }, build, core: checksCore, now: () => AT, newId: ids() });
    expect(sent[0]).not.toMatch(NAMES);
    expect(applied).toHaveLength(1);
    expect(named[0]).toEqual(['Mirel Tandakar']);
  });

  it('sends nothing and reports a failure when the guard added a name and no saver is given', async () => {
    const slice = HELD;
    const page = `An introductory paragraph.\n\n${slice}\n\nA closing paragraph.`;
    const start = page.indexOf(slice);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(slice.normalize('NFC').replace(/\s+/g, ' ').trim()));
    const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField,
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
          paragraphs: [{ id: 'g1', text: `Mirel Tandakar was not heard {{cite:a1#p1}}.`, factIds: [], basis: null }] }] } },
      authorities: [{ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1',
        court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
        passages: [{ id: 'p1', start, end: start + slice.length, sha256: sha }] }] as never });
    const ik = {
      search: vi.fn(), fragment: vi.fn(),
      meta: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta } })),
      doc: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta, text: page } })),
    } as unknown as IkClient;
    const modelCall = vi.fn();
    const failed = vi.fn();
    const rows = await runChecks({ matterId: 'm1', matter, people, onGuardFailed: failed },
      { ik, cache: { get: () => undefined, set: () => undefined, clear: () => undefined } as never,
        model: { call: modelCall }, build, core: checksCore, now: () => AT, newId: ids() });
    expect(modelCall).not.toHaveBeenCalled();
    expect(rows[0]?.supportOutcome).toBe('not_run');
    expect(rows[0]?.supportReason).toMatch(/could not be added/);
    expect(failed).toHaveBeenCalled();
  });

  it('saves the added person from the support preview and tells the lawyer', async () => {
    const slice = HELD;
    const page = `An introductory paragraph.\n\n${slice}\n\nA closing paragraph.`;
    const start = page.indexOf(slice);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(slice.normalize('NFC').replace(/\s+/g, ' ').trim()));
    const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField,
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
          paragraphs: [{ id: 'g1', text: `Mirel Tandakar was not heard {{cite:a1#p1}}.`, factIds: [], basis: null }] }] } },
      authorities: [{ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1',
        court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
        passages: [{ id: 'p1', start, end: start + slice.length, sha256: sha }] }] as never });
    const ik = {
      search: vi.fn(), fragment: vi.fn(),
      meta: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta } })),
      doc: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta, text: page } })),
    } as unknown as IkClient;
    const applied: MatterBodyV1[] = [];
    const options: AuthoritiesOptions = {
      matterId: 'm1', matter, ik, model: { call: vi.fn() } as never, build, core: checksCore,
      runChecksFn: vi.fn(async () => []) as unknown as RunChecks,
      cache: { get: () => undefined, set: () => undefined, clear: () => undefined } as unknown as JudgmentCache,
      now: () => AT, newId: ids(), editWith: () => undefined, people, active: true,
      applyGuardedMatter: (guarded) => { applied.push(guarded); return true; },
    };
    const h = renderHook(() => useAuthorities(options));
    await waitFor(() => expect(h.result.current.passageText('g1:a1#p1:0')).toBe(slice));
    let preview: ReturnType<typeof h.result.current.supportPreview> | undefined;
    act(() => { preview = h.result.current.supportPreview('g1:a1#p1:0'); });
    expect(preview?.ok).toBe(true);
    if (preview?.ok === true) expect(preview.text).not.toMatch(NAMES);
    expect(applied).toHaveLength(1);
    expect(h.result.current.checksError).toContain('Mirel Tandakar');
  });
});

describe('point 7: case search refuses a hidden case person and a blocked record', () => {
  const matterFor = (text: string): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [visible], ...caseField,
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } } });

  const setup = (o: { matter: MatterBodyV1; people?: readonly CasePerson[] | null; blocked?: string | null }) => {
    const search = vi.fn(async () => ({ ok: true as const, data: { hits: [] } }));
    const options: AuthoritiesOptions = {
      matterId: 'm1', matter: o.matter, ik: { search } as unknown as IkClient, model: { call: vi.fn() } as never,
      build, core: checksCore, runChecksFn: vi.fn(async () => []) as unknown as RunChecks,
      cache: { get: () => undefined, set: () => undefined, clear: () => undefined } as unknown as JudgmentCache,
      now: () => AT, newId: ids(), editWith: () => undefined, people: o.people ?? null,
      caseBlockedMessage: o.blocked ?? null,
    };
    return { h: renderHook(() => useAuthorities(options)), search };
  };

  it('refuses a query holding a hidden case person like a party name', async () => {
    const m = matterFor('A claim about a notice.');
    const party = await setup({ matter: m }).h.result.current.search('Zorvan Quillfeather transfer', 0);
    const hidden = await setup({ matter: m, people }).h.result.current.search('Mirel Tandakar transfer', 0);
    expect(party.ok).toBe(false);
    expect(hidden.ok).toBe(false);
    if (party.ok || hidden.ok) return;
    expect(hidden.code).toBe(party.code);
    expect(hidden.message).toBe(party.message);
  });

  it('holds a search with the blocked message while the record is not ready', async () => {
    const BLOCKED = translate('en', 'case_register.send_unread');
    const { h, search } = setup({ matter: matterFor('A claim about a notice.'), people: null, blocked: BLOCKED });
    const out = await h.result.current.search('transfer', 0);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toBe(BLOCKED);
    expect(search).not.toHaveBeenCalled();
  });
});
