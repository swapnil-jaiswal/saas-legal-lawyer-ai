// Fixed English words and lines a Hindi paper still prints (VERSUS, Place, Date, the opening lines of an affidavit
// and the prayer, the verification clause, ...). One table, one function: the Hindi proposed here is not yet
// confirmed by a certified translator, so it prints only when the draft prints Hindi AND the caller passes
// `hindiLines: true` (the web app turns that on only for VITE_HINDI_LINES === 'on'). With the option off, every
// paper prints exactly its English, letter for letter. Core never reads the environment.
//
// Every row is one entry: the English line or key, the Hindi proposed for it, and a short note where a second form
// is common. A new row is one line. In the proposed Hindi:
//   {n:एक|अनेक}     the number of petitioners: one -> first, several (or no count) -> second
//   {{token}}        a template blank, kept so the same blank is filled or left for the advocate as in English
// A sworn line names no gender and carries no slash form: an oath commissioner strikes a slash form.
import type { PrintLanguage } from './hindiPrint';

export interface HindiFixedLine {
  /** The English the paper prints today: the whole line, or a stable key for a line built in code. */
  en: string;
  /** The Hindi proposed for it, not yet confirmed by a translator. */
  hi: string;
  /** A short note where a second form is common. */
  note?: string;
}

export const HINDI_FIXED_LINES: readonly HindiFixedLine[] = [
  { en: 'VERSUS', hi: 'बनाम' },
  // translator: check
  { en: 'UNDER', hi: 'अन्तर्गत', note: 'old form: अधीन; के अधीन also common' },
  // translator: check
  { en: 'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908',
    hi: 'आदेश 39 नियम 1 व 2 सपठित धारा 151 सि.प्र.सं.', note: 'the injunction application default filed-under answer' },
  { en: 'Place:', hi: 'स्थान:' },
  { en: 'Date:', hi: 'दिनांक:' },
  // translator: check
  { en: 'INDEX', hi: 'अनुक्रमणिका' },
  // translator: check
  { en: 'Sl. No.', hi: 'क्रम संख्या' },
  // translator: check
  { en: 'Particulars', hi: 'विवरण' },
  // translator: check
  { en: 'Annexure', hi: 'अनुलग्नक' },
  // translator: check
  { en: 'Page No.', hi: 'पृष्ठ संख्या' },
  // translator: check
  { en: 'MEMO OF PARTIES', hi: 'पक्षकारों का ज्ञापन' },
  // translator: check
  { en: 'Civil Misc. Stay Application No.', hi: 'सिविल प्रकीर्ण स्थगन प्रार्थना पत्र संख्या',
    note: 'old form: सिविल मिस. स्थगन आवेदन संख्या; सिविल मिस. स्टे आवेदन संख्या also common' },
  // translator: check
  { en: 'In re:', hi: 'प्रकरण:', note: 'old form: के मामले में; पुनः also seen' },
  // translator: check
  { en: 'APPLICATION FOR INTERIM RELIEF', hi: 'अंतरिम राहत के लिए प्रार्थना पत्र',
    note: 'old form: अंतरिम राहत के लिए आवेदन' },
  { en: 'Plaintiff', hi: 'वादी' },
  { en: 'Defendant', hi: 'प्रतिवादी' },
  // translator: check
  { en: 'Applicant', hi: 'प्रार्थी', note: 'old form: आवेदक' },
  { en: 'Opposite party', hi: 'विपक्षी', note: 'प्रतिपक्षी also used' },
  { en: 'Appellant', hi: 'अपीलार्थी', note: 'अपीलकर्ता also used' },
  // translator: check
  { en: 'Respondent', hi: 'प्रत्यर्थी', note: 'विपक्षी also used; old form: प्रतिवादी' },
  { en: 'Sender', hi: 'प्रेषक' },
  { en: 'Addressee', hi: 'प्रेषिती' },
  { en: 'Witness', hi: 'साक्षी', note: 'गवाह also used' },
  { en: 'Para-wise reply to the writ petition', hi: 'रिट याचिका का पैरा-वार उत्तर', note: 'अनुच्छेद-वार उत्तर also used' },
  { en: 'Reply to the preliminary submissions', hi: 'प्रारंभिक प्रस्तुतियों का उत्तर' },
  { en: 'Para-wise reply to the counter affidavit', hi: 'प्रति शपथपत्र का पैरा-वार उत्तर' },
  {
    en: 'No earlier petition on this cause has been filed by the petitioners in this Hon\'ble Court or in any other court.',
    // translator: check
    hi: 'इस वाद हेतुक से {n:याची|याचियों} द्वारा इस माननीय न्यायालय या किसी अन्य न्यायालय में कोई पूर्व याचिका दायर नहीं की गई है।',
    note: 'old form: इस वाद कारण से {n:याचिकाकर्ता|याचिकाकर्ताओं} द्वारा …',
  },
  {
    en: 'It is, therefore, most respectfully prayed that this Hon\'ble Court may be pleased to:',
    // translator: check
    hi: 'अतः माननीय न्यायालय से सविनय प्रार्थना है कि निम्नलिखित आदेश देने की कृपा करें:',
    note: 'the court is named once; कृपा करें is the usual ending',
  },
  {
    en: 'I, {{deponent}}, aged about {{deponent_age}} years, {{deponent_parentage}}, resident of {{deponent_address}}, the deponent, do hereby solemnly affirm and state as under:',
    // translator: check
    hi: 'मेरा, {{deponent}}, आयु लगभग {{deponent_age}} वर्ष, {{deponent_parentage}}, निवासी {{deponent_address}}, शपथकर्ता, का शपथपूर्वक कथन है कि निम्नलिखित है:',
    note: 'gender-neutral: the deponent\'s sworn statement is that the following, no करता/करती',
  },
  // Verification clause pieces, built by sections.ts, affidavitVerificationClauseOf.
  {
    en: 'I, the deponent above named, do hereby verify that the contents of paragraph',
    // translator: check
    hi: 'मेरे द्वारा, उपर्युक्त शपथकर्ता, एतद्द्वारा सत्यापित किया जाता है कि',
  },
  // translator: check
  { en: 'verification.paragraphs_one', hi: 'प्रस्तर {{from}} के कथन', note: 'one paragraph; old form: अनुच्छेद {{from}} की विषय-वस्तु' },
  // translator: check
  { en: 'verification.paragraphs_range', hi: 'प्रस्तर {{from}} से {{to}} के कथन',
    note: 'several paragraphs, a range; old form: अनुच्छेद {{from}} से {{to}} की विषय-वस्तु' },
  // translator: check. The section a petition's verification by rule names before the paragraph number.
  { en: 'verification.of_the_facts', hi: 'तथ्यों के' },
  // translator: check
  { en: 'verification.of_the_affidavit', hi: 'शपथपत्र के' },
  // translator: check
  { en: 'are true to my personal knowledge', hi: 'मेरे निजी ज्ञान में सत्य हैं' },
  // translator: check
  { en: 'are true as per records', hi: 'अभिलेखों के अनुसार सत्य हैं' },
  // translator: check
  { en: 'are based on legal advice, which I believe to be true',
    hi: 'विधिक परामर्श पर आधारित हैं, जिसकी सत्यता पर मुझे विश्वास है' },
  { en: 'and', hi: 'तथा' },
  { en: 'Court fee paid on the memo of appeal', hi: 'अपील के ज्ञापन पर दिया गया न्यायालय शुल्क' },
  { en: 'Valuation of the appeal', hi: 'अपील का मूल्यांकन' },
  { en: 'Declaration about other proceedings', hi: 'अन्य कार्यवाहियों के बारे में घोषणा' },
  { en: 'Maintainability of the appeal', hi: 'अपील की पोषणीयता' },
  // The index and the printed titles: the proposed words for the paper, printed only with the switch on like every
  // other row until a certified translator has confirmed them.
  // translator: check
  { en: 'Date', hi: 'दिनांक' },
  // translator: check
  { en: 'Event', hi: 'घटना' },
  // translator: check
  { en: 'Application for temporary injunction', hi: 'अस्थायी निषेधाज्ञा आवेदन' },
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
  /** The number of petitioners the sentence speaks of; one uses the singular form. */
  petitioners?: number;
  /** The one paragraph number, or the first and last of a range, the verification speaks of. */
  from?: string;
  to?: string;
}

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
    blanks(count(entry.hi, options.petitioners), options);
  // Without the switch every line stays English, old draft or new: no Hindi line prints until a certified
  // translator has confirmed it.
  if (!on) return english;
  const exact = BY_EN.get(english);
  if (exact !== undefined) return translate(exact);
  // A template line that carries a blank after a fixed label: the label is translated and the blank is kept.
  for (const entry of HINDI_FIXED_LINES) {
    if (!english.startsWith(entry.en)) continue;
    const rest = english.slice(entry.en.length);
    if (!/^\s*\{\{/.test(rest)) continue;
    return `${count(entry.hi, options.petitioners)}${rest}`;
  }
  for (const { entry, pattern } of matches) {
    const found = pattern.exec(english);
    if (found !== null) return entry.hi.replace('{n}', found[1] ?? '');
  }
  return english;
};

/** True when the table holds an entry for this exact English line or key. */
export const hasHindiFixedLine = (english: string): boolean => BY_EN.has(english);
