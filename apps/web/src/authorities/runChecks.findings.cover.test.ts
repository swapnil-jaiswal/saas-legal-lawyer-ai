// The whole table of identity x passage x quotation x support outcome, made by the REAL runChecks and read by the
// REAL rule table, against one rule: if any finding is present, no self-check opens it.
//
// A finding is a definite answer about the citation: the judgment was not found, its details differ, the quotation
// differs, or a passage that was marked can no longer be found or has changed. A service error, a support check that
// could not be run and "nothing looked up yet" are not findings, and only those may be covered by the advocate's own
// check (selfCheck.ts, decisions 5 and 6).
//
// Every row here is produced by runChecks itself, never written by hand, so the combinations the app really makes are
// the ones tested: in particular a support check run after a lookup that found a problem, which is the one that used
// to hide it (supportOutcome 'lookup_failed' read before the finding).
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry, CitationCheck, DownloadGate } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import { citationOutcome, gateWithSelfChecks, ikSideOf } from '@arzi/core/selfCheck';
import type { IkSide } from '@arzi/core/selfCheck';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody } from '../contract';
import { runChecks } from './runChecks';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const CITE = '(2020) 1 ABC 1';
// A passage of an invented judgment, long enough to be a quotation the checks read.
const SLICE = 'No order of eviction can be passed without giving the occupant a fair hearing first';
const DOC_TEXT = `First paragraph of the invented judgment.\n\n${SLICE}.\n\nLast paragraph.`;
const P_START = DOC_TEXT.indexOf(SLICE);
const P_END = P_START + SLICE.length;

// The same core the workspace hands the checks: every function is the real one.
const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) => ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as unknown as OutgoingBody<typeof op> });

const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: [CITE] };
const FAIL = { ok: false as const, status: 502, code: 'upstream_error' as const, message: 'x', retryable: true };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: DOC_TEXT } };
const MISS = { ok: true as const, data: { ...base, found: false as const } };

let SHA = '';
const shaOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const matter = (kind: 'passage' | 'gone' | 'changed', texts: string[]): M.MatterBodyV1 => {
  const passages = kind === 'gone' ? [] : [{ id: 'p1', start: P_START, end: P_END,
    sha256: kind === 'changed' ? SHA.split('').reverse().join('') : SHA }];
  const entry: AuthorityEntry = { authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: CITE,
    court: meta.court, date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found', passages };
  return { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    authorities: [entry], confirmations: [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: texts.map((text, i) => ({ id: `g${i + 1}`, text, factIds: [], basis: null })) }] } } };
};

/** What the relay answers: the meta lookup, the document, and the model's support verdict. */
interface Answers { meta: CallResult<IkMetaResponse>; doc: CallResult<IkDocResponse>; model: 'ok' | 'fail' | 'unsupported' }

const runWith = async (kind: 'passage' | 'gone' | 'changed', text: string, answers: Answers, support: boolean,
  cache?: JudgmentCache): Promise<CitationCheck[]> => {
  const store = new Map<string, { meta: unknown; text: string }>();
  const held = cache ?? { get: (k: string) => store.get(k), set: (k: string, v: { meta: unknown; text: string }) => void store.set(k, v),
    clear: () => store.clear() } as JudgmentCache;
  const ik = { search: vi.fn(), fragment: vi.fn(),
    meta: vi.fn(async () => answers.meta), doc: vi.fn(async () => answers.doc) } as unknown as IkClient;
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    if (answers.model === 'fail') return FAIL as unknown as CallResult<ModelResponse>;
    const request = JSON.parse(body.json) as SupportCheckRequest;
    return { ok: true, data: { task: 'support_check', requestId: request.requestId, truncated: false,
      output: { verdict: answers.model === 'unsupported' ? 'does_not_support' : 'supports', reason: 'r' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  return runChecks({ matterId: MATTER_ID, matter: matter(kind, [text]), support }, {
    ik, cache: held, model: { call }, build, core, now: () => AT });
};

// The same rule the workspace uses to recognise a row that found a definite problem.
const isFinding = (row: CitationCheck): boolean => row.identity === 'not_found' || row.identity === 'details_differ'
  || row.quotation === 'differs' || row.passageStatus === 'not_found' || row.passageStatus === 'changed';

const PROBLEM_SIDES = new Set<IkSide>(['not_found', 'details_differ', 'quote_differs', 'passage_not_found', 'passage_changed']);

/** The gate the export screen asks, with a current self-check for this very occurrence. */
const gateWith = (key: string, side: IkSide): ReturnType<typeof gateWithSelfChecks> => {
  const items: DownloadGate['blocking'] = [{ key, reason: 'missing' }];
  return gateWithSelfChecks({ base: { allowed: false, blocking: items, unlisted: 0 },
    sides: new Map([[key, side]]), plain: [], selfStates: new Map([[key, 'current']]), enabled: true });
};

/** Every combination the real checks were seen to make, so a missing one is noticed. */
const seen = new Set<string>();

const MARKER = '{{cite:a1#p1}}';
const PLAIN_CLAIM = `The order was quashed ${MARKER}.`;
const QUOTED = `It was said that "${SLICE}" ${MARKER}.`;
const QUOTED_WRONG = 'It was said that "No order of eviction may be passed against a tenant in any case at all" ' + MARKER + '.';

const ANSWERS: readonly { name: string; answers: Answers; text: string; kind: 'passage' | 'gone' | 'changed' }[] = [
  { name: 'found, plain claim, support answers', kind: 'passage', text: PLAIN_CLAIM,
    answers: { meta: META_OK, doc: DOC_OK, model: 'ok' } },
  { name: 'found, plain claim, support refused', kind: 'passage', text: PLAIN_CLAIM,
    answers: { meta: META_OK, doc: DOC_OK, model: 'fail' } },
  { name: 'found, quotation exact', kind: 'passage', text: QUOTED, answers: { meta: META_OK, doc: DOC_OK, model: 'ok' } },
  { name: 'found, quotation differs, support answers', kind: 'passage', text: QUOTED_WRONG,
    answers: { meta: META_OK, doc: DOC_OK, model: 'ok' } },
  { name: 'found, quotation differs, support refused', kind: 'passage', text: QUOTED_WRONG,
    answers: { meta: META_OK, doc: DOC_OK, model: 'fail' } },
  { name: 'judgment not found, support asked', kind: 'passage', text: PLAIN_CLAIM,
    answers: { meta: MISS, doc: MISS, model: 'ok' } },
  { name: 'judgment not found, document missing but meta there', kind: 'passage', text: QUOTED,
    answers: { meta: META_OK, doc: MISS, model: 'fail' } },
  { name: 'details differ, support refused', kind: 'passage', text: PLAIN_CLAIM,
    answers: { meta: { ok: true, data: { ...base, found: true, meta: { ...meta, citations: ['(1999) 9 XXX 9'] } } },
      doc: { ok: true, data: { ...base, found: true, meta: { ...meta, citations: ['(1999) 9 XXX 9'] }, text: DOC_TEXT } },
      model: 'fail' } },
  { name: 'lookup failed, support refused', kind: 'passage', text: PLAIN_CLAIM,
    answers: { meta: FAIL, doc: FAIL, model: 'fail' } },
  { name: 'passage gone from the register', kind: 'gone', text: PLAIN_CLAIM,
    answers: { meta: META_OK, doc: DOC_OK, model: 'fail' } },
  { name: 'passage changed', kind: 'changed', text: PLAIN_CLAIM,
    answers: { meta: META_OK, doc: DOC_OK, model: 'ok' } },
];

describe('the findings of the real runChecks, against one rule: a finding is never covered', () => {
  it('sets up the digests the fixtures need', async () => {
    SHA = await shaOf(contextText(SLICE));
    expect(SHA).toMatch(/^[0-9a-f]{64}$/);
  });

  for (const scenario of ANSWERS) {
    for (const support of [false, true]) {
      it(`${scenario.name} (support ${support ? 'asked' : 'not asked'}): a finding stands, a service error may be covered`,
        async () => {
          // One cache for both runs of the same judgment, so the second run reads the same document.
          const store = new Map<string, { meta: unknown; text: string }>();
          const cache: JudgmentCache = { get: (k) => store.get(k), set: (k, v) => void store.set(k, v), clear: () => store.clear() };
          const rows = await runWith(scenario.kind, scenario.text, scenario.answers, support, cache);
          expect(rows.length).toBe(1);
          const row = rows[0]!;
          const key = row.occurrence.key;
          // The side the rule table reads for a current self-check, on this real row.
          const side = ikSideOf(row, 'current');
          seen.add([row.identity, row.passageStatus, row.quotation, row.supportOutcome].join(' x '));
          const outcome = citationOutcome(side, 'current', true);
          const gate = gateWith(key, side);
          if (isFinding(row)) {
            // A definite problem keeps its own side, its own block and no form.
            expect(PROBLEM_SIDES.has(side), `side of a finding: ${side}`).toBe(true);
            expect(outcome.status).toBe('problem');
            expect(outcome.blocks).not.toBeNull();
            expect(outcome.mayRecord).toBe(false);
            // And the download stays shut, whatever the advocate recorded.
            expect(gate.allowed).toBe(false);
            expect(gate.selfChecked).toEqual([]);
            expect(gate.blocking.map((entry) => entry.key)).toEqual([key]);
          } else {
            // Nothing was found against the citation: the advocate's own check opens it (a current Indian Kanoon
            // confirmation keeps its own status, which is allowed too).
            expect(PROBLEM_SIDES.has(side)).toBe(false);
            expect(['self_checked', 'confirmed']).toContain(outcome.status);
            expect(outcome.blocks).toBeNull();
            if (outcome.status === 'self_checked') expect(gate.allowed).toBe(true);
            else expect(gate.selfChecked).toEqual([]);
          }
        });
    }
  }

  it('a support check never turns a finding into a side a self-check covers', async () => {
    // The same lookup, run with and without the paid support check. An error from the support check may make an
    // unchecked citation a service error (which the advocate may cover), but it may never move a row that found a
    // problem onto a side a self-check opens.
    for (const scenario of ANSWERS) {
      const store = new Map<string, { meta: unknown; text: string }>();
      const cache: JudgmentCache = { get: (k) => store.get(k), set: (k, v) => void store.set(k, v), clear: () => store.clear() };
      const free = (await runWith(scenario.kind, scenario.text, scenario.answers, false, cache))[0]!;
      const paid = (await runWith(scenario.kind, scenario.text, scenario.answers, true, cache))[0]!;
      if (!isFinding(free) && !isFinding(paid)) {
        // No finding either way: whichever side the error leaves is a side the table lets the advocate cover.
        expect(['none', 'lookup_failed', 'found_unconfirmed', 'confirmed_current', 'confirmed_lapsed'])
          .toContain(ikSideOf(paid, 'current'));
        continue;
      }
      expect(ikSideOf(free, 'current'), `${scenario.name}: free run`).toBe(ikSideOf(paid, 'current'));
      expect(PROBLEM_SIDES.has(ikSideOf(paid, 'current')), `${scenario.name}: support asked`).toBe(true);
    }
  });

  it('read every combination the app can make, not a hand-written subset', () => {
    // The shape of a row, as the checks build it, is four fields: the lookup of the judgment, the state of the
    // stored passage, the quotation, and the support check. Every combination below was produced by runChecks above.
    expect([...seen].sort()).toEqual([
      'details_differ x available x not_applicable x lookup_failed',
      'details_differ x available x not_applicable x not_run',
      'found x available x differs x lookup_failed',
      'found x available x differs x not_run',
      'found x available x differs x supports',
      'found x available x exact x not_run',
      'found x available x exact x supports',
      'found x available x not_applicable x lookup_failed',
      'found x available x not_applicable x not_run',
      'found x available x not_applicable x supports',
      'found x changed x not_applicable x not_run',
      'found x not_found x not_applicable x lookup_failed',
      'found x not_found x not_applicable x not_run',
      'lookup_failed x lookup_failed x not_applicable x lookup_failed',
      'lookup_failed x lookup_failed x not_applicable x not_run',
      'not_found x not_found x not_applicable x lookup_failed',
      'not_found x not_found x not_applicable x not_run',
      'not_found x not_found x not_checked x lookup_failed',
      'not_found x not_found x not_checked x not_run',
    ]);
  });
});
