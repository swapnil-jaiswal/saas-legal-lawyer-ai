// The added-mark scan runs once for a paragraph, however many citations its sentences hold.
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { addedQuotationScans } from '@arzi/core/addedQuotations';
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
const P1 = 'Notice is required.';
const P2 = 'Costs follow.';
const DOC_TEXT = `First paragraph.\n\n${P1}\n\n${P2}\n\nLast paragraph.`;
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

describe('runChecks added marks: one scan for every citation of a paragraph', () => {
  it('scans the paragraph once for its two citations', async () => {
    const text = `The Court held <Notice is required> {{cite:a1#p1}}. The Court held <Costs follow> {{cite:a1#p2}}.`;
    const start1 = DOC_TEXT.indexOf(P1);
    const start2 = DOC_TEXT.indexOf(P2);
    const entry: AuthorityEntry = {
      authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: CITE, court: meta.court, date: meta.date,
        fetchedAt: AT },
      source: 'search', addedAt: AT, identity: 'found',
      passages: [
        { id: 'p1', start: start1, end: start1 + P1.length, sha256: await shaOf(P1) },
        { id: 'p2', start: start2, end: start2 + P2.length, sha256: await shaOf(P2) },
      ],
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
    addedQuotationScans.reset();
    addedQuotationScans.enabled = true;
    try {
      const rows = await runChecks({ matterId: MATTER_ID, matter, support: false },
        { ik, cache, model: { call: vi.fn() }, build, core, now: () => AT });
      expect(rows.length).toBe(2);
      expect(addedQuotationScans.count).toBe(1);
    } finally {
      addedQuotationScans.reset();
    }
  });
});
