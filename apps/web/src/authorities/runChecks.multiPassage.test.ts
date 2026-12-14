// Finding 3 through the real runChecks: a sentence citing two marked passages is compared with both of them.
// One match passes; all passages readable and none matching is a blocking difference for both rows, never a doubt.
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { AuthorityEntry, AuthorityPassage } from '@arzi/core/citations';
import {
  citeOccurrences, contextText, identityFromMeta, propositionFor, quotationDoubtOf,
} from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, OutgoingBody } from '../contract';
import { runChecks } from './runChecks';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');

const EN1 = 'Notice is required before dismissal.';
const EN2 = 'Service of notice must be proved.';
const HI1 = 'नोटिस देने के बाद ही बर्खास्तगी की जा सकती है।';
const HI2 = 'नोटिस की तामील साबित करनी होगी।';
const EN_RIGHT1 = 'Notice is required before dismissal';
const EN_RIGHT2 = 'Service of notice must be proved';
const EN_WRONG1 = 'Notice is never required before dismissal';
const EN_WRONG2 = 'Service of notice is never needed';
const HI_RIGHT1 = 'नोटिस देने के बाद ही बर्खास्तगी की जा सकती है';
const HI_RIGHT2 = 'नोटिस की तामील साबित करनी होगी';
const HI_WRONG1 = 'नोटिस की जरूरत कभी नहीं है';
const HI_WRONG2 = 'नोटिस की तामील कभी जरूरी नहीं';

const DOC_TEXT = `Opening paragraph.\n\n${EN1}\n\n${EN2}\n\n${HI1}\n\n${HI2}\n\nClosing paragraph.`;
const SPANS: Readonly<Record<string, string>> = { p1: EN1, p2: EN2, h1: HI1, h2: HI2 };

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

const passagesFor = async (ids: readonly string[]): Promise<AuthorityPassage[]> => {
  const out: AuthorityPassage[] = [];
  for (const id of ids) {
    const text = SPANS[id] as string;
    const start = DOC_TEXT.indexOf(text);
    out.push({ id, start, end: start + text.length, sha256: await shaOf(text) });
  }
  return out;
};

const run = async (text: string, ids: readonly string[]) => {
  const entry: AuthorityEntry = {
    authority: { id: 'a1', ikDocId: '123456', title: meta.title, citation: CITE, court: meta.court, date: meta.date,
      fetchedAt: AT },
    source: 'search', addedAt: AT, identity: 'found', passages: await passagesFor(ids),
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

const MARKS: readonly (readonly [string, string, string])[] = [
  ['curly double', '\u201C', '\u201D'],
  ['straight double', '"', '"'],
  ['curly single', '\u2018', '\u2019'],
  ['straight single', "'", "'"],
];

interface Language { name: string; lead: string; join: string; stop: string; ids: readonly [string, string];
  right: readonly [string, string]; wrong: readonly [string, string] }
const LANGUAGES: readonly Language[] = [
  { name: 'English', lead: 'The court said ', join: ' and ', stop: '.', ids: ['p1', 'p2'],
    right: [EN_RIGHT1, EN_RIGHT2], wrong: [EN_WRONG1, EN_WRONG2] },
  { name: 'Hindi', lead: 'न्यायालय ने कहा ', join: ' और ', stop: '।', ids: ['h1', 'h2'],
    right: [HI_RIGHT1, HI_RIGHT2], wrong: [HI_WRONG1, HI_WRONG2] },
];

const quote = (open: string, close: string, words: string): string => `${open}${words}${close}`;

describe('runChecks: a sentence with two marked passages', () => {
  const rightCases: { name: string; text: string; ids: readonly string[] }[] = [];
  const wrongCases: { name: string; text: string; ids: readonly string[] }[] = [];
  for (const lang of LANGUAGES) {
    const m1 = `{{cite:a1#${lang.ids[0]}}}`;
    const m2 = `{{cite:a1#${lang.ids[1]}}}`;
    for (const [markName, open, close] of MARKS) {
      const one = quote(open, close, lang.right[0]);
      const two = quote(open, close, lang.right[1]);
      const badOne = quote(open, close, lang.wrong[0]);
      const badTwo = quote(open, close, lang.wrong[1]);
      rightCases.push(
        { name: `${lang.name}, ${markName}: matches the first passage`,
          text: `${lang.lead}${one} ${m1} ${m2}${lang.stop}`, ids: lang.ids },
        { name: `${lang.name}, ${markName}: matches the second passage, its own mark directly after`,
          text: `${lang.lead}${two} ${m2} ${m1}${lang.stop}`, ids: lang.ids },
        { name: `${lang.name}, ${markName}: one quotation for each passage, marker between them`,
          text: `${lang.lead}${one} ${m1}${lang.join}${two} ${m2}${lang.stop}`, ids: lang.ids },
      );
      wrongCases.push(
        { name: `${lang.name}, ${markName}: one wrong quotation with both markers after`,
          text: `${lang.lead}${badOne} ${m1} ${m2}${lang.stop}`, ids: lang.ids },
        { name: `${lang.name}, ${markName}: a wrong quotation before a right one`,
          text: `${lang.lead}${badOne}${lang.join}${one} ${m1} ${m2}${lang.stop}`, ids: lang.ids },
        { name: `${lang.name}, ${markName}: a wrong quotation after a right one`,
          text: `${lang.lead}${one}${lang.join}${badTwo} ${m1} ${m2}${lang.stop}`, ids: lang.ids },
      );
    }
  }

  it('has at least twenty right cases and twenty wrong cases', () => {
    expect(rightCases.length).toBeGreaterThanOrEqual(20);
    expect(wrongCases.length).toBeGreaterThanOrEqual(20);
  });

  it.each(rightCases)('passes every right quotation: $name', async ({ text, ids }) => {
    const rows = await run(text, ids);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.quotation, text).toBe('exact');
      expect(quotationDoubtOf(row), text).toBe(false);
    }
  });

  it.each(wrongCases)('reports a blocking difference on both rows: $name', async ({ text, ids }) => {
    const rows = await run(text, ids);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.quotation, text).toBe('differs');
      expect(quotationDoubtOf(row), text).toBe(false);
      expect(row.firstDifferenceAt, text).not.toBeNull();
    }
  });

  it('reports a doubt, not a difference, when one marked passage could not be read', async () => {
    const text = `The court said “${EN_WRONG1}” {{cite:a1#p1}} {{cite:a1#p2}}.`;
    const rows = await run(text, ['p1']);
    // p2 is not in the register: the sentence still cites two markers, so one source could not be read.
    expect(rows).toHaveLength(2);
    const first = rows.find((row) => row.occurrence.passageId === 'p1');
    expect(first?.quotation).toBe('not_checked');
    expect(first !== undefined && quotationDoubtOf(first)).toBe(true);
    expect(rows.some((row) => row.quotation === 'differs')).toBe(false);
  });
});
