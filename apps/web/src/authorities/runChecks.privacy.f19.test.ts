// F19: the support check walks its built request for unregistered names and numbers in the drafted claim (the
// judgment passage stays readable) and unmasks the reply with the same map. Invented data only.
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
import { supportHeldTicket } from '../features/authorities/heldText';
import { buildOutgoing } from '../drafting/outgoing';
import { runChecks } from './runChecks';

const AT = '2026-12-21T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const REGISTERED = 'Zorvan Quillfeather';
const NAME = 'Ramesh Kumar';
const PHONE = ['98765', '43210'].join(' ');
const PASSAGE = 'No order of eviction can be passed without giving the occupant a fair hearing first.';
const CLAIM = `The petitioner ${REGISTERED} paid ${NAME} at ${PHONE} {{cite:a1#p1}}.`;
const PARTIES: M.Party[] = [{ id: 'pa', role: 'petitioner', order: 1, name: REGISTERED, aliases: [], description: '' }];

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = buildOutgoing;

const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: PASSAGE } };

let SHA = '';
beforeAll(async () => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(PASSAGE)));
  SHA = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
});

const matter = (): M.MatterBodyV1 => {
  const entry: AuthorityEntry = { authority: { id: 'a1', ikDocId: '123456', title: meta.title,
    citation: meta.citations[0]!, court: meta.court, date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT,
    identity: 'found', passages: [{ id: 'p1', start: 0, end: PASSAGE.length, sha256: SHA }] };
  return { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [], interview: [],
    questions: [], earlierProceedingRefs: [], authorities: [entry], confirmations: [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: CLAIM, factIds: [], basis: null }] }] } } };
};

describe('F19 support check privacy', () => {
  it('hides an unregistered name and phone in the claim, leaves the passage in clear, and unmasks the reply', async () => {
    const m = matter();
    const paragraph = m.sections.grounds!.revisions[0]!.paragraphs[0]!;
    const proposition = propositionFor(paragraph.text, paragraph.text.indexOf('{{cite:a1#p1}}'));
    const key = core.citeOccurrences([paragraph])[0]!.key;
    const held = supportHeldTicket(proposition, PASSAGE, buildMaskMapFromParties(PARTIES), PARTIES);
    expect(held).not.toBeNull();

    const sent: string[] = [];
    const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as SupportCheckRequest;
      return { ok: true, data: { task: 'support_check', requestId: req.requestId, truncated: false,
        output: { verdict: 'supports', reason: req.proposition },
        usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const store = new Map<string, { meta: unknown; text: string }>();
    const cache: JudgmentCache = { get: (k) => store.get(k), set: (k, v) => void store.set(k, v), clear: () => store.clear() };
    const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK),
      doc: vi.fn(async () => DOC_OK) } as unknown as IkClient;
    const deps = { ik, cache, model: { call }, build, core, now: () => AT };
    const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true, only: [key],
      tickets: { [key]: held!.ticket } } as Parameters<typeof runChecks>[0], deps);

    expect(call).toHaveBeenCalledTimes(1);
    const json = sent[0] ?? '';
    expect(json).not.toContain(NAME);
    expect(json).not.toContain(PHONE);
    expect(json).toContain('[[PARTY_2]]');
    expect(JSON.parse(json)).toMatchObject({ passage: PASSAGE });
    expect(row?.support).toBe('supported');
    expect(row?.supportReason).toBe(proposition);
  });
});
