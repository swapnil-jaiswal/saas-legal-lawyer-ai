// The case guard on the support request: the drafted claim and the judgment passage are the texts it sees; a name of
// the case is hidden in the sent body; null sends nothing and shows the blocked sentence; without it today's request.
// Invented names only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMap, buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody } from '../contract';
import { personOf } from '@arzi/core/caseFixtures';
import { NAMES_FIRST_REASON, runChecks } from './runChecks';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const VISIBLE = 'Zorvan Quillfeather';
const CASE_NAME = 'Mirel Tandakar';
const PASSAGE = 'The notice was served on the third day.';
const DOC_TEXT = `An introductory paragraph.\n\n${PASSAGE}\n\nA closing paragraph.`;
const P_START = DOC_TEXT.indexOf(PASSAGE);
const P_END = P_START + PASSAGE.length;
const BLOCKED = 'The register of this case is loading, so nothing was sent.';

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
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

const matter = (claim: string): M.MatterBodyV1 => {
  const entry: AuthorityEntry = { authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: meta.citations[0]!,
    court: meta.court, date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start: P_START, end: P_END, sha256: SHA }] };
  return { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: VISIBLE, aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    authorities: [entry], confirmations: [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: claim, factIds: [], basis: null }] }] } } };
};

const setup = () => {
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k: string) => store.get(k), set: (k: string, v: { meta: unknown; text: string }) => void store.set(k, v),
    clear: () => store.clear() };
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK), doc: vi.fn(async () => DOC_OK) } as unknown as IkClient;
  const maps: MaskMap[] = [];
  const build: BuildOutgoing = (op, req, map) => {
    maps.push(map);
    return { ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as unknown as OutgoingBody<typeof op> };
  };
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    const request = JSON.parse(body.json) as SupportCheckRequest;
    return { ok: true, data: { task: 'support_check', requestId: request.requestId, truncated: false,
      output: { verdict: 'supports', reason: 'r' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  return { call, maps, deps: { ik, cache, model: { call }, build, core, now: () => AT } };
};

describe('runChecks: the case guard on the support request', () => {
  it('shows the case name to the guard and hides it in the sent claim', async () => {
    const s = setup();
    const m = matter(`The notice to ${CASE_NAME} was void {{cite:a1#p1}}.`);
    const seen: string[][] = [];
    const guardTexts = (texts: readonly string[]): MaskMap | null => {
      seen.push([...texts]);
      return buildMaskMap([CASE_NAME]);
    };
    const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true } as Parameters<typeof runChecks>[0],
      { ...s.deps, guardTexts } as Parameters<typeof runChecks>[1]);
    expect(row?.supportOutcome).toBe('supports');
    expect(s.call).toHaveBeenCalledTimes(1);
    expect(seen.some((texts) => texts.some((text) => text.includes(CASE_NAME)))).toBe(true);
    expect(seen.some((texts) => texts.some((text) => text.includes(PASSAGE)))).toBe(true);
    const body = (s.call.mock.calls[0] as unknown as [OutgoingBody<'model'>])[0].json;
    expect(body).not.toContain(CASE_NAME);
    expect(body).toContain('[[PARTY_');
  });

  it('sends nothing and shows the blocked sentence when the guard says null', async () => {
    const s = setup();
    const m = matter(`The notice to ${CASE_NAME} was void {{cite:a1#p1}}.`);
    const [row] = await runChecks({ matterId: MATTER_ID, matter: m, support: true } as Parameters<typeof runChecks>[0],
      { ...s.deps, guardTexts: () => null, caseBlockedMessage: BLOCKED } as Parameters<typeof runChecks>[1]);
    expect(s.call).not.toHaveBeenCalled();
    expect(row?.supportOutcome).toBe('not_run');
    expect(row?.supportReason).toBe(BLOCKED);
  });

  it('keeps the guard left-out words on the map that masks and checks the request', async () => {
    const s = setup();
    const m = matter(`The notice to ${CASE_NAME} was void {{cite:a1#p1}}.`);
    const guardTexts = (): MaskMap => ({
      entries: buildMaskMap([CASE_NAME]).entries.map((entry) => ({ ...entry, hidden: true as const })), skip: [CASE_NAME] });
    await runChecks({ matterId: MATTER_ID, matter: m, support: true } as Parameters<typeof runChecks>[0],
      { ...s.deps, guardTexts } as Parameters<typeof runChecks>[1]);
    expect(s.call).toHaveBeenCalledTimes(1);
    const sentMap = s.maps[s.maps.length - 1];
    expect(sentMap?.skip).toEqual([CASE_NAME]);
    const body = (s.call.mock.calls[0] as unknown as [OutgoingBody<'model'>])[0].json;
    expect(body).toContain(CASE_NAME);
  });

  it('sends the same request as today when no guard is handed over', async () => {
    const claim = `The notice to ${VISIBLE} was void {{cite:a1#p1}}.`;
    const m = matter(claim);
    const a = setup();
    await runChecks({ matterId: MATTER_ID, matter: m, support: true } as Parameters<typeof runChecks>[0],
      a.deps as Parameters<typeof runChecks>[1]);
    const b = setup();
    await runChecks({ matterId: MATTER_ID, matter: m, support: true } as Parameters<typeof runChecks>[0],
      { ...b.deps, guardTexts: () => buildMaskMapFromParties(m.parties) } as Parameters<typeof runChecks>[1]);
    expect(a.call).toHaveBeenCalledTimes(1);
    expect(b.call).toHaveBeenCalledTimes(1);
    expect((a.call.mock.calls[0] as unknown as [OutgoingBody<'model'>])[0].json)
      .toBe((b.call.mock.calls[0] as unknown as [OutgoingBody<'model'>])[0].json);
  });

  it('holds every later check of the run once one of them asks about a name', async () => {
    const s = setup();
    const m = { ...matter('Tandakar was heard {{cite:a1#p1}}.'),
      caseRegister: { version: 1, state: 'in', links: [] } } as unknown as M.MatterBodyV1;
    m.sections.grounds!.revisions[0]!.paragraphs.push(
      { id: 'g2', text: 'The order is void {{cite:a1#p1}}.', factIds: [], basis: null });
    const ask = vi.fn(() => true);
    const guardTexts = vi.fn(() => null);
    const rows = await runChecks({ matterId: MATTER_ID, matter: m, support: true, people: [personOf('x1', CASE_NAME)],
      nameGate: { names: () => ({ choices: null, leaves: {} }), ask }, retry: vi.fn() } as Parameters<typeof runChecks>[0],
      { ...s.deps, guardTexts } as Parameters<typeof runChecks>[1]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(guardTexts).not.toHaveBeenCalled();
    expect(s.call).not.toHaveBeenCalled();
    expect(rows.map((row) => row.supportReason)).toEqual([NAMES_FIRST_REASON, NAMES_FIRST_REASON]);
  });
});
