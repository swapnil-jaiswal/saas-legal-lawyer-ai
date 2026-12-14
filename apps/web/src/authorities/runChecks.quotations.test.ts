// GX3 part B: every quotation of the sentence that can belong to a citation is compared, with straight, curly,
// single and double marks (Hindi too), a scare-quoted single word left alone, and a quotation over two sentences.
// A sentence with two citations compares each quotation with every marked passage of the sentence: a quotation that
// matches one passes, and one that matches none of the readable passages is a blocking difference.
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { AuthorityEntry, AuthorityPassage } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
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

const LONG = 'No order of eviction can be passed without giving the occupant a fair hearing first';
const LONG2 = 'The record shows notice was never served on the tenant before the order';
const HI = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const DOC_TEXT = `Opening paragraph.\n\n${LONG}.\n\n${LONG2}.\n\n${HI}.\n\nClosing paragraph.`;

const doubtOf = (row: unknown): boolean => (row as { quotationDoubt?: boolean }).quotationDoubt === true;
const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) =>
  ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as unknown as OutgoingBody<typeof op> });

const base = { attribution: { text: 'Source', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: [CITE] };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: DOC_TEXT } };

const shaOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/** One authority with the marked passages named by id; each slice is taken from DOC_TEXT. */
const matter = async (text: string, ids: readonly string[], passagesOverride?: AuthorityPassage[]): Promise<M.MatterBodyV1> => {
  const spans: Record<string, { start: number; end: number }> = {
    p1: { start: DOC_TEXT.indexOf(LONG), end: DOC_TEXT.indexOf(LONG) + LONG.length },
    p2: { start: DOC_TEXT.indexOf(LONG2), end: DOC_TEXT.indexOf(LONG2) + LONG2.length },
    p3: { start: DOC_TEXT.indexOf(HI), end: DOC_TEXT.indexOf(HI) + HI.length },
    pAll: { start: DOC_TEXT.indexOf(LONG), end: DOC_TEXT.indexOf(LONG2) + LONG2.length },
  };
  const passages: AuthorityPassage[] = [];
  for (const id of ids) {
    const span = spans[id]!;
    passages.push({ id, start: span.start, end: span.end, sha256: await shaOf(DOC_TEXT.slice(span.start, span.end)) });
  }
  const entry: AuthorityEntry = { authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: CITE,
    court: meta.court, date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
    passages: passagesOverride ?? passages };
  return { ...emptyMatter(), parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    authorities: [entry],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } } };
};

const run = async (text: string, ids: readonly string[] = ['p1']) => {
  const m = await matter(text, ids);
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK), doc: vi.fn(async () => DOC_OK) } as unknown as IkClient;
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache = { get: (k: string) => store.get(k), set: (k: string, v: { meta: unknown; text: string }) => void store.set(k, v),
    clear: () => store.clear() };
  return runChecks({ matterId: MATTER_ID, matter: m, support: false },
    { ik, cache, model: { call: vi.fn() }, build, core, now: () => AT });
};

describe('runChecks quotation: every quotation of the sentence that can belong to the citation', () => {
  it('compares both quotations when one sentence holds two and the citation stands at the end', async () => {
    const [row] = await run(`The court said "${LONG2} may never be given" and also "${LONG}" {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('differs');
  });

  it('compares every quotation when the first is right and the last one is wrong', async () => {
    const [row] = await run(`The court said "${LONG}" and also "${LONG2} may never be given at all" {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('differs');
  });

  it('passes both quotations in a one-citation sentence when both are in the passage', async () => {
    const [row] = await run(`The court said "${LONG}" and again "${LONG}" {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('exact');
  });

  it('a citation placed before the wrong quotation is compared, not not_applicable', async () => {
    const [row] = await run(`{{cite:a1#p1}} The court said "${LONG2} may never be given at all".`);
    expect(row?.quotation).toBe('differs');
  });

  it('a citation placed before the right quotation is exact', async () => {
    const [row] = await run(`{{cite:a1#p1}} The court said "${LONG}".`);
    expect(row?.quotation).toBe('exact');
  });

  it('reads straight and curly double marks alike', async () => {
    const exact = await run(`The court said “${LONG}” {{cite:a1#p1}}.`);
    expect(exact[0]?.quotation).toBe('exact');
    const wrong = await run(`The court said “${LONG2} may never be given at all” {{cite:a1#p1}}.`);
    expect(wrong[0]?.quotation).toBe('differs');
  });

  it('reads straight and curly single marks too', async () => {
    const straight = await run(`The court said '${LONG}' {{cite:a1#p1}}.`);
    expect(straight[0]?.quotation).toBe('exact');
    const curly = await run(`The court said ‘${LONG}’ {{cite:a1#p1}}.`);
    expect(curly[0]?.quotation).toBe('exact');
    const wrong = await run(`The court said ‘${LONG2} may never be given at all’ {{cite:a1#p1}}.`);
    expect(wrong[0]?.quotation).toBe('differs');
  });

  it('reads a quotation with an apostrophe inside single marks', async () => {
    const [row] = await run(`The court said 'the occupant's fair hearing was denied' {{cite:a1#p1}}.`);
    expect(row?.quotation).toBe('differs');
  });

  it('reads a Hindi quotation in Hindi marks', async () => {
    const exact = await run(`न्यायालय ने कहा “${HI}” {{cite:a1#p3}}।`, ['p3']);
    expect(exact[0]?.quotation).toBe('exact');
    const wrong = await run(`न्यायालय ने कहा “यह आदेश सुनवाई के बाद पारित किया गया है” {{cite:a1#p3}}।`, ['p3']);
    expect(wrong[0]?.quotation).toBe('differs');
  });

  it('leaves a scare-quoted single word alone, in any mark', async () => {
    for (const text of [`The order was 'arbitrary' {{cite:a1#p1}}.`, `The order was ‘arbitrary’ {{cite:a1#p1}}.`,
      `The word “arbitrary” appears here {{cite:a1#p1}}.`, `The word "arbitrary" appears here {{cite:a1#p1}}.`]) {
      const rows = await run(text);
      expect(rows[0]?.quotation, text).toBe('not_applicable');
      expect(doubtOf(rows[0]), text).toBe(false);
    }
  });

  it('checks a short single-quoted quotation of two words beside a marker', async () => {
    const exact = await run(`It denied 'fair hearing' {{cite:a1#p1}}.`);
    expect(exact[0]?.quotation).toBe('exact');
    const wrong = await run(`It denied 'unfair hearing' {{cite:a1#p1}}.`);
    expect(wrong[0]?.quotation).toBe('differs');
  });

  it('reads a quotation over two sentences', async () => {
    const exact = await run(`The court said "${LONG}. ${LONG2}" {{cite:a1#pAll}}.`, ['pAll']);
    expect(exact[0]?.quotation).toBe('exact');
    const wrong = await run(`The court said "${LONG}. ${LONG2} yesterday" {{cite:a1#pAll}}.`, ['pAll']);
    expect(wrong[0]?.quotation).toBe('differs');
  });

  it('says exact when every quotation matches a marked passage of the sentence', async () => {
    const rows = await run(`It was said "${LONG}" {{cite:a1#p1}} and "${LONG2}" {{cite:a1#p2}}.`, ['p1', 'p2']);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.quotation)).toEqual(['exact', 'exact']);
    expect(rows.some(doubtOf)).toBe(false);
  });

  it('says exact when both markers of the sentence point at the same passage', async () => {
    const rows = await run(`It was said "${LONG}" {{cite:a1#p1}} and again {{cite:a1#p1}}.`);
    expect(rows.map((row) => row.quotation)).toEqual(['exact', 'exact']);
    expect(rows.some(doubtOf)).toBe(false);
  });

});
