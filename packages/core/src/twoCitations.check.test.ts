/// <reference types="node" />
// Check of one safety rule: a quotation in a sentence that cites judgment passages must stand in ONE of those
// passages. All cited passages read and none holds the words -> a blocking finding ('differs'). A passage that could
// not be read, or a source that cannot be told -> a doubt. A right quotation -> silent. Real functions only
// (quotation index, candidates, otherSourceBeside, looseQuotations, evaluateQuotations, compareQuotation), wired the
// way apps/web useAuthorities.ts and runChecks.ts wire them. Runs unchanged on any later version.
// Set QUOTE_DUMP=<file> to append every result as one JSON line.
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluateQuotations, indexDraftQuotations, looseQuotations, sameSentenceMarkers, quotationCandidates } from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

type Outcome = 'blocked' | 'doubt' | 'silent';
type Expect = Outcome | 'open';

const S1 = 'A dismissal without notice is void';
const S2 = 'The order was passed without a hearing';
const W = 'Notice is never required';
const W2 = 'Costs never follow the event';
const PA = `Notice is required before dismissal. ${S1}.`;
const PB = `Service of notice must be proved. ${S2}.`;
const PC = 'Costs follow the event. The appeal is allowed.';
const PD = "The rule is 'A dismissal without notice is void' here.";
const H1 = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const H2 = 'अपील की अवधि तीस दिन है';
const HW = 'सुनवाई आवश्यक नहीं है';
const HPA = `प्रथम अंश यह है। ${H1}।`;
const HPB = `दूसरा अंश यह है। ${H2}।`;
const M1 = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';
const M3 = '{{cite:a1#p2}}';
const M4 = '{{cite:a3#p1}}';

type Passages = Record<string, string | null>; // null: the passage could not be read
const P2: Passages = { 'a1#p1': PA, 'a2#p1': PB };

const markersOf = (text: string): CiteOccurrence[] => [...text.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit, n) => ({
  key: `g1:${hit[1]}#${hit[2]}:${String(n)}`, paragraphId: 'g1', authorityId: hit[1] as string,
  passageId: hit[2] as string, start: hit.index, end: hit.index + hit[0].length }));

interface Row { key: string; quotation: string; doubt: boolean; read: boolean }

// One row per marker, as the app builds it: a passage that could not be read is not compared at all.
const rowsOf = (text: string, passages: Passages): Row[] => {
  const index = indexDraftQuotations(text);
  const markers = markersOf(text);
  return markers.map((marker) => {
    const inside = `${marker.authorityId}#${marker.passageId}`;
    const passage = passages[inside] ?? null;
    const candidates = quotationCandidates(index, marker.start);
    const loose = looseQuotations(index, markers, marker);
    if (passage === null) {
      return { key: marker.key, quotation: candidates.length === 0 ? 'not_applicable' : 'not_checked', doubt: false, read: false };
    }
    if (candidates.length + loose.length === 0) return { key: marker.key, quotation: 'not_applicable', doubt: false, read: true };
    // Like runChecks.ts: all marked passages of the sentence, in marker order, each unreadable one as null.
    const sources: (string | null)[] = [];
    const sourceIds: string[] = [];
    const seen = new Set<string>();
    for (const other of sameSentenceMarkers(index, markers, marker)) {
      const otherInside = `${other.authorityId}#${other.passageId}`;
      if (seen.has(otherInside)) continue;
      seen.add(otherInside);
      sourceIds.push(otherInside);
      sources.push(passages[otherInside] ?? null);
    }
    const verdict = evaluateQuotations(candidates, sources, false, compareQuotation, loose, sourceIds);
    return { key: marker.key, quotation: verdict.quotation, doubt: verdict.doubt, read: true };
  });
};

const outcomeOf = (rows: readonly Row[]): Outcome =>
  rows.some((row) => row.quotation === 'differs') ? 'blocked' : rows.some((row) => row.doubt) ? 'doubt' : 'silent';

interface Case { id: string; name: string; text: string; passages?: Passages; expect: Expect }
const c = (id: string, name: string, text: string, expectIt: Expect, passages: Passages = P2): Case =>
  ({ id, name, text, passages, expect: expectIt });

const CASES: readonly Case[] = [
  // 1. two marks, one quotation
  c('1a', 'one quotation, in the first passage', `The judgment says “${S1}” ${M1} ${M2}.`, 'silent'),
  c('1b', 'one quotation, in the second passage but directly after the first mark', `The judgment says “${S2}” ${M1} ${M2}.`, 'doubt'),
  c('1c', 'one quotation, in neither passage', `The judgment says “${W}” ${M1} ${M2}.`, 'blocked'),
  c('1d', 'one quotation in the second passage, marks after a comma; directly after the first mark', `The judgment says “${S2}”, ${M1}, ${M2}.`, 'doubt'),
  // 2. two marks, two quotations
  c('2a', 'two quotations, both right (one in each)', `It says “${S1}” ${M1} and “${S2}” ${M2}.`, 'silent'),
  c('2b', 'two quotations swapped between the sources (each stands in one cited passage)', `It says “${S2}” ${M1} and “${S1}” ${M2}.`, 'doubt'),
  c('2c', 'two quotations, second wrong', `It says “${S1}” ${M1} and “${W}” ${M2}.`, 'blocked'),
  c('2d', 'two quotations, first wrong', `It says “${W}” ${M1} and “${S2}” ${M2}.`, 'blocked'),
  c('2e', 'two quotations, both wrong', `It says “${W}” ${M1} and “${W2}” ${M2}.`, 'blocked'),
  c('2f', 'two quotations, both right, both in the first passage', `It says “${S1}” and “Notice is required before dismissal” ${M1} ${M2}.`, 'silent'),
  c('2g', 'two quotations, marks together at the end, one wrong', `It says “${S1}” and “${W}” ${M1} ${M2}.`, 'blocked'),
  // 3. two marks, no quotation
  c('3a', 'two marks, no quotation', `The judgment discusses notice ${M1} ${M2}.`, 'silent'),
  c('3b', 'two marks, one scare-quoted word', `The judgment calls the order “void” ${M1} ${M2}.`, 'silent'),
  // 4. two marks, one passage not readable
  c('4a', 'quotation stands in the readable passage, the other is unreadable', `It says “${S1}” ${M1} ${M2}.`, 'silent', { 'a1#p1': PA, 'a2#p1': null }),
  c('4b', 'quotation in neither readable passage, second unreadable', `It says “${W}” ${M1} ${M2}.`, 'doubt', { 'a1#p1': PA, 'a2#p1': null }),
  c('4c', 'quotation in neither readable passage, first unreadable', `It says “${W}” ${M1} ${M2}.`, 'doubt', { 'a1#p1': null, 'a2#p1': PB }),
  c('4d', 'two quotations, one right in the readable one, one wrong, other unreadable', `It says “${S1}” ${M1} and “${W}” ${M2}.`, 'doubt', { 'a1#p1': PA, 'a2#p1': null }),
  // 5. three marks; the same judgment cited twice with different passages
  c('5a', 'three marks, quotation in the last but directly after the first mark', `It says “${S2}” ${M1} ${M3} ${M2}.`, 'doubt', { 'a1#p1': PA, 'a1#p2': PC, 'a2#p1': PB }),
  c('5b', 'three marks, quotation in none', `It says “${W}” ${M1} ${M3} ${M2}.`, 'blocked', { 'a1#p1': PA, 'a1#p2': PC, 'a2#p1': PB }),
  c('5c', 'same judgment twice, quotation in the second passage but directly after the first mark', `It says “The appeal is allowed” ${M1} ${M3}.`, 'doubt', { 'a1#p1': PA, 'a1#p2': PC }),
  c('5d', 'same judgment twice, quotation in neither', `It says “${W}” ${M1} ${M3}.`, 'blocked', { 'a1#p1': PA, 'a1#p2': PC }),
  c('5e', 'three marks, quotation in none, one unreadable', `It says “${W}” ${M1} ${M3} ${M2}.`, 'doubt', { 'a1#p1': PA, 'a1#p2': null, 'a2#p1': PB }),
  c('5f', 'three marks, two quotations, one wrong', `It says “${S1}” ${M1} and “${W}” ${M3} ${M2}.`, 'blocked', { 'a1#p1': PA, 'a1#p2': PC, 'a2#p1': PB }),
  c('5g', 'four marks, quotation only in the fourth but directly after the first mark', `It says “The appeal is allowed” ${M1} ${M2} ${M3} ${M4}.`, 'doubt', { 'a1#p1': PA, 'a2#p1': PB, 'a1#p2': PB, 'a3#p1': PC }),
  // 6. overlapping quotations
  c('6a', 'inner single-quoted quotation inside an outer one that stands in the second passage', `The court said “The rule is ‘${S1}’ here.” ${M1} ${M2}.`, 'doubt', { 'a1#p1': PA, 'a2#p1': PD }),
  c('6b', 'outer quotation wrong, inner right', `The court said “The rule is ‘${S1}’ as held.” ${M1} ${M2}.`, 'blocked', { 'a1#p1': PA, 'a2#p1': PD }),
  c('6c', 'inner straight inside outer straight double, outer in the second passage', `The court said "The rule is '${S1}' here." ${M1} ${M2}.`, 'doubt', { 'a1#p1': PA, 'a2#p1': PD }),
  c('6d', 'inner right in first passage, outer not anywhere (words around differ)', `The court said “Notice ‘${S1}’ never”. ${M1} ${M2}.`, 'blocked', { 'a1#p1': PA, 'a2#p1': PB }),
  // 7. marks before and after the quotation
  c('7a', 'one mark before, one after, quotation in the second', `As held ${M1} the court says “${S2}” ${M2}.`, 'silent'),
  c('7b', 'one mark before, one after, quotation in neither', `As held ${M1} the court says “${W}” ${M2}.`, 'blocked'),
  c('7c', 'both marks before the quotation, quotation right', `As held in ${M1} and ${M2}, the court says “${S2}”.`, 'silent'),
  c('7d', 'both marks before the quotation, quotation wrong', `As held in ${M1} and ${M2}, the court says “${W}”.`, 'blocked'),
  c('7e', 'right quotation then a mark; the second mark opens the next sentence', `It says “${S1}” ${M1}. See also ${M2}.`, 'silent'),
  c('7f', 'wrong quotation then a mark; the second mark opens the next sentence', `It says “${W}” ${M1}. See also ${M2}.`, 'blocked'),
  c('7g', 'marks on both sides, two quotations, one wrong', `It says “${S1}” ${M1} and ${M2} “${W}”.`, 'blocked'),
  // 8. Hindi sentences with danda
  c('8a', 'Hindi, one quotation in the first passage', `न्यायालय ने कहा “${H1}” ${M1} ${M2}।`, 'silent', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8b', 'Hindi, one quotation in the second passage but directly after the first mark', `न्यायालय ने कहा “${H2}” ${M1} ${M2}।`, 'doubt', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8c', 'Hindi, one quotation in neither', `न्यायालय ने कहा “${HW}” ${M1} ${M2}।`, 'blocked', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8d', 'Hindi, two quotations right', `न्यायालय ने कहा “${H1}” ${M1} और “${H2}” ${M2}।`, 'silent', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8e', 'Hindi, two quotations swapped', `न्यायालय ने कहा “${H2}” ${M1} और “${H1}” ${M2}।`, 'doubt', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8f', 'Hindi, one right and one wrong', `न्यायालय ने कहा “${H1}” ${M1} और “${HW}” ${M2}।`, 'blocked', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8g', 'Hindi, both wrong', `न्यायालय ने कहा “${HW}” ${M1} और “${HW}” ${M2}।`, 'blocked', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8h', 'Hindi, danda inside the wrong quotation, tatha follows', `न्यायालय ने कहा “${HW}।” तथा “${H2}” ${M1} ${M2}।`, 'blocked', { 'a1#p1': HPA, 'a2#p1': HPB }),
  c('8i', 'Hindi, wrong quotation, second passage unreadable', `न्यायालय ने कहा “${HW}” ${M1} ${M2}।`, 'doubt', { 'a1#p1': HPA, 'a2#p1': null }),
  // 9. quotation mark styles
  c('9a', 'straight double marks, right in second passage, directly after the first mark', `It says "${S2}" ${M1} ${M2}.`, 'doubt'),
  c('9b', 'straight double marks, wrong', `It says "${W}" ${M1} ${M2}.`, 'blocked'),
  c('9c', 'curly single marks, right in second passage, directly after the first mark', `It says ‘${S2}’ ${M1} ${M2}.`, 'doubt'),
  c('9d', 'curly single marks, wrong', `It says ‘${W}’ ${M1} ${M2}.`, 'blocked'),
  c('9e', 'straight single marks, right in second passage, directly after the first mark', `It says '${S2}' ${M1} ${M2}.`, 'doubt'),
  c('9f', 'straight single marks, wrong', `It says '${W}' ${M1} ${M2}.`, 'blocked'),
  c('9g', 'mixed: curly opening, straight closing double, right in second passage, directly after the first mark', `It says “${S2}" ${M1} ${M2}.`, 'doubt'),
  c('9h', 'mixed: curly opening, straight closing double, wrong', `It says “${W}" ${M1} ${M2}.`, 'blocked'),
  c('9i', 'mixed: straight opening, curly closing single, right in second passage, directly after the first mark', `It says '${S2}’ ${M1} ${M2}.`, 'doubt'),
  c('9j', 'mixed: straight opening, curly closing single, wrong', `It says '${W}’ ${M1} ${M2}.`, 'blocked'),
  c('9k', 'two quotations in different styles, one wrong', `It says “${S1}” ${M1} and '${W}' ${M2}.`, 'blocked'),
  c('9l', 'low double marks, right in second passage, directly after the first mark', `It says „${S2}” ${M1} ${M2}.`, 'doubt'),
  // 10. apostrophes near a quotation
  c('10a', "Pvt. Ltd.'s and advocates' fees, right quotation in second passage, directly after the first mark", `Zorvan Pvt. Ltd.'s advocates' fees were held “${S2}” ${M1} ${M2}.`, 'doubt'),
  c('10b', "Pvt. Ltd.'s and advocates' fees, wrong quotation", `Zorvan Pvt. Ltd.'s advocates' fees were held “${W}” ${M1} ${M2}.`, 'blocked'),
  c('10c', "Pvt. Ltd.'s and advocates' fees, no quotation", `Zorvan Pvt. Ltd.'s advocates' fees were considered ${M1} ${M2}.`, 'silent'),
  c('10d', "the '90s and advocates' with a right quotation", `In the '90s the advocates' fees were held “${S1}” ${M1} ${M2}.`, 'silent'),
  c('10e', "the '90s and advocates' with a wrong quotation", `In the '90s the advocates' fees were held “${W}” ${M1} ${M2}.`, 'blocked'),
  c('10f', "apostrophe pair, single mark, wrong quotation", `Zorvan Pvt. Ltd.'s advocates' fees were held “${W}” ${M1}.`, 'blocked', { 'a1#p1': PA }),
  c('10g', 'apostrophes, no quotation, one mark', `Zorvan Pvt. Ltd.'s advocates' fees were considered ${M1}.`, 'silent', { 'a1#p1': PA }),
  c('10h', "the '90s ... advocates', two marks, no quotation", `In the '90s the advocates' fees were considered ${M1} ${M2}.`, 'silent'),
  c('10i', 'apostrophe inside the quotation itself, wrong', `It says “The clerk's dismissal ${S1}” ${M1} ${M2}.`, 'blocked'),
  // 11. shortened quotations
  c('11a', 'ellipsis, words kept right, in the first passage', `It says “A dismissal ... is void” ${M1} ${M2}.`, 'silent'),
  c('11b', 'ellipsis as one character', `It says “A dismissal … is void” ${M1} ${M2}.`, 'silent'),
  c('11c', 'ellipsis, a word that is in neither passage', `It says “A dismissal ... is valid” ${M1} ${M2}.`, 'blocked'),
  c('11d', 'ellipsis, two quotations, one wrong', `It says “A dismissal ... is void” ${M1} and “${W2}” ${M2}.`, 'blocked'),
  c('11e', 'bracketed inserted words (not in the passage)', `It says “A dismissal [of a clerk] without notice is void” ${M1} ${M2}.`, 'silent'),
  c('11f', 'bracketed replacement of a capital letter', `It says “[a] dismissal without notice is void” ${M1} ${M2}.`, 'silent'),
  c('11g', 'bracketed inserted words, one mark', `It says “A dismissal [of a clerk] without notice is void” ${M1}.`, 'silent', { 'a1#p1': PA }),
  c('11h', 'ellipsis one mark, wrong words', `It says “A dismissal ... is valid” ${M1}.`, 'blocked', { 'a1#p1': PA }),
  c('11i', 'bracketed words, a word outside the brackets is wrong', `It says “A dismissal [of a clerk] without notice is valid” ${M1} ${M2}.`, 'blocked'),
];

const dump = (id: string, outcome: Outcome, rows: readonly Row[]): void => {
  const file = process.env.QUOTE_DUMP;
  if (file) appendFileSync(file, `${JSON.stringify({ file: 'core', id, outcome, rows })}\n`);
};

describe('twoCitations: a quotation must stand in one of the passages cited in its sentence (core functions)', () => {
  it.each(CASES.map((item) => [`${item.id} ${item.name}`, item] as const))('%s', (_name, item) => {
    const rows = rowsOf(item.text, item.passages ?? P2);
    const outcome = outcomeOf(rows);
    dump(item.id, outcome, rows);
    if (item.expect === 'open') return; // truly open: recorded in the dump, never asserted
    expect(outcome).toBe(item.expect);
  });

  it('a wrong quotation never passes in silence, with any number of marks', () => {
    for (const marks of [[M1], [M1, M2], [M1, M2, M3], [M1, M3, M2, M4]]) {
      const text = `It says “${W}” ${marks.join(' ')}.`;
      const outcome = outcomeOf(rowsOf(text, { 'a1#p1': PA, 'a2#p1': PB, 'a1#p2': PC, 'a3#p1': PB }));
      expect(outcome, `${String(marks.length)} marks`).not.toBe('silent');
    }
  });

  it('a right quotation is never blocked, with any number of marks', () => {
    for (const marks of [[M1], [M1, M2], [M1, M2, M3], [M3, M2, M4, M1]]) {
      const text = `It says “${S1}” ${marks.join(' ')}.`;
      const outcome = outcomeOf(rowsOf(text, { 'a1#p1': PA, 'a2#p1': PB, 'a1#p2': PC, 'a3#p1': PB }));
      expect(outcome, `${String(marks.length)} marks`).not.toBe('blocked');
    }
  });

  it('pairs a quotation directly after a mark with that mark, even with an extra citation', () => {
    const text = `The Court held “${S2}” ${M1} and “${S1}” ${M2}, see also ${M4}.`;
    const outcome = outcomeOf(rowsOf(text, { 'a1#p1': PA, 'a2#p1': PB, 'a3#p1': PC }));
    expect(outcome).toBe('doubt');
    const one = `The Court held “${S2}” ${M1}, as also noted in ${M2}.`;
    expect(outcomeOf(rowsOf(one, { 'a1#p1': PA, 'a2#p1': PB }))).toBe('doubt');
  });
});
