// FX4, MAJOR 1, through the REAL workspace hook: two paragraphs with one id in ONE section are two copies, and the
// hook hands over the place of the copy whose own fingerprint is current and of no other.
//
// The record is taken over the first text only, so the second copy's fingerprint lapses. Before this fix the hook
// handed over a place naming the section and the id alone, and the export gate freed BOTH texts with it: a text no
// record had hashed reached the download. Nothing of the decision is stubbed: the hook is the mounted useAuthorities
// with the core's own plainCitationOccurrences, selfCheckFingerprint, selfCheckState and selfCheckPlace, and the
// petition's gate is the core's exportGate.
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CiteOccurrence } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import { exportGate } from '@arzi/core/exportGate';
import { sanitizeSelfChecks, selfCheckFingerprint, recordSelfCheck as makeSelfCheckRecord, selfCheckPlace,
  type SelfCheckEntry } from '@arzi/core/selfCheck';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MARK = /\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g;
const core: ChecksCore = {
  citeOccurrences: (ps) => ps.flatMap((p) => [...p.text.matchAll(MARK)].map((x, n): CiteOccurrence =>
    ({ key: `${p.id}:${x[1]}#${x[2]}:${n}`, paragraphId: p.id, authorityId: x[1] ?? '', passageId: x[2] ?? '',
      start: x.index, end: x.index + x[0].length }))),
  propositionFor: () => '',
  identityFromMeta: () => ({ identity: 'not_checked', differingFields: [] }),
  compareQuotation: () => ({ exact: true, firstDifferenceAt: null }),
  extractQuotations: () => [],
  parseSupportOutput: () => null,
  maskDeep: <T,>(v: T) => v,
  findUnmasked: () => [],
  buildMaskMapFromParties: () => ({ entries: [] }),
};
const CITE = ['(2032)', '9', 'ZQX', '13'].join(' ');
// The reviewer's probe: one Grounds section, two paragraphs, both id `g-9`, one citation, two sentences.
const FIRST_TEXT = `Relied on ${CITE} for the first point.`;
const SECOND_TEXT = `${CITE} was distinguished, and the appeal succeeded on that ground.`;
const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 7, para 3', checkedOn: '2026-12-01', affirmed: true };

const drafted = (sectionId: M.SectionId, paragraphs: M.Paragraph[]): M.SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const para = (id: string, text: string): M.Paragraph => ({ id, text, factIds: [], basis: null });

const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  // ONE section, two copies of one id.
  sections: { grounds: drafted('grounds', [para('g-9', FIRST_TEXT), para('g-9', SECOND_TEXT)]) },
});

/** A stored self-check taken over the first copy's text, so it is current there and lapsed against the second copy. */
const withRecord = async (m: M.MatterBodyV1): Promise<M.MatterBodyV1> => {
  const start = FIRST_TEXT.indexOf(CITE);
  const occurrenceId = 'g-9:plain:0';
  const fingerprint = await selfCheckFingerprint({ key: occurrenceId, paragraphId: 'g-9', citation: CITE,
    start, end: start + CITE.length }, FIRST_TEXT);
  return { ...m, selfChecks: sanitizeSelfChecks([makeSelfCheckRecord(PAGE, fingerprint, AT)]) };
};

const setup = async (given: M.MatterBodyV1) => {
  const cache: JudgmentCache = { get: () => undefined, set: () => undefined, clear: () => undefined };
  const ik = { search: vi.fn(), meta: vi.fn(), doc: vi.fn(), fragment: vi.fn() } as unknown as IkClient;
  const options: AuthoritiesOptions = {
    matterId: 'd-1', matter: given, ik, model: { call: vi.fn() } as never,
    build: (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req) } as never }),
    core, runChecksFn: async () => [], cache, now: () => AT, newId: () => 'n-1',
    editWith: () => undefined, active: true,
  };
  const hook = renderHook((props: AuthoritiesOptions) => useAuthorities(props), { initialProps: options });
  await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
  return hook;
};

/** The petition's own export gate, exactly as the Export tab asks it. */
const decision = (m: M.MatterBodyV1, places: readonly string[]) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  return exportGate({ matter: m, template, unconfirmed: [], annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [...places],
    citationGate: { allowed: true, blocking: [], unlisted: 0 } });
};
const citations = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'citations');

describe('a self-check frees the copy it hashed, through the real hook', () => {
  it('hands over the place of the first copy alone, and the file still stops at the second', async () => {
    const m = await withRecord(matter());
    const hook = await setup(m);
    await waitFor(() => expect(hook.result.current.selfCheckedCitations.length).toBe(1));
    // The place names the copy: section, paragraph id, citation number, copy 0.
    expect([...hook.result.current.selfCheckedCitations]).toEqual([selfCheckPlace('grounds', 'g-9', 0, 0)]);
    // Places name the printed paragraph label since 36c3484a/27e9ec60/052732b2 (Grounds prints upper-alpha).
    const gate = decision(m, hook.result.current.selfCheckedCitations);
    expect(citations(gate)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph B'] });
    expect(gate.canExport).toBe(false);
    // With no record at all both copies stop it: the place above is what lifted the one it did.
    expect(citations(decision(m, []))).toEqual({ id: 'citations', status: 'block',
      detail: ['Grounds, paragraph A', 'Grounds, paragraph B'] });
  });
});
