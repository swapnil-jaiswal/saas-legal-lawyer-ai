// The advocate's own words in one drafted paragraph (piece N1). What must hold: the text is replaced in the revision
// in force and nowhere else; the paragraph keeps its fact links and its markers, and keeps its basis only while its
// words stay the same (an edit that changes the words clears it); the section's approval lapses as it does when the
// text changes today; one step of undo puts the words and the basis back together; and a model revision that follows
// never carries the advocate's mark.
import { describe, expect, it } from 'vitest';
import { appendRevision } from './sections';
import { parseMatterBody } from './matterOps';
import {
  editParagraph, hasAdvocateEdits, setParagraphBasis, splitEditedParagraph, snapshotOf, undoEdit, type ParagraphSnapshot,
} from './paragraphEdit';
import { paragraphLabels } from './paragraphLabels';
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter';

const AT = '2026-05-04T09:00:00.000Z';
const LATER = '2026-05-04T09:30:00.000Z';

const para = (id: string, text: string, over: Partial<Paragraph> = {}): Paragraph =>
  ({ id, text, factIds: ['f1'], basis: null, ...over });

const section = (sectionId: SectionDraft['sectionId'], paragraphs: Paragraph[],
  status: SectionDraft['status'] = 'approved', rev = 1): SectionDraft => ({
  sectionId, status, currentRev: rev, staleBecause: null,
  revisions: [{ rev, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
});

const matter = (sections: Partial<Record<SectionDraft['sectionId'], SectionDraft>>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});

const inForce = (m: MatterBodyV1, id: 'facts' | 'grounds'): Paragraph[] => {
  const draft = m.sections[id];
  const rev = draft?.revisions.find((r) => r.rev === draft.currentRev);
  return rev?.paragraphs ?? [];
};

const ok = (m: MatterBodyV1, sectionId: 'facts' | 'grounds', paragraphId: string, text: string) => {
  const out = editParagraph(m, { sectionId, paragraphId, text, at: AT });
  if (!out.ok) throw new Error(`expected the edit to be written, refused: ${out.refused}`);
  return out;
};

describe('editParagraph', () => {
  it('replaces the words of the paragraph in force and marks them the advocate\'s own', () => {
    const m = matter({ facts: section('facts', [para('p1', 'The order was served on 3 March 2026.')]) });
    const { matter: next } = ok(m, 'facts', 'p1', 'The order was served on 4 March 2026.');
    const [edited] = inForce(next, 'facts');
    expect(edited?.text).toBe('The order was served on 4 March 2026.');
    expect(edited?.editedBy).toBe('advocate');
    expect(edited?.editedAt).toBe(AT);
  });

  it('keeps the fact links, and clears the basis when the words change', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.', { factIds: ['f1', 'f2'], basis: 'records' })]) });
    const [edited] = inForce(ok(m, 'facts', 'p1', 'One, restated.').matter, 'facts');
    expect(edited?.factIds).toEqual(['f1', 'f2']);
    expect(edited?.basis).toBeNull();
  });

  it('keeps the basis when only spacing or word-end punctuation changes', () => {
    for (const [original, changed] of [
      ['One, two. Three', 'One two Three'],
      ['One, two. Three', 'One,  two. Three'],
      ['One, two. Three', 'One; two: Three'],
      ['दावा आधार।', 'दावा आधार'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', original, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', changed).matter, 'facts');
      expect(edited?.basis, changed).toBe('records');
    }
  });

  it('keeps the basis when only word-end punctuation or a word-end mark differs', () => {
    for (const [before, after] of [
      ['The fee was Rs 500', 'The fee was Rs 500.'],
      ['The fee was Rs 500 and costs', 'The fee was Rs 500, and costs'],
      ['Rs 500 was paid', 'Rs. 500 was paid'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, after).toBe('records');
    }
  });

  it('clears the basis when a changed number uses another number glyph or sign', () => {
    for (const [before, after] of [
      ['Section Ⅴ applies.', 'Section Ⅵ applies.'],
      ['A ½ share.', 'A ¼ share.'],
      ['The ratio was 2∶1.', 'The ratio was 21.'],
      ['The fee was ₹500.', 'The fee was $500.'],
      ['The dose was 500±50.', 'The dose was 50050.'],
      ['The size was 5×6.', 'The size was 56.'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, after).toBeNull();
    }
  });

  it('clears the basis for a changed digit, a sign inside a number, or a Hindi matra', () => {
    for (const [before, after] of [
      ['The fee was Rs 500 on 3 March.', 'The fee was Rs 500 on 4 March.'],
      ['The fee was Rs -500.', 'The fee was Rs 500.'],
      ['दावा का आधार।', 'दावा की आधार।'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'personal_knowledge' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, after).toBeNull();
    }
  });

  it('clears the basis when a sign between or beside digits changes a number or a reference', () => {
    for (const [before, after] of [
      ['The fee was Rs 1.5 lakh.', 'The fee was Rs 15 lakh.'],
      ['The fee was Rs 5.00.', 'The fee was Rs 500.'],
      ['Interest at 12.5% per annum.', 'Interest at 125% per annum.'],
      ['Section 5(1) applies.', 'Section 51 applies.'],
      ['The ratio was 2:1.', 'The ratio was 21.'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, after).toBeNull();
    }
  });

  it('clears the basis when a dash glyph changes, since the characters differ', () => {
    for (const [before, after] of [
      ['The balance is -500.', 'The balance is \u2212500.'],
      ['Dated 2026-12-29.', 'Dated 2026\u201312\u201329.'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, after).toBeNull();
    }
  });

  it('ignores spacing and invisible signs even beside a combining mark', () => {
    for (const [before, after] of [
      ['cafe\u0301 open.', 'cafe \u0301 open.'],
      ['One two.', 'One\u00AD\u200B two.'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, after).toBe('records');
    }
  });

  it('keeps the basis when only the spacing beside punctuation, brackets or a danda changes (review point 1)', () => {
    for (const [before, after] of [
      ['The fee was Rs. 500.', 'The fee was Rs . 500.'],
      ['One, two, three', 'One , two, three'],
      ['The order dated (2026) was passed', 'The order dated ( 2026 ) was passed'],
      ['The ratio was 2:1.', 'The ratio was 2 : 1.'],
      ['The fee was Rs. 500.', 'The fee was Rs.500.'],
      ['दावा आधार।', 'दावा आधार ।'],
      ['Section 5.a applies.', 'Section 5. a applies.'],
      ['Item 5,a applies.', 'Item 5, a applies.'],
      ['The fee was Rs 500,and costs', 'The fee was Rs 500, and costs'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, `${before} -> ${after}`).toBe('records');
    }
  });

  it('keeps the basis when an invisible sign inside a word is added or removed (review point 2)', () => {
    for (const [before, after] of [
      ['The pay\u00ADment was made.', 'The payment was made.'],
      ['\u0915\u094D\u200C\u0937 \u0938\u0924\u094D\u092F', '\u0915\u094D\u0937 \u0938\u0924\u094D\u092F'],
      ['co\u200Doperate now', 'cooperate now'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, JSON.stringify([before, after])).toBe('records');
    }
  });

  it('keeps the basis when a word-end question or exclamation mark is added or removed (review point 3)', () => {
    for (const [before, after] of [
      ['Is it true?', 'Is it true.'],
      ['Is it true', 'Is it true!'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, `${before} -> ${after}`).toBe('records');
    }
  });

  it('keeps the basis when only spacing beside a bracket, quote, sign or currency sign changes (rx41 1, 2, 4, 5)', () => {
    for (const [before, after] of [
      ['The order dated (2026) was passed.', 'The order dated(2026) was passed.'],
      ['The order dated (2026) was passed.', 'The order dated (2026)was passed.'],
      ['Section 5(1) applies.', 'Section 5 (1) applies.'],
      ['Section 5(a) applies.', 'Section 5 (a) applies.'],
      ['He said "yes."', 'He said "yes"'],
      ['He said "yes?"', 'He said "yes"'],
      ['He said "paid," now', 'He said "paid" now'],
      ['He said \u201cyes.\u201d', 'He said \u201cyes\u201d'],
      ['He said "500" today.', 'He said " 500 " today.'],
      ['The fee is ₹500.', 'The fee is ₹ 500.'],
      ['1 + 2', '1+2'],
      ['The fee is \u2212500.', 'The fee is \u2212 500.'],
      ['a < b', 'a<b'],
      ['a > b', 'a>b'],
      ["don't pay", "don 't pay"],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, `${before} -> ${after}`).toBe('records');
    }
  });

  it('clears the basis when a bracket, quote or mark that stays as a character changes', () => {
    for (const [before, after] of [
      ['The order dated 2026 was passed', 'The order dated (2026) was passed'],
      ['The fee was Rs 500', 'The fee was (Rs) 500'],
      ['One two three', 'One "two" three'],
      ['Section 5 (a) applies.', 'Section 5 a applies.'],
      ['Item 5a applies.', 'Item 5.a applies.'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, `${before} -> ${after}`).toBeNull();
    }
  });

  it('always clears the basis for a changed digit, letter, sign between digits, minus sign or added or removed word', () => {
    for (const [before, after] of [
      ['The fee was Rs 500.', 'The fee was Rs 600.'],
      ['The fee was paid.', 'The fee was laid.'],
      ['The ratio was 2:1.', 'The ratio was 21.'],
      ['The ratio was 2:1.', 'The ratio was 2.1.'],
      ['The fee was Rs 1.5 lakh.', 'The fee was Rs 15 lakh.'],
      ['The balance is -500.', 'The balance is 500.'],
      ['The balance is -500.', 'The balance is +500.'],
      ['The fee was paid.', 'The fee was also paid.'],
      ['The fee was also paid.', 'The fee was paid.'],
    ] as const) {
      const m = matter({ facts: section('facts', [para('p1', before, { basis: 'records' })]) });
      const [edited] = inForce(ok(m, 'facts', 'p1', after).matter, 'facts');
      expect(edited?.basis, `${before} -> ${after}`).toBeNull();
    }
  });

  it('keeps the markers of an authority and of a paragraph that are still in the text', () => {
    const text = 'It was quashed as held {{cite:a1#p1}}, see {{para:g2}}.';
    const m = matter({ grounds: section('grounds', [para('g1', text)]) });
    const [edited] = inForce(ok(m, 'grounds', 'g1', `${text} That is enough.`).matter, 'grounds');
    expect(edited?.text).toContain('{{cite:a1#p1}}');
    expect(edited?.text).toContain('{{para:g2}}');
  });

  it('lets an approval lapse and leaves the revision number and the revision list alone', () => {
    const before = section('facts', [para('p1', 'One.')], 'approved', 3);
    const m = matter({ facts: before });
    const { matter: next } = ok(m, 'facts', 'p1', 'One, changed.');
    const draft = next.sections.facts;
    expect(draft?.status).toBe('drafted');
    expect(draft?.staleBecause).toBeNull();
    expect(draft?.currentRev).toBe(3);
    expect(draft?.revisions).toHaveLength(1);
    // An edit is not a new revision: no revision is added and no time is stamped on one.
    expect(draft?.revisions[0]?.createdAt).toBe(AT);
  });

  it('clears a stale reason: the words on screen are now the advocate\'s own', () => {
    const stale = { ...section('facts', [para('p1', 'One.')]), status: 'stale' as const, staleBecause: 'fact f1 changed' };
    const { matter: next } = ok(matter({ facts: stale }), 'facts', 'p1', 'One, as I state it.');
    expect(next.sections.facts?.status).toBe('drafted');
    expect(next.sections.facts?.staleBecause).toBeNull();
  });

  it('changes nothing else in the matter', () => {
    const m = matter({
      facts: section('facts', [para('p1', 'One.'), para('p2', 'Two.')]),
      grounds: section('grounds', [para('g1', 'A ground.')]),
    });
    const { matter: next } = ok(m, 'facts', 'p1', 'One, again.');
    expect(inForce(next, 'facts')[1]).toEqual(para('p2', 'Two.'));
    expect(inForce(next, 'grounds')[0]).toEqual(para('g1', 'A ground.'));
    expect(next.sections.grounds).toBe(m.sections.grounds);
    expect(next.sections.grounds?.status).toBe('approved');
  });

  it('trims the ends of what was typed and keeps the words inside exactly', () => {
    const { matter: next } = ok(matter({ facts: section('facts', [para('p1', 'One.')]) }), 'facts', 'p1',
      '  Two   spaces stay.\n');
    expect(inForce(next, 'facts')[0]?.text).toBe('Two   spaces stay.');
  });

  it('refuses a blank paragraph, so no drafted paragraph is ever emptied', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')]) });
    for (const text of ['', '   ', '\n\t ']) {
      const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'p1', text, at: AT });
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.refused).toBe('empty_text');
    }
  });

  it('writes nothing when the words are the ones already stored, so nothing lapses', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')], 'approved') });
    const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'p1', text: ' One. ', at: AT });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.refused).toBe('unchanged');
    expect(m.sections.facts?.status).toBe('approved');
  });

  it('refuses a paragraph of an older revision and a section that has no draft', () => {
    const two = { ...section('facts', [para('p2', 'Two.')], 'drafted', 2) };
    two.revisions = [
      { rev: 1, createdAt: AT, paragraphs: [para('p1', 'One.')], instruction: null, model: null, promptVersion: null },
      { rev: 2, createdAt: AT, paragraphs: [para('p2', 'Two.')], instruction: null, model: null, promptVersion: null },
    ];
    const m = matter({ facts: two });
    const old = editParagraph(m, { sectionId: 'facts', paragraphId: 'p1', text: 'One, changed.', at: AT });
    expect(old.ok).toBe(false);
    if (!old.ok) expect(old.refused).toBe('no_paragraph');
    const none = editParagraph(m, { sectionId: 'grounds', paragraphId: 'g1', text: 'A ground.', at: AT });
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.refused).toBe('no_section');
    expect(inForce(m, 'facts')[0]?.text).toBe('Two.');
  });
});

describe('a blank line starts a new paragraph', () => {
  it('makes one paragraph per part, in order, keeping the first id and giving new parts new ids', () => {
    const m = matter({ facts: section('facts', [
      para('p1', 'The old words.', { factIds: ['f1', 'f2'], basis: 'records' }),
      para('p2', 'Later words.'),
    ]) });
    const { matter: next } = ok(m, 'facts', 'p1', 'First part.\n\nSecond part.\n\n\nThird part.');
    const list = inForce(next, 'facts');
    expect(list.map((paragraph) => paragraph.text)).toEqual(['First part.', 'Second part.', 'Third part.', 'Later words.']);
    expect(list[0]?.id).toBe('p1');
    expect(list[0]?.factIds).toEqual(['f1', 'f2']);
    expect(list[0]?.basis).toBeNull();
    expect(list[0]?.editedBy).toBe('advocate');
    expect(list[0]?.editedAt).toBe(AT);
    expect(list[1]?.id).not.toBe('p1');
    expect(list[1]?.id).not.toBe(list[2]?.id);
    expect(list[1]?.id).not.toBe('p2');
    expect(list[2]?.id).not.toBe('p2');
    expect(list[1]?.basis).toBeNull();
    expect(list[2]?.basis).toBeNull();
    expect(list[1]?.editedBy).toBe('advocate');
    expect(list[2]?.editedAt).toBe(AT);
    expect(list[3]).toEqual(para('p2', 'Later words.'));
  });

  it('keeps the first part\'s basis when a blank line only splits the same words', () => {
    const m = matter({ facts: section('facts', [para('p1', 'The lock was changed by the landlord.', { basis: 'records' })]) });
    const { matter: next } = ok(m, 'facts', 'p1', 'The lock was changed\n\nby the landlord.');
    const list = inForce(next, 'facts');
    expect(list[0]?.basis).toBe('records');
    expect(list[1]?.basis).toBeNull();
    // Also when the split drops a word-end mark inside a closing quote (rx41 point 6).
    const quoted = matter({ facts: section('facts', [para('p1', 'He said "yes." It is true.', { basis: 'records' })]) });
    const split = inForce(ok(quoted, 'facts', 'p1', 'He said "yes"\n\nIt is true.').matter, 'facts');
    expect(split[0]?.basis).toBe('records');
  });

  it('clears the first part\'s basis when the two parts together hold other words than the old text', () => {
    const m = matter({ facts: section('facts', [para('p1', 'The lock was changed.', { basis: 'records' })]) });
    const { matter: next } = ok(m, 'facts', 'p1', 'The lock was\n\nchanged once.');
    const list = inForce(next, 'facts');
    expect(list[0]?.basis).toBeNull();
    expect(list[1]?.basis).toBeNull();
  });

  it('gives each part its own number, in order', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.'), para('p2', 'Three.')]) });
    const { matter: next } = ok(m, 'facts', 'p1', 'One.\n\nTwo.');
    const labels = paragraphLabels(next, 'petition',
      { facts: { group: 'body', style: 'arabic' } });
    const list = inForce(next, 'facts');
    expect(labels.get(list[0]?.id ?? '')).toBe('1');
    expect(labels.get(list[1]?.id ?? '')).toBe('2');
    expect(labels.get(list[2]?.id ?? '')).toBe('3');
  });

  it('keeps a single line break as a line break in the same paragraph', () => {
    const { matter: next } = ok(matter({ facts: section('facts', [para('p1', 'One.')]) }), 'facts', 'p1',
      'Line one.\nLine two.');
    const list = inForce(next, 'facts');
    expect(list).toHaveLength(1);
    expect(list[0]?.text).toBe('Line one.\nLine two.');
  });

  it('drops empty parts and blank lines that carry spaces, and refuses an edit that leaves nothing', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')]) });
    const { matter: next } = ok(m, 'facts', 'p1', '\n\n First. \n \n\n Second. \n\n');
    expect(inForce(next, 'facts').map((paragraph) => paragraph.text)).toEqual(['First.', 'Second.']);
    for (const text of ['\n\n  \n\t\n']) {
      const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'p1', text, at: AT });
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.refused).toBe('empty_text');
    }
  });

  it('keeps citation and paragraph markers in the part they stand in', () => {
    const { matter: next } = ok(matter({ facts: section('facts', [para('p1', 'One.')]) }), 'facts', 'p1',
      'First {{cite:au1#p1}} stays.\n\nSecond {{para:g2}} stays.');
    const list = inForce(next, 'facts');
    expect(list[0]?.text).toBe('First {{cite:au1#p1}} stays.');
    expect(list[1]?.text).toBe('Second {{para:g2}} stays.');
    expect(list[0]?.text).not.toContain('{{para:g2}}');
    expect(list[1]?.text).not.toContain('{{cite:au1#p1}}');
  });

  it('lapses the approval and leaves the revision list and number alone', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')], 'approved', 3) });
    const { matter: next } = ok(m, 'facts', 'p1', 'One.\n\nTwo.');
    const draft = next.sections.facts;
    expect(draft?.status).toBe('drafted');
    expect(draft?.staleBecause).toBeNull();
    expect(draft?.currentRev).toBe(3);
    expect(draft?.revisions).toHaveLength(1);
  });

  it('undo puts back the one paragraph and removes the new parts', () => {
    const m = matter({ facts: section('facts', [
      para('p1', 'One.', { basis: 'records' }),
      para('p2', 'Two.'),
    ]) });
    const { matter: edited, before } = ok(m, 'facts', 'p1', 'First.\n\nSecond.');
    expect(before.added).toEqual(splitEditedParagraph('p1', 'First.\n\nSecond.').slice(1));
    const back = undoEdit(edited, 'facts', 'p1', before);
    expect(inForce(back, 'facts')).toEqual([para('p1', 'One.', { basis: 'records' }), para('p2', 'Two.')]);
  });
});

describe('splitting the same words again', () => {
  it('gives new parts ids no paragraph holds, and undo takes back only the paragraphs of that edit', () => {
    const m0 = matter({ facts: section('facts', [para('p1', 'Original.')]) });
    const first = ok(m0, 'facts', 'p1', 'First.\n\nCosts are reserved.');
    expect(inForce(first.matter, 'facts').map((p) => p.text)).toEqual(['First.', 'Costs are reserved.']);
    const second = ok(first.matter, 'facts', 'p1', 'First, revised.\n\nCosts are reserved.');
    const list = inForce(second.matter, 'facts');
    expect(list.map((p) => p.text)).toEqual(['First, revised.', 'Costs are reserved.', 'Costs are reserved.']);
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
    expect(second.before.added).toEqual([{ id: expect.any(String), text: 'Costs are reserved.' }]);
    expect(second.before.added?.[0]?.id).not.toBe(first.before.added?.[0]?.id);
    const undoneSecond = undoEdit(second.matter, 'facts', 'p1', second.before);
    expect(inForce(undoneSecond, 'facts').map((p) => p.text)).toEqual(['First.', 'Costs are reserved.']);
    const undoneFirst = undoEdit(undoneSecond, 'facts', 'p1', first.before);
    expect(inForce(undoneFirst, 'facts').map((p) => p.text)).toEqual(['Original.']);
  });

  it('never loses or doubles a paragraph across 200 random edits, splits and undos', () => {
    let seed = 0x5eed1234;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const words = ['Alder', 'Bracken', 'Cinder', 'Dovetail', 'Ember', 'Fennel'];
    let counter = 0;
    const freshText = (): string => {
      counter += 1;
      return `${words[Math.floor(rand() * words.length)]} sentence ${counter}.`;
    };
    type Entry = { id: string; text: string };
    let m = matter({ facts: section('facts', [para('p1', 'Original one.'), para('p2', 'Original two.')]) });
    let model: Entry[] = [{ id: 'p1', text: 'Original one.' }, { id: 'p2', text: 'Original two.' }];
    const stack: { paragraphId: string; before: ParagraphSnapshot; prior: Entry[] }[] = [];
    for (let step = 0; step < 200; step += 1) {
      const roll = rand();
      if (roll < 0.22 && stack.length > 0) {
        const entry = stack.pop()!;
        m = undoEdit(m, 'facts', entry.paragraphId, entry.before);
        model = entry.prior;
      } else if (roll < 0.6) {
        const index = Math.floor(rand() * model.length);
        const target = model[index]!;
        const text = freshText();
        const prior = model;
        const out = ok(m, 'facts', target.id, text);
        m = out.matter;
        model = prior.map((p, i) => (i === index ? { id: p.id, text } : p));
        stack.push({ paragraphId: target.id, before: out.before, prior });
        expect(out.before.added).toBeUndefined();
      } else {
        const index = Math.floor(rand() * model.length);
        const target = model[index]!;
        const count = 2 + Math.floor(rand() * 2);
        const parts: string[] = [];
        for (let k = 0; k < count; k += 1) {
          parts.push(k === count - 1 && rand() < 0.6 ? 'Costs are reserved.' : freshText());
        }
        const text = parts.join('\n\n');
        if (text.trim() === target.text) continue;
        const prior = model;
        const out = ok(m, 'facts', target.id, text);
        m = out.matter;
        const added = out.before.added ?? [];
        expect(added.map((part) => part.text)).toEqual(parts.slice(1));
        const expected: Entry[] = prior.flatMap((p, i) => i === index
          ? [{ id: p.id, text: parts[0]! }, ...added.map((part) => ({ id: part.id, text: part.text }))]
          : [p]);
        expect(new Set(expected.map((p) => p.id)).size).toBe(expected.length);
        model = expected;
        stack.push({ paragraphId: target.id, before: out.before, prior });
      }
      const actual = inForce(m, 'facts').map((p) => ({ id: p.id, text: p.text }));
      expect(actual).toEqual(model);
      expect(new Set(actual.map((p) => p.id)).size).toBe(actual.length);
    }
  });
});

describe('undoEdit', () => {
  it('puts the words back and takes the mark off a paragraph that had none', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')]) });
    const { matter: edited, before } = ok(m, 'facts', 'p1', 'One, changed.');
    const back = undoEdit(edited, 'facts', 'p1', before);
    const [restored] = inForce(back, 'facts');
    expect(restored?.text).toBe('One.');
    expect(restored?.editedBy).toBeUndefined();
    expect(restored?.editedAt).toBeUndefined();
    expect(Object.hasOwn(restored ?? {}, 'editedBy')).toBe(false);
  });

  it('keeps the mark when the words it returns to were the advocate\'s own', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One, mine.', { editedBy: 'advocate', editedAt: LATER })]) });
    const { matter: edited, before } = ok(m, 'facts', 'p1', 'One, mine again.');
    const [restored] = inForce(undoEdit(edited, 'facts', 'p1', before), 'facts');
    expect(restored?.text).toBe('One, mine.');
    expect(restored?.editedBy).toBe('advocate');
    expect(restored?.editedAt).toBe(LATER);
  });

  it('changes only the revision in force when an old record holds two revisions numbered alike', () => {
    const base: SectionDraft = {
      sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [
        { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [para('p1', 'The earlier text.')] },
        { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [para('p1', 'The later text.')] },
      ],
    };
    const m = matter({ facts: base });
    const { matter: edited, before } = ok(m, 'facts', 'p1', 'The advocate text.');
    expect(edited.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('The earlier text.');
    expect(edited.sections.facts?.revisions[1]?.paragraphs[0]?.text).toBe('The advocate text.');
    const back = undoEdit(edited, 'facts', 'p1', before);
    expect(back.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('The earlier text.');
    expect(back.sections.facts?.revisions[1]?.paragraphs[0]?.text).toBe('The later text.');
  });

  it('keeps the section unapproved when the basis changed after the edit', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')]) });
    const { matter: edited, before } = ok(m, 'facts', 'p1', 'One, changed.');
    const based = setParagraphBasis(edited, 'facts', 'p1', 'records');
    const back = undoEdit(based, 'facts', 'p1', before);
    expect(back.sections.facts?.status).toBe('drafted');
    expect(inForce(back, 'facts')[0]?.basis).toBe('records');
  });

  it('undo brings back the words and the basis together', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.', { basis: 'personal_knowledge' })]) });
    const { matter: edited, before } = ok(m, 'facts', 'p1', 'Two.');
    expect(inForce(edited, 'facts')[0]?.basis).toBeNull();
    expect(before.basis).toBe('personal_knowledge');
    const [restored] = inForce(undoEdit(edited, 'facts', 'p1', before), 'facts');
    expect(restored?.text).toBe('One.');
    expect(restored?.basis).toBe('personal_knowledge');
  });

  it('returns the matter as it is when the paragraph has gone', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.')]) });
    const before: ParagraphSnapshot = { text: 'One.', basis: null, editedBy: undefined, editedAt: undefined };
    expect(undoEdit(m, 'facts', 'gone', before)).toBe(m);
  });
});

describe('hasAdvocateEdits', () => {
  it('is true only for a section whose words in force are the advocate\'s own', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.'), para('p2', 'Two.', { editedBy: 'advocate', editedAt: AT })]) });
    expect(hasAdvocateEdits(m, 'facts')).toBe(true);
    expect(hasAdvocateEdits(m, 'grounds')).toBe(false);
    expect(hasAdvocateEdits(matter({}), 'facts')).toBe(false);
  });

  it('is false once the model has replaced the text with a revision of its own', () => {
    const m = matter({ facts: section('facts', [para('p1', 'Mine.', { editedBy: 'advocate', editedAt: AT })]) });
    const after = appendRevision(m, 'facts', [para('new-1', 'The model words.')],
      { at: LATER, instruction: null, model: null, promptVersion: null });
    expect(hasAdvocateEdits(after, 'facts')).toBe(false);
    expect(inForce(after, 'facts')[0]?.editedBy).toBeUndefined();
    // The advocate's own words stay in the revision they were written in, never lost.
    expect(m.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('Mine.');
  });
});

describe('appendRevision carries the marks of a paragraph it is given', () => {
  it('keeps the basis and the hand-edit marks of an untouched paragraph passed through', () => {
    const mine = para('p1', 'Mine.', { basis: 'records', editedBy: 'advocate', editedAt: AT });
    const after = appendRevision(matter({ facts: section('facts', [para('p0', 'Old.')]) }), 'facts', [mine],
      { at: LATER, instruction: null, model: null, promptVersion: null });
    const [saved] = inForce(after, 'facts');
    expect(saved?.basis).toBe('records');
    expect(saved?.editedBy).toBe('advocate');
    expect(saved?.editedAt).toBe(AT);
  });
});

describe('a stored draft', () => {
  it('keeps the mark when it is read back, and reads a draft that has none exactly as before', () => {
    const m = matter({ facts: section('facts', [para('p1', 'One.', { editedBy: 'advocate', editedAt: AT })]) });
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(m)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [read] = inForce(parsed.matter, 'facts');
    expect(read?.text).toBe('One.');
    expect(read?.editedBy).toBe('advocate');
    expect(read?.editedAt).toBe(AT);

    const plain = parseMatterBody(JSON.parse(JSON.stringify(matter({ facts: section('facts', [para('p1', 'One.')]) }))));
    expect(plain.ok).toBe(true);
    if (!plain.ok) return;
    const [unmarked] = inForce(plain.matter, 'facts');
    expect(Object.hasOwn(unmarked ?? {}, 'editedBy')).toBe(false);
    expect(JSON.stringify(plain.matter)).not.toContain('editedBy');
  });

  it('drops a damaged mark instead of refusing the draft, and keeps every word', () => {
    const raw = JSON.parse(JSON.stringify(matter({ facts: section('facts', [para('p1', 'One.')]) })));
    raw.sections.facts.revisions[0].paragraphs[0].editedBy = 'model';
    raw.sections.facts.revisions[0].paragraphs[0].editedAt = 'yesterday';
    const parsed = parseMatterBody(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [read] = inForce(parsed.matter, 'facts');
    expect(read?.text).toBe('One.');
    expect(read?.editedBy).toBeUndefined();
  });

  it('reports a snapshot that undo can use and that holds no words of its own invention', () => {
    expect(snapshotOf(para('p1', 'One.'))).toEqual({ text: 'One.', basis: null, editedBy: undefined, editedAt: undefined });
    expect(snapshotOf(para('p1', 'One.', { basis: 'records', editedBy: 'advocate', editedAt: AT })))
      .toEqual({ text: 'One.', basis: 'records', editedBy: 'advocate', editedAt: AT });
  });
});

describe('what lapses when the words change', () => {
  it('lapses the advocate\'s confirmation against Indian Kanoon for that paragraph, exactly as a model revision does', async () => {
    const { confirmationState } = await import('./checks');
    const { contextText, sha256Hex } = await import('./checks');
    const oldText = 'It was quashed as held in the report.';
    const citeKey = ['g1', 'cite', '0'].join(':');
    const paragraphHash = await sha256Hex(contextText(oldText));
    const propositionHash = await sha256Hex('It was quashed as held in the report.');
    const passageHash = await sha256Hex('A dismissal without notice is void.');
    const confirmation = { key: citeKey, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242',
      confirmedAt: AT, paragraphHash, propositionHash, passageHash };
    const m = matter({ facts: section('facts', [para('g1', oldText)]) });
    const current = async (text: string) => ({ key: citeKey, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1',
      ikDocId: '4242', paragraphHash: await sha256Hex(contextText(text)), propositionHash, passageHash });
    expect(confirmationState(confirmation, await current(oldText))).toBe('current');
    const { matter: next } = ok(m, 'facts', 'g1', 'It was quashed, as I state it.');
    const [edited] = inForce(next, 'facts');
    expect(confirmationState(confirmation, await current(edited?.text ?? ''))).toBe('lapsed');
  });

  it('lapses the advocate\'s own check of a citation in that paragraph', async () => {
    const { selfCheckFingerprint, selfCheckState } = await import('./selfCheck');
    const oldText = 'It was quashed, see (2001) 1 INV 1.';
    const at = oldText.indexOf('(2001)');
    const occurrenceKey = ['g1', 'plain', '0'].join(':');
    const occurrence = { key: occurrenceKey, paragraphId: 'g1', citation: '(2001) 1 INV 1', start: at,
      end: at + '(2001) 1 INV 1'.length };
    const record = { ...(await selfCheckFingerprint(occurrence, oldText)), where: 'book' as const,
      reference: 'p 2', checkedOn: '2026-05-01' as const, affirmed: true as const, recordedAt: AT };
    const m = matter({ facts: section('facts', [para('g1', oldText)]) });
    expect(selfCheckState(record, await selfCheckFingerprint(occurrence, oldText))).toBe('current');
    const { matter: next } = ok(m, 'facts', 'g1', 'It was quashed, as I state it, see (2001) 1 INV 1.');
    const [edited] = inForce(next, 'facts');
    expect(selfCheckState(record, await selfCheckFingerprint(occurrence, edited?.text ?? ''))).toBe('lapsed');
  });
});
