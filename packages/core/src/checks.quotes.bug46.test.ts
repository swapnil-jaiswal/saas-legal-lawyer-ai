// BUG 46: two single-quoted quotations in one sentence, where the first ends in the letter s, were read as one long
// quotation, because the closing mark after s was taken for a possessive apostrophe. The long quotation differed
// from its passage and the download was blocked by a definite finding, which no confirmation can clear.
// Decision: a single quote mark after s is a closing mark when a citation marker or the sentence end follows it;
// a real unclosed quotation is still reported.
import { describe, expect, it } from 'vitest';
import {
  citeOccurrences, downloadGate, evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates,
  sameSentenceMarkers,
} from './checks';
import type { CitationCheck, CiteOccurrence, QuotationCheck } from './citations';
import { compareQuotation } from './citations';

const M1 = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';

// Invented passages, each holding the words of one quotation.
const P1 = 'It was held that the order binds the parties in every case.';
const P2 = 'It was held that notice is required before dismissal.';
const PASSAGES: Record<string, string> = { 'a1#p1': P1, 'a2#p1': P2 };

const occurrencesOf = (text: string): CiteOccurrence[] =>
  citeOccurrences([{ id: 'p1', text, factIds: [], basis: null }]);

const verdictsOf = (text: string, passages: Record<string, string> = PASSAGES) => {
  const markers = occurrencesOf(text);
  const index = indexDraftQuotations(text);
  const registered = new Set(Object.keys(passages).map((key) => key.split('#')[0]));
  return markers.map((marker) => {
    const inside = `${marker.authorityId}#${marker.passageId}`;
    const passage = passages[inside] ?? null;
    const candidates = quotationCandidates(index, marker.start);
    const loose = looseQuotations(index, markers.filter((other) => registered.has(other.authorityId)), marker);
    if (passage === null || candidates.length + loose.length === 0) {
      return { marker, quotation: 'not_applicable' as QuotationCheck, doubt: false, candidates };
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
    return { marker, quotation: verdict.quotation, doubt: verdict.doubt, candidates };
  });
};

const checkOf = (occurrence: CiteOccurrence, quotation: QuotationCheck): CitationCheck => ({
  occurrence, identity: 'found', quotation, support: 'supported', laterTreatment: 'not_checked',
  proposition: '', differingFields: [], firstDifferenceAt: null, supportReason: null,
  supportOutcome: 'supports', passageStatus: 'available',
});

describe('two single-quoted quotations in one sentence, the first ending in s, are read separately', () => {
  // The repro: 'the order binds the parties' ends in s, and its closing mark before the marker was read as an
  // apostrophe, so the quotation ran on to the next closing mark and became one long quotation.
  const text = `The Court held 'the order binds the parties' ${M1} and 'notice is required' ${M2}.`;

  it('keeps each quotation whole, not one long quotation', () => {
    const index = indexDraftQuotations(text);
    expect(index.spans.map((span) => span.text)).toEqual(["'the order binds the parties'", "'notice is required'"]);
    expect(index.spans.map((span) => span.unclosed)).toEqual([false, false]);
    expect(index.spans.map((span) => span.followedBySource)).toEqual(['a1#p1', 'a2#p1']);
  });

  it('reports each quotation as exact', () => {
    expect(verdictsOf(text).map((row) => row.quotation)).toEqual(['exact', 'exact']);
  });

  it('lets a confirmation clear the block when both quotations are exact', () => {
    const rows = verdictsOf(text);
    // A definite finding ('differs', reported by the gate as not_found) could never be cleared, so none may stand.
    expect(rows.map((row) => row.quotation)).not.toContain('differs');
    const checks = rows.map((row) => checkOf(row.marker, row.quotation));
    const occurrences = rows.map((row) => row.marker);
    const states = (state: 'current' | 'missing') =>
      new Map(occurrences.map((occurrence) => [occurrence.key, state]));
    // Before any confirmation each entry blocks only as missing, which a confirmation answers.
    expect(downloadGate(checks, states('missing'), 0, occurrences))
      .toMatchObject({ allowed: false, blocking: [{ reason: 'missing' }, { reason: 'missing' }] });
    expect(downloadGate(checks, states('current'), 0, occurrences))
      .toMatchObject({ allowed: true, blocking: [] });
  });

  it('still blocks when one of the two quotations is wrong', () => {
    const wrong = `The Court held 'the order binds the parties' ${M1} and 'notice is required in every case' ${M2}.`;
    expect(verdictsOf(wrong).map((row) => row.quotation)).toContain('differs');
  });
});

describe('a single quote mark after s closes before a citation marker or the sentence end', () => {
  it('closes a quotation followed by whitespace at the end of the paragraph', () => {
    const text = "The Court held 'the order binds the parties' ";
    const index = indexDraftQuotations(text);
    expect(index.spans.map((span) => span.text)).toEqual(["'the order binds the parties'"]);
    expect(index.spans[0]?.unclosed).toBe(false);
  });

  it('closes a single-quoted quotation ending in s before the sentence end', () => {
    const text = "The Court held 'the order binds the parties' . The Court agrees.";
    const index = indexDraftQuotations(text);
    expect(index.spans).toHaveLength(1);
    expect(index.spans[0]?.text).toBe("'the order binds the parties'");
    expect(index.spans[0]?.unclosed).toBe(false);
  });
});

describe('scan 6 M1: a closing single quote after s before a lower-case word, a bracket or "and" closes', () => {
  it.each([
    ["The Court held 'the order binds the parties' and 'notice is required'.", "'the order binds the parties'"],
    ["The Court held 'the order binds the parties' read with 'the schedule'.", "'the order binds the parties'"],
    ["The Court held 'the order binds the parties' (as extracted) and 'notice is required'.", "'the order binds the parties'"],
  ])('%s', (text, first) => {
    const index = indexDraftQuotations(text);
    expect(index.spans[0]?.text).toBe(first);
    expect(index.spans[0]?.unclosed).toBe(false);
  });
});

describe('a real unclosed quotation is still reported', () => {
  it('keeps the unclosed quotation and blocks when its words are not in the passage', () => {
    const text = `The Court held 'the order binds the tenants to pay costs ${M1}.`;
    const index = indexDraftQuotations(text);
    expect(index.spans).toHaveLength(1);
    expect(index.spans[0]?.unclosed).toBe(true);
    expect(verdictsOf(text).map((row) => row.quotation)).toContain('differs');
  });

  it('keeps a possessive apostrophe after s before a word as an apostrophe', () => {
    const text = `The Court held 'The tenants' rights are absolute' ${M1}.`;
    const index = indexDraftQuotations(text);
    expect(index.spans.map((span) => span.text)).toEqual(["'The tenants' rights are absolute'"]);
    expect(index.spans[0]?.unclosed).toBe(false);
  });

  it('reports an unclosed quotation whose words are in its passage as a doubt, not a block', () => {
    const text = `The Court held 'the order binds the parties in every case ${M1}.`;
    const index = indexDraftQuotations(text);
    expect(index.spans[0]?.unclosed).toBe(true);
    expect(verdictsOf(text).map((row) => ({ quotation: row.quotation, doubt: row.doubt })))
      .toEqual([{ quotation: 'not_checked', doubt: true }]);
  });
});

describe('scan 6 46c M1: a single quote after s closes before a continuation when no later quote follows', () => {
  it.each([
    [`The Court held 'the order binds the parties' are bound in every case ${M1}.`, "'the order binds the parties'"],
    [`The Court held 'the order binds the parties' (see para 4) in every case ${M1}.`, "'the order binds the parties'"],
    [`The Court held 'the order binds the parties' and the figures do not add ${M1}.`, "'the order binds the parties'"],
    [`The Court held \u2018the order binds the parties\u2019 are bound in every case ${M1}.`,
      '\u2018the order binds the parties\u2019'],
    [`The Court held 'the order binds the parties' \u2014 in every case ${M1}.`, "'the order binds the parties'"],
  ])('closes the span at the matching quote and is exact: %s', (text, spanText) => {
    const index = indexDraftQuotations(text);
    expect(index.spans).toHaveLength(1);
    expect(index.spans[0]?.text).toBe(spanText);
    expect(index.spans[0]?.unclosed).toBe(false);
    expect(verdictsOf(text).map((row) => row.quotation)).toEqual(['exact']);
  });
});

describe('scan 6 46d M: a quote after s closes before any lower-case continuation word', () => {
  it.each(['before', 'without', 'under', 'unless', 'after', 'while', 'when', 'since', 'because', 'against', 'during'])(
    'closes the span and is exact before %s',
    (word) => {
      const text = `The Court held 'the order binds the parties' ${word} the High Court ${M1}.`;
      const index = indexDraftQuotations(text);
      expect(index.spans).toHaveLength(1);
      expect(index.spans[0]?.text).toBe("'the order binds the parties'");
      expect(index.spans[0]?.unclosed).toBe(false);
      expect(verdictsOf(text).map((row) => row.quotation)).toEqual(['exact']);
    },
  );
});

describe('scan 6 46d LOW: a possessive after s inside an open quote does not close it', () => {
  it('keeps both plural possessives as apostrophes in the landlords\' and the tenants\' claims', () => {
    const text = `He referred to 'the landlords' and the tenants' claims ${M1}.`;
    const index = indexDraftQuotations(text);
    expect(index.spans.map((span) => span.text)).not.toContain("'the landlords'");
    expect(index.spans.every((span) => span.unclosed)).toBe(true);
  });

  it('keeps tenants\' rights before a noun as an apostrophe', () => {
    const text = `The Court held 'tenants' rights are protected' ${M1}.`;
    const index = indexDraftQuotations(text);
    expect(index.spans.map((span) => span.text)).toEqual(["'tenants' rights are protected'"]);
    expect(index.spans[0]?.unclosed).toBe(false);
  });
});
