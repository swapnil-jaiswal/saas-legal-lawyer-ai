// The checks and the masked text on 200 seeded drafts stay byte for byte the same after the checks got cheaper.
// Invented names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { makeMatter, resultsFor, type Shape } from './checks.speedFixture';
import type { DocumentId } from './matter';

describe('the same results on 200 seeded drafts', () => {
  it('puts back the same detail gaps, notes, gate, contradictions and masked text after the checks got cheaper', () => {
    let digest = 2166136261;
    const mix = (text: string): void => {
      for (let i = 0; i < text.length; i += 1) {
        digest ^= text.charCodeAt(i);
        digest = Math.imul(digest, 16777619);
      }
      digest ^= 0xff;
      digest = Math.imul(digest, 16777619);
    };
    let total = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const shape: Shape = { paragraphs: 60, annexures: 60, parties: 40, dates: 80, authorities: 50 };
      const { matter, template, contradictionsTemplate } = makeMatter(seed * 7919, shape);
      const document: DocumentId = seed % 4 === 0 ? 'stay' : 'petition';
      const found = resultsFor(matter, template, contradictionsTemplate, document);
      mix(JSON.stringify(found));
      total += found.detail.length + found.notes.length + found.gate.items.length + found.contradictions.length;
    }
    expect(total).toBeGreaterThan(200);
    // Changed in 36c3484a "Place names use the printed paragraph number", 27e9ec60 "Place names keep their number
    // without a template" and 052732b2 "Notes keep their paragraph numbers": a note's place names the paragraph's
    // printed label (Grounds, paragraph C) in place of its position (Grounds, paragraph 3); every other value is
    // byte for byte the same.
    // Changed again in the join of ready-batch-more (6d33e802), commits 68ad9bec "Stay application: checks only
    // what it prints" and cd42c73e "Stay application: strip only its own label": the court, bench and case number
    // are detail gaps only where the document's own layout prints them through a {{court}}/{{bench}}/{{case_number}}
    // placeholder (a fixed stay court heading carries none, so no blank is claimed there), and a placeholder the
    // page does not fill prints as a blank line and is reported as unknown_placeholder.
    // Changed again in the join of l1/n-notes-bench (C3) with l1/r-1560: the bench line, undated order notes, dated
    // blanks and the joined pieces' checks alter what some of the 200 seeded drafts print and report; the digest is
    // re-taken on the joined tree.
    expect((digest >>> 0).toString(16)).toBe('4e49ba38');
  }, 120000);
});
