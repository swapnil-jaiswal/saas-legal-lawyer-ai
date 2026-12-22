// The names after a court, authority or role word are added on the send path. The proof reads positions, not words:
// each [[PARTY_n]] token is mapped back to the span of the input it replaced, walking input and output together, so
// a word that stands in two places is judged at each place. Every hidden character of the base path is hidden in the
// new path, the new path never refuses a text the base path sends, and unmaskDeep restores the input exactly or as
// the base path restores it. Invented names only.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, compareForm, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withOutgoingHidden, withRequestHidden, withRequestHiddenBase } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DOC = 'substitution_application' as const;
const def = definitionFor(DOC);
if (def === null) throw new Error('substitution_application definition is missing');
const LEGAL_LABEL = def.questions.find((question) => question.key === 'legal_representatives')?.label ?? '';
const DUMMY = 'Zorvan Quillfeather';

const partiesOf = (names: readonly string[]) => names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[], description: '',
}));
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (names: readonly string[], answers: DocAnswers) => ({
  ...emptyMatter(), parties: partiesOf(names), docAnswers: answers,
});

const docRequestOf = (text: string): Record<string, unknown> => ({
  task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
});
const revisionRequestOf = (text: string): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});

/** The spans of the original text that a masked text replaces with tokens, aligned by walking both together. Each
 *  token's span must carry the text of the entry its token stands for, which settles a space shared by two tokens. */
const hiddenSpans = (original: string, masked: string, map: MaskMap): [number, number][] => {
  const byToken = new Map<string, string>();
  for (const entry of map.entries) if (!byToken.has(entry.token)) byToken.set(entry.token, entry.original);
  const parts: string[] = [];
  const tokens: (string | null)[] = [];
  let last = 0;
  for (const match of masked.matchAll(/\[\[PARTY_\d+\]\]/gu)) {
    const at = match.index ?? 0;
    parts.push(masked.slice(last, at));
    const found = byToken.get(match[0]);
    tokens.push(found === undefined ? null : compareForm(found));
    last = at + match[0].length;
  }
  parts.push(masked.slice(last));
  const memo = new Map<string, [number, number][] | null>();
  const align = (part: number, at: number): [number, number][] | null => {
    if (!original.startsWith(parts[part] as string, at)) return null;
    const end = at + (parts[part] as string).length;
    if (part === parts.length - 1) return end === original.length ? [] : null;
    const key = `${String(part)}:${String(at)}`;
    if (memo.has(key)) return memo.get(key) ?? null;
    const wanted = tokens[part] ?? null;
    let found: [number, number][] | null = null;
    for (let next = end + 1; next <= original.length; next += 1) {
      if (wanted !== null && compareForm(original.slice(end, next)) !== wanted) continue;
      const rest = align(part + 1, next);
      if (rest !== null) {
        found = [[end, next], ...rest];
        break;
      }
    }
    memo.set(key, found);
    return found;
  };
  const spans = align(0, 0);
  if (spans === null) throw new Error('masked text does not align with its original');
  return spans;
};

const marksOf = (spans: readonly [number, number][], length: number): boolean[] => {
  const marks = new Array<boolean>(length).fill(false);
  for (const [start, end] of spans) for (let at = start; at < end; at += 1) marks[at] = true;
  return marks;
};

/** Checks one masked field by position and returns the number of characters hidden only in the new path. */
const checkField = (index: number, field: string, original: string, baseMasked: string, newMasked: string,
  baseMap: MaskMap, newMap: MaskMap, problems: string[]): number => {
  const baseMark = marksOf(hiddenSpans(original, baseMasked, baseMap), original.length);
  const newMark = marksOf(hiddenSpans(original, newMasked, newMap), original.length);
  let added = 0;
  let lost = 0;
  for (let at = 0; at < original.length; at += 1) {
    if (baseMark[at] === true && newMark[at] !== true) lost += 1;
    if (newMark[at] === true && baseMark[at] !== true) added += 1;
  }
  if (lost > 0) {
    problems.push(`input ${String(index)} ${field}: ${String(lost)} hidden characters of the base path are readable in the new path`);
  }
  return added;
};

const checkRestore = (index: number, field: string, original: string, baseRestored: string, newRestored: string,
  problems: string[]): void => {
  if (newRestored === original || newRestored === baseRestored) return;
  problems.push(`input ${String(index)} ${field}: restore differs from the input and from the base path restore`);
};

type DocSent = { ok: true; answer: string; restored: string } | { ok: false };
const docSent = (map: MaskMap, request: Record<string, unknown>): DocSent => {
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) return { ok: false };
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { question: string; answer: string }[] } };
  const restored = unmaskDeep(parsed, map) as typeof parsed;
  const answerOf = (body: typeof parsed): string => {
    const match = body.matter.answers.find((entry) => entry.question === LEGAL_LABEL);
    return match !== undefined ? match.answer : body.matter.answers.map((entry) => entry.answer).join('\n');
  };
  return { ok: true, answer: answerOf(parsed), restored: answerOf(restored) };
};

type RevSent = { ok: true; current: string; instruction: string; restoredCurrent: string; restoredInstruction: string }
  | { ok: false };
const revSent = (map: MaskMap, request: Record<string, unknown>): RevSent => {
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) return { ok: false };
  const parsed = JSON.parse(built.body.json) as { current: { paragraphs: { text: string }[] }; instruction: string };
  const restored = unmaskDeep(parsed, map) as typeof parsed;
  return {
    ok: true,
    current: parsed.current.paragraphs[0]?.text ?? '',
    instruction: parsed.instruction,
    restoredCurrent: restored.current.paragraphs[0]?.text ?? '',
    restoredInstruction: restored.instruction,
  };
};

// Generated inputs. Names, roles and sentences are made up. Every twelfth input draws one shape, so each shape from
// the brief stands in many texts beside the role-word forms: names over line breaks, one name per line, a name
// beside "Advocate." and "Judge.", a small-letter will and may beside a registered party Will, the surnames Service,
// Tax, Nagar and Gautam in mixed capitals, repeated digit groups, and register entries with "through" and dates.
const FIRST = ['Orvek', 'Mirel', 'Zorvan', 'Dravell', 'Kelvar', 'Rovan', 'Balmir', 'Vesper', 'Corvane', 'Naland',
  'Peregrin', 'Tamsin', 'Ilvan', 'Yorvin', 'Delmar', 'Quenby', 'Lorcan', 'Fenwick', 'Osmond', 'Halvard'];
const LAST = ['Quill', 'Tandakar', 'Zent', 'Selk', 'Morvek', 'Qoshelle', 'Dorawat', 'Vell', 'Rane', 'Thorne',
  'Service', 'Tax', 'Nagar', 'Gautam', 'Kestrel', 'Khan', 'Farrow', 'Ostrey', 'Marlin', 'Quint'];
const SURNAMES = ['Service', 'Tax', 'Nagar', 'Gautam'];
const ROLE_TEMPLATES: ((name: string) => string)[] = [
  (name) => `its proprietor ${name}, Board`,
  (name) => `the Tehsildar ${name}`,
  (name) => `Advocate ${name}`,
  (name) => `Respondent No. 2 ${name}`,
  (name) => `through its Director ${name}`,
  (name) => `the High Court ${name}`,
  (name) => `the Tribunal ${name}`,
  (name) => `the Collector ${name}`,
  (name) => `the Secretary ${name}`,
  (name) => `the Commissioner ${name}`,
  (name) => `the Manager ${name}`,
  (name) => `the Principal ${name}`,
  (name) => `the Inspector ${name}`,
  (name) => `the Chairman ${name}`,
  (name) => `the Proprietor ${name}, Board`,
];

const mixCapitals = (word: string, pick: number): string => {
  if (pick === 0) return word;
  if (pick === 1) return word.toUpperCase();
  if (pick === 2 && word.length > 3) return `${word.slice(0, -2)}${word.slice(-2).toUpperCase()}`;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
};

interface GeneratedCase { text: string; register: string[] }

const generatedCases = (count: number): GeneratedCase[] => {
  let state = 0x3a7c1d5;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const name = (): string => `${pick(FIRST)} ${pick(LAST)}`;
  const cases: GeneratedCase[] = [];
  for (let index = 0; index < count; index += 1) {
    const shape = index % 12;
    const a = name();
    const b = name();
    let text: string;
    let register: string[] = [DUMMY];
    if (shape === 0) {
      text = `${pick(ROLE_TEMPLATES)(a)} paid ${String(1000 + Math.floor(next() * 9000))} rupees.`;
    } else if (shape === 1) {
      const [head, tail] = a.split(' ');
      text = `The tenant is ${head}\n${tail} and he paid rent on ${String(1 + Math.floor(next() * 28))}/0${String(1 + Math.floor(next() * 9))}/2024.`;
    } else if (shape === 2) {
      text = `${a}\n${b}\n${name()} deposited the rent.`;
    } else if (shape === 3) {
      register = [pick(['Will Kestrel', 'May Kestrel', DUMMY])];
      text = `${a}, Advocate. ${pick(['Will', 'May'])} Kestrel signed the deed.`;
    } else if (shape === 4) {
      register = [pick(['Will Kestrel', 'May Kestrel', DUMMY])];
      text = `${pick(['The counsel replied. Advocate.', 'The matter was listed. Judge.'])} ${pick(['Will', 'May'])} Kestrel signed the deed.`;
    } else if (shape === 5) {
      const modal = pick(['Will', 'May']);
      register = [modal];
      text = `He said ${modal.toLowerCase()} sign the deed. ${a} was present.`;
    } else if (shape === 6) {
      const word = mixCapitals(pick(SURNAMES), Math.floor(next() * 4));
      text = `${pick(ROLE_TEMPLATES)(`${a.split(' ')[0]} ${word}`)} paid ${String(100 + Math.floor(next() * 900))} rupees.`;
    } else if (shape === 7) {
      text = `The receipt ${pick(['1234 5678 9012', '1234-5678-9012'])} was typed twice: ${pick(['1234 5678 9012', '12345 67890/2024', '04/05/2024'])}.`;
    } else if (shape === 8) {
      const entry = `M/s ${pick(LAST)} Traders through its Director ${a} dated 12/03/2024`;
      register = [entry];
      text = `${entry} replied on 12/03/2024.`;
    } else if (shape === 9) {
      const head = pick(['the Collector', 'the Tehsildar', 'Advocate', 'the Director', 'the Court', 'Respondent No. 2']);
      text = `${head} ${a}, ${pick(['Advocate', 'Judge', 'Secretary'])}. ${b} signed the deed.`;
    } else if (shape === 10) {
      text = `${pick(ROLE_TEMPLATES)(a)}; ${b}\npaid ${String(2 + Math.floor(next() * 28))}/0${String(1 + Math.floor(next() * 9))}/2024.`;
    } else {
      const word = mixCapitals(pick(SURNAMES), Math.floor(next() * 4));
      text = `${pick(ROLE_TEMPLATES)(`${a} ${word}`)} on 07/08/2023.`;
    }
    if (index % 7 === 0) {
      register = [...register, 'Rovan Selk'];
      text = `Rovan Selk filed the reply. ${text}`;
    }
    if (index % 11 === 0) {
      register = [...register, a];
    }
    cases.push({ text, register });
  }
  return cases;
};

describe('the send path adds the names after a court, authority or role word', () => {
  it('keeps every hidden position of the base path and restores on 2,000 generated inputs', () => {
    expect(LEGAL_LABEL).not.toBe('');
    const cases = generatedCases(2_000);
    expect(cases.length).toBe(2_000);
    const problems: string[] = [];
    let baseSends = 0;
    let newSends = 0;
    let refusedWhereBaseSends = 0;
    let inputsHidingMore = 0;
    for (let index = 0; index < cases.length; index += 1) {
      const { text, register } = cases[index] as GeneratedCase;
      const names = register.length === 0 ? [DUMMY] : register;
      const baseMap = buildMaskMapFromParties(partiesOf(names));
      const matter = matterOf(names, answersOf(text));
      let addedForInput = 0;

      const docRequest = docRequestOf(text);
      const baseDocMap = withRequestHiddenBase(baseMap, def, matter, docRequest);
      const newDocMap = withRequestHidden(baseMap, def, matter, docRequest);
      const baseDoc = docSent(baseDocMap, docRequest);
      const newDoc = docSent(newDocMap, docRequest);
      if (baseDoc.ok) {
        baseSends += 1;
        if (!newDoc.ok) {
          refusedWhereBaseSends += 1;
          problems.push(`input ${String(index)} doc answer: new path refused where the base path sends`);
        } else {
          newSends += 1;
          addedForInput += checkField(index, 'doc answer', text, baseDoc.answer, newDoc.answer, baseDocMap, newDocMap, problems);
          checkRestore(index, 'doc answer', text, baseDoc.restored, newDoc.restored, problems);
        }
      }

      const revisionRequest = revisionRequestOf(text);
      const baseRevMap = withRequestHiddenBase(baseMap, null, emptyMatter(), revisionRequest);
      const newRevMap = withOutgoingHidden(baseMap, null, emptyMatter(), text, revisionRequest);
      const baseRev = revSent(baseRevMap, revisionRequest);
      const newRev = revSent(newRevMap, revisionRequest);
      if (baseRev.ok) {
        baseSends += 1;
        if (!newRev.ok) {
          refusedWhereBaseSends += 1;
          problems.push(`input ${String(index)} revise request: new path refused where the base path sends`);
        } else {
          newSends += 1;
          addedForInput += checkField(index, 'revise current', text, baseRev.current, newRev.current, baseRevMap, newRevMap, problems);
          addedForInput += checkField(index, 'revise instruction', text, baseRev.instruction, newRev.instruction, baseRevMap, newRevMap, problems);
          checkRestore(index, 'revise current', text, baseRev.restoredCurrent, newRev.restoredCurrent, problems);
          checkRestore(index, 'revise instruction', text, baseRev.restoredInstruction, newRev.restoredInstruction, problems);
        }
      }
      if (addedForInput > 0) inputsHidingMore += 1;
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(problems.length).toBe(0);
    expect(refusedWhereBaseSends).toBe(0);
    expect(newSends).toBe(baseSends);
    expect(baseSends).toBeGreaterThan(1_500);
    expect(inputsHidingMore).toBeGreaterThan(0);
  }, 120_000);

  it('keeps the base path result for surnames after a title', () => {
    const base = buildMaskMapFromParties(partiesOf([DUMMY]));
    for (const text of [
      'Mr May signed the affidavit.',
      'Smt Rose signed the affidavit.',
      'Dr West signed the affidavit.',
      'Mr Receiver May signed the affidavit.',
    ]) {
      const matter = matterOf([DUMMY], answersOf(text));
      const docRequest = docRequestOf(text);
      const before = withRequestHiddenBase(base, def, matter, docRequest);
      const after = withRequestHidden(base, def, matter, docRequest);
      const problems: string[] = [];
      checkField(0, 'doc answer', text, maskDeep(text, before) as string, maskDeep(text, after) as string,
        before, after, problems);
      expect(problems).toEqual([]);
      expect(maskDeep(text, after)).toBe(maskDeep(text, before));
      expect(unmaskDeep(maskDeep(text, after) as string, after)).toBe(text);
    }
  });

  it('hides the role-word names through withRequestHidden and withOutgoingHidden beside the map entries', () => {
    const base = buildMaskMapFromParties(partiesOf([DUMMY]));
    const text = 'its proprietor Dravell, Board and the Tehsildar Orvek Quill paid the fee.';
    const matter = matterOf([DUMMY], answersOf(text));
    const docRequest = docRequestOf(text);
    const before = withRequestHiddenBase(base, def, matter, docRequest);
    const after = withRequestHidden(base, def, matter, docRequest);
    expect(after.entries.slice(0, before.entries.length)).toEqual(before.entries);
    expect(after.entries.length).toBeGreaterThan(before.entries.length);
    const baseMasked = maskDeep(text, before);
    const masked = maskDeep(text, after);
    expect(masked).not.toContain('Dravell');
    expect(masked).not.toContain('Orvek Quill');
    if (baseMasked.includes('proprietor')) expect(masked).toContain('proprietor');
    if (baseMasked.includes('Tehsildar')) expect(masked).toContain('Tehsildar');
    expect(unmaskDeep(masked, after)).toBe(text);

    const outgoingText = 'its proprietor Dravell, Board replied.';
    const outgoingBase = withRequestHiddenBase(base, null, emptyMatter(), { maskedText: outgoingText });
    expect(maskDeep(outgoingText, outgoingBase)).toBe(outgoingText);
    const outgoing = withOutgoingHidden(base, null, emptyMatter(), outgoingText);
    const outgoingMasked = maskDeep(outgoingText, outgoing);
    expect(outgoingMasked).not.toContain('Dravell');
    expect(unmaskDeep(outgoingMasked, outgoing)).toBe(outgoingText);
  });
});
