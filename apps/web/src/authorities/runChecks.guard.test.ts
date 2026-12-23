// The case register's names guard before a support-check request: a hidden person of the case whose name stands in
// the claim that would be sent is hidden even when the paper's own party list does not hold that person. The it.fails
// case waits for the guard to be wired into the check's request, which takes the people list of the case as `people`
// on the run's input; the plain case holds today (a hidden word already on the paper is masked, and the claim goes).
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { maskDeep, buildMaskMapFromParties, findUnmasked } from '@arzi/core/masking';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { personOf } from '@arzi/core/caseFixtures';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody } from '../contract';
import { runChecks } from './runChecks';

const AT = '2026-12-21T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const HIDDEN = /tandakar/i;
const CLAIM = 'Tandakar was heard {{cite:a1#p1}}.';
const PASSAGE = 'No order of eviction is valid without a hearing.';
const DOC_TEXT = `An introductory paragraph.\n\n${PASSAGE}\n\nA closing paragraph.`;
const P_START = DOC_TEXT.indexOf(PASSAGE);
const P_END = P_START + PASSAGE.length;

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) => {
  const json = JSON.stringify(maskDeep(req, map));
  if (findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
  return { ok: true, body: { op, json } as unknown as OutgoingBody<typeof op> };
};

const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: DOC_TEXT } };

let SHA = '';
beforeAll(async () => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(PASSAGE)));
  SHA = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
});

// One visible party; withHiddenParty puts the hidden word on the paper's own list, as taking a register entry into
// the paper does. The paper is joined to a case (caseRegister present), so the guard runs on its requests.
const matter = (claim: string, withHiddenParty: boolean): M.MatterBodyV1 => {
  const entry: AuthorityEntry = { authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: meta.citations[0]!,
    court: meta.court, date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start: P_START, end: P_END, sha256: SHA }] };
  return { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      ...(withHiddenParty ? [{ id: 'ph', role: 'other_person' as const, order: 2, name: 'Mira Tandakar',
        aliases: ['Tandakar'], description: 'Hidden word', hidden: true as const }] : []),
    ],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    authorities: [entry], confirmations: [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: claim, factIds: [], basis: null }] }] } } } as unknown as M.MatterBodyV1;
};
// The paper is joined to a case, so the case register's state is on it and the guard runs on its requests.
const joined = (m: M.MatterBodyV1): M.MatterBodyV1 => ({ ...(m as unknown as Record<string, unknown>),
  caseRegister: { version: 1, state: 'in', links: [] } } as unknown as M.MatterBodyV1);

const people = [personOf('p1', 'Mira Tandakar')];

const send = async (claim: string, withHiddenParty: boolean, registerPeople: readonly ReturnType<typeof personOf>[] | null) => {
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k: string) => store.get(k), set: (k: string, v: { meta: unknown; text: string }) => void store.set(k, v),
    clear: () => store.clear() };
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK), doc: vi.fn(async () => DOC_OK) } as unknown as IkClient;
  const sent: string[] = [];
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(body.json);
    const request = JSON.parse(body.json) as SupportCheckRequest;
    return { ok: true, data: { task: 'support_check', requestId: request.requestId, truncated: false,
      output: { verdict: 'supports', reason: 'r' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const deps = { ik, cache, model: { call }, build, core, now: () => AT, people: registerPeople };
  const input = { matterId: MATTER_ID, matter: joined(matter(claim, withHiddenParty)), support: true, people: registerPeople };
  const rows = await runChecks(input as Parameters<typeof runChecks>[0], deps as Parameters<typeof runChecks>[1]);
  return { rows, sent, call };
};

describe('the case register names guard on a support-check request', () => {
  it('hides a hidden person of the case who is already a hidden word of the paper', async () => {
    const { rows, sent, call } = await send(CLAIM, true, people);
    expect(call).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(HIDDEN);
    expect(sent[0]).toContain('[[PARTY_');
    expect(rows[0]?.support).toBe('supported');
  });

  it.fails('hides a hidden person of the case who is on no party of the paper', async () => {
    const { rows, sent, call } = await send(CLAIM, false, people);
    expect(call).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(HIDDEN);
    expect(sent[0]).toContain('[[PARTY_');
    expect(rows[0]?.support).toBe('supported');
  });
});
