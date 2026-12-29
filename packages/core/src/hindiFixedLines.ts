// Fixed English words and lines a Hindi paper still prints (VERSUS, Place, Date, the opening lines of an affidavit
// and the prayer, the verification clause, ...). One table, one function: the Hindi proposed here is not yet
// confirmed by a certified translator, so it prints only when the draft prints Hindi AND the caller passes
// `hindiLines: true` (the web app turns that on only for VITE_HINDI_LINES === 'on'). With the option off, every
// paper prints exactly its English, letter for letter. Core never reads the environment.
//
// Every row is one entry: the English line or key, the Hindi proposed for it, and a short note where a second form
// is common. A new row is one line. In the proposed Hindi:
//   {g:पहला|दूसरा}  the deponent's gender: male -> first, female -> second, unknown (or no answer) -> "पहला/दूसरा"
//   {n:एक|अनेक}     the number of petitioners: one -> first, several (or no count) -> second
//   {{token}}        a template blank, kept so the same blank is filled or left for the advocate as in English
import type { PrintLanguage } from './hindiPrint';

export type DeponentGender = 'male' | 'female' | 'unknown';

export interface HindiFixedLine {
  /** The English the paper prints today: the whole line, or a stable key for a line built in code. */
  en: string;
  /** The Hindi proposed for it, not yet confirmed by a translator. */
  hi: string;
  /** A short note where a second form is common. */
  note?: string;
  /** A word the app already prints in Hindi on screen: it prints on a Hindi paper without the switch. */
  reuse?: boolean;
}

export const HINDI_FIXED_LINES: readonly HindiFixedLine[] = [
  { en: 'VERSUS', hi: 'बनाम' },
  { en: 'UNDER', hi: 'अधीन', note: 'के अधीन also common' },
  { en: 'Place:', hi: 'स्थान:' },
  { en: 'Date:', hi: 'दिनांक:' },
  { en: 'Civil Misc. Stay Application No.', hi: 'सिविल मिस. स्थगन आवेदन संख्या', note: 'सिविल मिस. स्टे आवेदन संख्या also common' },
  { en: 'In re:', hi: 'के मामले में', note: 'पुनः also seen' },
  { en: 'APPLICATION FOR INTERIM RELIEF', hi: 'अंतरिम राहत के लिए आवेदन', note: 'अंतरिम राहत आवेदन also used' },
  { en: 'Plaintiff', hi: 'वादी' },
  { en: 'Defendant', hi: 'प्रतिवादी' },
  { en: 'Applicant', hi: 'आवेदक' },
  { en: 'Opposite party', hi: 'विपक्षी', note: 'प्रतिपक्षी also used' },
  { en: 'Appellant', hi: 'अपीलार्थी', note: 'अपीलकर्ता also used' },
  { en: 'Respondent', hi: 'प्रतिवादी' },
  { en: 'Sender', hi: 'प्रेषक' },
  { en: 'Addressee', hi: 'प्रेषिती' },
  { en: 'Witness', hi: 'साक्षी', note: 'गवाह also used' },
  { en: 'Para-wise reply to the writ petition', hi: 'रिट याचिका का पैरा-वार उत्तर', note: 'अनुच्छेद-वार उत्तर also used' },
  { en: 'Reply to the preliminary submissions', hi: 'प्रारंभिक प्रस्तुतियों का उत्तर' },
  { en: 'Para-wise reply to the counter affidavit', hi: 'प्रति शपथपत्र का पैरा-वार उत्तर' },
  {
    en: 'No earlier petition on this cause has been filed by the petitioners in this Hon\'ble Court or in any other court.',
    hi: 'इस वाद कारण से {n:याचिकाकर्ता|याचिकाकर्ताओं} द्वारा इस माननीय न्यायालय या किसी अन्य न्यायालय में कोई पूर्व याचिका दायर नहीं की गई है।',
  },
  {
    en: 'It is, therefore, most respectfully prayed that this Hon\'ble Court may be pleased to:',
    hi: 'अतः माननीय न्यायालय से सविनय प्रार्थना है कि यह माननीय न्यायालय निम्नलिखित आदेश देने की कृपा करे:',
  },
  {
    en: 'I, {{deponent}}, aged about {{deponent_age}} years, {{deponent_parentage}}, resident of {{deponent_address}}, the deponent, do hereby solemnly affirm and state as under:',
    hi: 'मैं, {{deponent}}, आयु लगभग {{deponent_age}} वर्ष, {{deponent_parentage}}, निवासी {{deponent_address}}, शपथकर्ता, एतद्द्वारा सशपथ बयान {g:करता|करती} हूँ कि निम्नलिखित है:',
    note: 'unknown gender keeps करता/करती',
  },
  // Verification clause pieces, built by sections.ts, affidavitVerificationClauseOf.
  {
    en: 'I, the deponent above named, do hereby verify that the contents of paragraph',
    hi: 'मैं, उपर्युक्त शपथकर्ता, एतद्द्वारा सत्यापित {g:करता|करती} हूँ कि',
  },
  { en: 'verification.paragraphs_one', hi: 'अनुच्छेद {{from}} की विषय-वस्तु', note: 'one paragraph' },
  { en: 'verification.paragraphs_range', hi: 'अनुच्छेद {{from}} से {{to}} की विषय-वस्तु', note: 'several paragraphs, a range' },
  { en: 'are true to my personal knowledge', hi: 'मेरी व्यक्तिगत जानकारी के अनुसार सत्य है' },
  { en: 'are true as per records', hi: 'अभिलेखों के अनुसार सत्य है' },
  { en: 'are based on legal advice, which I believe to be true', hi: 'विधिक परामर्श पर आधारित है, जिसे मैं सत्य {g:मानता|मानती} हूँ' },
  { en: 'and', hi: 'तथा' },
  { en: 'Court fee paid on the memo of appeal', hi: 'अपील के ज्ञापन पर दिया गया न्यायालय शुल्क' },
  { en: 'Valuation of the appeal', hi: 'अपील का मूल्यांकन' },
  { en: 'Declaration about other proceedings', hi: 'अन्य कार्यवाहियों के बारे में घोषणा' },
  { en: 'Maintainability of the appeal', hi: 'अपील की पोषणीयता' },
  // The index and the printed titles: words the app already prints in Hindi on screen (reuse, no switch) and the
  // proposed words for the paper (new, switch only).
  { en: 'INDEX', hi: 'अनुक्रमणिका', reuse: true },
  { en: 'Annexure', hi: 'अनुलग्नक', reuse: true },
  { en: 'Date', hi: 'दिनांक', reuse: true },
  { en: 'Event', hi: 'घटना', reuse: true },
  { en: 'Application for temporary injunction', hi: 'अस्थायी निषेधाज्ञा आवेदन', reuse: true },
  // translator: check
  { en: 'Annexure No. {n}', hi: 'अनुलग्नक संख्या {n}' },
  // translator: check
  { en: 'Application for substitution and for setting aside abatement', hi: 'प्रतिस्थापन और अभिहिति को अपास्त करने का आवेदन' },
  // translator: check
  { en: 'Application for impleadment', hi: 'पक्षकार बनाए जाने हेतु आवेदन' },
  // translator: check
  { en: 'Application to vacate the interim order', hi: 'अंतरिम आदेश निरस्त करने हेतु आवेदन' },
  // translator: check
  { en: 'Bail application', hi: 'ज़मानत आवेदन' },
  // translator: check
  { en: 'Application for anticipatory bail', hi: 'अग्रिम ज़मानत हेतु आवेदन' },
  // translator: check
  { en: 'Rejoinder affidavit', hi: 'प्रत्युत्तर शपथपत्र' },
  // translator: check
  { en: 'Sl. No.', hi: 'क्रम संख्या' },
  // translator: check
  { en: 'Particulars', hi: 'विवरण' },
  // translator: check
  { en: 'Page No.', hi: 'पृष्ठ संख्या' },
  // translator: check
  { en: 'MEMO OF PARTIES', hi: 'पक्षकारों का ज्ञापन' },
];

const BY_EN: ReadonlyMap<string, HindiFixedLine> = new Map(
  HINDI_FIXED_LINES.map((entry) => [entry.en, entry] as const),
);
// A row whose English carries one placeholder number ({n}): matched as a whole and the number kept.
const PLACEHOLDERS = HINDI_FIXED_LINES.filter((entry) => entry.en.includes('{n}'));
const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patternOf = (entry: HindiFixedLine): RegExp =>
  new RegExp(`^${entry.en.split('{n}').map(escapeRegex).join('([0-9]+)')}$`);
const matches = PLACEHOLDERS.map((entry) => ({ entry, pattern: patternOf(entry) }));

export interface HindiFixedLineOptions {
  /** The draft's whole matter, or its print language. */
  matter?: { draftLanguage?: 'en' | 'hi' };
  language?: PrintLanguage;
  /** True only when the caller's switch (VITE_HINDI_LINES === 'on') is on. */
  hindiLines?: boolean;
  /** The deponent's own answer on gender; absent or unknown keeps the neutral करता/करती form. */
  gender?: DeponentGender;
  /** The number of petitioners the sentence speaks of; one uses the singular form. */
  petitioners?: number;
  /** The one paragraph number, or the first and last of a range, the verification speaks of. */
  from?: string;
  to?: string;
}

const gender = (text: string, g: DeponentGender | undefined): string =>
  text.replace(/\{g:([^|}]+)\|([^}]+)\}/g, (_all, male: string, female: string) =>
    g === 'male' ? male : g === 'female' ? female : `${male}/${female}`);

const count = (text: string, n: number | undefined): string =>
  text.replace(/\{n:([^|}]+)\|([^}]+)\}/g, (_all, one: string, many: string) =>
    n === 1 ? one : many);

const blanks = (text: string, o: HindiFixedLineOptions): string =>
  text.replace(/\{\{\s*from\s*\}\}/g, o.from ?? '{{from}}').replace(/\{\{\s*to\s*\}\}/g, o.to ?? '{{to}}');

/**
 * The one function every printed surface reads: returns the proposed Hindi of a fixed English line when the draft
 * prints Hindi and the switch is on, else the English exactly as given. A template line that begins with a table
 * entry and then a blank ("Place: {{place}}") keeps the blank in place, so the same detail is filled or left for
 * the advocate by hand as in English.
 */
export const hindiFixedLine = (english: string, options: HindiFixedLineOptions = {}): string => {
  const language = options.language
    ?? (options.matter?.draftLanguage === 'hi' ? 'hi' : 'en');
  if (language !== 'hi') return english;
  const on = options.hindiLines === true;
  const translate = (entry: HindiFixedLine): string =>
    blanks(gender(count(entry.hi, options.petitioners), options.gender), options);
  const exact = BY_EN.get(english);
  if (exact !== undefined && (on || exact.reuse === true)) return translate(exact);
  if (!on) {
    // Without the switch only the reused catalogue words print Hindi; every other line stays English.
    return english;
  }
  // A template line that carries a blank after a fixed label: the label is translated and the blank is kept.
  for (const entry of HINDI_FIXED_LINES) {
    if (!english.startsWith(entry.en)) continue;
    const rest = english.slice(entry.en.length);
    if (!/^\s*\{\{/.test(rest)) continue;
    return `${gender(count(entry.hi, options.petitioners), options.gender)}${rest}`;
  }
  for (const { entry, pattern } of matches) {
    const found = pattern.exec(english);
    if (found !== null) return entry.hi.replace('{n}', found[1] ?? '');
  }
  return english;
};

/** True when the table holds an entry for this exact English line or key. */
export const hasHindiFixedLine = (english: string): boolean => BY_EN.has(english);
