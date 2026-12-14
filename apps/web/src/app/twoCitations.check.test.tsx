/// <reference types="node" />
// Check of one safety rule through the real hook and the real download gate: a quotation in a sentence that cites
// judgment passages must stand in ONE of them. All cited passages read and none holds the words -> a definite finding
// and the gate stays shut. A passage that could not be read -> never a definite finding against a passage not read.
// A right quotation -> silent and the gate opens when the confirmations are current. Built like
// useAuthorities.quoteGate.test.tsx (real useAuthorities, real runChecks, real core gate and export gate).
// Set QUOTE_DUMP=<file> to append every result as one JSON line. Runs unchanged on any later version.
import { appendFileSync } from 'node:fs';
import { useCallback, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, IkSearchResponse } from '@arzi/core/api';
import type { CitationConfirmation } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor, quotationDoubtOf, sha256Hex } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { exportGate } from '@arzi/core/exportGate';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import { runChecks } from '../authorities/runChecks';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const S1 = 'A dismissal without notice is void';
const S2 = 'The order was passed without a hearing';
const W = 'Notice is never required';
const W2 = 'Costs never follow the event';
const A1P1 = `Notice is required before dismissal. ${S1}.`;
const A1P2 = 'Costs follow the event. The appeal is allowed.';
const A2P1 = `Service of notice must be proved. ${S2}.`;
const H1 = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const H2 = 'अपील की अवधि तीस दिन है';
const HW = 'सुनवाई आवश्यक नहीं है';
const HA1 = `प्रथम अंश यह है। ${H1}।`;
const HA2 = `दूसरा अंश यह है। ${H2}।`;
const M1 = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';
const M3 = '{{cite:a1#p2}}';
const DOCS: Record<string, string> = { a1: '4242', a2: '4343' };

interface Texts { a1p1: string; a1p2: string; a2p1: string }
const ENG: Texts = { a1p1: A1P1, a1p2: A1P2, a2p1: A2P1 };
const HIN: Texts = { a1p1: HA1, a1p2: A1P2, a2p1: HA2 };

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) =>
  ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as never });
const MODEL = { call: vi.fn() };
const NOW = (): string => AT;
const NEW_ID = (): string => 'new-id';
const REFRESH = (): void => {};
const base = { attribution: { text: 'Source attribution', url: 'https://example.com/source' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const shaOf = (text: string): Promise<string> => sha256Hex(contextText(text));

interface Spec {
  id: string; name: string; sentence: string; texts?: Texts;
  unreadable?: readonly string[];           // authority ids whose judgment cannot be read
  confirmedSentence?: string | null;        // the sentence the confirmations were made against (default: the sentence)
  noConfirmation?: boolean;
  allowed: boolean;                          // the right download-gate answer
  differs: boolean;                          // a definite quotation finding stands
  doubt: boolean | 'any';                    // a doubt row is shown ('any': not asserted)
}

const docTextOf = (authority: string, texts: Texts): string =>
  authority === 'a1' ? `First paragraph.\n\n${texts.a1p1}\n\n${texts.a1p2}\n\nLast.` : `First paragraph.\n\n${texts.a2p1}\n\nLast.`;
const passageTextOf = (authority: string, passage: string, texts: Texts): string =>
  authority === 'a1' ? (passage === 'p1' ? texts.a1p1 : texts.a1p2) : texts.a2p1;

const makeMatter = async (spec: Spec): Promise<M.MatterBodyV1> => {
  const texts = spec.texts ?? ENG;
  const used = [...new Set([...spec.sentence.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit) => `${hit[1]}#${hit[2]}`))];
  const ids = [...new Set(used.map((entry) => entry.split('#')[0] as string))];
  const confirmedText = spec.confirmedSentence ?? spec.sentence;
  const confirmations: CitationConfirmation[] = [];
  if (spec.noConfirmation !== true) {
    for (const occurrence of citeOccurrences([{ id: 'g1', text: confirmedText, factIds: [], basis: null }])) {
      const passage = passageTextOf(occurrence.authorityId, occurrence.passageId, texts);
      confirmations.push({
        key: occurrence.key, passageId: occurrence.passageId, paragraphId: 'g1', authorityId: occurrence.authorityId,
        ikDocId: DOCS[occurrence.authorityId] as string, confirmedAt: AT,
        paragraphHash: await shaOf(confirmedText),
        propositionHash: await shaOf(propositionFor(confirmedText, occurrence.start)),
        passageHash: await shaOf(passage),
      });
    }
  }
  const authorities: M.MatterBodyV1['authorities'] = [];
  for (const id of ids) {
    const doc = docTextOf(id, texts);
    const passages = [];
    for (const entry of used.filter((candidate) => candidate.startsWith(`${id}#`))) {
      const passageId = entry.split('#')[1] as string;
      const text = passageTextOf(id, passageId, texts);
      const start = doc.indexOf(text);
      passages.push({ id: passageId, start, end: start + text.length, sha256: await shaOf(text) });
    }
    authorities.push({ authority: { id, ikDocId: DOCS[id] as string, title: `Invented Board v. Invented Clerk ${id}`,
      citation: `(2001) 1 INV ${id.slice(1)}`, court: 'Invented High Court', date: '2001-01-01', fetchedAt: AT },
    source: 'search', addedAt: AT, identity: 'found', passages });
  }
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    confirmations,
    authorities,
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: spec.sentence, factIds: [], basis: null }] }] } },
    selfChecks: [],
  };
};

const exportDecision = (matter: M.MatterBodyV1, citationGate: ReturnType<ReturnType<typeof useAuthorities>['gateFor']>) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  return exportGate({ matter, template, unconfirmed: [], citationGate, annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [] });
};

const run = async (spec: Spec) => {
  const texts = spec.texts ?? ENG;
  const start = await makeMatter(spec);
  let latest = start;
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k) => stored.get(k), set: (k, v) => void stored.set(k, v), clear: () => stored.clear() };
  const authorityOfDoc = (docId: string): string => Object.keys(DOCS).find((key) => DOCS[key] === docId) ?? 'a1';
  const meta = (docId: string) => ({ docId, title: `Invented Board v. Invented Clerk ${authorityOfDoc(docId)}`,
    court: 'Invented High Court', date: '2001-01-01', citations: [`(2001) 1 INV ${authorityOfDoc(docId).slice(1)}`] });
  const ik = {
    search: vi.fn(async (): Promise<CallResult<IkSearchResponse>> => ({ ok: true, data: { ...base, hits: [] } })),
    meta: vi.fn(async (body: { json: string }): Promise<CallResult<IkMetaResponse>> => {
      const docId = (JSON.parse(body.json) as { docId: string }).docId;
      return { ok: true, data: { ...base, found: true, meta: meta(docId) } };
    }),
    doc: vi.fn(async (body: { json: string }): Promise<CallResult<IkDocResponse>> => {
      const docId = (JSON.parse(body.json) as { docId: string }).docId;
      const authority = authorityOfDoc(docId);
      if ((spec.unreadable ?? []).includes(authority)) {
        return { ok: false, status: 502, code: 'network', message: 'unreadable', retryable: true } as CallResult<IkDocResponse>;
      }
      return { ok: true, data: { ...base, found: true, meta: meta(docId), text: docTextOf(authority, texts) } };
    }),
    fragment: vi.fn(),
  } as unknown as IkClient;
  const hook = renderHook(() => {
    const [matter, setMatter] = useState<M.MatterBodyV1>(start);
    latest = matter;
    const editWith = useCallback((change: (current: M.MatterBodyV1) => M.MatterBodyV1) => {
      setMatter((current) => change(current));
    }, []);
    const options: AuthoritiesOptions = {
      matterId: MATTER_ID, matter, ik, model: MODEL as never, build, core, runChecksFn: runChecks,
      cache, now: NOW, newId: NEW_ID, editWith, refreshMe: REFRESH, active: true,
    };
    return useAuthorities(options);
  });
  await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
  await act(async () => { await hook.result.current.runChecksNow(); });
  const markers = citeOccurrences([{ id: 'g1', text: spec.sentence, factIds: [], basis: null }]);
  // Wait until every row is decided (no row still says Checking), then read the answer. A timeout fails the spec.
  await waitFor(() => {
    const rows = hook.result.current.checks;
    expect(rows.length).toBe(markers.length);
    expect(rows.every((row) => row.supportReason !== 'Checking' && row.identity !== 'not_checked')).toBe(true);
  }, { timeout: 4000 });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  const rows = hook.result.current.checks;
  const gate = hook.result.current.gate;
  const decision = exportDecision(latest, hook.result.current.gateFor('petition'));
  const result = {
    allowed: gate.allowed,
    differs: rows.some((row) => row.quotation === 'differs'),
    doubt: rows.some((row) => quotationDoubtOf(row)),
    reasons: gate.blocking.map((entry) => entry.reason),
    rows: rows.map((row) => `${row.occurrence.key}:${row.quotation}${quotationDoubtOf(row) ? '!' : ''}:${row.passageStatus}`),
    canExport: decision.canExport,
  };
  return result;
};

const sp = (spec: Spec): Spec => spec;
const SPECS: readonly Spec[] = [
  sp({ id: '1a', name: 'two marks, quotation in the first passage, confirmed', sentence: `It says “${S1}” ${M1} ${M2}.`, allowed: true, differs: false, doubt: false }),
  sp({ id: '1b', name: 'two marks, quotation in the second passage, confirmed', sentence: `It says “${S2}” ${M1} ${M2}.`, allowed: true, differs: false, doubt: true }),
  sp({ id: '1c', name: 'two marks, quotation in neither, both passages readable, both confirmed (the reviewer repro)', sentence: `The judgment says “${W}” ${M1} ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '1d', name: 'two marks, quotation in neither, NOT confirmed', sentence: `The judgment says “${W}” ${M1} ${M2}.`, noConfirmation: true, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '2a', name: 'two quotations, both right, one in each', sentence: `It says “${S1}” ${M1} and “${S2}” ${M2}.`, allowed: true, differs: false, doubt: false }),
  sp({ id: '2b', name: 'two quotations swapped between the sources', sentence: `It says “${S2}” ${M1} and “${S1}” ${M2}.`, allowed: true, differs: false, doubt: true }),
  sp({ id: '2c', name: 'two quotations, second wrong', sentence: `It says “${S1}” ${M1} and “${W}” ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '2d', name: 'two quotations, first wrong', sentence: `It says “${W}” ${M1} and “${S2}” ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '2e', name: 'two quotations, both wrong', sentence: `It says “${W}” ${M1} and “${W2}” ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '3a', name: 'two marks, no quotation', sentence: `The judgment discusses notice ${M1} ${M2}.`, allowed: true, differs: false, doubt: false }),
  sp({ id: '4a', name: 'quotation in the readable passage, other judgment unreadable (the unreadable mark blocks, no finding)', sentence: `It says “${S1}” ${M1} ${M2}.`, unreadable: ['a2'], allowed: false, differs: false, doubt: false }),
  sp({ id: '4b', name: 'quotation in neither readable passage, other judgment unreadable: no definite finding, gate shut', sentence: `It says “${W}” ${M1} ${M2}.`, unreadable: ['a2'], allowed: false, differs: false, doubt: true }),
  sp({ id: '4c', name: 'quotation in neither readable passage, first judgment unreadable', sentence: `It says “${W}” ${M1} ${M2}.`, unreadable: ['a1'], allowed: false, differs: false, doubt: true }),
  sp({ id: '5a', name: 'same judgment twice with different passages, quotation in the second passage', sentence: `It says “The appeal is allowed” ${M1} ${M3}.`, allowed: true, differs: false, doubt: true }),
  sp({ id: '5b', name: 'same judgment twice, quotation in neither', sentence: `It says “${W}” ${M1} ${M3}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '5c', name: 'three marks, quotation in the last', sentence: `It says “${S2}” ${M1} ${M3} ${M2}.`, allowed: true, differs: false, doubt: true }),
  sp({ id: '5d', name: 'three marks, quotation in none', sentence: `It says “${W}” ${M1} ${M3} ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '7a', name: 'marks before and after the quotation, quotation in the second', sentence: `As held ${M1} the court says “${S2}” ${M2}.`, allowed: true, differs: false, doubt: false }),
  sp({ id: '7b', name: 'marks before and after the quotation, quotation in neither', sentence: `As held ${M1} the court says “${W}” ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '8a', name: 'Hindi, quotation in the second passage', sentence: `न्यायालय ने कहा “${H2}” ${M1} ${M2}।`, texts: HIN, allowed: true, differs: false, doubt: true }),
  sp({ id: '8b', name: 'Hindi, quotation in neither', sentence: `न्यायालय ने कहा “${HW}” ${M1} ${M2}।`, texts: HIN, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '8c', name: 'Hindi, two quotations right', sentence: `न्यायालय ने कहा “${H1}” ${M1} और “${H2}” ${M2}।`, texts: HIN, allowed: true, differs: false, doubt: false }),
  sp({ id: '8d', name: 'Hindi, one right one wrong', sentence: `न्यायालय ने कहा “${H1}” ${M1} और “${HW}” ${M2}।`, texts: HIN, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '9a', name: 'straight double marks, right in the second passage, directly after the first mark', sentence: `It says "${S2}" ${M1} ${M2}.`, allowed: true, differs: false, doubt: true }),
  sp({ id: '9b', name: 'curly single marks, wrong', sentence: `It says ‘${W}’ ${M1} ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '10a', name: "apostrophes (Pvt. Ltd.'s, advocates') with a right quotation in the second passage", sentence: `Zorvan Pvt. Ltd.'s advocates' fees were held “${S2}” ${M1} ${M2}.`, allowed: true, differs: false, doubt: true }),
  sp({ id: '10b', name: "apostrophes, no quotation at all, two marks", sentence: `In the '90s the advocates' fees were considered ${M1} ${M2}.`, allowed: true, differs: false, doubt: false }),
  sp({ id: '11a', name: 'ellipsis quotation right, two marks', sentence: `It says “A dismissal ... is void” ${M1} ${M2}.`, allowed: true, differs: false, doubt: false }),
  // 12. a confirmation made earlier, then the sentence changed
  sp({ id: '12a', name: 'confirmed on a right quotation, then the quotation is changed to a wrong one, two marks',
    sentence: `It says “${W}” ${M1} ${M2}.`, confirmedSentence: `It says “${S1}” ${M1} ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '12b', name: 'confirmed on a right quotation, then changed to another right quotation (confirmation lapses, gate waits)',
    sentence: `It says “${S2}” ${M1} ${M2}.`, confirmedSentence: `It says “${S1}” ${M1} ${M2}.`, allowed: false, differs: false, doubt: true }),
  sp({ id: '12c', name: 'confirmed with no quotation, then a wrong quotation is added',
    sentence: `It says “${W}” and discusses notice ${M1} ${M2}.`, confirmedSentence: `It discusses notice ${M1} ${M2}.`, allowed: false, differs: true, doubt: 'any' }),
  sp({ id: '12d', name: 'confirmed, then only words before the sentence changed (right quotation stays)',
    sentence: `Further, it says “${S1}” ${M1} ${M2}.`, confirmedSentence: `It says “${S1}” ${M1} ${M2}.`, allowed: false, differs: false, doubt: false }),
];

afterEach(() => { vi.restoreAllMocks(); });

describe('twoCitations: the download gate with two or more citation marks in one sentence (real hook, real gate)', () => {
  it.each(SPECS.map((spec) => [`${spec.id} ${spec.name}`, spec] as const))('%s', async (_name, spec) => {
    const result = await run(spec);
    const file = process.env.QUOTE_DUMP;
    if (file) appendFileSync(file, `${JSON.stringify({ file: 'gate', id: spec.id, ...result })}\n`);
    expect(result.differs, `definite finding; rows ${result.rows.join(' | ')}`).toBe(spec.differs);
    expect(result.allowed, `gate allowed; reasons ${result.reasons.join(',')}; rows ${result.rows.join(' | ')}`).toBe(spec.allowed);
    if (spec.doubt !== 'any') expect(result.doubt, `doubt shown; rows ${result.rows.join(' | ')}`).toBe(spec.doubt);
    if (!spec.allowed) expect(result.canExport, 'the Word download').toBe(false);
  }, 20000);
});
