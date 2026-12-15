// The cached sentence, quotation candidate and loose-quotation lookups must give exactly what the old scans gave,
// on every generated paragraph, and a long paragraph of citations must not take cubic time.
import { describe, expect, it } from 'vitest';
import {
  citeOccurrences, indexDraftQuotations, looseQuotations, quotationCandidates, sameSentenceMarkers,
} from './checks';
import type { DraftQuotation, DraftQuotationIndex } from './checks';
import type { CiteOccurrence } from './citations';

const oldQuotationCandidates = (index: DraftQuotationIndex, markerStart: number): DraftQuotation[] => {
  const { from, to } = index.sentenceFor(markerStart)
  return index.spans.filter((span) => span.end > from && span.start < to
    && (span.start >= from || /[\p{L}\p{N}]/u.test(span.text.slice(from - span.start))))
};

const oldLooseQuotations = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): DraftQuotation[] => {
  const here = markers.filter((marker) => marker.paragraphId === self.paragraphId).sort((a, b) => a.start - b.start)
  if (here.length === 0) return []
  const covered = new Set<DraftQuotation>()
  for (const marker of here) for (const span of oldQuotationCandidates(index, marker.start)) covered.add(span)
  return index.spans.filter((span) => {
    if (covered.has(span)) return false
    const answers = here.find((marker) => marker.start >= span.end) ?? here[here.length - 1]
    return answers !== undefined && answers.key === self.key
  })
};

const oldSameSentenceMarkers = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): CiteOccurrence[] => {
  const mine = index.sentenceFor(self.start)
  return markers.filter((other) => {
    if (other.paragraphId !== self.paragraphId) return false
    const theirs = index.sentenceFor(other.start)
    return mine.from < theirs.to && theirs.from < mine.to
  })
};

const FRAGMENTS = [
  'The Court held "Notice is required before dismissal." ',
  'It was said “A dismissal without notice is void.” ',
  'The tenant shall pay rent monthly. ',
  '“Costs follow the event” {{cite:a1#p1}} ',
  '{{cite:a2#p2}} ',
  "The Court held 'Notice is always required ",
  'Costs follow.” ',
  '‘24 hours is enough notice’ ',
  'यह आदेश बिना सुनवाई के पारित किया गया है। ',
  'In March \'24 the Court said "A dismissal without notice is void" ',
  'The Court held (as it did)"Notice is required before dismissal" ',
  'खंड एक। "सुनवाई आवश्यक है" {{cite:h1#p1}} ',
  'सुनावाई आवश्यक नहीं है {{cite:h2#p2}} ',
  '"Outer quote with “inner quote” inside" ',
  'He said "one, two" and left. ',
  'A sentence ends; "another begins" {{cite:b1#p3}} ',
  'Orphan closer ” then text. ',
  '{{cite:c1#p1}} after marker ',
  'No quote sentence with {{cite:d1#p2}} marker. ',
  'A quote "notice 😄 required before dismissal" here. ',
  '“एक वाक्य। दूसरा वाक्य।” {{cite:h3#p3}} ',
];

let seed = 0x9e3779b9;
const random = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (): string => FRAGMENTS[Math.floor(random() * FRAGMENTS.length)] as string;

const generateParagraph = (): string => {
  const count = 2 + Math.floor(random() * 7);
  let text = '';
  for (let i = 0; i < count; i += 1) text += pick();
  if (!text.includes('{{cite:')) text += ' {{cite:a1#p1}}';
  return text;
};

describe('quotation lookup cache', () => {
  it('matches the old functions over at least 3,000 generated paragraphs', () => {
    const mismatches: string[] = [];
    let paragraphs = 0;
    let markersChecked = 0;
    let looseHits = 0;
    for (let n = 0; n < 3_000; n += 1) {
      const text = generateParagraph();
      const second = n % 5 === 0 ? generateParagraph() : null;
      const source = second === null
        ? [{ id: `p${n}`, text, factIds: [], basis: null }]
        : [{ id: `p${n}`, text, factIds: [], basis: null },
          { id: `p${n}b`, text: second, factIds: [], basis: null }];
      paragraphs += source.length;
      const markers = citeOccurrences(source);
      const indexes = new Map<string, DraftQuotationIndex>();
      const spanPositions = new Map<DraftQuotationIndex, Map<DraftQuotation, number>>();
      for (const paragraph of source) {
        const built = indexDraftQuotations(paragraph.text);
        indexes.set(paragraph.id, built);
        spanPositions.set(built, new Map(built.spans.map((span, at) => [span, at] as const)));
      }
      for (const marker of markers) {
        const index = indexes.get(marker.paragraphId);
        if (index === undefined) continue;
        markersChecked += 1;
        const positions = spanPositions.get(index) as Map<DraftQuotation, number>;
        const positionList = (spans: readonly DraftQuotation[]): number[] =>
          spans.map((span) => positions.get(span) ?? -1);
        const keyList = (list: readonly CiteOccurrence[]): string[] =>
          list.map((entry) => `${entry.key}@${entry.start}`);
        const candidateNew = positionList(quotationCandidates(index, marker.start));
        const candidateOld = positionList(oldQuotationCandidates(index, marker.start));
        if (candidateNew.join(',') !== candidateOld.join(',')) {
          mismatches.push(`candidates ${marker.key}: ${JSON.stringify(text)}`);
        }
        const looseNewList = looseQuotations(index, markers, marker);
        const looseOldList = oldLooseQuotations(index, markers, marker);
        if (looseNewList.length > 0) looseHits += 1;
        if (positionList(looseNewList).join(',') !== positionList(looseOldList).join(',')) {
          mismatches.push(`loose ${marker.key}: ${JSON.stringify(text)}`);
        }
        const sameNew = keyList(sameSentenceMarkers(index, markers, marker));
        const sameOld = keyList(oldSameSentenceMarkers(index, markers, marker));
        if (sameNew.join(',') !== sameOld.join(',')) {
          mismatches.push(`same-sentence ${marker.key}: ${JSON.stringify(text)}`);
        }
        if (mismatches.length >= 5) break;
      }
      if (mismatches.length >= 5) break;
    }
    expect(paragraphs).toBeGreaterThanOrEqual(3_000);
    expect(markersChecked).toBeGreaterThan(3_000);
    expect(looseHits).toBeGreaterThan(0);
    expect(mismatches).toEqual([]);
  });

  it('checks 1,000 citations in one paragraph in under one second', () => {
    const parts: string[] = [];
    for (let i = 0; i < 1_000; i += 1) {
      parts.push(`The Court held "Notice is required before dismissal ${i}." {{cite:a${i}#p}} `);
    }
    const text = parts.join('');
    const markers = citeOccurrences([{ id: 'long', text, factIds: [], basis: null }]);
    expect(markers).toHaveLength(1_000);
    const started = performance.now();
    const index = indexDraftQuotations(text);
    for (const marker of markers) {
      looseQuotations(index, markers, marker);
      sameSentenceMarkers(index, markers, marker);
    }
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(1_000);
  });
});
