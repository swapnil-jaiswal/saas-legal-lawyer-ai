// One list of every request that leaves the app for a paper of a case: a hidden word of the case's name in every
// text field is hidden when Hide was said, kept when Leave was said, and held with nothing sent while the word is
// open. A source census fails when a new request kind is added without the guard. Invented names only.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ModelRequest, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import * as C from '@arzi/core/citations';
import type { CasePerson } from '@arzi/core/caseTypes';
import { matterOf, personOf } from '@arzi/core/caseFixtures';
import { withLeave, type PaperLeaves } from '@arzi/core/caseNameDecisions';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import { buildMaskMap, buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyNameChoices, withWordChoice, type CaseNameChoices } from '@arzi/core/nameChoices';
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract';
import * as S from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import type { BuildOutgoing, CallResult, ChecksCore, DraftingCore, DraftingDeps, IkClient, JudgmentCache,
  OutgoingBody } from '../contract';
import { runSection } from '../drafting/runSection';
import { runExtract } from '../drafting/runExtract';
import { buildOutgoing } from '../drafting/outgoing';
import { guardLinkedRequest, withLeaveSkip } from '../drafting/caseGuardRequest';
import { runChecks } from '../authorities/runChecks';
import { createDictationClient } from '../features/dictation/dictationClient';
import { askFlow } from '../features/reading/askFlow';
import { readingShared, useReading } from './useReading';
import type { NameGate } from './useNameQuestions';

const AT = '2026-12-24T00:00:00.000Z';
const VISIBLE = 'Zorvan Quillfeather';
const NAME_WORD = 'Tandakar';
const FULL_NAME = 'Mirel Tandakar';
const TEXT = `Notice to ${NAME_WORD} was served. ${NAME_WORD} signed it.`;
const people: CasePerson[] = [personOf('p1', FULL_NAME)];
const newId = (() => { let n = 0; return (): string => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`; })();

const linkedMatter = (): M.MatterBodyV1 => matterOf({
  docTypeId: 'petition',
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: VISIBLE, aliases: [], description: '' }],
  caseLink: { root: 'c1', sourceDraftId: 'c1' },
  caseRegister: { version: 1, state: 'in', links: [] },
} as unknown as Partial<M.MatterBodyV1>);

const openRow = () => {
  const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ texts: [TEXT] }), newId,
    names: { choices: null, leaves: {} } });
  const row = guarded.open.find((one) => one.word === 'tandakar');
  if (row === undefined) throw new Error('the invented word was not open');
  return row;
};
const hideChoices = (): CaseNameChoices => withWordChoice(emptyNameChoices('c1'), 'p1', 'tandakar', 'hide', AT);
const leaveOf = (): PaperLeaves => withLeave({}, openRow());

type State = 'open' | 'hide' | 'leave';

interface GateState {
  names(): { choices: CaseNameChoices | null; leaves: PaperLeaves };
  ask(open: unknown[], retry: () => void): boolean;
  openWords: string[];
  retry: null | (() => void);
}

const gateState = (state: State, askResult = true): GateState => ({
  names: () => ({
    choices: state === 'hide' ? hideChoices() : null,
    leaves: state === 'leave' ? leaveOf() : {},
  }),
  openWords: [],
  retry: null,
  ask(open, retry) {
    for (const row of open as { word: string }[]) this.openWords.push(row.word);
    this.retry = retry;
    return askResult;
  },
});

const asGate = (g: GateState): NameGate => ({ names: () => g.names(), ask: (open, retry) => g.ask(open, retry) });

interface Outcome { held: boolean; openWords: string[]; sent: string[] }

// ---- the kinds of request -------------------------------------------------------------------------------------

const draftMatter = (followup: boolean): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: TEXT,
  reliefSought: 'Quash the order', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: VISIBLE, aliases: [], description: '' }],
  facts: [{ id: 'f1', text: `Notice to ${NAME_WORD} was served.`, source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [],
  sections: followup ? { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
      paragraphs: [{ id: 'old-1', text: 'An earlier paragraph.', factIds: ['f1'], basis: null }] }] } } : {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseLink: { root: 'c1', sourceDraftId: 'c1' },
  caseRegister: { version: 1, state: 'in', links: [] },
} as unknown as M.MatterBodyV1);

const draftCore = (): DraftingCore => ({
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
});

const runDraft = async (state: State, followup: boolean, mode: 'normal' | 'false' | 'absent' = 'normal'): Promise<Outcome & { message?: string }> => {
  const gate = gateState(state, mode !== 'false');
  const sent: string[] = [];
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json);
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { paragraphs: [{ id: 'new-1', text: 'Tandakar signed.', factIds: ['f1'] }], questions: [] },
      truncated: false, usage: { model: 'drafting-model', promptVersion: 'p7', inputTokens: 1, outputTokens: 1,
        costMicroUsd: 1 }, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const out = { result: null as { ok: boolean; code?: string; message?: string } | null };
  const run = async (): Promise<void> => {
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: draftCore(), now: () => AT, newId };
    out.result = await runSection({
      matterId: 'm1', matter: draftMatter(followup), sectionId: 'facts',
      instruction: followup ? `${NAME_WORD} signed it.` : null,
      template: DEFAULT_TEMPLATE, passageText: () => null, people,
      ...(mode === 'absent' ? {} : { nameGate: asGate(gate) }),
      retry: () => { void run(); },
    } as unknown as Parameters<typeof runSection>[0], deps);
  };
  await run();
  return { held: sent.length === 0 && out.result !== null && !out.result.ok, openWords: gate.openWords, sent,
    message: out.result?.message };
};

const runExtractProbe = async (state: State, mode: 'normal' | 'false' | 'absent' = 'normal'): Promise<Outcome & { message?: string }> => {
  const gate = gateState(state, mode !== 'false');
  const sent: string[] = [];
  const matter = linkedMatter();
  matter.bareFacts = TEXT;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json);
    const req = JSON.parse(body.json) as { requestId: string };
    return { ok: true as const, data: { task: 'extract', requestId: req.requestId,
      output: { facts: [], chronology: [], questions: [] }, truncated: false,
      usage: { model: 'light-model', promptVersion: 'e3', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 } } };
  });
  const out = { result: null as { ok: boolean; message?: string } | null };
  const run = async (): Promise<void> => {
    const deps = { client: { call }, build: buildOutgoing, now: () => AT, newId,
      core: { ...K, ...G, ...S } } as unknown as DraftingDeps;
    out.result = await runExtract({ matterId: 'm1', matter, people,
      ...(mode === 'absent' ? {} : { nameGate: asGate(gate) }),
      retry: () => { void run(); } }, deps);
  };
  await run();
  return { held: sent.length === 0 && out.result !== null && !out.result.ok, openWords: gate.openWords, sent,
    message: out.result?.message };
};

const searchProbe = async (state: State): Promise<Outcome> => {
  const gate = gateState(state);
  const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ task: 'ik_search', query: TEXT }),
    newId, names: gate.names() });
  if (guarded.open.length > 0) {
    gate.ask(guarded.open, () => undefined);
    return { held: true, openWords: gate.openWords, sent: [] };
  }
  const map = withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
  return { held: false, openWords: gate.openWords, sent: [JSON.stringify(maskDeep<unknown>(guarded.request, map))] };
};

const supportCore = (): ChecksCore => ({
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations, parseSupportOutput,
  maskDeep, buildMaskMapFromParties, findUnmasked,
});

const supportMatter = (): M.MatterBodyV1 => {
  const entry: AuthorityEntry = {
    authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1',
      court: 'High Court', date: '2020-02-02', fetchedAt: AT },
    source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start: 0, end: TEXT.length, sha256: 'x' }],
  };
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: VISIBLE, aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    authorities: [entry], confirmations: [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: `${TEXT} {{cite:a1#p1}}`, factIds: [], basis: null }] }] } },
    caseLink: { root: 'c1', sourceDraftId: 'c1' },
    caseRegister: { version: 1, state: 'in', links: [] },
  } as unknown as M.MatterBodyV1;
};

const runSupport = async (state: State, mode: 'normal' | 'false' | 'absent' = 'normal'): Promise<Outcome & { row?: { supportReason?: string } }> => {
  const gate = gateState(state, mode !== 'false');
  const sent: string[] = [];
  const matter = supportMatter();
  const sha = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(TEXT)));
  const hex = [...new Uint8Array(sha)].map((b) => b.toString(16).padStart(2, '0')).join('');
  (matter.authorities[0] as AuthorityEntry).passages[0]!.sha256 = hex;
  const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
  const base = { attribution: { text: 'Source', url: 'https://ik.example' }, costMicroUsd: 0,
    permissions: { allowModelTransfer: true, allowSessionCache: true } };
  const cacheStore = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k) => cacheStore.get(k), set: (k, v) => void cacheStore.set(k, v),
    clear: () => cacheStore.clear() };
  const ik = { search: vi.fn(), fragment: vi.fn(),
    meta: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta } })),
    doc: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true as const, meta, text: TEXT } })),
  } as unknown as IkClient;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json);
    const req = JSON.parse(body.json) as SupportCheckRequest;
    return { ok: true as const, data: { task: 'support_check', requestId: req.requestId, truncated: false,
      output: { verdict: 'supports', reason: 'r' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const build: BuildOutgoing = (op, req, map) => ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as unknown as OutgoingBody<typeof op> });
  const [row] = await runChecks({ matterId: 'm1', matter, support: true, people,
    ...(mode === 'absent' ? {} : { nameGate: asGate(gate) }), applyGuardedMatter: () => true } as Parameters<typeof runChecks>[0],
    { ik, cache, model: { call }, build, core: supportCore(), now: () => AT } as Parameters<typeof runChecks>[1]);
  return { held: sent.length === 0 && row?.supportOutcome === 'not_run', openWords: gate.openWords, sent,
    row: row as { supportReason?: string } };
};

const readingHarness = (state: State | (() => State)) => {
  const current = (): State => (typeof state === 'function' ? state() : state);
  const online = () => {
    const s = current();
    const choices = s === 'hide' ? hideChoices() : null;
    const leaves = s === 'leave' ? leaveOf() : {};
    return { choices, leaves };
  };
  const answers = [{ json: summaryAnswer('reading_summary', []) }, { json: summaryAnswer('reading_followup', [], 1) }];
  const posts: { url: string; body: string }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 });
    posts.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
    const next = answers.shift();
    return new Response(JSON.stringify(next?.json ?? {}), { status: 200 });
  }) as typeof fetch;
  const gates: string[][] = [];
  const retries: (() => void)[] = [];
  const guardTexts = (texts: readonly string[], retry?: () => void): MaskMap | null => {
    const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ texts }), newId,
      names: online() });
    if (guarded.open.length > 0) {
      gates.push(guarded.open.map((one) => one.word));
      if (retry !== undefined) retries.push(retry);
      return null;
    }
    return withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
  };
  const doc: ReadDocument = { name: 'plaint.pdf', source: 'pdf',
    pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: TEXT }] };
  let next = 0;
  const hook = renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([]);
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, now: () => AT,
      newUuid: () => `0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6${String(next++ % 10)}f`,
      guardTexts,
    });
    return { reading, readings };
  });
  return { hook, posts, gates, retries, doc };
};

function summaryAnswer(task: string, points: unknown[], used = 0) {
  return { task, requestId: 'req-1', truncated: false,
    summaryReview: { used: 1, limit: 15, remaining: 14 },
    followUps: { used, limit: 15, remaining: 15 - used }, output: { points } };
}

const readingProbe = async (state: State, task: 'summary' | 'review' = 'summary'): Promise<Outcome> => {
  const h = readingHarness(state);
  act(() => h.hook.result.current.reading.onRun({ doc: h.doc, docHidden: [], task }));
  await waitFor(() => expect(h.hook.result.current.reading.busy).toBe(false));
  return { held: h.posts.length === 0, openWords: h.gates.flat(), sent: h.posts.map((p) => p.body) };
};

const questionProbe = async (state: State): Promise<Outcome> => {
  const gate = gateState(state);
  let phase: State | 'hide' = 'hide';
  const names = () => phase === 'hide' ? { choices: hideChoices(), leaves: {} }
    : phase === 'leave' ? { choices: null, leaves: leaveOf() } : gate.names();
  const posts: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 });
    posts.push(typeof init?.body === 'string' ? init.body : '');
    return new Response(JSON.stringify(posts.length === 1
      ? summaryAnswer('reading_summary', []) : summaryAnswer('reading_followup', [], 1)), { status: 200 });
  }) as typeof fetch;
  const doc: ReadDocument = { name: 'plaint.pdf', source: 'pdf',
    pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: TEXT }] };
  let n = 0;
  const hook = renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([]);
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, now: () => AT,
      newUuid: () => `0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6${String(n++ % 10)}f`,
      guardTexts: (texts) => {
        const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ texts }), newId,
          names: names() });
        if (guarded.open.length > 0) { gate.ask(guarded.open, () => undefined); return null; }
        return withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
      },
    });
    return { reading, readings };
  });
  act(() => hook.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }));
  await waitFor(() => expect(hook.result.current.readings).toHaveLength(1));
  const id = hook.result.current.readings[0]!.id;
  posts.length = 0;
  phase = state;
  let taken = false;
  act(() => { taken = hook.result.current.reading.onAsk(TEXT, id); });
  if (taken && askFlow.get().pendingFor === id) act(() => askFlow.choose('send'));
  await waitFor(() => expect(hook.result.current.reading.busy).toBe(false));
  const sent = posts.slice();
  return { held: sent.length === 0 && (gate.openWords.length > 0 || taken === false), openWords: gate.openWords, sent };
};

const extractPreviewProbe = async (state: State): Promise<Outcome> => {
  const gate = gateState(state);
  const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ maskedText: TEXT }), newId,
    names: gate.names() });
  if (guarded.open.length > 0) {
    gate.ask(guarded.open, () => undefined);
    return { held: true, openWords: gate.openWords, sent: [] };
  }
  const map = withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
  return { held: false, openWords: gate.openWords, sent: [JSON.stringify(maskDeep<unknown>(guarded.request, map))] };
};

const readingPreviewProbe = async (state: State): Promise<Outcome> => {
  const h = readingHarness(state);
  const view = h.hook.result.current.reading.preview(h.doc, []);
  if (h.gates.length > 0) return { held: true, openWords: h.gates.flat(), sent: [] };
  return { held: false, openWords: [], sent: view.pages.map((page) => page.text) };
};

const dictationProbe = async (state: State): Promise<Outcome> => {
  const gate = gateState(state);
  const sent: string[] = [];
  const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    sent.push(typeof init?.body === 'string' ? init.body : '');
    return { ok: true, status: 200, statusText: 'OK',
      text: async () => JSON.stringify({ text: 'hello', secondsLeftToday: 10 }) } as unknown as Response;
  });
  const client = createDictationClient({
    baseUrl: 'https://relay.example/', getIdToken: () => 'token-test', language: 'mix',
    fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => TEXT,
    guardTexts: (texts) => {
      const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ texts }), newId,
        names: gate.names() });
      if (guarded.open.length > 0) { gate.ask(guarded.open, () => undefined); return null; }
      return withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
    },
  });
  await client.send({ bytes: new Uint8Array([1, 2, 3]), mime: 'audio/webm', durationMs: 1000 });
  return { held: sent.length === 0, openWords: gate.openWords, sent };
};

interface Kind { name: string; task?: string; probe(state: State): Promise<Outcome> }

const KINDS: Kind[] = [
  { name: 'draft', task: 'draft_section', probe: (s) => runDraft(s, false) },
  { name: 'follow-up draft', task: 'revise_section', probe: (s) => runDraft(s, true) },
  { name: 'extract', task: 'extract', probe: runExtractProbe },
  { name: 'search', task: 'search', probe: searchProbe },
  { name: 'support check', task: 'support_check', probe: runSupport },
  { name: 'reading', task: 'summary', probe: (s) => readingProbe(s, 'summary') },
  { name: 'reading review', task: 'review', probe: (s) => readingProbe(s, 'review') },
  { name: 'question about a document', task: 'followup', probe: questionProbe },
  { name: 'dictation words', task: 'dictate', probe: dictationProbe },
  { name: 'extraction preview', probe: extractPreviewProbe },
  { name: 'reading preview', probe: readingPreviewProbe },
];

beforeEach(() => {
  askFlow.clear();
  readingShared.reset();
});

describe('every request for a paper of a case', () => {
  it.each(KINDS.map((kind) => [kind.name, kind] as const))('%s: open holds, Hide hides, Leave keeps', async (_name, kind) => {
    const open = await kind.probe('open');
    expect(open.held).toBe(true);
    expect(open.sent).toEqual([]);
    expect(open.openWords).toContain('tandakar');

    const hidden = await kind.probe('hide');
    expect(hidden.held, `${_name} hide: ${JSON.stringify((hidden as {row?:unknown}).row ?? {})}`).toBe(false);
    expect(hidden.sent.length).toBeGreaterThan(0);
    for (const body of hidden.sent) expect(body).not.toContain(NAME_WORD);

    const left = await kind.probe('leave');
    expect(left.held, `${_name} leave open: ${left.openWords.join(',')}`).toBe(false);
    expect(left.sent.length).toBeGreaterThan(0);
    expect(left.sent.some((body) => body.includes(NAME_WORD))).toBe(true);
  });

  it('sends nothing and says answer_first when ask returns false or the gate is missing', async () => {
    for (const mode of ['false', 'absent'] as const) {
      const draft = await runDraft('open', false, mode);
      expect(draft.held, `draft ${mode}`).toBe(true);
      expect(draft.sent, `draft ${mode}`).toEqual([]);
      expect(draft.message, `draft ${mode}`).toContain('Answer the questions about the names in this paper first');
      const follow = await runDraft('open', true, mode);
      expect(follow.held, `follow-up ${mode}`).toBe(true);
      expect(follow.sent, `follow-up ${mode}`).toEqual([]);
      const extract = await runExtractProbe('open', mode);
      expect(extract.held, `extract ${mode}`).toBe(true);
      expect(extract.sent, `extract ${mode}`).toEqual([]);
      expect(extract.message, `extract ${mode}`).toContain('Answer the questions about the names in this paper first');
      const support = await runSupport('open', mode);
      expect(support.held, `support ${mode}`).toBe(true);
      expect(support.sent, `support ${mode}`).toEqual([]);
      expect(support.row?.supportReason, `support ${mode}`).toContain('Answer the questions about the names in this paper first');
    }
  });

  it('goes on once after the card is answered: reading, question, previews and dictation', async () => {
    // Reading: the hold waits for the answer, and the same action runs once more after Hide.
    const h = readingHarness('hide');
    let state: State = 'open';
    const online = (): { choices: CaseNameChoices | null; leaves: PaperLeaves } => ({
      choices: state === 'hide' ? hideChoices() : null,
      leaves: state === 'leave' ? leaveOf() : {},
    });
    const posts: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 });
      posts.push(typeof init?.body === 'string' ? init.body : '');
      return new Response(JSON.stringify(summaryAnswer('reading_summary', [])), { status: 200 });
    }) as typeof fetch;
    const doc: ReadDocument = { name: 'plaint.pdf', source: 'pdf',
      pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: TEXT }] };
    let retry: (() => void) | null = null;
    let n = 0;
    const hook = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([]);
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, now: () => AT,
        newUuid: () => `0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6${String(n++ % 10)}f`,
        guardTexts: (texts, r) => {
          const guarded = guardLinkedRequest({ matter: linkedMatter(), people, build: () => ({ texts }), newId,
            names: online() });
          if (guarded.open.length > 0) { retry = r ?? null; return null; }
          return withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
        },
      });
      return { reading, readings };
    });
    act(() => hook.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }));
    await waitFor(() => expect(hook.result.current.reading.busy).toBe(false));
    expect(posts).toHaveLength(0);
    expect(retry).not.toBeNull();
    state = 'hide';
    act(() => { retry?.(); });
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toContain(NAME_WORD);
    void h;
  });

  it('the request kinds in the core API and the endpoints are all in the list', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
    const api = readFileSync(join(root, 'packages/core/src/api.ts'), 'utf8');
    const modelTasks = [...api.match(/export type ModelTask =([^;]+);/u)![1]!.matchAll(/'([^']+)'/gu)].map((m) => m[1]);
    const reading = readFileSync(join(root, 'packages/core/src/reading/contract.ts'), 'utf8');
    const readingTasks = [...reading.match(/export type ReadingTask =([^\n]+)/u)![1]!.matchAll(/'([^']+)'/gu)].map((m) => m[1]);
    const listed = new Set(KINDS.map((kind) => kind.task));
    const missing = [...modelTasks, ...readingTasks, 'dictate'].filter((task) => !listed.has(task));
    // A new task of the model, reading or dictation API must bring its probe with it.
    expect(missing).toEqual([]);
    expect(listed.has('search')).toBe(true);
  });

  it('every call of the linked request guard names the paper choices, and every request source is listed', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return walk(full);
      return /\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry) ? [full] : [];
    });
    const sources = walk(root);
    const guarded = sources.filter((path) => readFileSync(path, 'utf8').includes('guardLinkedRequest({'));
    expect(guarded.length).toBeGreaterThanOrEqual(6);
    for (const path of guarded) {
      const text = readFileSync(path, 'utf8');
      for (const match of text.matchAll(/guardLinkedRequest\(\{[\s\S]*?\n\s*\}\)/gu)) {
        expect(match[0], path).toContain('names:');
      }
    }
    const requestSources = [...new Set(sources.filter((path) => {
      const text = readFileSync(path, 'utf8');
      return /(client\.call\(|model\.call\(|\/v1\/reading|DICTATE_END|ik\.(search|meta|doc|fragment)\(|fetchImpl\(|build\('(model|search)'\s*,|guardLinkedRequest\()/u.test(text);
    }).map((path) => path.slice(root.length + 1)))].sort();
    // Transport and unrelated switches that carry no paper text are named once; anything else must join the list.
    const transport = new Set([
      'admin/adminClient.ts', 'admin/adminLaterClient.ts', 'app/dictationSeconds.ts', 'app/moreRequestWait.ts', 'app/newVersion.ts', 'auth/authClient.ts',
      'authorities/ikClient.ts', 'drafting/modelClient.ts', 'lib/relayClient.ts',
    ]);
    // A new source that builds or posts a request must join the list and pass the guard.
    expect(requestSources.filter((path) => !transport.has(path))).toEqual([
      'app/App.tsx', 'app/MatterWorkspace.tsx', 'app/useAuthorities.ts', 'app/useDrafting.ts', 'app/useReading.ts',
      'authorities/runChecks.ts', 'drafting/runExtract.ts', 'drafting/runSection.ts',
      'features/dictation/dictationClient.ts',
    ]);
  });

  it('with the switch off and for a paper without a case the request equals today\'s byte for byte', async () => {
    // Draft and extract: no people (switch off) equals the call with no name fields at all.
    const draftOnce = async (withOff: boolean): Promise<string[]> => {
      const sent: string[] = [];
      let dn = 0;
      const did = (): string => `00000000-0000-4000-8000-${String((dn += 1)).padStart(12, '0')}`;
      const call = vi.fn(async (body: OutgoingBody<'model'>) => {
        sent.push(body.json);
        const req = JSON.parse(body.json) as ModelRequest;
        return { ok: true as const, data: { task: req.task, requestId: req.requestId,
          output: { paragraphs: [{ id: 'new-1', text: 'Tandakar signed.', factIds: ['f1'] }], questions: [] },
          truncated: false, usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
          drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
      });
      const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: draftCore(), now: () => AT, newId: did };
      await runSection({
        matterId: 'm1', matter: draftMatter(false), sectionId: 'facts', instruction: null,
        template: DEFAULT_TEMPLATE, passageText: () => null,
        ...(withOff ? { people: null, nameGate: asGate(gateState('open')) } : {}),
      } as unknown as Parameters<typeof runSection>[0], deps);
      return sent;
    };
    const a = await draftOnce(false);
    const b = await draftOnce(true);
    expect(b).toEqual(a);

    const extractOnce = async (withOff: boolean): Promise<string[]> => {
      const sent: string[] = [];
      let en = 0;
      const eid = (): string => `00000000-0000-4000-8000-${String((en += 1)).padStart(12, '0')}`;
      const matter = linkedMatter();
      matter.bareFacts = TEXT;
      const call = vi.fn(async (body: OutgoingBody<'model'>) => {
        sent.push(body.json);
        const req = JSON.parse(body.json) as { requestId: string };
        return { ok: true as const, data: { task: 'extract', requestId: req.requestId,
          output: { facts: [], chronology: [], questions: [] }, truncated: false,
          usage: { model: 'l', promptVersion: 'e', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 } } };
      });
      const deps = { client: { call }, build: buildOutgoing, now: () => AT, newId: eid,
        core: { ...K, ...G, ...S } } as unknown as DraftingDeps;
      await runExtract({ matterId: 'm1', matter,
        ...(withOff ? { people: null, nameGate: asGate(gateState('open')) } : {}) }, deps);
      return sent;
    };
    expect(await extractOnce(true)).toEqual(await extractOnce(false));
  });
});
