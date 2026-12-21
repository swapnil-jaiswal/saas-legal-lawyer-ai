// R22 j1 fixes: Nigam names, over-clear place+organisation, over-hide statutes/forums, Hindi name before forum.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { maskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { outgoingNamesNotInRegister, withRequestHidden } from './docAnswerNames';

const def = definitionFor('substitution_application' as const);
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (answers: DocAnswers) => ({
  kind: 'matter' as const, version: 1, entryMode: 'full_form' as const, impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers: answers,
});
const sentText = (text: string): string => {
  const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)) as never, { task: 'extract', maskedText: text });
  return (maskDeep({ text }, map) as { text: string }).text;
};

describe('R22: person names ending in Nigam hide, public Nigam bodies stay clear', () => {
  it.each([
    'Vikas Nigam signed the affidavit. Justice Vidyut Nigam heard the appeal.',
    'Judge Nigam signed the order.',
    'Shri Vidyut Nigam replied.',
    'Smt Vikas Nigam appeared.',
  ])('hides the person in %s', (text) => {
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, ['Zorvan Quillfeather']);
    expect(names.some((found) => /Nigam/i.test(found)), names.join('|')).toBe(true);
    expect(sentText(text)).not.toMatch(/\bNigam\b/);
  });
  it.each(['Nagar Nigam', 'Bharat Sanchar Nigam Limited', 'Haryana Vidyut Prasaran Nigam Limited',
    'Uttar Pradesh Rajya Vidyut Utpadan Nigam'])('leaves %s clear', (phrase) => {
    const text = `${phrase} replied.`;
    expect(outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, ['Zorvan Quillfeather']).join('|')).not.toContain(phrase);
    expect(sentText(text)).toBe(text);
  });
});

describe('R22: place plus organisation/sangathan/acronym stays hidden', () => {
  it.each(['Kota Organisation', 'National Organisation', 'Mathura Sangathan', 'Kota Sangathan',
    'Puri Sangathan', 'Kota SBI', 'Puri Adalat', 'Kota Adalat'])('hides %s', (phrase) => {
    const text = `${phrase} replied.`;
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes(phrase.split(' ')[0] ?? '')), names.join('|')).toBe(true);
    expect(sentText(text)).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it.each(['Employees Provident Fund Organisation', 'Kendriya Vidyalaya Sangathan', 'Lok Adalat',
    'District Lok Adalat', 'Permanent Lok Adalat'])('leaves %s clear', (phrase) => {
    const text = `${phrase} replied.`;
    expect(sentText(text)).toBe(text);
  });
});

describe('R22: complete statute and forum phrases stay readable', () => {
  it.each([
    'Real Estate (Regulation and Development) Act', 'RERA', 'UP RERA', 'Information Technology Act',
    'Right of Children to Free and Compulsory Education Act', 'Hindu Adoptions and Maintenance Act',
    'Zila Parishad', 'POSH Act', 'POCSO Act', 'MGNREGA', 'Land Acquisition Act',
    'Judicial Magistrate First Class', 'Chief Metropolitan Magistrate', 'Metropolitan Magistrate',
    'Fast Track Court', 'Special Judge CBI', 'Kanpur Dehat District Court',
    'Food Safety and Standards Authority of India', 'NABARD', 'Export-Import Bank of India',
  ])('leaves %s readable', (phrase) => {
    const text = `${phrase} was applied.`;
    expect(outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, ['Zorvan Quillfeather'])).toEqual([]);
    expect(sentText(text)).toBe(text);
  });
});

describe('R22: Hindi name before a forum and title before forum hide', () => {
  it.each(['सरिता Delhi Jal Board में पेश हुई', 'सरिता High Court में पेश हुई'])('hides the name in %s', (text) => {
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes('सरिता')), names.join('|')).toBe(true);
    const masked = sentText(text);
    expect(masked).not.toContain('सरिता');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it('hides Puri in Justice Puri High Court', () => {
    const text = 'Justice Puri High Court heard the appeal';
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes('Puri')), names.join('|')).toBe(true);
    expect(sentText(text)).not.toContain('Puri');
  });
});

describe('R22: role-derived register name hides a bare differently cased repeat in the outgoing request', () => {
  it.each(['Anita Bank', 'Bharat Puri Trust', 'Vijaya Puri Trust', 'Kanpur Bank'])('hides %s in the request', (name) => {
    const map = buildMaskMapFromParties([{ id: 'p1', order: 1, name: `M/s Zorvan Traders through its proprietor ${name}`, aliases: [] }]);
    const request = { task: 'revise_section', instruction: `The paper refers to ${name.toLowerCase()} in the annexure.` };
    const hidden = withRequestHidden(map, null, emptyMatter(), request);
    const masked = maskDeep(request, hidden) as { instruction: string };
    expect(masked.instruction).toMatch(/\[\[PARTY_\d+\]\]/);
    expect(masked.instruction.toLowerCase()).not.toContain(name.toLowerCase());
  });
});
