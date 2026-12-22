// A forum name before a person name, and a role word before a name: the whole name is hidden, the forum and the
// role stay readable, and the sent text restores exactly. Every check reads the final outgoing JSON
// (withRequestHidden and withOutgoingHidden, then the body buildOutgoing really produces).
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { outgoingNamesNotInRegister, withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DOC = 'substitution_application' as const;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const REGISTER_NAMES = ['Zorvan Quillfeather'];
const def = definitionFor(DOC);
if (def === null) throw new Error('substitution_application is missing');
const BASE = buildMaskMapFromParties(PARTIES);
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (answers: DocAnswers): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: answers,
});
const namesIn = (text: string): string[] => outgoingNamesNotInRegister(def, matterOf(answersOf(text)), REGISTER_NAMES);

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

interface Built { json: string; parsed: Record<string, unknown> }
const bodyOf = (request: Record<string, unknown>, map: MaskMap): Built => {
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return { json: built.body.json, parsed: JSON.parse(built.body.json) as Record<string, unknown> };
};
const docAnswerIn = (parsed: Record<string, unknown>): string => {
  const matter = parsed.matter as { answers: { answer: string }[] };
  return matter.answers.map((entry) => entry.answer).join('\n');
};
const revInstructionIn = (parsed: Record<string, unknown>): string => parsed.instruction as string;
const revCurrentIn = (parsed: Record<string, unknown>): string => {
  const current = parsed.current as { paragraphs: { text: string }[] };
  return current.paragraphs[0]?.text ?? '';
};

const docSentOf = (text: string): { sent: string; restored: string; json: string } => {
  const request = docRequestOf(text);
  const map = withRequestHidden(BASE, def, matterOf(answersOf(text)), request);
  const { json, parsed } = bodyOf(request, map);
  return { sent: docAnswerIn(parsed), restored: docAnswerIn(unmaskDeep(parsed, map)), json };
};
const revSentOf = (text: string): {
  sent: string; instruction: string; restoredCurrent: string; restoredInstruction: string; json: string;
} => {
  const request = revisionRequestOf(text);
  const map = withOutgoingHidden(BASE, null, emptyMatter(), text, request);
  const { json, parsed } = bodyOf(request, map);
  const restored = unmaskDeep(parsed, map);
  return {
    sent: revCurrentIn(parsed), instruction: revInstructionIn(parsed),
    restoredCurrent: revCurrentIn(restored), restoredInstruction: revInstructionIn(restored), json,
  };
};
const outgoingHiddenOf = (text: string): { sent: string; restored: string } => {
  const map = withOutgoingHidden(BASE, def, matterOf(answersOf(text)));
  const sent = (maskDeep({ answer: text }, map) as { answer: string }).answer;
  const restored = (unmaskDeep({ answer: sent }, map) as { answer: string }).answer;
  return { sent, restored };
};

const escapeRe = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
// Any word of the name standing on its own, so a surname or an initial left in clear fails the check.
const nameWords = (name: string): RegExp =>
  new RegExp(name.trim().split(/\s+/u).map((word) => {
    const bare = word.replace(/\.$/u, '');
    return `(?<![\\p{L}\\p{M}])${escapeRe(bare)}(?![\\p{L}\\p{M}])`;
  }).join('|'), 'iu');

const expectHidden = (text: string, name: string, clear: string[] = []): void => {
  const pattern = nameWords(name);
  // In the whole JSON body, field ids like "r-1" and "m-1" are fixed app values: a one-letter initial is checked
  // in the answer lines, and the body is checked for the name's longer words.
  const words = name.trim().split(/\s+/u).map((word) => word.replace(/\.$/u, '')).filter((word) => word.length > 1);
  const bodyPattern = words.length > 0
    ? new RegExp(words.map((word) => `(?<![\\p{L}\\p{M}])${escapeRe(word)}(?![\\p{L}\\p{M}])`).join('|'), 'iu')
    : new RegExp(`(?<![\\p{L}\\p{M}])${escapeRe(name.trim())}(?![\\p{L}\\p{M}])`, 'iu');
  const doc = docSentOf(text);
  const rev = revSentOf(text);
  const out = outgoingHiddenOf(text);
  for (const [label, sent] of [['doc', doc.sent], ['rev', rev.sent], ['out', out.sent]] as const) {
    expect(sent, `${label}: ${text}`).toMatch(/\[\[PARTY_\d+\]\]/u);
    expect(sent, `${label}: ${text}`).not.toMatch(pattern);
    for (const kept of clear) expect(sent, `${label}: ${text}`).toContain(kept);
  }
  expect(doc.json, text).not.toMatch(bodyPattern);
  expect(rev.json, text).not.toMatch(bodyPattern);
  expect(doc.restored, text).toBe(text);
  expect(rev.restoredInstruction, text).toBe(text);
  expect(rev.restoredCurrent, text).toBe(text);
  expect(out.restored, text).toBe(text);
  expect(namesIn(text).some((found) => pattern.test(found)), `${text}: ${namesIn(text).join('|')}`).toBe(true);
};

const expectClear = (text: string): void => {
  const doc = docSentOf(text);
  expect(doc.sent, text).toBe(text);
  expect(doc.json, text).not.toMatch(/\[\[PARTY_\d+\]\]/u);
  const rev = revSentOf(text);
  expect(rev.sent, text).toBe(text);
  expect(rev.instruction, text).toBe(text);
  expect(rev.json, text).not.toMatch(/\[\[PARTY_\d+\]\]/u);
  expect(outgoingHiddenOf(text).sent, text).toBe(text);
  expect(namesIn(text).some((name) => text.includes(name)), `${text}: ${namesIn(text).join('|')}`).toBe(false);
};

const FORUMS: readonly (readonly [string, string])[] = [
  ['High Court', 'Qorrel'],
  ['District Court', 'Dravin Qorrel'],
  ['Family Court', 'Tamsin Veyra Jorvak'],
  ['Debts Recovery Tribunal', 'Dravin Veyra Qorrel Marrow'],
  ['Permanent Lok Adalat', 'Qorrel'],
  ['Central Administrative Tribunal', 'Dravin Qorrel'],
  ['Real Estate Regulatory Authority', 'Dravin'],
  ['Judicial Magistrate First Class', 'Tamsin Veyra'],
  ['National Company Law Tribunal', 'Dravin Qorrel'],
  ['Motor Accident Claims Tribunal', 'Qorrel'],
  ['State Consumer Disputes Redressal Commission', 'Dravin Qorrel'],
  ['National Consumer Disputes Redressal Commission', 'Dravin Veyra Qorrel'],
  ['Uttar Pradesh Real Estate Regulatory Authority', 'Dravin Qorrel'],
  ['Board of Revenue', 'Qorrel'],
  ['High Court of Judicature at Allahabad', 'Dravin Qorrel'],
];

describe('a forum of 2 to 6 words before a name of 1 to 4 words hides the whole name, forum readable', () => {
  it.each(FORUMS)('hides the name after "%s" and keeps the forum clear', (forum, name) => {
    expectHidden(`${forum} ${name}`, name, [forum]);
    expectHidden(`Filed before ${forum} ${name} on 3 March.`, name, [forum]);
  });

  it.each([
    ['Debts Recovery Tribunal D. V. Qorrel', 'D. V. Qorrel', 'Debts Recovery Tribunal'],
    ['Real Estate Regulatory Authority Dravin V. Qorrel', 'Dravin V. Qorrel', 'Real Estate Regulatory Authority'],
    ['Judicial Magistrate First Class D. Qorrel', 'D. Qorrel', 'Judicial Magistrate First Class'],
    ['High Court R. K. Kelvar', 'R. K. Kelvar', 'High Court'],
    ['Board of Revenue Dravin K. Qorrel', 'Dravin K. Qorrel', 'Board of Revenue'],
  ])('hides a name with initials in "%s"', (text, name, forum) => {
    expectHidden(text, name, [forum]);
  });

  it.each([
    ['Real Estate Regulatory Authority, Dravin Qorrel', 'Dravin Qorrel', 'Real Estate Regulatory Authority'],
    ['Real Estate Regulatory Authority, Qorrel', 'Qorrel', 'Real Estate Regulatory Authority'],
    ['Debts Recovery Tribunal, Dravin', 'Dravin', 'Debts Recovery Tribunal'],
    ['Judicial Magistrate First Class, D. Qorrel', 'D. Qorrel', 'Judicial Magistrate First Class'],
    ['High Court, Qorrel', 'Qorrel', 'High Court'],
  ])('hides a name across a comma in "%s"', (text, name, forum) => {
    expectHidden(text, name, [forum]);
  });

  it.each([
    ['REAL ESTATE REGULATORY AUTHORITY DRAVIN QORREL', 'DRAVIN QORREL', 'REAL ESTATE REGULATORY AUTHORITY'],
    ['HIGH COURT DRAVIN QORREL', 'DRAVIN QORREL', 'HIGH COURT'],
    ['JUDICIAL MAGISTRATE FIRST CLASS DRAVIN QORREL', 'DRAVIN QORREL', 'JUDICIAL MAGISTRATE FIRST CLASS'],
    ['DEBTS RECOVERY TRIBUNAL D. V. QORREL', 'D. V. QORREL', 'DEBTS RECOVERY TRIBUNAL'],
  ])('hides a name in capitals in "%s"', (text, name, forum) => {
    expectHidden(text, name, [forum]);
  });

  it.each([
    ['real estate regulatory authority dravin qorrel', 'dravin qorrel', 'real estate regulatory authority'],
    ['high court dravin qorrel', 'dravin qorrel', 'high court'],
    ['judicial magistrate first class dravin qorrel', 'dravin qorrel', 'judicial magistrate first class'],
    ['high court qorrel', 'qorrel', 'high court'],
    ['debts recovery tribunal d. v. qorrel', 'd. v. qorrel', 'debts recovery tribunal'],
  ])('hides a name in small letters in "%s"', (text, name, forum) => {
    expectHidden(text, name, [forum]);
  });

  it.each([
    ['Real Estate Regulatory Authority सरिता', 'सरिता', 'Real Estate Regulatory Authority'],
    ['High Court सरिता', 'सरिता', 'High Court'],
    ['Judicial Magistrate First Class सरिता देवी', 'सरिता देवी', 'Judicial Magistrate First Class'],
    ['Real Estate Regulatory Authority रमेश केलवर', 'रमेश केलवर', 'Real Estate Regulatory Authority'],
  ])('hides a Hindi name in "%s"', (text, name, forum) => {
    expectHidden(text, name, [forum]);
  });
});

describe('a role word governs the name after it, one word or several, across a comma', () => {
  it.each([
    ['through its proprietor, Rera', 'Rera', 'through its proprietor,'],
    ['Its proprietor Rera testified.', 'Rera', 'Its proprietor'],
    ['through its partner, Qorrel', 'Qorrel', 'through its partner,'],
    ['the director, Qorrel, signed.', 'Qorrel', 'the director,'],
    ['its manager Qorrel attended.', 'Qorrel', 'its manager'],
    ['the secretary, Dravin Qorrel, signed.', 'Dravin Qorrel', 'the secretary,'],
    ['the guardian Qorrel attended.', 'Qorrel', 'the guardian'],
    ['through its karta, Qorrel', 'Qorrel', 'through its karta,'],
    ['attorney Qorrel appeared.', 'Qorrel', 'attorney'],
    ['its authorised signatory, Qorrel, signed.', 'Qorrel', 'its authorised signatory,'],
    ['the managing director, Tamsin Veyra, signed.', 'Tamsin Veyra', 'the managing director,'],
  ])('hides the name in "%s"', (text, name, kept) => {
    expectHidden(text, name, [kept]);
  });

  it('keeps the words around the hidden name in clear', () => {
    const doc = docSentOf('Its proprietor Rera testified.');
    expect(doc.sent).toBe('Its proprietor [[PARTY_2]] testified.');
    // round 5 ruling: back to main - a lower-case word after a role needs a title, a registered or an already hidden
    // name for support; unregistered lower-case "rera" stays clear, as main sends it.
    const lowercase = docSentOf('Its proprietor rera testified.');
    expect(lowercase.sent).toBe('Its proprietor rera testified.');
  });

  // round 5 ruling: back to main - a lower-case word after a role with no title or registered support stays clear.
  it.each([
    'through its proprietor, rera',
    'Its proprietor rera testified.',
  ])('keeps a lower-case role word with no support clear in "%s"', (text) => {
    expectClear(text);
  });
});

describe('real forums and role phrases stay clear, alone and inside a sentence', () => {
  const phrases = [
    'High Court of Judicature at Allahabad', 'Lucknow Bench', 'Board of Revenue', 'Debts Recovery Tribunal',
    'Code of Civil Procedure', 'Motor Accident Claims Tribunal', 'Negotiable Instruments Act', 'Hindu Succession Act',
    'Transfer of Property Act', 'Bharatiya Nyaya Sanhita', 'Court of the Civil Judge (Senior Division)',
    'District and Sessions Judge', 'Family Court', 'Consumer Disputes Redressal Commission', 'State Bank of India',
    'Order XXXIX Rules 1 and 2', 'Section 138',
    'Indian Penal Code', 'Code of Criminal Procedure', 'Bharatiya Nagarik Suraksha Sanhita',
    'Bharatiya Sakshya Adhiniyam', 'Criminal Procedure Code', 'Civil Procedure Code', 'Indian Contract Act',
    'Sale of Goods Act', 'Indian Evidence Act', 'Indian Trusts Act', 'Hindu Marriage Act',
    'Hindu Minority and Guardianship Act', 'Hindu Adoption and Maintenance Act', 'Special Marriage Act',
    'Protection of Women from Domestic Violence Act', 'Dowry Prohibition Act',
    'Scheduled Castes and Scheduled Tribes (Prevention of Atrocities) Act', 'Prevention of Corruption Act',
    'Prevention of Money Laundering Act', 'Unlawful Activities (Prevention) Act', 'Arms Act',
    'Narcotic Drugs and Psychotropic Substances Act', 'Electricity Act', 'Consumer Protection Act',
    'Insolvency and Bankruptcy Code', 'Companies Act', 'Limited Liability Partnership Act', 'Indian Partnership Act',
    'Arbitration and Conciliation Act', 'Commercial Courts Act', 'Specific Relief Act', 'Limitation Act',
    'Registration Act', 'Indian Stamp Act', 'Court Fees Act', 'Suits Valuation Act', 'Notaries Act', 'Advocates Act',
    'Legal Services Authorities Act', 'National Consumer Disputes Redressal Commission',
    'Debts Recovery Appellate Tribunal', 'Central Administrative Tribunal', 'Armed Forces Tribunal',
    'National Green Tribunal', 'State Consumer Disputes Redressal Commission',
    'District Consumer Disputes Redressal Commission', 'Permanent Lok Adalat', 'Lok Adalat',
    'National Company Law Tribunal', 'National Company Law Appellate Tribunal', 'Income Tax Appellate Tribunal',
    'Customs Excise and Service Tax Appellate Tribunal', 'Reserve Bank of India',
    'Securities and Exchange Board of India', 'Insurance Regulatory and Development Authority',
    'Telecom Disputes Settlement and Appellate Tribunal', 'Telecom Regulatory Authority of India',
    'Competition Commission of India', 'Securities Appellate Tribunal', 'Appellate Tribunal for Electricity',
    'National Human Rights Commission', 'National Commission for Women', 'Enforcement Directorate',
    'Central Vigilance Commission', 'National Investigation Agency', 'National Disaster Management Authority',
    'Unique Identification Authority of India', 'Employees Provident Fund Organisation',
    'Employees State Insurance Corporation', 'Railway Claims Tribunal', 'Consumer Disputes Redressal Forum',
    'Nyaya Panchayat', 'Gram Nyayalaya Act', 'Legal Services Authority', 'National Legal Services Authority',
    'State Legal Services Authority', 'District Legal Services Authority', 'High Court Legal Services Committee',
    'Supreme Court Legal Services Committee', 'Maintenance Tribunal', 'Juvenile Justice Board',
    'Child Welfare Committee', 'Central Adoption Resource Authority', 'District Child Protection Society',
    'Victim Compensation Scheme', 'Right to Information Act',
    // Uttar Pradesh statutes and forums
    'Uttar Pradesh Land Revenue Act', 'Uttar Pradesh Revenue Code',
    'Uttar Pradesh Zamindari Abolition and Land Reforms Act', 'Uttar Pradesh Consolidation of Holdings Act',
    'Uttar Pradesh Urban Buildings (Regulation of Letting, Rent and Eviction) Act',
    'Uttar Pradesh Urban Planning and Development Act', 'Uttar Pradesh Housing and Development Board',
    'Uttar Pradesh State Road Transport Corporation', 'Uttar Pradesh Power Corporation Limited',
    'Uttar Pradesh Public Service Commission', 'Uttar Pradesh Subordinate Services Selection Commission',
    'Uttar Pradesh Cooperative Tribunal', 'Uttar Pradesh Cooperative Societies Act', 'Uttar Pradesh Panchayat Act',
    'Uttar Pradesh Municipal Corporation Act', 'Uttar Pradesh Police Act', 'Uttar Pradesh Excise Act',
    'Uttar Pradesh Forest Act', 'Uttar Pradesh Higher Education Services Commission',
    'Uttar Pradesh Secondary Education Service Selection Board', 'Uttar Pradesh Board of Revenue',
    'Uttar Pradesh Public Service Tribunal', 'Uttar Pradesh Administrative Tribunal',
    'Uttar Pradesh Imposition of Ceiling on Land Holdings Act', 'Uttar Pradesh Industrial Disputes Act',
    'Uttar Pradesh Shops and Commercial Establishments Act', 'Uttar Pradesh Essential Commodities Act',
    'Uttar Pradesh Rent Control Act', 'Uttar Pradesh Tenancy Act', 'Uttar Pradesh Land Acquisition Act',
    'Allahabad High Court', 'Lucknow Bench of Allahabad High Court', 'Court of the District Judge, Lucknow',
    'Chief Judicial Magistrate, Lucknow', 'Additional District Judge', 'Special Judge (CBI)',
  ];
  const readable = [
    'Puri District Court', 'Mathura District Court', 'Bharatiya Nyaya Sanhita',
    'Bharatiya Nagarik Suraksha Sanhita', 'Bharatiya Sakshya Adhiniyam', 'Kotak Mahindra Bank Limited',
    'Bharat Sanchar Nigam Limited', 'State of Uttar Pradesh', 'Union of India',
    'Consumer Disputes Redressal Commission', 'National Company Law Tribunal', 'the late January rains',
    'Minimum Wages Act', 'Information Technology Act', 'Foreign Exchange Management Act', 'National Security Act',
    'Official Secrets Act', 'Christian Marriage Act', 'Indian Christian Marriage Act', 'Mental Healthcare Act',
    'Uttar Pradesh Sales Tax Act', 'Central Sales Tax Act', 'Provincial Small Cause Courts Act', 'Legal Metrology Act',
    'Prohibition of Benami Property Transactions Act', 'Real Estate Regulation Act', 'Enemy Property Act',
    'Bonded Labour Abolition Act', 'Street Vendors Act', 'Uttar Pradesh Apartment Ownership Act',
    'Protection of Children from Sexual Offences Act', 'Dissolution of Muslim Marriages Act', 'Child Marriage Restraint Act',
    'Uttar Pradesh Town Planning Act', 'Uttar Pradesh Revenue Courts Manual', 'National Food Security Act',
  ];
  const extraForums = [
    'High Court', 'District Court', 'Family Court', 'Debts Recovery Tribunal', 'Permanent Lok Adalat',
    'Central Administrative Tribunal', 'Real Estate Regulatory Authority', 'Judicial Magistrate First Class',
    'Motor Accident Claims Tribunal', 'State Consumer Disputes Redressal Commission',
    'National Consumer Disputes Redressal Commission', 'Uttar Pradesh Real Estate Regulatory Authority',
  ];

  it('keeps every forum and statute phrase in clear alone and inside a sentence', () => {
    for (const phrase of [...phrases, ...readable, ...extraForums]) {
      expectClear(phrase);
      expectClear(`In re ${phrase}, the application is allowed.`);
    }
  });

  it.each([
    'The Secretary, High Court, signed the affidavit.',
    'The director, State Bank of India, signed the affidavit.',
    'The pending application is before the High Court today.',
    'The High Court held that the claim is pending.',
  ])('keeps a role word or forum in ordinary prose clear in "%s"', (text) => {
    expectClear(text);
  });
});
