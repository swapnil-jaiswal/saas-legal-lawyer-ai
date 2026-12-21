// A legal word beside a person's name never keeps the name in clear, and a real statute or forum phrase stays whole.
// Every test reads the text that would really be sent (maskDeep over the built map) and restores it exactly.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { outgoingNamesNotInRegister, withOutgoingHidden, withRequestHidden } from './docAnswerNames';

const DOC = 'substitution_application' as const;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const REGISTER_NAMES = ['Zorvan Quillfeather'];
const REGISTER = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] };
const def = definitionFor(DOC);
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (answers: DocAnswers): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: answers,
});
const namesIn = (text: string): string[] =>
  outgoingNamesNotInRegister(def, matterOf(answersOf(text)), REGISTER_NAMES);
const mapFor = (text: string) => withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answersOf(text)));
const sentText = (text: string): string => (maskDeep({ text }, mapFor(text)) as { text: string }).text;
const restored = (text: string): string => {
  const sent = sentText(text);
  return (unmaskDeep({ text: sent }, mapFor(text)) as { text: string }).text;
};
const expectHidden = (text: string, pattern: RegExp): void => {
  expect(sentText(text), text).not.toMatch(pattern);
  expect(restored(text), text).toBe(text);
  expect(sentText(text), text).toMatch(/\[\[PARTY_\d+\]\]/);
};

describe('a legal word beside or near a person name does not exempt the name', () => {
  it.each([
    ['Justice Ramesh Kelvar', /Ramesh|Kelvar/iu, 'Justice'],
    ['Ramesh Kelvar Court', /Ramesh|Kelvar/iu, 'Court'],
    ['District Judge Sunita Dorawat', /Sunita|Dorawat/iu, 'District Judge'],
  ])('hides the person in "%s" and leaves the known words', (text, pattern, kept) => {
    expectHidden(text, pattern);
    expect(sentText(text)).toContain(kept);
    expect(namesIn(text).some((name) => pattern.test(name)), namesIn(text).join('|')).toBe(true);
  });

  it.each([
    ['Ramesh Kelvar order dated', /Ramesh|Kelvar/iu],
    ['Sunita Dorawat acts as', /Sunita|Dorawat/iu],
    ['Ramesh Kelvar Section 5', /Ramesh|Kelvar/iu],
  ])('hides the person in "%s" before a following legal word', (text, pattern) => {
    expectHidden(text, pattern);
    expect(namesIn(text).some((name) => pattern.test(name)), namesIn(text).join('|')).toBe(true);
  });

  it('hides a name before and after every legal word in capital, small and full-capital letters', () => {
    const legal = ['act', 'acts', 'code', 'codes', 'rule', 'rules', 'order', 'orders', 'section', 'sections',
      'regulation', 'regulations', 'schedule', 'article', 'tribunal', 'tribunals', 'court', 'courts', 'bench',
      'judge', 'justice', 'high', 'supreme', 'district', 'sessions'];
    for (const word of legal) {
      const forms = [word[0]!.toUpperCase() + word.slice(1), word, word.toUpperCase()];
      for (const form of forms) {
        for (const text of [`Ramesh Kelvar ${form} dated`, `${form} Ramesh Kelvar dated`]) {
          expect(sentText(text), `${form} in ${text}`).not.toMatch(/Ramesh|Kelvar/iu);
          expect(restored(text), text).toBe(text);
          expect(namesIn(text).some((name) => /Ramesh|Kelvar/iu.test(name)), text).toBe(true);
        }
      }
    }
  });

  it.each(['Justice Kelvar signed the affidavit.', 'Dr Dorawat visited the jail.', 'Smt Sunita attended.',
    'Shri Dorawat filed the reply.'])('hides a one-word surname after a title in "%s"', (text) => {
    expectHidden(text, /Kelvar|Dorawat|Sunita/iu);
    expect(namesIn(text).some((name) => /Kelvar|Dorawat|Sunita/iu.test(name)), namesIn(text).join('|')).toBe(true);
  });

  it.each(['R. K. Kelvar signed.', 'Ramesh K. Kelvar signed.', 'Justice R. K. Kelvar signed.',
    'Smt. S. Dorawat attended.'])('hides a name with initials in "%s"', (text) => {
    expectHidden(text, /Kelvar|Dorawat/iu);
  });

  it.each(['signed by ramesh kelvar', 'ramesh kelvar', 'signed by ramesh kelvar order dated'])(
    'hides a small-letter name in "%s"', (text) => {
      expectHidden(text, /ramesh|kelvar/iu);
    });

  it.each(['सरिता देवी Act invoked.', 'Justice सरिता देवी attended.', 'सरिता देवी High Court',
    'रमेश केलवर order dated'])('hides a Hindi name beside an English legal word in "%s"', (text) => {
    expectHidden(text, /सरिता|रमेश/u);
  });

  it.each(['Ramesh Kelvar\nAct is quoted.', 'Ramesh Kelvar, Act is quoted.', "Ramesh Kelvar's Act is quoted.",
    "Ramesh Kelvar' Act is quoted."])('hides the name when a delimiter stands before the legal word in "%s"', (text) => {
    expectHidden(text, /Ramesh|Kelvar/iu);
  });

  it('hides a name followed by a legal word once and standing alone elsewhere in the same text', () => {
    const text = 'Ramesh Kelvar Act is quoted. Ramesh Kelvar signed the affidavit.';
    const sent = sentText(text);
    expect(sent).not.toMatch(/Ramesh|Kelvar/iu);
    expect(sent.match(/\[\[PARTY_\d+\]\]/gu)?.length).toBe(2);
    expect(restored(text)).toBe(text);
    const map = withRequestHidden(REGISTER, null, matterOf({}), { task: 'extract', maskedText: text });
    expect(map.entries.some((entry) => /Ramesh Kelvar/u.test(entry.original))).toBe(true);
    const sentRequest = (maskDeep({ text }, map) as { text: string }).text;
    expect(sentRequest).not.toMatch(/Ramesh|Kelvar/iu);
  });
});

describe('real statutes and forums stay in clear, alone and inside a sentence', () => {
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

  it('keeps every phrase in clear alone and inside a sentence', () => {
    for (const phrase of phrases) {
      for (const text of [phrase, `In re ${phrase}, the application is allowed.`]) {
        expect(sentText(text), text).toBe(text);
        expect(namesIn(text).some((name) => text.includes(name)), `${phrase}: ${namesIn(text).join('|')}`).toBe(false);
      }
    }
  });

  it('keeps a real phrase clear through withRequestHidden as well', () => {
    const text = 'The Negotiable Instruments Act and the Hindu Succession Act are invoked before the High Court of Judicature at Allahabad.';
    const map = withRequestHidden(REGISTER, null, matterOf({}), { task: 'extract', maskedText: text });
    expect((maskDeep({ text }, map) as { text: string }).text).toBe(text);
  });
});

describe('a listed word that is also an everyday name does not keep a person in clear', () => {
  it.each([
    ['Ramesh Kelvar acts as guardian of the minor.', /Ramesh|Kelvar/iu],
    ['Ramesh Kelvar Trust Court', /Ramesh|Kelvar/iu],
    ['Justice Vikas Puri heard it', /Vikas|Puri/iu],
    ['Vikas Puri filed the suit', /Vikas|Puri/iu],
    ['Bharat Puri Order', /Bharat|Puri/iu],
    ['Vijaya Puri Tribunal', /Vijaya|Puri/iu],
    ['Vikas Puri Commission', /Vikas|Puri/iu],
    ['Vikas Kelvar Section 5', /Vikas|Kelvar/iu],
    ['Sanhita Dorawat Court', /Sanhita|Dorawat/iu],
    ['Suraksha Kelvar Order', /Suraksha|Kelvar/iu],
    ['Mathura Kelvar Court', /Mathura|Kelvar/iu],
    ['Bharat Kelvar acts as agent', /Bharat|Kelvar/iu],
    ['Kelvar Trust Act', /Kelvar/iu],
    ['Christian Kelvar Court', /Christian|Kelvar/iu],
    ['Shiksha Dorawat Order', /Shiksha|Dorawat/iu],
    ['Sunita Shiksha Tribunal', /Sunita|Shiksha/iu],
    ['heard by Justice Puri today', /Puri/iu],
    ['Ramesh Nagar filed the suit', /Ramesh|Nagar/iu],
    ['the reply of Sunita Date is false', /Sunita|Date/iu],
    ['Ramesh Nagar Order', /Ramesh|Nagar/iu],
    ['Sunita Date acts as agent', /Sunita|Date/iu],
    ['Gautam Kelvar Court', /Gautam|Kelvar/iu],
    ['heard by Justice Nagar today', /Nagar/iu],
    ['examined by Dr Vikas today', /Vikas/iu],
  ])('hides the whole name in "%s"', (text, pattern) => {
    expectHidden(text, pattern);
  });

  it.each(['Puri District Court', 'Mathura District Court', 'Bharatiya Nyaya Sanhita',
    'Bharatiya Nagarik Suraksha Sanhita', 'Bharatiya Sakshya Adhiniyam', 'Kotak Mahindra Bank Limited',
    'Bharat Sanchar Nigam Limited', 'State of Uttar Pradesh', 'Union of India',
    'Consumer Disputes Redressal Commission', 'National Company Law Tribunal', 'the late January rains', 'Gomti Nagar', 'Gautam Buddh Nagar', 'Kanpur Nagar', 'Ashok Nagar police station',
    'Nagar Nigam', 'the Filing Date', 'Indira Nagar, Lucknow',
    'Minimum Wages Act', 'Information Technology Act', 'Foreign Exchange Management Act', 'National Security Act',
    'Official Secrets Act', 'Christian Marriage Act', 'Indian Christian Marriage Act', 'Mental Healthcare Act',
    'Uttar Pradesh Sales Tax Act', 'Central Sales Tax Act', 'Provincial Small Cause Courts Act', 'Legal Metrology Act',
    'Prohibition of Benami Property Transactions Act', 'Real Estate Regulation Act', 'Enemy Property Act',
    'Bonded Labour Abolition Act', 'Street Vendors Act', 'Uttar Pradesh Apartment Ownership Act',
    'Protection of Children from Sexual Offences Act', 'Dissolution of Muslim Marriages Act', 'Child Marriage Restraint Act',
    'Uttar Pradesh Town Planning Act', 'Uttar Pradesh Revenue Courts Manual', 'National Food Security Act',
  ])('keeps "%s" readable', (text) => {
    expect(sentText(text)).toBe(text);
    expect(sentText(`It was sent to ${text} and noted.`)).toBe(`It was sent to ${text} and noted.`);
  });
});
