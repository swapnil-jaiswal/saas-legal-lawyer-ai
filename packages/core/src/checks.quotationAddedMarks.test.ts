// The quotation rule also reads angle brackets, HTML-escaped quotes and backticks (single and doubled), but only
// where they enclose a quotation of several words. Comparison signs, a lone backtick, a backtick typed for an
// apostrophe and markup tags are not quotation marks and must stay silent.
import { describe, expect, it } from 'vitest';
import {
  citeOccurrences, evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates,
  sameSentenceMarkers,
} from './checks';
import { compareQuotation } from './citations';

type Expect = 'exact' | 'doubt' | 'blocked' | 'none';
type Passages = Record<string, string | null>;

const P1 = 'Notice is required before dismissal. A dismissal without notice is void. Costs follow the event.';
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
    if (candidates.length + loose.length === 0) return { key: marker.key, quotation: 'not_applicable', doubt: false };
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
  { id: 'AN-2', name: 'angle brackets English wrong', text: `The Court held <Notice is never required> ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'AN-3', name: 'angle brackets Hindi right', text: `न्यायालय ने <${H1}> ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'HT-1', name: 'HTML-escaped quotes English right', text: `The Court held &quot;Notice is required before dismissal&quot; ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'HT-2', name: 'HTML-escaped quotes English wrong', text: `The Court held &quot;Notice is never required&quot; ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'HT-3', name: 'HTML-escaped quotes Hindi right', text: `न्यायालय ने &quot;${H1}&quot; ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'BT-1', name: 'single backticks English right', text: `The Court held \`Notice is required before dismissal\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BT-2', name: 'single backticks English wrong', text: `The Court held \`Notice is never required\` ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'BT-3', name: 'single backticks Hindi right', text: `न्यायालय ने \`${H1}\` ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'BT-4', name: 'doubled backticks English right', text: `The Court held \`\`Notice is required before dismissal'' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BT-5', name: 'doubled backticks English wrong', text: `The Court held \`\`Notice is never required'' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'BT-6', name: 'doubled backticks Hindi right', text: `न्यायालय ने \`\`${H1}'' ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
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
  { id: 'SI-10', name: 'a lone HTML-escaped quote', text: `The text held &quot; alone ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'SI-11', name: 'ordinary apostrophes and initials with a right quotation', text: `Zed Pvt. Ltd.'s appeal in the '90s, per S. K. Rao, was argued when the Court held "Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
];

describe('added quotation mark pairs', () => {
  it.each(real)('$id $name', (row) => {
    expect(outcomeOf(row.text, row.passages)).toBe(row.expect);
  });
  it.each(silent)('$id $name', (row) => {
    expect(outcomeOf(row.text, row.passages)).toBe(row.expect);
  });
});
