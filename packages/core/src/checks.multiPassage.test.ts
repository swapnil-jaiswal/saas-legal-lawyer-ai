// Finding 3: a sentence may cite more than one marked passage. Every quotation of the sentence is compared with
// every marked passage of that sentence. One match passes; when all passages could be read and none matches, the
// difference blocks; when a passage could not be read, or which source a quotation belongs to is unclear, it stays a
// doubt. English and Hindi, straight and curly marks.
import { describe, expect, it } from 'vitest';
import {
  evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates, sameSentenceMarkers,
} from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const EN1 = 'Notice is required before dismissal.';
const EN2 = 'Service of notice must be proved.';
const EN_RIGHT1 = 'Notice is required before dismissal';
const EN_RIGHT2 = 'Service of notice must be proved';
const EN_WRONG1 = 'Notice is never required before dismissal';
const EN_WRONG2 = 'Service of notice is never needed';
const HI1 = 'नोटिस देने के बाद ही बर्खास्तगी की जा सकती है।';
const HI2 = 'नोटिस की तामील साबित करनी होगी।';
const HI_RIGHT1 = 'नोटिस देने के बाद ही बर्खास्तगी की जा सकती है';
const HI_RIGHT2 = 'नोटिस की तामील साबित करनी होगी';
const HI_WRONG1 = 'नोटिस की जरूरत कभी नहीं है';
const HI_WRONG2 = 'नोटिस की तामील कभी जरूरी नहीं';

const MARKERS = '{{cite:a1#p1}} {{cite:a1#p2}}';
const MARKER = /\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g;

const markersOf = (text: string): CiteOccurrence[] => [...text.matchAll(MARKER)].map((hit, n) => ({
  key: `p:${String(n)}`, paragraphId: 'p', authorityId: hit[1] as string, passageId: hit[2] as string,
  start: hit.index, end: hit.index + hit[0].length,
}));

// R5: sources are keyed by marker, so the ids are passed the way runChecks.ts passes them.
const verdictOf = (text: string, passages: readonly (string | null)[]) => {
  const index = indexDraftQuotations(text);
  const markers = markersOf(text);
  const marker = markers[0] as CiteOccurrence;
  const sourceIds = markers.map((other) => `${other.authorityId}#${other.passageId}`);
  return evaluateQuotations(quotationCandidates(index, marker.start), passages, false, compareQuotation,
    looseQuotations(index, markers, marker), sourceIds);
};

const MARKS: readonly (readonly [string, string, string])[] = [
  ['curly double', '\u201C', '\u201D'],
  ['straight double', '"', '"'],
  ['curly single', '\u2018', '\u2019'],
  ['straight single', "'", "'"],
];

interface Language { name: string; lead: string; join: string; stop: string; passage: readonly [string, string];
  right: readonly [string, string]; wrong: readonly [string, string] }
const LANGUAGES: readonly Language[] = [
  { name: 'English', lead: 'The court said ', join: ' and ', stop: '.', passage: [EN1, EN2],
    right: [EN_RIGHT1, EN_RIGHT2], wrong: [EN_WRONG1, EN_WRONG2] },
  { name: 'Hindi', lead: 'न्यायालय ने कहा ', join: ' और ', stop: '।', passage: [HI1, HI2],
    right: [HI_RIGHT1, HI_RIGHT2], wrong: [HI_WRONG1, HI_WRONG2] },
];

const quote = (open: string, close: string, words: string): string => `${open}${words}${close}`;

describe('an unclosed quotation when its passage could not be read', () => {
  it('stays a doubt, not a definite difference', () => {
    const verdict = evaluateQuotations(
      [{ text: '"notice is required', inner: 'notice is required', start: 0, end: 20, words: 3, single: false,
        unclosed: true }],
      [null], false, compareQuotation);
    expect(verdict.quotation).toBe('not_checked');
    expect(verdict.doubt).toBe(true);
  });
});

describe('a sentence with two marked passages compares every quotation with both passages', () => {
  const rightCases: { name: string; text: string; passages: readonly string[]; expect: 'exact' | 'doubt' }[] = [];
  const wrongCases: { name: string; text: string; passages: readonly string[] }[] = [];
  for (const lang of LANGUAGES) {
    for (const [markName, open, close] of MARKS) {
      const one = quote(open, close, lang.right[0]);
      const two = quote(open, close, lang.right[1]);
      const badOne = quote(open, close, lang.wrong[0]);
      const badTwo = quote(open, close, lang.wrong[1]);
      const both = `${MARKERS}`;
      rightCases.push(
        // R5: a quotation directly before the first marker belongs to that marker's passage; found only in the
        // other passage it is a doubt, not exact.
        { name: `${lang.name}, ${markName}: one quotation in the second passage`,
          text: `${lang.lead}${two} ${both}${lang.stop}`, passages: [...lang.passage], expect: 'doubt' },
        { name: `${lang.name}, ${markName}: one quotation in the first passage`,
          text: `${lang.lead}${one} ${both}${lang.stop}`, passages: [...lang.passage], expect: 'exact' },
        { name: `${lang.name}, ${markName}: two quotations, one in each passage`,
          text: `${lang.lead}${one}${lang.join}${two} ${both}${lang.stop}`, passages: [...lang.passage], expect: 'doubt' },
        { name: `${lang.name}, ${markName}: the same quotation twice, right for one passage`,
          text: `${lang.lead}${one}${lang.join}${one} ${both}${lang.stop}`, passages: [...lang.passage], expect: 'exact' },
      );
      wrongCases.push(
        { name: `${lang.name}, ${markName}: one quotation in neither passage`,
          text: `${lang.lead}${badOne} ${both}${lang.stop}`, passages: [...lang.passage] },
        { name: `${lang.name}, ${markName}: one wrong quotation before a right one`,
          text: `${lang.lead}${badOne}${lang.join}${one} ${both}${lang.stop}`, passages: [...lang.passage] },
        { name: `${lang.name}, ${markName}: one wrong quotation after a right one`,
          text: `${lang.lead}${one}${lang.join}${badTwo} ${both}${lang.stop}`, passages: [...lang.passage] },
        { name: `${lang.name}, ${markName}: two wrong quotations`,
          text: `${lang.lead}${badOne}${lang.join}${badTwo} ${both}${lang.stop}`, passages: [...lang.passage] },
      );
    }
  }

  it('has at least twenty right cases and twenty wrong cases', () => {
    expect(rightCases.length).toBeGreaterThanOrEqual(20);
    expect(wrongCases.length).toBeGreaterThanOrEqual(20);
  });

  it.each(rightCases)('a right quotation is never blocked: $name', ({ text, passages, expect: want }) => {
    const verdict = verdictOf(text, passages);
    if (want === 'exact') {
      expect(verdict.quotation, text).toBe('exact');
      expect(verdict.doubt, text).toBe(false);
    } else {
      expect(verdict.quotation, text).toBe('not_checked');
      expect(verdict.doubt, text).toBe(true);
    }
  });

  it.each(wrongCases)('a wrong quotation is a blocking mismatch, never a doubt: $name', ({ text, passages }) => {
    const verdict = verdictOf(text, passages);
    expect(verdict.quotation, text).toBe('differs');
    expect(verdict.doubt, text).toBe(false);
    expect(verdict.failed.length, text).toBeGreaterThan(0);
  });

  it('a wrong quotation in Hindi is still a blocking mismatch when both Hindi passages are read', () => {
    const text = `न्यायालय ने कहा “${HI_WRONG1}” ${MARKERS}।`;
    expect(verdictOf(text, [HI1, HI2])).toMatchObject({ quotation: 'differs', doubt: false });
  });

  it('keeps a doubt when one of the sentence passages could not be read', () => {
    const text = `The judgment says “${EN_WRONG1}” ${MARKERS}.`;
    expect(verdictOf(text, [EN1, null])).toMatchObject({ quotation: 'not_checked', doubt: true });
    expect(verdictOf(text, [null, null])).toMatchObject({ quotation: 'not_checked', doubt: true });
  });

  it('is a doubt when its own passage could not be read, even though another readable passage holds the words', () => {
    // R5: its own passage unreadable is a doubt.
    const text = `The judgment says “${EN_RIGHT2}” ${MARKERS}.`;
    expect(verdictOf(text, [null, EN2])).toMatchObject({ quotation: 'not_checked', doubt: true });
  });

  it('survives another source in the sentence when every passage could be read', () => {
    const text = `The judgment says “${EN_WRONG1}” ${MARKERS}.`;
    const index = indexDraftQuotations(text);
    const markers = markersOf(text);
    const marker = markers[0] as CiteOccurrence;
    expect(sameSentenceMarkers(index, markers, marker)).toHaveLength(2);
    const sourceIds = markers.map((other) => `${other.authorityId}#${other.passageId}`);
    const verdict = evaluateQuotations(quotationCandidates(index, marker.start), [EN1, EN2], true,
      compareQuotation, looseQuotations(index, markers, marker), sourceIds);
    expect(verdict).toMatchObject({ quotation: 'differs', doubt: false });
  });
});

describe('a right uncited quotation after a cited Hindi sentence does not differ from that sentence source', () => {
  const rightOther = 'किसी दूसरे निर्णय की सही उद्धृत पंक्ति यह है';
  const cited = 'न्यायालय ने कहा';
  it.each([
    ['curly marks', `\u201C${HI_RIGHT1}।\u201D`, `\u201C${rightOther}\u201D`],
    ['straight marks', `"${HI_RIGHT1}।"`, `"${rightOther}"`],
  ])('%s: the new sentence quotation is a doubt, never a definite difference', (_name, first, second) => {
    const text = `${cited} ${first} {{cite:a1#p1}} ${second}।`;
    const verdict = verdictOf(text, [HI1]);
    expect(verdict.quotation).toBe('not_checked');
    expect(verdict.doubt).toBe(true);
  });
  it('still passes the right uncited quotation when it matches the cited passage', () => {
    const text = `${cited} \u201C${HI_RIGHT1}।\u201D {{cite:a1#p1}} \u201C${HI_RIGHT1}\u201D।`;
    expect(verdictOf(text, [HI1])).toMatchObject({ quotation: 'exact', doubt: false });
  });
});
