// Point 4, through the REAL workspace hook: a self-check frees the place whose own fingerprint is current and no
// other. The same paragraph id stands in the Grounds and in the Prayer with another sentence around the same citation;
// the advocate checked the Grounds copy, so the exported petition still stops at the Prayer copy. Nothing of the
// decision is stubbed: the hook is the mounted useAuthorities with the core's own plainCitationOccurrences,
// selfCheckFingerprint, selfCheckState and selfCheckPlace, and the file's own export gate is the core's exportGate.
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CiteOccurrence } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import { exportGate } from '@arzi/core/exportGate';
import { sanitizeSelfChecks, selfCheckFingerprint, recordSelfCheck as makeSelfCheckRecord, selfCheckPlace,
  type SelfCheckEntry } from '@arzi/core/selfCheck';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { CallResult, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MARK = /\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g;
// The core the workspace hands the hook: the real citation functions, and nothing that is not needed here.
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
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const GROUNDS_TEXT = `Relied on ${CITE} for the first point.`;
const PRAYER_TEXT = `${CITE} was distinguished, and the appeal succeeded on that ground.`;
const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 7, para 3', checkedOn: '2026-12-01', affirmed: true };

const drafted = (sectionId: M.SectionId, id: string, text: string): M.SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id, text, factIds: [], basis: null }] }],
});

const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  // One id, two texts: the copy the advocate checked and the copy he did not.
  sections: { grounds: drafted('grounds', 'g1', GROUNDS_TEXT), prayer: drafted('prayer', 'g1', PRAYER_TEXT) },
});

/** A stored self-check taken over the Grounds text, so it is current there and lapsed against the Prayer copy. */
const withRecord = async (m: M.MatterBodyV1): Promise<M.MatterBodyV1> => {
  const start = GROUNDS_TEXT.indexOf(CITE);
  const occurrenceId = 'g1:plain:0';
  const fingerprint = await selfCheckFingerprint({ key: occurrenceId, paragraphId: 'g1', citation: CITE,
    start, end: start + CITE.length }, GROUNDS_TEXT);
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
const decision = (m: M.MatterBodyV1, places: readonly string[], citationGate: CallResult<never> | undefined) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  void citationGate;
  return exportGate({ matter: m, template, unconfirmed: [], annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [...places],
    citationGate: { allowed: true, blocking: [], unlisted: 0 } });
};
const citations = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'citations');

afterEach(() => vi.restoreAllMocks());

describe('a self-check frees one place of one paragraph, through the real hook', () => {
  it('hands over the place of the copy it hashed, and no other', async () => {
    const m = await withRecord(matter());
    const hook = await setup(m);
    await waitFor(() => expect(hook.result.current.selfCheckedCitations.length).toBe(1));
    expect([...hook.result.current.selfCheckedCitations]).toEqual([selfCheckPlace('grounds', 'g1', 0)]);
    // The Prayer copy carries the same id and another sentence: no record hashed it, so nothing of it is handed over.
    expect([...hook.result.current.selfCheckedCitations]).not.toContain(selfCheckPlace('prayer', 'g1', 0));
    // The file: the Grounds copy is freed, the Prayer copy still stops the download.
    // Places name the printed paragraph label since 36c3484a/27e9ec60/052732b2: Grounds upper-alpha, Prayer lower-alpha.
    const gate = decision(m, hook.result.current.selfCheckedCitations, undefined);
    expect(citations(gate)).toEqual({ id: 'citations', status: 'block', detail: ['Prayer, paragraph a'] });
    expect(gate.canExport).toBe(false);
    // With no record at all, both copies stop it: the place above is what lifted the one it did.
    const without = decision(m, [], undefined);
    expect(citations(without)).toEqual({ id: 'citations', status: 'block',
      detail: ['Grounds, paragraph A', 'Prayer, paragraph a'] });
  });

  it('hands nothing over when the setting is off, so the row names the places that really stop the file', async () => {
    const m = await withRecord(matter());
    vi.stubEnv('VITE_SELF_CHECK_CITATIONS', 'off');
    vi.resetModules();
    try {
      const hook = await setup(m);
      await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
      expect([...hook.result.current.selfCheckedCitations]).toEqual([]);
      const gate = decision(m, hook.result.current.selfCheckedCitations, undefined);
      expect(citations(gate)).toEqual({ id: 'citations', status: 'block',
        detail: ['Grounds, paragraph A', 'Prayer, paragraph a'] });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

