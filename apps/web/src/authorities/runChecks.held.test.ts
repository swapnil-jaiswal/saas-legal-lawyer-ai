// Finding 1: the last look before the model call is taken on the exact claim and the exact passage, after every
// lookup. A passage that still shows a part of a party's name or a number is not sent unless a valid tick covers
// exactly that claim, that passage and those warnings.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody } from '../contract';
import { heldTicket } from '../app/useAuthorities';
import { HELD_SUPPORT_REASON, runChecks } from './runChecks';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const PHONE = ['98765', '43210'].join(' ');
const AADHAAR = ['2345', '6789', '0123'].join(' ');
const CLAIM = 'The order was void {{cite:a1#p1}}.';
const PASSAGE = `Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken.`;
const DOC_TEXT = `An introductory paragraph.\n\n${PASSAGE}\n\nA closing paragraph.`;
const P_START = DOC_TEXT.indexOf(PASSAGE);
const P_END = P_START + PASSAGE.length;

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) => ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as unknown as OutgoingBody<typeof op> });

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

const matter = (text: string, _passageText: string): M.MatterBodyV1 => {
  const entry: AuthorityEntry = { authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: meta.citations[0]!,
    court: meta.court, date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start: P_START, end: P_END, sha256: SHA }] };
  return { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Balmir Qoshelle', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    authorities: [entry], confirmations: [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } } };
};

const setup = () => {
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k: string) => store.get(k), set: (k: string, v: { meta: unknown; text: string }) => void store.set(k, v),
    clear: () => store.clear() };
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK), doc: vi.fn(async () => DOC_OK) } as unknown as IkClient;
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    const request = JSON.parse(body.json) as SupportCheckRequest;
    return { ok: true, data: { task: 'support_check', requestId: request.requestId, truncated: false,
      output: { verdict: 'supports', reason: 'r' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  return { call, deps: { ik, cache, model: { call }, build, core, now: () => AT } };
};

const held = { names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] as ('phone' | 'aadhaar_like')[] };

describe('runChecks: the last look on the claim and the passage before the model call', () => {
  it('sends nothing and offers the tick when the loaded passage shows a surname and numbers with no tick', async () => {
    const s = setup();
    const m = matter(CLAIM, PASSAGE);
    const key = core.citeOccurrences(m.sections.grounds!.revisions[0]!.paragraphs)[0]!.key;
    const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true, tickets: {} } as Parameters<typeof runChecks>[0], s.deps);
    expect(s.call).not.toHaveBeenCalled();
    expect(row?.support).toBe('not_checked');
    expect(row?.supportOutcome).toBe('not_run');
    expect(row?.supportReason).toBe(HELD_SUPPORT_REASON);
    expect(row?.occurrence.key).toBe(key);
  });

  it('sends when the tick covers exactly the claim, the passage and the warnings', async () => {
    const s = setup();
    const m = matter(CLAIM, PASSAGE);
    const proposition = propositionFor(CLAIM, CLAIM.indexOf('{{cite:a1#p1}}'));
    const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true,
      tickets: { 'g1:a1#p1:0': heldTicket(held, [proposition, PASSAGE]) } } as Parameters<typeof runChecks>[0], s.deps);
    expect(s.call).toHaveBeenCalledTimes(1);
    expect(row?.support).toBe('supported');
  });

  it('sends nothing when the tick was for another passage or another warning set', async () => {
    const m = matter(CLAIM, PASSAGE);
    const proposition = propositionFor(CLAIM, CLAIM.indexOf('{{cite:a1#p1}}'));
    const wrongText = heldTicket(held, [proposition, `${PASSAGE} Costs follow.`]);
    const wrongWarn = heldTicket({ names: ['Qoshelle'], numbers: ['phone'] }, [proposition, PASSAGE]);
    for (const ticket of [wrongText, wrongWarn]) {
      const s = setup();
      await runChecks({ matterId: MATTER_ID, matter: m, support: true, tickets: { 'g1:a1#p1:0': ticket } } as Parameters<typeof runChecks>[0], s.deps);
      expect(s.call).not.toHaveBeenCalled();
    }
  });

  it('sends nothing, ticked or not, when a party was taken off the register while the check waited', async () => {
    const m = matter(CLAIM, PASSAGE);
    const proposition = propositionFor(CLAIM, CLAIM.indexOf('{{cite:a1#p1}}'));
    const tickets = { 'g1:a1#p1:0': heldTicket(held, [proposition, PASSAGE]) };
    for (const parties of [[], m.parties.slice(1), [...m.parties, { ...m.parties[0]!, id: 'p-new', name: 'Tavrin Zentapur', order: 9 }]]) {
      const s = setup();
      const deps = { ...s.deps, liveMatter: () => ({ ...m, parties }) } as Parameters<typeof runChecks>[1];
      const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true, tickets } as Parameters<typeof runChecks>[0], deps);
      expect(s.call).not.toHaveBeenCalled();
      expect(row?.supportOutcome).toBe('not_run');
    }
  });

  it('holds a claim that shows a surname even when the passage is clean', async () => {
    const clean = 'The notice was served on the third day.';
    const doc = `An introductory paragraph.\n\n${clean}\n\nA closing paragraph.`;
    const start = doc.indexOf(clean);
    const sha = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(clean)));
    const shaHex = [...new Uint8Array(sha)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const m = matter('Qoshelle paid the fee {{cite:a1#p1}}.', clean);
    m.authorities[0]!.passages[0] = { id: 'p1', start, end: start + clean.length, sha256: shaHex };
    const s2 = setup();
    s2.deps.ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK),
      doc: vi.fn(async () => ({ ok: true, data: { ...base, found: true, meta, text: doc } })) } as unknown as IkClient;
    const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true } as Parameters<typeof runChecks>[0], s2.deps);
    expect(s2.call).not.toHaveBeenCalled();
    expect(row?.supportReason).toBe(HELD_SUPPORT_REASON);
  });
});
