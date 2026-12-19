// GX3 part A: a wrong quotation is compared again at once, locally, whenever the paragraph or the passage changes
// and when the draft is opened, before the gate is computed; when the passage text is not at hand any more the last
// definite finding stays in force as long as the quotation and the passage id are the same, across a close and open
// and across a backup and restore; a self-check cannot override it, and a corrected quotation passes without a press.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CallResult, ChecksCore, IkClient, JudgmentCache, RunChecks } from '../contract';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import {
  citeOccurrences, contextText, identityFromMeta, propositionFor, sha256Hex, withQuotationFindings,
} from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations, normalizeForQuote, normalizeForQuoteLegacy } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import {
  recordSelfCheck as makeSelfCheckRecord, sanitizeSelfChecks, selfCheckFingerprint, type SelfCheckEntry,
} from '@arzi/core/selfCheck';
import { buildOutgoing } from '../drafting/outgoing';
import { runChecks } from '../authorities/runChecks';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';

const AT = '2026-12-13T10:00:00.000Z';
const CITE = ['(2031)', '9', 'ZQX', '13'].join(' ');
const SLICE = 'A dismissal without notice is void.';
const DOC_TEXT = `First paragraph of the invented judgment.\n\n${SLICE}\n\nLast paragraph.`;
const START = DOC_TEXT.indexOf(SLICE);
const KEY = 'g1:a1#p1:0';
const MARKER = '{{cite:a1#p1}}';
const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 4, para 2', checkedOn: '2026-12-01', affirmed: true };
const WRONG = 'No dismissal may ever be set aside without a hearing at all';
const BAD_TEXT = `It was said that "${WRONG}" ${MARKER}.`;
const EDITED_TEXT = `${BAD_TEXT} The petition was allowed.`;
const GOOD_TEXT = `It was said that "${SLICE}" ${MARKER}.`;

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const meta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: [CITE] };
const base = { attribution: { text: 'Source', url: 'https://example.com/s' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: DOC_TEXT } };

const drafted = (text: string): M.MatterBodyV1['sections'] => ({
  grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
      paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] },
});

const baseMatter = async (text: string, selfChecks?: M.MatterBodyV1['selfChecks']): Promise<M.MatterBodyV1> => ({
  ...emptyMatter(),
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  authorities: [{ authority: { id: 'a1', ikDocId: '4242', title: meta.title, citation: CITE, court: meta.court,
    date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start: START, end: START + SLICE.length, sha256: await sha256Hex(contextText(SLICE)) }] }],
  sections: drafted(text),
  ...(selfChecks === undefined ? {} : { selfChecks }),
});

const recordFor = async (text: string): Promise<NonNullable<M.MatterBodyV1['selfChecks']>[number]> => {
  const start = text.indexOf(MARKER);
  const fingerprint = await selfCheckFingerprint({ key: KEY, paragraphId: 'g1', citation: CITE,
    start, end: start + MARKER.length }, text);
  return sanitizeSelfChecks([makeSelfCheckRecord(PAGE, fingerprint, AT)])[0]!;
};

const findingsOf = (m: unknown): unknown[] => {
  const held = (m as Record<string, unknown>)['citationQuotationFindings'];
  return Array.isArray(held) ? held : [];
};

const setupDesk = (initial: M.MatterBodyV1, active: boolean, runChecksFn: RunChecks = runChecks as RunChecks,
  docResult: CallResult<IkDocResponse> = DOC_OK) => {
  let saved = initial;
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k) => stored.get(k), set: (k, v) => void stored.set(k, v), clear: () => stored.clear() };
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK), doc: vi.fn(async () => docResult) } as unknown as IkClient;
  const options = (m: M.MatterBodyV1, on: boolean): AuthoritiesOptions => ({
    matterId: 'd1', matter: m, ik, model: { call: vi.fn() } as never, build: buildOutgoing, core,
    runChecksFn, cache, now: () => AT, newId: () => 'new-id',
    editWith: (change) => { saved = change(saved); }, refreshMe: () => {}, active: on,
  });
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options(saved, active) });
  return { hook, saved: () => saved, setSaved: (m: M.MatterBodyV1) => { saved = m; }, options };
};

describe('a definite quotation finding is never lost while the quotation and the passage id stand', () => {
  it('stays after an unrelated edit of the paragraph, and a self-check cannot override it', async () => {
    const h = setupDesk(await baseMatter(BAD_TEXT), true);
    await waitFor(() => expect(h.hook.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.hook.result.current.checks[0]?.quotation).toBe('differs'));
    await waitFor(() => expect(findingsOf(h.saved()).length).toBe(1));

    const edited: M.MatterBodyV1 = { ...h.saved(), sections: drafted(EDITED_TEXT),
      selfChecks: sanitizeSelfChecks([await recordFor(EDITED_TEXT)]) };
    h.setSaved(edited);
    h.hook.rerender(h.options(edited, true));
    await waitFor(() => expect(h.hook.result.current.checks[0]?.quotation).toBe('differs'));
    expect(h.hook.result.current.outcomeOf(KEY)).toMatchObject({ status: 'problem', blocks: 'not_found', mayRecord: false });
    expect(h.hook.result.current.gateFor('petition').allowed).toBe(false);
    expect(h.hook.result.current.gate.allowed).toBe(false);
  });

  it('stays when the draft is closed and opened with a self-check, before the gate is computed', async () => {
    const h = setupDesk(await baseMatter(BAD_TEXT), true);
    await waitFor(() => expect(h.hook.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(findingsOf(h.saved()).length).toBe(1));
    h.hook.unmount();

    const withCheck: M.MatterBodyV1 = { ...h.saved(), selfChecks: sanitizeSelfChecks([await recordFor(BAD_TEXT)]) };
    const reopened = setupDesk(withCheck, false);
    await waitFor(() => expect(reopened.hook.result.current.checks[0]?.quotation).toBe('differs'));
    expect(reopened.hook.result.current.outcomeOf(KEY)).toMatchObject({ status: 'problem', blocks: 'not_found', mayRecord: false });
    expect(reopened.hook.result.current.gateFor('petition').allowed).toBe(false);
  });

  it('stays after a backup and restore of the draft body', async () => {
    const h = setupDesk(await baseMatter(BAD_TEXT), true);
    await waitFor(() => expect(findingsOf(h.saved()).length).toBe(1));
    await waitFor(() => expect(h.hook.result.current.passagesLoaded).toBe(true));
    const backup = JSON.parse(JSON.stringify({ ...h.saved(), selfChecks: sanitizeSelfChecks([await recordFor(BAD_TEXT)]) })) as Record<string, unknown>;
    const restored = parseMatterBody(backup);
    expect(restored.ok).toBe(true);
    h.hook.unmount();
    if (!restored.ok) return;
    const again = setupDesk(restored.matter, false);
    await waitFor(() => expect(again.hook.result.current.checks[0]?.quotation).toBe('differs'));
    expect(again.hook.result.current.outcomeOf(KEY)).toMatchObject({ status: 'problem', blocks: 'not_found', mayRecord: false });
    expect(again.hook.result.current.gateFor('petition').allowed).toBe(false);
  });

  it('lets a corrected quotation pass without another press and drops the old finding', async () => {
    const h = setupDesk(await baseMatter(BAD_TEXT), true);
    await waitFor(() => expect(findingsOf(h.saved()).length).toBe(1));
    h.hook.unmount();

    const corrected: M.MatterBodyV1 = { ...h.saved(), sections: drafted(GOOD_TEXT),
      selfChecks: sanitizeSelfChecks([await recordFor(GOOD_TEXT)]) };
    const noRun = vi.fn(async () => []) as unknown as RunChecks;
    const fresh = setupDesk(corrected, true, noRun);
    await waitFor(() => expect(fresh.hook.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(fresh.hook.result.current.checks[0]?.quotation).toBe('exact'));
    await waitFor(() => expect(fresh.hook.result.current.gateFor('petition').allowed).toBe(true));
    expect(fresh.hook.result.current.outcomeOf(KEY).status).toBe('self_checked');
    await waitFor(() => expect(findingsOf(fresh.saved()).length).toBe(0));
  });

  it('a snapshot answer that arrives late does not write old findings onto a body edited meanwhile', async () => {
    const h = setupDesk(await baseMatter(GOOD_TEXT), true);
    await waitFor(() => expect(h.hook.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.hook.result.current.checks[0]?.quotation).toBe('exact'));
    await waitFor(() => expect(findingsOf(h.saved()).length).toBe(0));

    const bad: M.MatterBodyV1 = { ...h.saved(), sections: drafted(BAD_TEXT) };
    const edited: M.MatterBodyV1 = { ...h.saved(), sections: drafted(GOOD_TEXT) };
    const original = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle);
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let held = false;
    vi.spyOn(globalThis.crypto.subtle, 'digest').mockImplementation(async (algorithm, data) => {
      const text = new TextDecoder().decode(data);
      if (text.includes(WRONG)) { held = true; await gate; }
      return original(algorithm, data);
    });

    // An answer for the body with the wrong quotation is still being hashed when the advocate's edit lands in the store.
    h.setSaved(bad);
    h.hook.rerender(h.options(bad, true));
    await waitFor(() => expect(held).toBe(true));
    h.setSaved(edited);
    await act(async () => { release?.(); await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect((h.saved().sections.grounds?.revisions[0]?.paragraphs[0]?.text)).toBe(GOOD_TEXT);
    expect(findingsOf(h.saved())).toEqual([]);
    vi.restoreAllMocks();
  });

  it('finds a stored "differs" finding by main 1.8.0\'s normalisation hash when the passage is not at hand', async () => {
    // A Devanagari quotation the current normalisation rewrites: it decomposes the precomposed nukta and drops the
    // space before the danda, while main 1.8.0 (main2) only collapsed whitespace and left both alone. The stored
    // finding was hashed over main2's text, frozen literally here (not through the helper). With the judgment
    // unreadable this session the row must still say "differs", not fall back to "not checked".
    const HINDI = 'न्यायालय  ने अभियुक्त को \u095bमानत  दी है ।';
    const OLD_NORMALISED = 'न्यायालय ने अभियुक्त को \u095bमानत दी है ।';
    // The app hashes contextText(main2 normalisation): NFC decomposes the nukta, and the space before the danda
    // stays, because main2 never dropped it. Frozen literally, not through any helper.
    const OLD_HASHED = 'न्यायालय ने अभियुक्त को \u091c\u093cमानत दी है ।';
    const text = `यह कहा गया कि “${HINDI}” ${MARKER}।`;
    const baseM = await baseMatter(text);
    const oldHash = await sha256Hex(OLD_HASHED);
    expect(normalizeForQuoteLegacy(HINDI)).toBe(OLD_NORMALISED);
    expect(normalizeForQuoteLegacy(HINDI)).not.toBe(normalizeForQuote(HINDI));
    const withFinding = withQuotationFindings(baseM,
      [{ authorityId: 'a1', passageId: 'p1', quotationHash: oldHash, firstDifferenceAt: 4 }]);
    const DOC_FAIL: CallResult<IkDocResponse> = { ok: false, status: 502, code: 'upstream_error', message: 'x', retryable: true };
    const h = setupDesk(withFinding, true, runChecks as RunChecks, DOC_FAIL);
    await waitFor(() => expect(h.hook.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.hook.result.current.checks[0]?.quotation).toBe('differs'));
    expect(h.hook.result.current.outcomeOf(KEY)).toMatchObject({ status: 'problem', blocks: 'not_found' });
    expect(h.hook.result.current.gateFor('petition').allowed).toBe(false);
    // The finding is carried forward while its passage stays out of reach.
    await waitFor(() => expect(findingsOf(h.saved())).toEqual(
      [expect.objectContaining({ passageId: 'p1', quotationHash: oldHash })]));
  });

  it('moves a main 1.8.0 finding\'s difference index into the current normalisation of the quotation', async () => {
    // G4 (SOLB item 2): the stored finding's index was measured in main2's normalised words, where the precomposed
    // nukta is one unit and the space before the danda stays. Under the current normalisation the nukta decomposes
    // (+1) and the space is dropped (-1), so old index 29 (the space after the nukta word) is current index 30.
    // The precomposed nukta letter is U+095B here; in OLD_HASHED it is base U+091C + nukta U+093C.
    const HINDI = 'न्यायालय  ने अभियुक्त को ज़मानत  दी है ।';
    const OLD_HASHED = 'न्यायालय ने अभियुक्त को ज़मानत दी है ।';
    const text = `यह कहा गया कि “${HINDI}” ${MARKER}।`;
    const baseM = await baseMatter(text);
    const oldHash = await sha256Hex(OLD_HASHED);
    const withFinding = withQuotationFindings(baseM,
      [{ authorityId: 'a1', passageId: 'p1', quotationHash: oldHash, firstDifferenceAt: 29 }]);
    const DOC_FAIL: CallResult<IkDocResponse> = { ok: false, status: 502, code: 'upstream_error', message: 'x', retryable: true };
    const h = setupDesk(withFinding, true, runChecks as RunChecks, DOC_FAIL);
    await waitFor(() => expect(h.hook.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.hook.result.current.checks[0]?.quotation).toBe('differs'));
    expect(h.hook.result.current.checks[0]?.firstDifferenceAt).toBe(30);
  });
});
