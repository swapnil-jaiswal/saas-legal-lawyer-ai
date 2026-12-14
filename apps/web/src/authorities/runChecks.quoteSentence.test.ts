// JX1: the real runChecks compares every quotation of the sentence, so the wrong first quotation of the brief's
// sentence is a definite finding against a passage that holds only the second quotation.
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor, quotationDoubtOf } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, OutgoingBody } from '../contract';
import { runChecks } from './runChecks';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const PASSAGE = 'A dismissal without notice is void.';
const DOC_TEXT = `First paragraph of the invented judgment.\n\n${PASSAGE}\n\nLast paragraph.`;
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: [CITE] };
const base = { attribution: { text: 'Source', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: DOC_TEXT } };

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) =>
  ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as unknown as OutgoingBody<typeof op> });

const shaOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const run = async (text: string) => {
  const start = DOC_TEXT.indexOf(PASSAGE);
  const entry: AuthorityEntry = {
    authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: CITE, court: meta.court, date: meta.date,
      fetchedAt: AT },
    source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start, end: start + PASSAGE.length, sha256: await shaOf(PASSAGE) }],
  };
  const matter: M.MatterBodyV1 = {
    ...emptyMatter(),
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    authorities: [entry],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } },
  };
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK),
    doc: vi.fn(async () => DOC_OK) } as unknown as IkClient;
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache = { get: (k: string) => store.get(k), set: (k: string, v: { meta: unknown; text: string }) => void store.set(k, v),
    clear: () => store.clear() };
  return runChecks({ matterId: MATTER_ID, matter, support: false },
    { ik, cache, model: { call: vi.fn() }, build, core, now: () => AT });
};

describe('runChecks: a stop inside a quotation does not hide a wrong quotation', () => {
  it('reports differs for the brief sentence', async () => {
    const [row] = await run(`The judgment says “Notice is never required.” and “${PASSAGE}” {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('differs');
    expect(row?.firstDifferenceAt).not.toBeNull();
  });

  it('reports differs when the wrong first quotation ends with a question mark', async () => {
    const [row] = await run(`The court asked “Was notice required? It was not.” and “${PASSAGE}” {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('differs');
  });

  it('reports exact when every quotation of the sentence matches the passage', async () => {
    const [row] = await run(`The judgment says “${PASSAGE}” and again “${PASSAGE}” {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('exact');
  });

  it('reports a doubt and no finding for an uncited quotation of another document', async () => {
    const [row] = await run(`The High Court held “${PASSAGE}” {{cite:a1#p1}} “The trial court quashed the order itself”.`);
    expect(row?.quotation).toBe('not_checked');
    expect(quotationDoubtOf(row)).toBe(true);
  });

  it('shows the doubt on a listed citation when the nearest one has left the register', async () => {
    const rows = await run(`It was recorded “Notice is never required”. {{cite:a9#p1}} It was held “${PASSAGE}” {{cite:a1#p1}}.`);
    const listed = rows.find((row) => row.occurrence.authorityId === 'a1');
    expect(quotationDoubtOf(listed)).toBe(true);
  });

  it('never reports exact when the sentence holds an unclosed quotation mark', async () => {
    const [row] = await run(`The judgment says “${PASSAGE}” and “Notice is never required. {{cite:a1#p1}}`);
    expect(row?.quotation).not.toBe('exact');
  });
});
