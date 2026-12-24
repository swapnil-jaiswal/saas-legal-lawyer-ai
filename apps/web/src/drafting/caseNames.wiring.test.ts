// The case register's name guard on every outgoing road: section, extract, support check and reading.
// Invented names only; Latin, Hindi spelling and a different case.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ModelRequest, SupportCheckRequest } from '@arzi/core/api';
import { matterOf, paperFact, personOf } from '@arzi/core/caseFixtures';
import type { CasePerson } from '@arzi/core/caseTypes';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import { appendRevision, buildSectionRequest } from '@arzi/core/sections';
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput } from '@arzi/core/grounding';
import { stripUnlisted, validateCiteMarkers } from '@arzi/core/citations';
import { propositionFor } from '@arzi/core/checks';
import type { MatterBodyV1, SectionSpec } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract';
import type { BuildOutgoing, ChecksCore, DraftingCore, DraftingDeps, IkClient, ModelClient, OutgoingBody } from '../contract';
import { askFlow } from '../features/reading/askFlow';
import { readingShared, useReading } from '../app/useReading';
import { useDrafting } from '../app/useDrafting';
import type { DraftingOptions } from '../app/useDrafting';
import { runChecks } from '../authorities/runChecks';
import { guardRequest } from './caseNameGuard';
import { buildOutgoing } from './outgoing';
import { runExtract } from './runExtract';
import { runSection } from './runSection';

const AT = '2031-03-01T10:00:00.000Z';
const NAMES = /mirel|tandakar|मिरेल|टंडाकर/i;
const people: CasePerson[] = [personOf('p2', 'Mirel Tandakar')];
const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const caseField = { caseRegister: { version: 1 as const, state: 'in' as const, links: [] } };
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };

const draftingCore: DraftingCore = {
  buildMaskMapFromParties, maskDeep, unmaskDeep, findUnmasked, buildSectionRequest,
  parseSectionOutput, parseExtractOutput, enforceGrounding, groundExtraction,
  validateCiteMarkers, stripUnlisted, appendRevision, catalogue: [] as SectionSpec[],
};
const build: BuildOutgoing = (op, request, map) => buildOutgoing(op, request, map);

const ids = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe('runSection: the case register guard', () => {
  const matterWith = (text: string): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [visible],
    facts: [paperFact('f1', text)], ...caseField });
  const run = async (matter: MatterBodyV1, list: readonly CasePerson[] | null | undefined,
    sent: string[], extra: Partial<Parameters<typeof runSection>[0]> = {}) => {
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, truncated: false,
        output: { paragraphs: [], questions: [] },
        usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const deps: DraftingDeps = { client: { call } as ModelClient, build, core: draftingCore, now: () => AT, newId: ids() };
    return runSection({ matterId: 'm1', matter, sectionId: 'facts', instruction: null, template: DEFAULT_TEMPLATE,
      passageText: () => null, ...(list === undefined ? {} : { people: list }), ...extra }, deps);
  };

  it.each([
    'The order names Mirel Tandakar in the shop.',
    'The order names MIREL TANDAKAR in the shop.',
  ])('hides a hidden case name in a section request: %s', async (text) => {
    const sent: string[] = [];
    const result = await run(matterWith(text), people, sent);
    expect(result.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(NAMES);
  });

  it('never sends an unconfirmed Devanagari spelling without a question', async () => {
    const sent: string[] = [];
    const asked: unknown[][] = [];
    const result = await run(matterWith('The order names मिरेल टंडाकर in the shop.'), people, sent, {
      nameGate: {
        names: () => ({ choices: null, leaves: {} }),
        ask: (open) => { asked.push(open); return true },
      },
    });
    expect(result.ok).toBe(false);
    expect(sent).toEqual([]);
    expect(asked).toHaveLength(1);
    expect(JSON.stringify(asked[0])).toContain('मिरेल');
  });

  it('with null people sends the identical body as before', async () => {
    const a: string[] = [];
    const b: string[] = [];
    const c: string[] = [];
    await run(matterWith('The order names Mirel Tandakar.'), null, a);
    await run(matterWith('The order names Mirel Tandakar.'), undefined, b);
    await run(matterWith('The order names Mirel Tandakar.'), null, c);
    expect(a[0]).toBe(b[0]);
    expect(b[0]).toBe(c[0]);
  });

  it('never sends a preview request prepared before the person was added, hidden', async () => {
    const matter = matterWith('The order names Mirel Tandakar.');
    const request = buildSectionRequest({ m: matter, matterId: 'm1', sectionId: 'facts', instruction: null,
      requestId: 'r-before', passageText: () => null });
    const map = buildMaskMapFromParties(matter.parties);
    const body = buildOutgoing('model', request, map);
    if (!body.ok) throw new Error(body.message);
    const sent: string[] = [];
    await run(matter, people, sent, { request, body: body.body });
    expect(sent[0]).not.toMatch(NAMES);
  });
});

describe('runExtract: the case register guard', () => {
  const matterWith = (text: string): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [visible],
    impugnedOrder: { text, date: '2031-01-05', authority: 'Tehsildar', reference: 'R-1' }, ...caseField });
  const run = async (matter: MatterBodyV1, list: readonly CasePerson[] | null | undefined, sent: string[]) => {
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as { requestId: string };
      return { ok: true as const, data: { task: 'extract' as const, requestId: req.requestId, truncated: false,
        output: { facts: [], chronology: [], questions: [] },
        usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const deps: DraftingDeps = { client: { call } as ModelClient, build, core: draftingCore, now: () => AT, newId: ids() };
    return runExtract({ matterId: 'm1', matter, ...(list === undefined ? {} : { people: list }) }, deps);
  };

  it.each([
    'Mirel Tandakar shall vacate the shop.',
    'MIREL TANDAKAR shall vacate the shop.',
    'मिरेल टंडाकर shall vacate the shop.',
  ])('hides a hidden case name in an extract request: %s', async (text) => {
    const sent: string[] = [];
    const result = await run(matterWith(text), people.map((one) => ({ ...one, aliases: [...one.aliases, 'मिरेल टंडाकर'] })), sent);
    expect(result.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(NAMES);
  });

  it('with null people sends the identical body as before', async () => {
    const a: string[] = [];
    const b: string[] = [];
    await run(matterWith('Mirel Tandakar shall vacate the shop.'), null, a);
    await run(matterWith('Mirel Tandakar shall vacate the shop.'), undefined, b);
    expect(a[0]).toBe(b[0]);
  });
});

describe('support check and reading: the case register guard', () => {
  const HELD = 'No order of eviction can be passed without giving the occupant a fair hearing first';
  let SHA = '';
  const TEXT = `The petitioner Mirel Tandakar was not heard.\n\n${HELD}.`;
  const P_START = TEXT.indexOf(HELD);
  const P_END = P_START + HELD.length;
  const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
    permissions: { allowModelTransfer: true, allowSessionCache: true } };
  const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
  const supportMatter = (text: string): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [visible],
    ...caseField, sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } },
    authorities: [{ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1',
      court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
      passages: [{ id: 'p1', start: P_START, end: P_END, sha256: SHA }] }] as never });

  it('hides a hidden case name in a support-check request', async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(HELD));
    SHA = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const sent: string[] = [];
    const ik = {
      search: vi.fn(), fragment: vi.fn(),
      meta: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta } })),
      doc: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta, text: TEXT } })),
    } as unknown as IkClient;
    const core: ChecksCore = {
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
    const modelCall = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as SupportCheckRequest;
      return { ok: true as const, data: { task: 'support_check' as const, requestId: req.requestId, truncated: false,
        output: { verdict: 'supports', reason: 'it says so' }, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const matter = supportMatter('Mirel Tandakar was evicted without any hearing {{cite:a1#p1}}.');
    const rows = await runChecks({ matterId: 'm1', matter, people, applyGuardedMatter: () => true },
      { ik, cache: { get: () => undefined, set: () => undefined, clear: () => undefined } as never,
        model: { call: modelCall }, build, core, now: () => AT, newId: ids() });
    expect(rows).toHaveLength(1);
    expect(modelCall).toHaveBeenCalledTimes(1);
    expect(sent[0]).not.toMatch(NAMES);
  });

  const readingDoc = (text: string): ReadDocument => ({ name: 'notice.pdf', source: 'pdf',
    pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] });

  it('hides a hidden case name in a reading request', async () => {
    const posts: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/v1/me')) return new Response('{}', { status: 200 });
      posts.push(typeof init?.body === 'string' ? init.body : '');
      return new Response(JSON.stringify({ task: 'reading_summary', requestId: 'req-1', truncated: false,
        summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
        output: { points: [] } }), { status: 200 });
    }) as typeof fetch;
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField });
    askFlow.clear();
    readingShared.reset();
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([]);
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMapFromParties(matter.parties), readings, onReadings: setReadings,
        guardTexts: (texts) => buildMaskMapFromParties(
          guardRequest({ matter, people, build: () => texts, newId: ids() }).matter.parties),
        now: () => AT, newUuid: () => '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
      });
      return { reading, readings };
    });
    act(() => h.result.current.reading.onRun({ doc: readingDoc('Notice to Mirel Tandakar, also MIREL TANDAKAR and मिरेल टंडाकर.'),
      docHidden: [], task: 'summary' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toMatch(NAMES);
  });

  it('sends nothing while the linked case record is loading or unreadable', async () => {
    const posts: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/me')) return new Response('{}', { status: 200 });
      posts.push(typeof init?.body === 'string' ? init.body : '');
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    const matter = matterOf({ docTypeId: 'petition', parties: [visible], ...caseField });
    const h = renderHook(() => useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMapFromParties(matter.parties), readings: [], onReadings: () => undefined,
      caseBlockedMessage: 'The register of this case is still loading or could not be read, so nothing was sent. Try again.',
      now: () => AT, newUuid: () => '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
    }));
    act(() => h.result.current.onRun({ doc: readingDoc('Notice to Mirel Tandakar.'), docHidden: [], task: 'summary' }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(posts).toHaveLength(0);
  });
});

describe('send preview: the guarded matter is what is shown and sent', () => {
  const matterWithName = (): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [visible],
    facts: [paperFact('f1', 'The order names Mirel Tandakar.')], ...caseField });

  const setup = (o: { matter?: MatterBodyV1; blocked?: string | null; apply?: boolean } = {}) => {
    const runSectionFn = vi.fn(async () => ({ ok: true as const, matter: matterWithName(), usage, addedQuestions: 0 }));
    const applied: MatterBodyV1[] = [];
    let n = 0;
    const options = (matter: MatterBodyV1): DraftingOptions => ({
      matterId: 'd1', matter, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn: vi.fn(async () => ({
        ok: true as const, matter, usage, addedQuestions: 0 })),
      core: draftingCore, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++n}` },
      passageText: () => null, currentLine: () => 'line-1',
      editLine: async () => 'here',
      people, caseBlockedMessage: o.blocked ?? null,
      applyGuardedMatter: o.apply === false ? undefined : (guarded) => { applied.push(guarded); return true; },
    });
    const view = renderHook(() => useDrafting(options(o.matter ?? matterWithName())));
    return { ...view, runSectionFn, applied };
  };

  it('shows a name added by the guard masked, persists it and tells the lawyer', () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.json).not.toMatch(NAMES);
    expect(t.applied).toHaveLength(1);
    expect(t.result.current.status).toMatch(/Mirel Tandakar/);
  });

  it('does not build a preview when the added name cannot be saved', () => {
    const t = setup({ apply: false });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toMatch(/could not be added/);
  });

  it('sends nothing for a linked paper whose record cannot be read or is loading', async () => {
    const t = setup({ blocked: 'The register of this case is still loading or could not be read, so nothing was sent. Try again.' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toMatch(/still loading or could not be read/);
    await act(async () => { await t.result.current.confirmSend(); });
    await act(async () => { await t.result.current.extract(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
  });
});
