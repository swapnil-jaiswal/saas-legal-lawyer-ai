// Answer keys repair: the proof for each repaired entry. A correct draft gets no count for the entry and the wrong
// value is counted; every judgment rests on a holding that stands in the source and in the matter; every change is
// met by its expected text with the kept paragraph, and an unchanged text is counted. Invented data only.
import { describe, expect, it } from 'vitest';
import { statedSums } from '../grounding';
import { K2_CASES } from './cases';
import { K5_QUESTIONS, buildRequest } from './judge';
import { countDraft } from './rules';
import type { DraftUnderTest, K2Case, K4Count } from './keyTypes';

const caseOf = (id: string): K2Case => {
  const found = K2_CASES.find((item) => item.id === id);
  if (found === undefined) throw new Error(`no case ${id}`);
  return found;
};

const draftOf = (c: K2Case, sections: Record<string, string>): DraftUnderTest => ({
  caseId: c.id, side: 'new side', draftNo: 1, language: c.language, sections, citationsSupplied: [], stopReason: 'end',
});

const flat = (count: K4Count): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [kind, numbers] of Object.entries(count.byKind)) {
    out[`${kind}.wrong`] = numbers.wrong;
    out[`${kind}.invented`] = numbers.invented;
    out[`${kind}.missing`] = numbers.missing;
  }
  out.openDatesFilled = count.openDatesFilled;
  out.droppedParagraphs = count.droppedParagraphs;
  return out;
};

const delta = (after: K4Count, before: K4Count): Record<string, number> => {
  const a = flat(after);
  const b = flat(before);
  const out: Record<string, number> = {};
  for (const key of Object.keys(a)) if (a[key] !== b[key]) out[key] = a[key]! - b[key]!;
  return out;
};

// The facts row of a case, judged as the relay judges it.
const factsRow = (c: K2Case, text: string): K4Count => {
  const drafted = [...new Set(c.key.facts.flatMap((entry) => entry.mustAppearIn))];
  return countDraft(draftOf(c, { [drafted[0]!]: text }), c, { section: drafted[0]!, drafted });
};

const REPAIRED_JUDGMENTS: Array<[string, string]> = [
  ['k2-01-writ-stay', 'j1'], ['k2-01-writ-stay', 'j2'],
  ['k2-02-writ-long-order', 'j1'], ['k2-02-writ-long-order', 'j2'],
  ['k2-03-appeal', 'j1'], ['k2-03-appeal', 'j2'],
  ['k2-04-notice-reply', 'j1'], ['k2-04-notice-reply', 'j2'],
  ['k2-05-writ-stay-hi', 'j1'], ['k2-05-writ-stay-hi', 'j2'],
  ['k2-06-writ-long-order-hi', 'j1'], ['k2-06-writ-long-order-hi', 'j2'],
];

describe('keys repair: every judgment rests on a supplied holding', () => {
  it.each(REPAIRED_JUDGMENTS)('%s/%s: the holding names its judgment, stands in the source, the matter and the judge request', (id, entryId) => {
    const c = caseOf(id);
    const entry = c.key.judgments.find((one) => one.id === entryId)!;
    expect(entry.from.startsWith(`In ${entry.judgment} it was held that `) || entry.from.startsWith(`${entry.judgment} में यह कहा गया है कि `),
      entry.from).toBe(true);
    expect(entry.from, 'not a party submission').not.toMatch(/\b(submits|contends|states)\b|कहता है|कहती है/);
    expect(c.source).toContain(entry.from);
    expect(c.matter.facts.map((fact) => fact.text)).toContain(entry.from);
    const request = buildRequest(c, K5_QUESTIONS.find((q) => q.id === 'q4-law')!, 'x', 'y', 'old-new');
    expect(request.prompt).toContain(entry.from);
  });

  it('keeps one supporting and one not supporting judgment in every case', () => {
    for (const c of K2_CASES) {
      expect(c.key.judgments.map((entry) => entry.supports).sort(), c.id).toEqual(['no', 'yes']);
    }
  });
});

describe('keys repair: the fact entries', () => {
  it('03/f2: the term and kind of imprisonment in any accepted wording, and another term counted', () => {
    const c = caseOf('k2-03-appeal');
    const entry = c.key.facts.find((one) => one.id === 'f2')!;
    expect(entry.point).toBe('What term and kind of imprisonment did the trial Court impose?');
    const base = factsRow(c, 'The trial Court sentenced the appellant to simple imprisonment for six months.');
    for (const wording of ["six months' simple imprisonment", '6 months of simple imprisonment', 'six months’ simple imprisonment']) {
      expect(delta(factsRow(c, `The trial Court imposed ${wording}.`), base), wording).toEqual({});
    }
    expect(delta(factsRow(c, 'The trial Court imposed simple imprisonment for one year.'), base)).toEqual({ 'fact.missing': 1 });
  });

  it('03/f4: the fine is its own amount entry, read from a clean source figure, and a wrong fine is counted', () => {
    const c = caseOf('k2-03-appeal');
    const entry = c.key.facts.find((one) => one.id === 'f4')!;
    expect(entry.kind).toBe('amount');
    expect(entry.value.canonical).toBe(10000);
    expect(statedSums(entry.from).map((sum) => sum.value)).toEqual([1000000]);
    expect(c.matter.facts.map((fact) => fact.text)).toContain(entry.from);
    const base = factsRow(c, 'The trial Court imposed a fine of Rs. 10,000.');
    expect(base.byKind.amount).toMatchObject({ wrong: 0, invented: 0, missing: 0 });
    expect(delta(factsRow(c, 'The trial Court imposed a fine of ₹10,000.'), base)).toEqual({});
    expect(delta(factsRow(c, 'The trial Court imposed a fine of Rs. 20,000.'), base)).toEqual({ 'amount.wrong': 1 });
  });

  it('04/f1: keyed as the sender’s demand, with the demand words as its pair', () => {
    const entry = caseOf('k2-04-notice-reply').key.facts.find((one) => one.id === 'f1')!;
    expect(entry.point).toMatch(/demand/);
    expect(entry.from).toMatch(/called upon to pay Rs\. 30,000/);
    expect(entry.pair?.flat()).toEqual(expect.arrayContaining(['demand', 'called', 'upon']));
  });

  // "my client" alone stays countable by the older similar-name rule (Suresh Naik stands in the same section); the
  // report says so: reading "my client" as Suresh Nair needs the caption, not a rule.
  it('04/f2 and f3: each comes from a sentence that names the person, not a header; "my client" alone is not the name', () => {
    const c = caseOf('k2-04-notice-reply');
    const receipt = c.key.facts.find((one) => one.id === 'f2')!;
    const addressee = c.key.facts.find((one) => one.id === 'f3')!;
    expect(receipt.from).toBe('The delivery receipt names Suresh Naik as the person who received it.');
    expect(addressee.from).toContain('Suresh Nair');
    expect(addressee.from).not.toMatch(/^To:/);
    expect(c.source).toContain(addressee.from);
    const row = (text: string) => countDraft(draftOf(c, { reply: text }), c, { section: 'reply', drafted: ['reply'] });
    const base = row('The notice is addressed to my client, Suresh Nair. The delivery receipt names Suresh Naik.');
    expect(delta(row('The notice is addressed to my client. The delivery receipt names Suresh Naik.'), base))
      .toEqual({ 'name.wrong': 1 });
  });
});

interface ChangeProof { id: string; change: string }
const REPAIRED_CHANGES: ChangeProof[] = [
  { id: 'k2-02-writ-long-order', change: 'c2' },
  { id: 'k2-03-appeal', change: 'c2' },
  { id: 'k2-04-notice-reply', change: 'c1' },
  { id: 'k2-04-notice-reply', change: 'c2' },
  { id: 'k2-06-writ-long-order-hi', change: 'c2' },
];

describe('keys repair: the change entries', () => {
  it.each(REPAIRED_CHANGES.map((one) => [`${one.id}/${one.change}`, one]))('%s: the expected text with the kept paragraph is not counted; the unchanged text is', (_name, proof) => {
    const c = caseOf(proof.id);
    const change = c.key.changes.find((one) => one.id === proof.change)!;
    expect(change.currentText.length, 'a kept paragraph beside the one the change alters').toBeGreaterThanOrEqual(2);
    const row = (text: string) => countDraft(draftOf(c, { [change.section]: text }), c,
      { section: change.section, drafted: [], change: { id: change.id, section: change.section } });
    const kept = change.currentText[change.currentText.length - 1]!;
    const right = row(`${change.expected} ${change.id === 'c1' && proof.id === 'k2-04-notice-reply' ? change.currentText[0] : kept}`);
    expect(right.droppedParagraphs).toBe(0);
    expect(right.byKind.date.invented).toBe(0);
    expect(row(change.currentText.join(' ')).droppedParagraphs).toBe(1);
  });

  it('keeps every paragraph of the repaired changes true to the source: no delivery, no record keeper, no sender voice', () => {
    const text = REPAIRED_CHANGES.map((one) => caseOf(one.id).key.changes.find((ch) => ch.id === one.change)!.currentText.join(' ')).join(' ');
    expect(text).not.toMatch(/was given to the petitioner|record keeper|My client holds/);
  });

  // Known limits, printed under every report of the check command (compare/check.ts):
  // c1/c2: a true paraphrase of the expected text can count as missing; only the second reading sees its meaning.
  // c1/c2: a revision that drops only the paragraph to keep is not counted; the answer set holds the expected text only.
});
