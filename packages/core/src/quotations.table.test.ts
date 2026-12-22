/// <reference types="node" />
// One table of every sentence the reviewers gave with an exact input, with the outcome rules R1-R7 demand.
// Fed the way runChecks.ts feeds the check: citeOccurrences, indexDraftQuotations per paragraph, quotationCandidates,
// looseQuotations, sameSentenceMarkers sources in marker order with duplicates removed and unreadable passages as
// null, then evaluateQuotations with compareQuotation and sourceIds.
import { describe, expect, it } from 'vitest';
import {
  citeOccurrences, evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates,
  quotationIndexVisits, sameSentenceMarkers,
} from './checks';
import type { DraftQuotation } from './checks';
import { compareQuotation } from './citations';

type Expect = 'exact' | 'doubt' | 'blocked' | 'none';
type Passages = Record<string, string | null>;

const P1 = 'Notice is required before dismissal. A dismissal without notice is void. Costs follow the event. '
  + 'The tenant shall pay rent monthly.';
const PA = 'Notice is required before dismissal. A dismissal without notice is void.';
const PB = 'Service of notice must be proved. The order was passed without a hearing.';
const SEVEN = "The tenant must give at least seven days' notice before leaving the premises.";
const H1 = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const H2 = 'अपील की अवधि तीस दिन है';
const HW = 'सुनवाई आवश्यक नहीं है';
const HPA = `प्रथम अंश यह है। ${H1}।`;
const HPB = `दूसरा अंश यह है। ${H2}।`;
const M1 = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';
// Invented Devanagari strings for the Hindi normalisation rows: precomposed nukta letters (U+095B, U+095E) and
// their decomposed base+nukta forms are the same words, so both must compare equal to one another.
const NUKTA_PRE_Z = '\u095b';
const NUKTA_PRE_F = '\u095e';
const NUKTA_DEC_Z = '\u091c\u093c';
const NUKTA_DEC_F = '\u092b\u093c';
const H_NUKTA_PRE = `न्यायालय ने अभियुक्त को ${NUKTA_PRE_Z}मानत और ${NUKTA_PRE_F}ैसला दिया।`;
const H_NUKTA_PRE4 = `दोषमुक्ति का ${NUKTA_PRE_F}ैसला ${NUKTA_PRE_Z}मानत पर निर्भर है।`;
const H_ZWJ = `न्या\u200dयालय ने अभियुक्त को दोषमुक्त किया है।`;
const H_PLAIN = `न्यायालय ने अभियुक्त को दोषमुक्त किया है।`;

interface Row {
  id: string
  name: string
  text: string
  passages: Passages
  expect: Expect
}

const rows: Row[] = [
  // REVIEWS 4 (briefs5): single-quoted misquote and '24 hours quotation
  { id: 'R4-1', name: "unclosed single 'Notice is always required", text: `The Court held 'Notice is always required ${M1}.`, passages: { 'a1#p1': SEVEN }, expect: 'blocked' },
  { id: 'R4-2', name: 'curly unclosed single Notice is always required', text: `The Court held ‘Notice is always required ${M1}.`, passages: { 'a1#p1': SEVEN }, expect: 'blocked' },
  { id: 'R4-3', name: "'24 hours is enough notice' misquote", text: `The Court held '24 hours is enough notice' ${M1}.`, passages: { 'a1#p1': SEVEN }, expect: 'blocked' },
  { id: 'R4-4', name: 'curly 24 hours misquote', text: `The Court held ‘24 hours is enough notice’ ${M1}.`, passages: { 'a1#p1': SEVEN }, expect: 'blocked' },
  { id: 'R4-5', name: 'unclosed single words standing in passage is a doubt', text: `The Court held 'Notice is always required ${M1}.`, passages: { 'a1#p1': 'Notice is always required.' }, expect: 'doubt' },
  { id: 'R4-6', name: "'24 hours quotation right", text: `The Court held '24 hours is enough notice' ${M1}.`, passages: { 'a1#p1': 'It was noted that 24 hours is enough notice.' }, expect: 'exact' },

  // REVIEWS 5: orphan closer does not swallow a later correct quotation
  { id: 'R5-1', name: 'orphan curly closer then right quotation', text: `Costs never follow.” The Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'R5-2', name: 'orphan curly single closer then right quotation', text: `Costs never follow.’ The Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },

  // OPUS on all 1: stray single mark / years
  { id: 'Y-1', name: "March '24 straight", text: `In March '24 the Court held "A dismissal without notice is void" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'Y-2', name: 'March ‘24 curly', text: `In March ‘24 the Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'Y-3', name: "FY '23-'24", text: `For FY '23-'24 the Court held "A dismissal without notice is void" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'Y-4', name: 'FY ‘23-‘24 curly', text: `For FY ‘23-‘24 the Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'Y-5', name: "In '24 the court held right curly", text: `In '24 the court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },

  // OPUS on all 2: quotation credited to the wrong judgment
  { id: 'SW-1', name: 'Input A extra see also marker', text: `The Court held “Service of notice must be proved” {{cite:a1#p1}} and “Notice is required before dismissal” {{cite:b1#p1}}, see also {{cite:c1#p1}}.`, passages: { 'a1#p1': 'Notice is required before dismissal.', 'b1#p1': 'Service of notice must be proved.', 'c1#p1': 'Costs follow the event.' }, expect: 'doubt' },
  { id: 'SW-2', name: 'Input B as also noted', text: `The Court held “Service of notice must be proved” {{cite:a1#p1}}, as also noted in {{cite:b1#p1}}.`, passages: { 'a1#p1': 'Notice is required before dismissal.', 'b1#p1': 'Service of notice must be proved.' }, expect: 'doubt' },
  { id: 'SW-3', name: 'two marks wrong quotation', text: `“Notice is never required” {{cite:a1#p1}} {{cite:a1#p2}}`, passages: { 'a1#p1': PA, 'a1#p2': PB }, expect: 'blocked' },
  { id: 'SW-4', name: 'two marks two quotations swapped', text: `It says “Service of notice must be proved” ${M1} and “Notice is required before dismissal” ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'doubt' },
  { id: 'SW-5', name: 'two marks two right quotations', text: `It says “Notice is required before dismissal” ${M1} and “Service of notice must be proved” ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'exact' },
  { id: 'SW-6', name: 'two marks one right quotation', text: `The judgment says “A dismissal without notice is void” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'exact' },
  { id: 'SW-7', name: 'quotation in second passage after first mark', text: `The judgment says “Service of notice must be proved” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'doubt' },
  { id: 'SW-8', name: 'quotation right only in a passage of another sentence', text: `It says “Notice is required before dismissal” {{cite:a1#p2}}`, passages: { 'a1#p1': PA, 'a1#p2': 'Costs follow the event. The appeal is allowed.' }, expect: 'blocked' },
  { id: 'SW-9', name: 'quotation wrong in own passage', text: `“A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': PB }, expect: 'blocked' },

  // REVIEWS 12 / OPUS 2: case names after a quotation do not soften a definite misquote
  { id: 'CN-1', name: 'Zed v. Union of India misquote', text: `The Court held "Notice is always required" in Zed v. Union of India ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'CN-2', name: 'Zed Pvt. Ltd. v. State of Goa misquote', text: `"A dismissal with notice is never void", held the Court in Zed Pvt. Ltd. v. State of Goa ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'CN-3', name: 'Zed v. Union of India in-line misquote', text: `The Court held "A dismissal with notice is never void" in Zed v. Union of India ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'CN-4', name: 'Hon. Justice Rao misquote', text: `"A dismissal with notice is never void", said Hon. Justice Rao ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'CN-5', name: 'unclosed straight single misquote', text: `The Court held 'A dismissal with notice is never void ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'CN-6', name: 'unclosed curly single misquote', text: `The Court held ‘A dismissal with notice is never void ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },

  // REVIEWS 4 re-run: straight, 24 hours, curly; blocks
  { id: 'B-1', name: 'straight double wrong', text: `The Court held "Notice is never required" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'B-2', name: 'straight single wrong', text: `The Court held 'Notice is never required' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'B-3', name: 'curly single wrong', text: `The Court held ‘Notice is never required’ ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'B-4', name: 'straight double right', text: `The Court held "Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'B-5', name: 'quotation never closed wrong', text: `The court held “Notice is always required ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'B-6', name: 'unclosed double words in passage doubt', text: `The court held “A dismissal without notice is void ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'B-7', name: 'unclosed single words in passage doubt', text: `The court held 'A dismissal without notice is void ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },

  // Apostrophes and decades
  { id: 'A-1', name: "landlords' straight possessive", text: `The Court held “A dismissal without notice is void” after the landlords' rights were argued ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-2', name: 'landlords’ curly possessive', text: `The Court held “A dismissal without notice is void” after the landlords’ rights were argued ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-3', name: "the '90s decade", text: `The Court held “A dismissal without notice is void” in the '90s ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-4', name: "Ltd.'s straight", text: `In Zed Pvt. Ltd.'s case the Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-5', name: 'Ltd.’s curly', text: `In Zed Pvt. Ltd.’s case the Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-6', name: "(2)'s bracket possessive", text: `In (2)'s case the Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-7', name: "advocates' possessive", text: `The advocates' contention was that “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-8', name: "hon'ble apostrophe", text: `The hon'ble Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-9', name: "apostrophe inside quotation", text: `The Court held “The tenant's rent is due” ${M1}.`, passages: { 'a1#p1': "The tenant's rent is due." }, expect: 'exact' },
  { id: 'A-10', name: "year '24 with landlords' association no quotation", text: `In '24 the landlords' association met ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'A-11', name: "year '24 with landlords' rights and right quotation", text: `In '24 the landlords' rights were upheld “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-12', name: 'year ‘24 with landlords’ rights curly', text: `In ‘24 the landlords’ rights were upheld “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-13', name: "year '24 with a proper later single quotation", text: `In '24 the court said 'Notice is required before dismissal' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-14', name: 'year ‘24 with a proper later curly single quotation', text: `In ‘24 the court said ‘Notice is required before dismissal’ ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'A-15', name: "year '24 and one-word single quotation", text: `In '24 the word 'notice' was used ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'A-16', name: "'24 hours quotation wrong was noted", text: `'24 hours is enough notice' was noted ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'A-17', name: "'10 days notice is required wrong", text: `The rule '10 days notice is required' was applied ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'A-18', name: "'24 hours quotation right", text: `'24 hours is enough notice' was noted ${M1}.`, passages: { 'a1#p1': '24 hours is enough notice was given.' }, expect: 'exact' },

  // R1: each paragraph read alone; no joining
  { id: 'P-1', name: 'second paragraph orphan curly closer', text: `without any notice at all” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'doubt' },
  { id: 'P-2', name: 'second paragraph orphan straight closer', text: `without a hearing" ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'doubt' },
  { id: 'P-3', name: 'second paragraph right quotation after earlier unclosed curly', text: `The court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'P-4', name: 'second paragraph complete quotation after earlier unclosed straight', text: `The court held "A dismissal without notice is void" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'P-5', name: 'unclosed fragment with marker in its paragraph stands in passage', text: `The Judge said ${M1} that “A dismissal without notice`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'P-6', name: 'closing fragment with orphan closer after earlier paragraph opener', text: `is void and the order was passed without a hearing” ${M1}.`, passages: { 'a1#p1': PA }, expect: 'doubt' },
  { id: 'P-7', name: 'two paragraphs each with own right quotation (second)', text: `The Court held “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'P-8', name: 'orphan closer then a wrong complete second quotation', text: `was void" and "other words" end ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },

  // R6: brackets
  { id: 'BR-1', name: '[N]otice at word start', text: `“[N]otice is required before dismissal” {{cite:a1#p1}} {{cite:a2#p1}}.`, passages: { 'a1#p1': 'Notice is required before dismissal.', 'a2#p1': 'Costs follow the event.' }, expect: 'exact' },
  { id: 'BR-2', name: 'bracket insertion mid sentence', text: `“A dismissal [of a clerk] without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BR-3', name: 'bracket at start', text: `“[a] dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BR-4', name: 'bracket around word', text: `“Notice is required [before] dismissal” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BR-5', name: 'wrong word outside brackets', text: `“A dismissal [of a clerk] with notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
    // [Reserved] is one word: R7 leaves it unchecked in a draft; compareQuotation itself is checked below.
  { id: 'BR-6', name: '[Reserved] whole bracketed one-word quotation unchecked', text: `The transcript read “[Reserved]” ${M1}.`, passages: { 'a1#p1': 'The official transcript reads [Reserved] after the heading.' }, expect: 'none' },
  { id: 'BR-7', name: '[Reserved] absent one-word quotation unchecked', text: `The transcript read “[Reserved]” ${M1}.`, passages: { 'a1#p1': 'The official transcript reads Reserved after the heading.' }, expect: 'none' },
  { id: 'BR-8', name: '[t]he order', text: `The judge wrote “[t]he order was void” ${M1}.`, passages: { 'a1#p1': 'The order was void.' }, expect: 'exact' },
  { id: 'BR-9', name: '[T]he order', text: `The judge wrote “[T]he order was void” ${M1}.`, passages: { 'a1#p1': 'The order was void.' }, expect: 'exact' },
  { id: 'BR-10', name: 'notic[e] touching end', text: `The judge wrote “the order was notic[e]” ${M1}.`, passages: { 'a1#p1': 'the order was notice' }, expect: 'exact' },
  { id: 'BR-11', name: 'voi[d] touching end', text: `The judge wrote “A dismissal without notice is voi[d]” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'BR-12', name: 'foo [bar] whole words', text: `The words “foo [bar]” ${M1}.`, passages: { 'a1#p1': 'foo baz' }, expect: 'exact' },
  { id: 'BR-13', name: 'foo [bar] boundary needed', text: `The words “foo [bar]” ${M1}.`, passages: { 'a1#p1': 'foobar baz' }, expect: 'blocked' },
  { id: 'BR-14', name: 'bar [foo] boundary needed', text: `The words “bar [foo]” ${M1}.`, passages: { 'a1#p1': 'barfoo' }, expect: 'blocked' },

  // R7: one-word quotations unchecked
  { id: 'W-1', name: 'double one-word never', text: `The word “never” ${M1} ${M2} decides it.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'none' },
  { id: 'W-2', name: 'double one-word fraud', text: `It is “fraud” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'none' },
  { id: 'W-3', name: 'single scare quote void', text: `The judgment calls the order “void” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'none' },

  // ellipsis, sentences, marks before and after, loose quotations
  { id: 'E-1', name: 'ellipsis right', text: `It says “Notice is required ... dismissal” ${M1}.`, passages: { 'a1#p1': PA }, expect: 'exact' },
  { id: 'E-2', name: 'ellipsis wrong words', text: `It says “Notice is required ... costs follow” ${M1}.`, passages: { 'a1#p1': PA }, expect: 'blocked' },
  { id: 'E-3', name: 'quotation over two sentences', text: `It says “Notice is required before dismissal. A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': PA }, expect: 'exact' },
  { id: 'E-4', name: 'quotation over two sentences wrong', text: `It says “Notice is required before dismissal. A dismissal with notice is void” ${M1}.`, passages: { 'a1#p1': PA }, expect: 'blocked' },
  { id: 'E-5', name: 'one mark before one after, quotation in its own second passage', text: `As held ${M1} the court says “Service of notice must be proved” ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'exact' },
  { id: 'E-6', name: 'both marks before the quotation right', text: `As held in ${M1} and ${M2}, the court says “A dismissal without notice is void”.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'exact' },
  { id: 'E-7', name: 'both marks before the quotation wrong', text: `As held in ${M1} and ${M2}, the court says “Notice is never required”.`, passages: { 'a1#p1': PA, 'a2#p1': PB }, expect: 'blocked' },
  { id: 'E-8', name: 'loose wrong quotation after a cited sentence', text: `It says “A dismissal without notice is void” ${M1}. The court said “Costs never follow the event”.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'E-9', name: 'loose right quotation after a cited sentence', text: `It says “A dismissal without notice is void” ${M1}. The court said “Costs follow the event”.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'E-10', name: 'loose wrong quotation before a cited sentence', text: `The court said “Costs never follow the event”. It says “A dismissal without notice is void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'E-11', name: 'nested single inside outer, outer in other passage', text: `The court said “The rule is ‘A dismissal without notice is void’ here.” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': "The rule is 'A dismissal without notice is void' here." }, expect: 'doubt' },
  { id: 'E-12', name: 'nested single wrong inside outer', text: `The court said “The rule is ‘A dismissal with notice is never void’ here.” ${M1} ${M2}.`, passages: { 'a1#p1': PA, 'a2#p1': "The rule is 'A dismissal without notice is void' here." }, expect: 'blocked' },
  { id: 'E-13', name: 'mark after comma then punctuation', text: `The judgment says “Notice is required before dismissal”, ${M1}.`, passages: { 'a1#p1': PA }, expect: 'exact' },
  { id: 'E-14', name: 'same passage marked twice wrong', text: `It says “Notice is never required” ${M1} {{cite:a1#p2}}.`, passages: { 'a1#p1': PA, 'a1#p2': PB }, expect: 'blocked' },
  { id: 'E-15', name: 'three marks wrong quotation', text: `It says “Notice is never required” ${M1} {{cite:a1#p2}} ${M2}.`, passages: { 'a1#p1': PA, 'a1#p2': PB, 'a2#p1': 'Costs follow the event.' }, expect: 'blocked' },

  // Hindi with danda
  { id: 'H-1', name: 'Hindi right quotation', text: `न्यायालय ने कहा “${H1}” ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'exact' },
  { id: 'H-2', name: 'Hindi wrong quotation', text: `न्यायालय ने कहा “${HW}” ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'blocked' },
  { id: 'H-3', name: 'Hindi straight marks wrong', text: `न्यायालय ने कहा "${HW}" ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'blocked' },
  { id: 'H-4', name: 'Hindi wrong quotation other passage unreadable', text: `न्यायालय ने कहा “${HW}” ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': null }, expect: 'doubt' },
  { id: 'H-5', name: 'Hindi danda inside wrong quotation then right one', text: `न्यायालय ने कहा “${HW}।” तथा “${H2}” ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'blocked' },
  { id: 'H-6', name: 'Hindi two right quotations', text: `न्यायालय ने कहा “${H1}” ${M1} और “${H2}” ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'exact' },
  { id: 'H-7', name: 'Hindi quotation right only in second passage after first mark', text: `न्यायालय ने कहा “${H2}” ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'doubt' },
  { id: 'H-8', name: 'Hindi danda inside right quotation then right one', text: `न्यायालय ने कहा “${H1}।” तथा “${H2}” ${M1} ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'doubt' },
  { id: 'H-9', name: 'Hindi two quotations one wrong', text: `न्यायालय ने कहा “${H1}” ${M1} और “${HW}” ${M2}।`, passages: { 'a1#p1': HPA, 'a2#p1': HPB }, expect: 'blocked' },

  // Source not in the register
  { id: 'G-1', name: 'quotation tied to an unregistered source', text: `The court held “Notice is required before dismissal” {{cite:ghost#p1}} and “Costs follow the event” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },
  { id: 'G-2', name: 'own passage unreadable found in another', text: `The Court held “Notice is required before dismissal” ${M2} and noted it ${M1}.`, passages: { 'a1#p1': PA, 'a2#p1': null }, expect: 'doubt' },

  // FINDING 1: a possessive apostrophe never closes a single quotation
  { id: 'F1-1', name: "right straight single with landlords' apostrophe", text: `The Court held 'The landlords' rights are absolute' ${M1}.`, passages: { 'a1#p1': "The landlords' rights are absolute." }, expect: 'exact' },
  { id: 'F1-2', name: 'right curly single with landlords’ apostrophe', text: `The Court held ‘The landlords’ rights are absolute’ ${M1}.`, passages: { 'a1#p1': "The landlords’ rights are absolute." }, expect: 'exact' },
  { id: 'F1-3', name: "right straight single with tenants' apostrophe", text: `The Court held 'The tenants' association shall pay rent' ${M1}.`, passages: { 'a1#p1': "The tenants' association shall pay rent." }, expect: 'exact' },
  { id: 'F1-4', name: "wrong straight single with landlords' apostrophe", text: `The Court held 'The landlords' rights are void ${M1}.`, passages: { 'a1#p1': "The landlords' rights are absolute." }, expect: 'blocked' },
  { id: 'F1-5', name: "unclosed right straight single with landlords' apostrophe", text: `The Court held 'The landlords' rights are absolute ${M1}.`, passages: { 'a1#p1': "The landlords' rights are absolute." }, expect: 'doubt' },

  // FINDING 2: every bracket-piece edge not touching a bracket needs a word boundary
  { id: 'F2-1', name: 'notice [to quit] served loses right boundary', text: `The Court held “notice [to quit] served” ${M1}.`, passages: { 'a1#p1': 'notices to quit served' }, expect: 'blocked' },
  { id: 'F2-2', name: 'served [notice] on tenant loses left boundary', text: `The Court held “served [notice] on tenant” ${M1}.`, passages: { 'a1#p1': 'serveds notice on tenant' }, expect: 'blocked' },
  { id: 'F2-3', name: 'foo [bar] qux loses both spaced edges', text: `The Court held “foo [bar] qux” ${M1}.`, passages: { 'a1#p1': 'foobar bar qux' }, expect: 'blocked' },

  // FINDING 3: an unclosed quotation is not cut at an abbreviation's full stop
  { id: 'F3-1', name: 'unclosed quotation past Sec. wrong words blocks', text: `The Court held “Notice is always required under Sec. 14(1)(b) or waiver ${M1}.`, passages: { 'a1#p1': 'Notice is always required under Sec. 14(1)(b) of the Act.' }, expect: 'blocked' },
  { id: 'F3-2', name: 'unclosed quotation past Sec. right words is doubt', text: `The Court held “Notice is always required under Sec. 14(1)(b) of the Act ${M1}.`, passages: { 'a1#p1': 'Notice is always required under Sec. 14(1)(b) of the Act.' }, expect: 'doubt' },

  // FINDING 4: the year exception sees a closing single mark past an abbreviation
  { id: 'F4-1', name: "'24 hours under Sec. 14 right quotation", text: `'24 hours under Sec. 14 is enough notice' ${M1}.`, passages: { 'a1#p1': '24 hours under Sec. 14 is enough notice.' }, expect: 'exact' },
  { id: 'F4-2', name: "'24 hours under Sec. 14 wrong quotation", text: `'24 hours under Sec. 14 is never enough notice' ${M1}.`, passages: { 'a1#p1': '24 hours under Sec. 14 is enough notice.' }, expect: 'blocked' },

  // FINDING 5: a curly double closing mark is never an apostrophe
  { id: 'F5-1', name: 'orphan double curly after word ending in s stays a doubt', text: `It was held “A dismissal without notice is void” ${M1}. The words” were noted.`, passages: { 'a1#p1': P1 }, expect: 'doubt' },

  // REVIEWS 7 FINDING 1: the year exception sees any single-kind opener before the closing mark
  { id: 'K1-1', name: "'24 with a curly single quotation after a straight year", text: `In '24 the court said ‘Notice is required before dismissal’ ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K1-2', name: "‘24 with a straight single quotation after a curly year", text: `In ‘24 the court said 'Notice is required before dismissal' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K1-3', name: "'24 landlords’ rights and curly single quotation with apostrophe", text: `In '24 the landlords’ rights were upheld and the Court held ‘The landlords’ rights are absolute’ ${M1}.`, passages: { 'a1#p1': "The landlords' rights are absolute." }, expect: 'exact' },
  { id: 'K1-4', name: "'24 with a wrong curly single quotation after a straight year", text: `In '24 the court said ‘Notice is never required before dismissal’ ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K1-5', name: "‘24 with a wrong straight single quotation after a curly year", text: `In ‘24 the court said 'Notice is never required before dismissal' ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K1-6', name: "'24 landlords’ rights and wrong curly single quotation", text: `In '24 the landlords’ rights were upheld and the Court held ‘The landlords’ rights are void’ ${M1}.`, passages: { 'a1#p1': "The landlords' rights are absolute." }, expect: 'blocked' },

  // REVIEWS 7 FINDING 2: an ellipsis inside brackets does not split the quotation
  { id: 'K2-1', name: 'straight ellipsis inside brackets right', text: `“Notice is [...] required” ${M1}.`, passages: { 'a1#p1': 'Notice is required.' }, expect: 'exact' },
  { id: 'K2-2', name: 'curly ellipsis inside brackets right', text: `“Notice is […] required” ${M1}.`, passages: { 'a1#p1': 'Notice is required.' }, expect: 'exact' },
  { id: 'K2-3', name: 'straight ellipsis inside brackets wrong', text: `“Notice is [...] never required” ${M1}.`, passages: { 'a1#p1': 'Notice is required.' }, expect: 'blocked' },
  { id: 'K2-4', name: 'curly ellipsis inside brackets wrong', text: `“Notice is […] never required” ${M1}.`, passages: { 'a1#p1': 'Notice is required.' }, expect: 'blocked' },

  // REVIEWS 7 FINDING 3: words split on ellipsis and dash; a one-word quotation stays unchecked
  { id: 'K3-1', name: 'two words joined by curly ellipsis are checked', text: `The Court held “never…required” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K3-2', name: 'two words joined by dots are checked', text: `The Court held "never...required" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K3-3', name: 'two words joined by em dash are checked', text: `The Court held “fraud—void” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K3-4', name: 'one word then spaced ellipsis stays unchecked', text: `The Court held “fraud ...” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'K3-5', name: 'one word then spaced em dash stays unchecked', text: `The Court held “fraud —” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'K3-6', name: 'two words joined by ellipsis right', text: `The Court held “Notice…required” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K3-7', name: 'one word then spaced ellipsis right unchecked', text: `The Court held “Notice ...” ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },

  // REVIEWS 7 FINDING 4: a straight double mark after , : ; ) opens a quotation
  { id: 'K4-1', name: 'comma then straight double opening right', text: `The Court held,"Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K4-2', name: 'comma then straight double opening wrong', text: `The Court held,"Notice is never required" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K4-3', name: 'colon then straight double opening right', text: `The Court held:"Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K4-4', name: 'colon then straight double opening wrong', text: `The Court held:"Notice is never required" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K4-5', name: 'semicolon then straight double opening right', text: `The Court held;"Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K4-6', name: 'semicolon then straight double opening wrong', text: `The Court held;"Notice is never required" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K4-7', name: 'closed parenthesis then straight double opening right', text: `The Court held (as it did)"Notice is required before dismissal" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K4-8', name: 'closed parenthesis then straight double opening wrong', text: `The Court held (as it did)"Notice is never required" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'blocked' },
  { id: 'K4-9', name: 'word then closing straight mark and comma still closes', text: `The Court held "notice", he said ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'K4-10', name: 'words then closing straight mark and comma still closes', text: `The Court held "Notice is required", he said ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K4-11', name: 'bracketed straight double quotation', text: `The Court held ("Notice is required") ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },
  { id: 'K4-12', name: 'list of two straight single-word quotations', text: `The Court held "a","b" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'none' },
  { id: 'K4-13', name: 'list of two straight quotations read separately', text: `The Court held "Notice is required","Costs follow the event" ${M1}.`, passages: { 'a1#p1': P1 }, expect: 'exact' },

  // Hindi normalisation: the same words in different Unicode/typographic forms are one quotation
  { id: 'HN-1', name: 'precomposed nukta passage, decomposed draft quotation', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को ${NUKTA_DEC_Z}मानत और ${NUKTA_DEC_F}ैसला दिया” ${M1}।`, passages: { 'a1#p1': H_NUKTA_PRE }, expect: 'exact' },
  { id: 'HN-2', name: 'decomposed nukta passage, precomposed draft quotation', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को ${NUKTA_PRE_Z}मानत और ${NUKTA_PRE_F}ैसला दिया” ${M1}।`, passages: { 'a1#p1': `न्यायालय ने अभियुक्त को ${NUKTA_DEC_Z}मानत और ${NUKTA_DEC_F}ैसला दिया।` }, expect: 'exact' },
  { id: 'HN-3', name: 'zero-width joiner in the passage only changes the letter shape', text: `न्यायालय ने कहा “${H_PLAIN.slice(0, -1)}” ${M1}।`, passages: { 'a1#p1': H_ZWJ }, expect: 'blocked' },
  { id: 'HN-4', name: 'zero-width non-joiner in the draft quotation only changes the letter shape', text: `न्यायालय ने कहा “अभि\u200cयुक्त को ${NUKTA_DEC_Z}मानत मिलेगी” ${M1}।`, passages: { 'a1#p1': `अभियुक्त को ${NUKTA_DEC_Z}मानत मिलेगी।` }, expect: 'blocked' },
  { id: 'HN-5', name: 'zero-width joiner and decomposed nukta together keep the joiner significant', text: `न्यायालय ने कहा “दोषमुक्ति का ${NUKTA_DEC_F}ैसला ${NUKTA_DEC_Z}मानत पर निर्भर है” ${M1}।`, passages: { 'a1#p1': H_NUKTA_PRE4.replace('निर्भर', 'निर्भ\u200dर') }, expect: 'blocked' },
  { id: 'HN-6', name: 'chandrabindu, matras and double danda right', text: `न्यायालय ने कहा “वह माँग पूरी करेगा” ${M1}।`, passages: { 'a1#p1': 'वह माँग पूरी करेगा॥' }, expect: 'exact' },
  { id: 'HN-7', name: 'space before the danda in the draft', text: `न्यायालय ने कहा “यह आदेश बिना सुनवाई के पारित किया गया है ।” ${M1}`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'HN-8', name: 'line break between words inside the draft quotation', text: `न्यायालय ने कहा “यह आदेश बिना सुनवाई\nके पारित किया गया है” ${M1}।`, passages: { 'a1#p1': HPA }, expect: 'exact' },
  { id: 'HN-9', name: 'nested Hindi curly single marks in the draft, English straight single marks in the passage', text: `न्यायालय ने कहा “न्यायालय ने कहा कि ‘दोष सिद्ध नहीं हुआ’ और छोड़ दिया” ${M1}।`, passages: { 'a1#p1': `न्यायालय ने कहा कि 'दोष सिद्ध नहीं हुआ' और छोड़ दिया।` }, expect: 'exact' },
  { id: 'HN-10', name: 'a changed Hindi word with the same normalisation forms is still blocked', text: `न्यायालय ने कहा “${H_PLAIN.replace('किया', 'नहीं किया').slice(0, -1)}” ${M1}।`, passages: { 'a1#p1': H_ZWJ }, expect: 'blocked' },
  { id: 'HN-11', name: 'a changed Hindi number is still blocked', text: `न्यायालय ने कहा “अपील की अवधि सात दिन है” ${M1}।`, passages: { 'a1#p1': 'अपील की अवधि तीस दिन है॥' }, expect: 'blocked' },
  { id: 'HN-12', name: 'a changed invented name is still blocked', text: `न्यायालय ने कहा “अभियुक्त रोवन सेल्क को ${NUKTA_PRE_Z}मानत मिलेगी” ${M1}।`, passages: { 'a1#p1': `अभियुक्त मिरेल तंडाकर को ${NUKTA_DEC_Z}मानत मिलेगी।` }, expect: 'blocked' },
  { id: 'HN-13', name: 'nukta dropped from a word is still blocked', text: `न्यायालय ने कहा “फल बेचा गया और दाम लिया गया” ${M1}।`, passages: { 'a1#p1': `फ़ल बेचा गया और दाम लिया गया।` }, expect: 'blocked' },
  { id: 'HN-14', name: 'byte order mark inside a word of the passage is dropped, not a space', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को दोषमुक्त किया है” ${M1}।`, passages: { 'a1#p1': `न्या\ufeffयालय ने अभियुक्त को दोषमुक्त किया है।` }, expect: 'exact' },
  { id: 'HN-15', name: 'soft hyphen inside a word of the passage is dropped', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को दोषमुक्त किया है” ${M1}।`, passages: { 'a1#p1': `न्यायालय ने अभि\u00adयुक्त को दोषमुक्त किया है।` }, expect: 'exact' },
  { id: 'HN-16', name: 'bidi mark inside a word of the passage is dropped', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को दोषमुक्त किया है” ${M1}।`, passages: { 'a1#p1': `न्यायालय ने अभि\u200eयुक्त को दोषमुक्त किया है।` }, expect: 'exact' },
  { id: 'HN-17', name: 'zero-width space between two words of the passage reads as a space', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को दोषमुक्त किया है” ${M1}।`, passages: { 'a1#p1': `न्यायालय ने अभियुक्त को दोषमुक्त\u200bकिया है।` }, expect: 'exact' },
  { id: 'HN-18', name: 'zero-width space between two words of the passage is not nothing', text: `न्यायालय ने कहा “न्यायालय ने अभियुक्त को दोषमुक्तकिया है” ${M1}।`, passages: { 'a1#p1': `न्यायालय ने अभियुक्त को दोषमुक्त\u200bकिया है।` }, expect: 'blocked' },
];

// Every row with its reviewer file in the name block above; the table must stay at least 90 rows.
const table: Row[] = rows;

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

// The index must step over citation markers, quotation spans and every loop on its paths a number of times that
// grows with the text, not with its square. Counting is off in production and is turned on only here, so the same
// index runs unwrapped everywhere else. The step counter is exact, so this check does not depend on the clock:
// four times the sentences may take at most 4.5 times the steps (a linear index takes about 4, a rescan takes about
// 16). The texts are small, so each test finishes quickly, and the spans and sentences of both sizes are compared in
// full so a change in results cannot hide behind the count. A light ceiling catches an index that is slow at every
// size.
const SMALL_SENTENCES = 2_000;
const LARGE_SENTENCES = 8_000;
const SCALE = LARGE_SENTENCES / SMALL_SENTENCES;
const VISIT_GROWTH_LIMIT = 4.5;
const CEILING_MS = 2_000;
const shapeOf = (span: DraftQuotation) => ({
  text: span.text, inner: span.inner, start: span.start, end: span.end, words: span.words, single: span.single,
  unclosed: span.unclosed === true, orphan: span.orphan === true,
  followedByMarker: span.followedByMarker === true, followedBySource: span.followedBySource ?? '',
});
const expectLinearIndexing = (unit: string): void => {
  const smallText = unit.repeat(SMALL_SENTENCES);
  const largeText = unit.repeat(LARGE_SENTENCES);
  quotationIndexVisits.reset();
  try {
    quotationIndexVisits.enabled = true;
    const smallStarted = performance.now();
    const small = indexDraftQuotations(smallText);
    const smallMs = performance.now() - smallStarted;
    // Every span the test compares is read through sentenceFor while counting is on, so a slow sentenceFor raises
    // the step count the ratio is taken from.
    const smallSentences = small.spans.map((span) => small.sentenceFor(span.end));
    const smallVisits = {
      markers: quotationIndexVisits.markers, spans: quotationIndexVisits.spans, steps: quotationIndexVisits.steps,
    };
    quotationIndexVisits.reset();
    quotationIndexVisits.enabled = true;
    const largeStarted = performance.now();
    const large = indexDraftQuotations(largeText);
    const largeMs = performance.now() - largeStarted;
    const largeSentences = large.spans.map((span) => large.sentenceFor(span.end));
    const largeVisits = {
      markers: quotationIndexVisits.markers, spans: quotationIndexVisits.spans, steps: quotationIndexVisits.steps,
    };
    quotationIndexVisits.reset();
    expect(smallVisits.markers, 'markers are visited').toBeGreaterThan(0);
    expect(smallVisits.spans, 'spans are visited').toBeGreaterThan(0);
    expect(smallVisits.steps, 'loop steps are counted').toBeGreaterThan(0);
    expect(smallSentences.length).toBe(small.spans.length);
    expect(largeSentences.length).toBe(large.spans.length);
    const ratio = largeVisits.steps / smallVisits.steps;
    const measured = `${LARGE_SENTENCES} sentences took ${largeVisits.steps} steps (${ratio.toFixed(2)} times the`
      + ` ${smallVisits.steps} steps of ${SMALL_SENTENCES}) and visited ${largeVisits.markers} markers and`
      + ` ${largeVisits.spans} spans against ${smallVisits.markers} markers and ${smallVisits.spans} spans`;
    expect(largeVisits.steps, measured).toBeLessThanOrEqual(VISIT_GROWTH_LIMIT * smallVisits.steps);
    // Results unchanged: the large text has SCALE times the spans, the small text's spans are its prefix unchanged, and
    // the last copy's spans and sentences are the small text's shifted by the copies before it.
    expect(large.spans.length).toBe(small.spans.length * SCALE);
    expect(large.spans.slice(0, small.spans.length).map(shapeOf)).toEqual(small.spans.map(shapeOf));
    const paired = (spans: readonly DraftQuotation[]): number => spans.filter((span) => span.followedByMarker === true).length;
    expect(paired(large.spans)).toBe(paired(small.spans) * SCALE);
    const shift = (SCALE - 1) * smallText.length;
    for (const at of [Math.floor(small.spans.length / 4), Math.floor(small.spans.length / 2), small.spans.length - 1]) {
      const span = small.spans[at] as DraftQuotation;
      const copy = large.spans[at + small.spans.length * (SCALE - 1)] as DraftQuotation;
      expect({ ...shapeOf(copy), start: copy.start - shift, end: copy.end - shift }).toEqual(shapeOf(span));
      const smallSentence = small.sentenceFor(span.end);
      const largeSentence = large.sentenceFor(span.end + shift);
      expect({ from: largeSentence.from - shift, to: largeSentence.to - shift }, measured).toEqual(smallSentence);
    }
    const timed = `${LARGE_SENTENCES} sentences took ${largeMs.toFixed(1)} ms against ${smallMs.toFixed(1)} ms for ${SMALL_SENTENCES}`;
    expect(largeMs, timed).toBeLessThan(CEILING_MS);
  } finally {
    quotationIndexVisits.reset();
  }
};

describe('quotation rules table', () => {
  it('holds at least 90 rows', () => {
    expect(table.length).toBeGreaterThanOrEqual(90);
  });
  for (const row of table) {
    it(`${row.id} ${row.name}`, () => {
      expect(outcomeOf(row.text, row.passages)).toBe(row.expect);
    });
  }
  it('compareQuotation: [Reserved] literal and bracketed edges', () => {
    expect(compareQuotation('[Reserved]', 'The official transcript reads [Reserved] after the heading.').exact).toBe(true);
    expect(compareQuotation('[Reserved]', 'The official transcript reads Reserved after the heading.').exact).toBe(false);
    expect(compareQuotation('[t]he order', 'the order').exact).toBe(true);
    expect(compareQuotation('[T]he order was void', 'The order was void').exact).toBe(true);
    expect(compareQuotation('the order was notic[e]', 'the order was notice').exact).toBe(true);
  });
  it('indexes 2,000 and 8,000 repeated sentences with linear visits (R7)', () => {
    const unit = `The Court held “Notice is required.” {{cite:a1#p1}} The Court agreed. `;
    expectLinearIndexing(unit);
  });
  it('reads 400 year marks in one sentence in under one second', () => {
    const text = `In '24 the view was taken and `.repeat(400) + '.';
    const started = performance.now();
    indexDraftQuotations(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('reads 16,000 unclosed openers in under one second', () => {
    const text = `The Court held “Notice is required. `.repeat(16000);
    const started = performance.now();
    indexDraftQuotations(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('reads 2,000 and 8,000 sentences with years, apostrophes, brackets and markers with linear visits', () => {
    const unit = `In '24 the landlords' “notice [to quit] served” {{cite:a1#p1}} was upheld. `;
    expectLinearIndexing(unit);
  });
  it('indexes 2,000 and 8,000 repeated sentences with spans out of order and linear visits (R7)', () => {
    // An unclosed outer quotation holds a closed inner one, so the outer span ends after the inner and the span ends
    // are out of order. The index then takes its one-sweep path instead of the binary search over ordered ends.
    const unit = `He said “a b ‘c d’ more. {{cite:a1#p1}} `;
    const probe = indexDraftQuotations(unit.repeat(4));
    expect(probe.spans.some((span, at) => at > 0 && span.end < (probe.spans[at - 1] as DraftQuotation).end),
      'span ends are out of order').toBe(true);
    expectLinearIndexing(unit);
  });
  it('reads 16,000 nested unclosed outer and closed inner quotations in under one second (R7)', () => {
    const text = `He said “a b ‘c d’ more. `.repeat(16000);
    const started = performance.now();
    indexDraftQuotations(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('reads 16,000 unclosed openers sharing one long sentence in under one second (R7)', () => {
    const text = `The Court held “Notice is required `.repeat(16000) + '.';
    const started = performance.now();
    indexDraftQuotations(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('300 random sentences (fixed seed): wrong quoted words before a mark never pass, right double never blocks', () => {
    const right = [
      { text: 'Notice is required before dismissal', passage: 'Notice is required before dismissal.' },
      { text: 'A dismissal without notice is void', passage: 'A dismissal without notice is void.' },
      { text: 'Service of notice must be proved', passage: 'Service of notice must be proved.' },
      { text: 'The tenant shall pay rent monthly', passage: 'The tenant shall pay rent monthly.' },
      { text: "The landlords' rights are absolute", passage: "The landlords' rights are absolute." },
      { text: "The tenant's rent is due", passage: "The tenant's rent is due." },
      { text: 'The order was passed without a hearing', passage: 'The order was passed without a hearing.' },
      { text: 'Costs follow the event', passage: 'Costs follow the event.' },
      { text: 'A dismissal [of a clerk] without notice is void', passage: 'A dismissal without notice is void.' },
    ] as const;
    const wrong = [
      { text: 'Notice is never required before dismissal', passage: 'Notice is required before dismissal.' },
      { text: 'A dismissal with notice is never void', passage: 'A dismissal without notice is void.' },
      { text: 'Service of notice is never proved', passage: 'Service of notice must be proved.' },
      { text: 'The tenant shall never pay rent monthly', passage: 'The tenant shall pay rent monthly.' },
      { text: "The landlords' rights are void", passage: "The landlords' rights are absolute." },
      { text: "The tenant's rent is not due", passage: "The tenant's rent is due." },
      { text: 'The order was passed with a hearing', passage: 'The order was passed without a hearing.' },
      { text: 'Costs never follow the event', passage: 'Costs follow the event.' },
      { text: 'A dismissal [of a clerk] with notice is void', passage: 'A dismissal without notice is void.' },
    ] as const;
    const prefixes = [
      'The Court held ',
      "In '24 the Court held ",
      'In ‘24 the Court held ',
      "For FY '23-'24 the Court held ",
      "In the landlords' case the Court held ",
      "Zed Pvt. Ltd.'s appeal failed, and the Court held ",
      "Since the '90s the rule is that ",
      'Under Sec. 14 the Court held ',
      'In Zed v. Union of India the Court held ',
      "Per Hon'ble Justice Rao the Court held ",
      "The Board (respondent no. 2)'s order shows ",
      "In the 1990s the advocates' fees were paid and ",
    ] as const;
    const marks = [
      ['"', '"', true], ['“', '”', true], ['„', '“', true], ['«', '»', true],
      ["'", "'", false], ['‘', '’', false],
    ] as const;
    let state = 0x2545f491
    const next = (limit: number): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state % limit
    }
    let checked = 0
    let rightDouble = 0
    for (let sentence = 0; sentence < 300; sentence += 1) {
      const clauses = 1 + next(3)
      const parts: string[] = []
      const passages: Passages = {}
      const kinds: { wrong: boolean; double: boolean; key: string }[] = []
      for (let clause = 0; clause < clauses; clause += 1) {
        const isWrong = next(2) === 1
        const source = isWrong ? wrong[next(wrong.length)]! : right[next(right.length)]!
        const [open, close, double] = marks[next(marks.length)]!
        const prefix = prefixes[next(prefixes.length)]!
        const key = `a${String(clause + 1)}#p1`
        passages[key] = source.passage
        kinds.push({ wrong: isWrong, double, key })
        parts.push(`${prefix}${open}${source.text}${close} {{cite:${key}}}`)
      }
      const text = parts.map((part) => `${part}.`).join(' ')
      const outcomes = rowsOf(text, passages)
      expect(outcomes.length, text).toBe(clauses)
      for (let clause = 0; clause < clauses; clause += 1) {
        const info = kinds[clause]!
        const row = outcomes[clause]
        expect(row, text).toBeDefined()
        if (row === undefined) continue
        checked += 1
        if (info.wrong) {
          // R5: wrong words of two or more words directly before its own readable passage: never exact, never silent.
          expect(row.quotation, text).not.toBe('exact')
          expect(row.quotation === 'not_checked' && !row.doubt, text).toBe(false)
          expect(row.quotation, text).not.toBe('not_applicable')
        } else if (info.double) {
          // A right quotation in double marks is never blocked.
          rightDouble += 1
          expect(row.quotation, text).not.toBe('differs')
          expect(row.doubt, text).toBe(false)
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(300)
    expect(rightDouble).toBeGreaterThan(0)
  });
});
