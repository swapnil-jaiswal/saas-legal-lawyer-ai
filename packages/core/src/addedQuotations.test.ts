// The quotation rule also reads angle brackets, HTML-escaped quotes and backticks (single and doubled), but only
// where they enclose a quotation of several words. Comparison signs, a lone backtick, a backtick typed for an
// apostrophe and markup tags are not quotation marks and must stay silent. Added marks are read only when the old
// check found no quotation for the citation at all.
import { describe, expect, it } from 'vitest';
import {
  citeOccurrences, evaluateAddedQuotations, evaluateQuotations, indexDraftQuotations, looseQuotations,
  quotationCandidates, sameSentenceMarkers,
} from './checks';
import { addedQuotationScans, addedQuotations, scanAddedQuotations } from './addedQuotations';
import { compareQuotation } from './citations';

type Expect = 'exact' | 'doubt' | 'blocked' | 'none';
type Passages = Record<string, string | null>;

const P1 = 'Notice is required before dismissal. A dismissal without notice is void. Costs follow the event.';
const P2 = 'Costs follow the event.';
const H1 = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const HPA = `प्रथम अंश यह है। ${H1}।`;
const M1 = '{{cite:a1#p1}}';

interface Row { id: string; name: string; text: string; passages: Passages; expect: Expect }

const rowsOf = (text: string, passages: Passages) => {
  const markers = citeOccurrences([{ id: 'p1', text, factIds: [], basis: null }]);
  const index = indexDraftQuotations(text);
  const registered = new Set(Object.keys(passages).map((key) => key.split('#')[0]));
  return markers.map((marker) => {
    const inside = `${marker.authorityId}#${marker.passageId}`;
    const passage = Object.prototype.hasOwnProperty.call(passages, inside) ? passages[inside] ?? null : null;
    const candidates = quotationCandidates(index, marker.start);
    const loose = looseQuotations(index, markers.filter((other) => registered.has(other.authorityId)), marker);
    if (passage === null) {
      return { key: marker.key, quotation: candidates.length === 0 ? 'not_applicable' : 'not_checked', doubt: false };
    }
    if (candidates.length + loose.length === 0) {
      const verdict = evaluateAddedQuotations(text, marker.start, passage, compareQuotation);
      return { key: marker.key, quotation: verdict.quotation, doubt: verdict.doubt };
    }
    const sources: (string | null)[] = [];
    const sourceIds: string[] = [];
    const seen = new Set<string>();
    for (const other of sameSentenceMarkers(index, markers, marker)) {
      if (!registered.has(other.authorityId)) continue;
      const otherInside = `${other.authorityId}#${other.passageId}`;
      if (seen.has(otherInside)) continue;
      seen.add(otherInside);
      sourceIds.push(otherInside);
      sources.push(passages[otherInside] ?? null);
    }
    const verdict = evaluateQuotations(candidates, sources, false, compareQuotation, loose, sourceIds);
    return { key: marker.key, quotation: verdict.quotation, doubt: verdict.doubt };
  });
};

const outcomeOf = (text: string, passages: Passages): Expect => {
  const result = rowsOf(text, passages);
  if (result.some((row) => row.quotation === 'differs')) return 'blocked';
  if (result.some((row) => row.doubt)) return 'doubt';
  if (result.some((row) => row.quotation === 'exact')) return 'exact';
  return 'none';
};

const real: Row[] = [
  { id: 'AN-1', name: 'angle brackets English right', text: `The Court held <Notice is required before dismissal> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'AN-2', name: 'angle brackets English wrong', text: `The Court held <Notice is never required> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'AN-4', name: 'angle blank outside the word list', text: `The gate stood near the <main gate of the temple> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'AN-3', name: 'angle brackets Hindi right', text: `न्यायालय ने <${H1}> ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'HT-1', name: 'HTML-escaped quotes English right', text: `The Court held &quot;Notice is required before dismissal&quot; ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'HT-2', name: 'HTML-escaped quotes English wrong', text: `The Court held &quot;Notice is never required&quot; ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'HT-3', name: 'HTML-escaped quotes Hindi right', text: `न्यायालय ने &quot;${H1}&quot; ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'BT-1', name: 'single backticks English right', text: `The Court held \`Notice is required before dismissal\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BT-2', name: 'single backticks English wrong', text: `The Court held \`Notice is never required\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'BT-3', name: 'single backticks Hindi right', text: `न्यायालय ने \`${H1}\` ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'BT-5', name: 'doubled backticks English wrong', text: `The Court held \`\`Notice is never required'' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'BT-6', name: 'two backtick quotations, only the first matches', text: `The Court held \`Notice is required before dismissal\` and \`Costs are paid by the tenant\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'BT-7', name: 'two backtick quotations, only the second matches', text: `The Court held \`Costs are paid by the tenant\` and \`Notice is required before dismissal\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'BT-8', name: 'two backtick quotations, both match', text: `The Court held \`Notice is required before dismissal\` and \`Costs follow the event\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'OM-1', name: 'old marks padded after a marker stay exact with ellipsis', text: `The rule was "A dismissal without notice is void." {{cite:a1#p1}} "... Notice is required before dismissal" was the rule, and the rent was later paid {{cite:a1#p2}}.`, passages: { 'a1#p1': P1, 'a1#p2': P2 }, expect: 'exact' },
  { id: 'OM-2', name: 'old marks padded after a marker with a bracket stay exact', text: `The rule was "A dismissal without notice is void." {{cite:a1#p1}} "[...] Notice is required before dismissal" was the rule, and the rent was later paid {{cite:a1#p2}}.`, passages: { 'a1#p1': P1, 'a1#p2': P2 }, expect: 'exact' },
  { id: 'OM-3', name: 'old marks padded after a marker stay a doubt, not blocked', text: `The rule was "A dismissal without notice is void." {{cite:a1#p1}} "... Notice is required…" {{cite:a1#p2}}.`, passages: { 'a1#p1': P1, 'a1#p2': P2 }, expect: 'doubt' },
  { id: 'OM-4', name: 'a stray backtick inside an old single quotation does not close on its apostrophe', text: `'Notice is \`required before dismissal' {{cite:a1#p1}}`, passages: { 'a1#p1': `Notice is \`required before dismissal. ${P2}` }, expect: 'exact' },
];

const silent: Row[] = [
  { id: 'SI-1', name: 'comparison signs with spaces', text: `The figure 3 < 5 and 9 > 4 was noted ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-2', name: 'comparison signs without spaces', text: `The figure a<b and c>d was noted ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-3', name: 'comparison signs Hindi', text: `आँकड़े 10 < 20 और 30 > 15 हैं ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'none' },
  { id: 'SI-4', name: 'bold markup tag', text: `The word <b>notice</b> was used ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-5', name: 'markup tag with attribute', text: `The words <span class=x>notice is required</span> were read ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-6', name: 'angle around one word', text: `The word <notice> was used ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-7', name: 'a lone backtick', text: `A lone \` mark stood in the line ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-8', name: 'apostrophe typed as a backtick inside a word', text: `The tenant\`s rent was due ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-9', name: 'possessive typed as a backtick', text: `The landlords\` rights were argued ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-12', name: 'angle blank with the blank word inside', text: `The notice is addressed to <full address of tenant> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-13', name: 'angle blank with the blank word at the end', text: `The notice is addressed to <petitioner name> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-10', name: 'a lone HTML-escaped quote', text: `The text held &quot; alone ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-11', name: 'ordinary apostrophes and initials with a right quotation', text: `Zed Pvt. Ltd.'s appeal in the '90s, per S. K. Rao, was argued when the Court held "Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'SN-1', name: 'backtick before a decade and after a possessive s', text: `In the \`90s the Court upheld the landlords\` rights ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SN-2', name: 'two decade backticks', text: `The \`80s and the \`90s rents ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SN-3', name: 'decade backticks beside a correct quotation', text: `In the \`90s the Court held "Notice is required before dismissal" and upheld the landlords\` rights ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'SN-4', name: 'Hindi decade and possessive backticks', text: `\`90 के दशक में किरायेदारों\` के ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'none' },
  { id: 'SN-5', name: 'comparison signs without spaces', text: `The figure (age <18 years, income> 2 lakh) was noted ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SN-6', name: 'angle blank to fill in', text: `The notice is addressed to <name of the party> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SN-7', name: 'angle web address with a space', text: `The copy is at <http://example.test/order two.pdf> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SN-8', name: 'HTML-escaped inch marks in two sentences', text: `The shelf is &quot;5 inch wide. The wall is 6&quot; thick ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
];

describe('added quotation mark pairs', () => {
  it('gives only the added quotation of the citation sentence, typed once linearly', () => {
    const text = `The rate <ten per cent> was set. The Court held \`Notice is required\` ${M1}. In the \`90s others said <plain words here> after.`;
    const marker = citeOccurrences([{ id: 'p1', text, factIds: [], basis: null }])[0]!;
    const quotes = addedQuotations(text, marker.start).map((quote) => quote.inner);
    expect(quotes).toEqual(['Notice is required']);
  });

  it('reads doubled backticks and compares an added quotation to the passage directly', () => {
    const text = `The Court held \`\`Notice is required before dismissal'' ${M1}.`;
    const marker = citeOccurrences([{ id: 'p1', text, factIds: [], basis: null }])[0]!;
    expect(addedQuotations(text, marker.start).map((quote) => quote.inner)).toEqual(['Notice is required before dismissal']);
    expect(evaluateAddedQuotations(text, marker.start, P1, compareQuotation).quotation).toBe('exact');
  });

  it('scans the text once for every citation when the scan is passed', () => {
    const text = `The Court held <Notice is required> ${M1}. The Court held <Costs follow> {{cite:a1#p2}}.`;
    const markers = citeOccurrences([{ id: 'p1', text, factIds: [], basis: null }]);
    addedQuotationScans.reset();
    addedQuotationScans.enabled = true;
    try {
      const scan = scanAddedQuotations(text);
      for (const marker of markers) {
        evaluateAddedQuotations(text, marker.start, P1, compareQuotation, scan);
      }
      expect(addedQuotationScans.count).toBe(1);
    } finally {
      addedQuotationScans.reset();
    }
  });

  it.each(real)('$id $name', (row) => {
    expect(outcomeOf(row.text, row.passages)).toBe(row.expect);
  });
  it.each(silent)('$id $name', (row) => {
    expect(outcomeOf(row.text, row.passages)).toBe(row.expect);
  });
});
