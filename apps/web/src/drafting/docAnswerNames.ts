// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerFreeTexts, docAnswerOf } from '@arzi/core/docAnswers';
import { promptMatterFreeTexts, toPromptMatter } from '@arzi/core/sections';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { compareForm, isCommonWord, personalContactRuns, suggestLowercaseNames, suggestNames } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { KNOWN_PUBLIC_PLACE_PHRASES, PUBLIC_PLACES, PUBLIC_BODY_ALSO_NAMES, isReadablePhrase, publicBodyWordAt, publicBodyAnchor, readablePhraseSpans } from '@arzi/core/publicBodies';
import { HINDI_COMMON_WORDS, isOrdinaryHindiWord, isOrdinaryWordAndName, isMostlyName } from '@arzi/core/hindiOrdinaryWords';
import { suggestHindiNames } from '../features/hindi/hindiNames';
import { hindiTitleNames, HINDI_FORUM_WORDS, HINDI_PLACES } from './hindiTitleNames';
import { citeMarks, malformedMarks } from '../features/sections/citeGuard';

// Words that name a statute or a forum, never a person. A capitalised run holding one stays in clear only when every
// other word of the run is a known statute, forum, place or court-paper word.
const LEGAL_WORDS: ReadonlySet<string> = new Set([
  'act', 'acts', 'code', 'codes', 'rule', 'rules', 'order', 'orders', 'section', 'sections', 'regulation',
  'regulations', 'schedule', 'article', 'tribunal', 'tribunals', 'court', 'courts', 'bench', 'judge', 'justice',
  'high', 'supreme', 'district', 'sessions', 'sanhita', 'adhiniyam', 'sahita',
]);
// Subject words that belong to a statute or a forum's name ("Negotiable Instruments", "Hindu Succession",
// "Bharatiya Nyaya Sanhita"). None of them is a common Indian first name or surname: "Sale", "Wills", "Raj"
// and "Bharat" are left out on purpose. "scc" and "online" keep an online report name ("SCC OnLine") readable:
// its two words name no person.
const STATUTE_FORUM_WORDS: ReadonlySet<string> = new Set(`
  negotiable instruments instrument succession hindu marriage marriages evidence contract contracts transfer
  property properties arbitration conciliation reconciliation mediation arbitral appellate
  consumer protection redressal motor accident accidents claims debts debt recovery limitation specific relief
  registration stamp stamps land acquisition rent control tenancy eviction letting lease leases
  industrial disputes dispute family labour revenue consolidation holdings ceiling surplus
  fragmentation boundaries bharatiya nyaya nagarik suraksha sanhita sakshya adhiniyam
  penal criminal procedure procedures civil goods partnership partnerships
  insolvency bankruptcy companies corporate trusts societies religious charitable endowments
  wakf waqf worship temples mosques endowment guardians guardianship adoption minority
  maintenance dowry prohibition prevention suppression corruption money laundering unlawful activities
  arms narcotic drugs psychotropic substances electricity regulatory
  securities exchange securitisation banking financial commercial maritime shipping admiralty
  telegraph telecom telecommunications intermediaries digital data cyber
  income tax taxes customs excise service services value added direct indirect
  lok adalat nyayalaya green vigilance competition disaster management
  unique identification tribunal tribunals forum forums commission commissions
  board boards council councils authority authorities statute statutes enactment enactments ordinance ordinances
  judicial judiciary
  bill bills constitution constitutional writ writs petition petitions appeal appeals revision revisions
  review reviews jurisdiction jurisdictions decree decrees execution injunction injunctions suit suits
  plaint plaints affidavit affidavits witness witnesses oath oaths summons warrant warrants
  bail bailable anticipatory compensation damages restitution interest costs fee fees
  litigation litigants practitioner practitioners advocate advocates legal
  statutory mandatory discretionary zamindari abolition reforms imposition essential commodities
  establishments shops planning housing public subordinate selection cooperative societies urban buildings
  employment wage wages bonus gratuity maternity pension provident workmen unions trade
  mines mining minerals environment forest wildlife pollution water safety factories
  children child juvenile welfare women domestic violence trafficking scheduled castes tribes
  transport vehicle vehicles road roads highways highway motor accident claims
  telegraph wireless broadcasting cable
  company law corporate affairs shareholders share shares capital prospectus
  possession forfeiture partition inheritance probate testamentary
  foreign exchange management minimum technology information security secrets sales wealth gift expenditure
  tariff duty duties cess excises food adulteration standards metrology plantations plantation equal remuneration
  relations unorganised social conservation efficiency biological diversity coastal tobacco cigarettes
  whistle blowers benami transactions transaction fugitive economic offenders offences offence merchant inland vessels
  presidency provincial small cause causes manual apartment ownership town amusements entertainments entertainment betting
  gambling canals flood wild life slaughter medicine medical homoeopathic ayurvedic healthcare mental married
  evacuee enemy explosive explosives dangerous immoral untouchability disabilities removal validation validating
  street vendors estate estates real contribution restraint dissolution divorce muslim mussalman parsi bonded abolition
  migrant workmen construction journalists newspaper employees agricultural laws lands encroachment moneylenders
  pawnbrokers improvement restriction preservation rural guarantee stock exchanges port ports dock labourers tramways
  irrigation embankment fisheries treasure trove inquiry elections election apprentices boilers factory
  sexual benefit benefits workers worker atomic energy zone zoning coast guard force electronic radio telegraphy backward
  classes presidential area development zila parishad cooperative operative sugar minor flood plain tree pure
  constabulary intermediate unani practitioners womens air army territorial border caste persons transgender
  seditious meetings habitual promotion working journalists wild birds hotel receipts scheduled districts colonisation
  forward regulation cadet corps building inquiry sea customs spices fund community stations city local trusts
  compulsory education amendment repeal repealing emblems improper defacement damage gangsters goondas
  valuation armed forces agency organisation resource victim scheme right rights atrocities emergency
  adoptions dehat scc online
`.trim().split(/\s+/u));
// Words that name a public body or an office. A run holding one of these stays in clear only when every word of the
// run is itself a public-body, office, place or court-paper word: "State Bank of India", "Board of Revenue" and
// "Central Board of Secondary Education" do, while "Ramesh Kelvar Trust" and "Sunita Dorawat Company" hold a
// person's name and are hidden and offered.
const ORGANISATION_WORDS: ReadonlySet<string> = new Set([
  'bank', 'banks', 'corporation', 'authority', 'government', 'govt', 'state', 'states', 'union', 'india', 'indian',
  'limited', 'ltd', 'liability', 'llp', 'company', 'co', 'pvt', 'commission', 'commissioner', 'board', 'council',
  'ministry', 'department', 'directorate', 'bureau', 'insurance', 'assurance', 'insurer', 'university', 'institute',
  'institution', 'committee', 'society', 'trust', 'municipal', 'municipality', 'panchayat', 'police',
  'pradhikaran', 'parishad', 'nigam', 'sangathan', 'organisation',
]);
export const LEGAL_OR_INSTITUTION_WORDS: ReadonlySet<string> = new Set([...LEGAL_WORDS, ...ORGANISATION_WORDS]);
// The states, cities, office words, bank and insurer names a public body's name may hold live in one shared list
// (@arzi/core/publicBodies), the same one the register mask reads, so the two paths cannot drift apart.
const normalWord = (word: string): string => word.toLowerCase().match(/[\p{L}\p{M}]+/gu)?.join('') ?? '';
// A word known to belong to a statute, a forum, a public body, a place or a court paper.
const knownRunWordAt = (words: readonly string[], index: number): boolean => {
  const word = words[index] ?? '';
  return word === '' || LEGAL_WORDS.has(word) || PAPER_WORDS.has(word) || ORGANISATION_WORDS.has(word)
    || STATUTE_FORUM_WORDS.has(word) || ALSO_NAMES.has(word) || publicBodyWordAt(words, index);
};
// Known words that are also everyday first names or surnames. Being on a list is not enough for these: "Justice
// Vikas Puri" is a person, while "Puri District Court" and "Bharatiya Nyaya Sanhita" are not.
// "Christian" and "Shiksha" are added here only: the register mask reads the shared list.
// "Dehat", "Nagar" and "Banks" are forum or body words too, but a Judge/Justice title in front of them names a
// person ("Judge Dehat District Court"): they stay possible surnames so the word before a forum head is masked.
const ALSO_NAMES: ReadonlySet<string> = new Set([...PUBLIC_BODY_ALSO_NAMES, 'christian', 'shiksha', 'dehat', 'nagar',
  'banks']);
const STATUTE_NAME_WORDS: ReadonlySet<string> = new Set(['sanhita', 'suraksha', 'sakshya', 'christian']);
const STATUTE_COMPANIONS: ReadonlySet<string> = new Set(['bharatiya', 'nyaya', 'nagarik', 'adhiniyam', 'marriage']);
const JUDGE_TITLES: ReadonlySet<string> = new Set(['justice', 'judge']);
/** True when the word at `index` may be a person's name: it is on no list, or it is on one but is a name as well and
 *  the words around it do not settle that it is a statute or a place. When in doubt it is a name. */
const nameWordAt = (words: readonly string[], index: number): boolean => {
  const word = words[index] ?? '';
  if (!knownRunWordAt(words, index)) return true;
  // "Nagar" and "Date" after a word that may be a name are its surname ("Ramesh Nagar", "Sunita Date").
  if ((word === 'nagar' || word === 'date') && index > 0) return nameWordAt(words, index - 1);
  if (!ALSO_NAMES.has(word)) return false;
  if (STATUTE_NAME_WORDS.has(word)) {
    // "Christian" is a surname too: only the bounded statute title "Christian Marriage Act" (with or without
    // "Indian") clears it, never the two words on their own.
    if (word === 'christian') return !(words.includes('marriage') && words.includes('act'));
    return !words.some((other) => STATUTE_COMPANIONS.has(other));
  }
  if (!PUBLIC_PLACES.has(word)) return true;
  // A place is read as one only beside a forum or paper word, with no other possible name next to it.
  const before = words[index - 1];
  const after = words[index + 1];
  const nameBeside = (at: number): boolean => {
    const other = words[at];
    return other !== undefined && (!knownRunWordAt(words, at) || ALSO_NAMES.has(other));
  };
  if (nameBeside(index - 1) || nameBeside(index + 1) || (before !== undefined && JUDGE_TITLES.has(before))) return true;
  const forumWord = (other: string | undefined): boolean =>
    other !== undefined && (LEGAL_WORDS.has(other) || PAPER_WORDS.has(other));
  return !(forumWord(after) || forumWord(before) || before === 'at' || before === 'of');
};
/** True when every word of the run belongs to a public body's name and at least one is an office word. A run
 *  of a place or brand beside a private-vehicle word ("Kota Trust", "Kanpur Bank") has no anchor and is a name. */
const publicOrganisationWords = (words: readonly string[]): boolean =>
  words.some((word) => ORGANISATION_WORDS.has(word))
  && words.every((word, index) => LEGAL_WORDS.has(word) || PAPER_WORDS.has(word) || publicBodyWordAt(words, index))
  && !words.some((word, index) => ALSO_NAMES.has(word) && ALSO_NAMES.has(words[index + 1] ?? '')
    && !(word === 'kotak' && words[index + 1] === 'mahindra'))
  && publicBodyAnchor(words);
/** True when a run holds a statute or forum subject word and every other word is a listed one, none of them a place
 *  or a word that is also a name: "Insurance Regulatory", "Limited Liability Partnership". Nobody is named by it. */
const plainTitleWords = (words: readonly string[]): boolean =>
  words.some((word) => STATUTE_FORUM_WORDS.has(word) && !ORGANISATION_WORDS.has(word))
  && words.every((word, index) => !ALSO_NAMES.has(word) && !PUBLIC_PLACES.has(word) && knownRunWordAt(words, index));
// A word added to PAPER_WORDS in this PR that is also a person's name after a title: "Mr Nazir", "Late Saket".
// The list keeps ordinary court prose readable; after a title the word is a name, as it was before the PR.
const TITLED_PAPER_WORDS: ReadonlySet<string> = new Set(`registry nazir mediator mediators bailiff bailiffs receiver
  receivers sadar saket awarded quashed ratified status quo prima facie`.trim().split(/\s+/u));
/** True when a run names or contains a statute, forum or public body rather than a person. */
export const isLegalOrInstitutionRun = (run: string): boolean => {
  const words = run.split(/\s+/u).map(normalWord).filter((word) => word !== '');
  if (words.length === 0) return false;
  if (KNOWN_PLACES.has(words.join(' '))) return true;
  if (isReadablePhrase(words)) return true;
  // An office word in the run sends the whole run to the stricter check for public bodies.
  if (words.some((word) => ORGANISATION_WORDS.has(word))) {
    return publicOrganisationWords(words) || plainTitleWords(words);
  }
  // Places and office words alone name no statute or forum: at least one legal word must be there.
  return words.some((word) => LEGAL_WORDS.has(word) || STATUTE_FORUM_WORDS.has(word))
    && words.every((_word, index) => !nameWordAt(words, index))
    && !(words.length > 1 && words.some((word) => TITLED_PAPER_WORDS.has(word)));
};
// States and cities written in two words, which the name check reads as a first name and a surname.
const KNOWN_PLACES: ReadonlySet<string> = KNOWN_PUBLIC_PLACE_PHRASES;
// Ordinary words of offices, posts and court papers. None of them is a first name or a surname, and a run stays in
// clear only when every word of it is here: "Show Cause Notice" does, "Hotel Manager Ramesh Verma" does not.
const PAPER_WORDS: ReadonlySet<string> = new Set(`aadhaar account accountant additional address administrative
  administration affidavit agreement allotment annexure annual appeal appellate appendix applicant application
  appointment arbitration arrears assistant attendance audit award bail basic block building card case cause
  central certificate charge charges chartered cheque chief circle circular civil claim clerk collector complaint
  compensation consumer contract copy counter criminal cyber date debt decree deed defence demand deputy designated
  director disciplinary dismissal division divisional domestic draft duty education electricity employee employees
  employment enforcement engineer enquiry estate evidence examination executive execution final finance financial first
  fund general gram gratuity ground grounds head health hearing house identity impugned income industrial information
  inquiry inspection inspector interim investigation joint junior labour land lease leave legal letter licence loan
  magistrate maintenance manager medical meeting memo memorandum minutes motor national notice notification number
  office officer official original passport pay payment pension permanent personal petition police possession post
  postal present presenting primary principal private property protection provident public purchase ration
  receipt record records recovery registered registrar registration regional rejoinder relief rent reply report return
  revenue revision sabha salary sanction school second secondary secretary senior service settlement show special
  speed staff stamp standing statement station statutory stay store sub subordinate suit superintendent supply survey
  suspension tax teacher technical tender tenancy termination title traffic transfer transport treasury under urban
  vehicle voter welfare witness work works writ written zonal class metropolitan fast track cbi`.trim().split(/\s+/u));
// Court post and court-room words that may also be a person's name: a run holding one of these next to an unknown
// capitalised name hides the word with the name, and a lone court post word after a forum hides as a name too.
const COURT_POST_WORDS: ReadonlySet<string> = new Set(['registry', 'nazir', 'mediator', 'mediators', 'bailiff',
  'bailiffs', 'receiver', 'receivers']);

// Words that end the name of an institution and are no surname. Nigam, Mill, Temple, Branch, Board and Trust are left
// out on purpose: "Sunita Nigam" is a person.
const INSTITUTION_ENDS: ReadonlySet<string> = new Set(['school', 'college', 'hospital', 'factory', 'hotel', 'vidyalaya']);

/**
 * True when a run reads as an institution, a known place or a term of court papers, and so names no person. Before an
 * institution word exactly one word may stand that is no paper word: "Zentapur Vidyalaya" and "Zentapur Civil
 * Hospital" are institutions, while "Sunita Verma Hospital" holds a full name and is hidden.
 */
export const isPlaceOrPaperRun = (run: string): boolean => {
  const words = run.trim().split(/\s+/u).map(normalWord).filter((word) => word !== '');
  if (words.length === 0) return false;
  if (KNOWN_PLACES.has(words.join(' '))) return true;
  const own = words.filter((word) => !PAPER_WORDS.has(word) && !INSTITUTION_ENDS.has(word));
  return own.length === 0 || (own.length === 1 && INSTITUTION_ENDS.has(words[words.length - 1] ?? ''));
};
// A Devanagari name before an English office word ("सरिता Trust") is not a two-word Hindi run, which is all
// suggestHindiNames offers; the name is still a person's name and is hidden. Ordinary Hindi words (प्रतिवादी, बनाम,
// प्रथम, चरण) name nobody, and nothing before a public body's own name is part of a name ("प्रतिवादी Union of India").
const HINDI_COMMON: ReadonlySet<string> = new Set(HINDI_COMMON_WORDS.map(compareForm));
const HINDI_BEFORE_OFFICE = new RegExp(
  `(\\p{Script=Devanagari}[\\p{Script=Devanagari}\\p{M}]*(?:\\s+\\p{Script=Devanagari}[\\p{Script=Devanagari}\\p{M}]*){0,3})`
  + `\\s+(?:${[...ORGANISATION_WORDS].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])`, 'giu');
const isHindiNameWord = (word: string): boolean =>
  HINDI_COMMON.has(compareForm(word)) === false
  && (isOrdinaryHindiWord(word) === false || isOrdinaryWordAndName(word));
// A Hindi name before an English forum run ("सरिता Delhi Jal Board", "सरिता High Court"): the forum words stand
// between the name and the office, so the office word alone is not next to the name.
const HINDI_BEFORE_EN_FORUM = new RegExp(
  `(\\p{Script=Devanagari}[\\p{Script=Devanagari}\\p{M}]*(?:\\s+\\p{Script=Devanagari}[\\p{Script=Devanagari}\\p{M}]*){0,3})`
  + `\\s+((?:\\p{Lu}[\\p{L}\\p{M}.]*)(?:\\s+\\p{Lu}[\\p{L}\\p{M}.]*){0,5})`, 'giu');
// Ordinary Hindi words of legal drafting that are also surnames or honorifics: they name no person before a forum.
const HINDI_LEGAL_WORDS: ReadonlySet<string> = new Set(`
  माननीय मान्यवर प्रकरण अधीन आदेश विद्वान सरकार न्यायालय न्यायमूर्ति न्यायाधीश अधिकारी अधिकार प्रधान महोदय महोदया
  श्री श्रीमती कुमारी डॉ प्रोफेसर वकील अधिवक्ता प्रार्थना निवेदन याचिकाकर्ता प्रतिवादी उत्तरदाता बनाम धारा अधिनियम
  नियम निर्णय जिला अदालत सुनवाई आवेदन अपील उक्त वादी प्रार्थी साक्षी स्वर्गीय साहब जी विधि नगर
`.trim().split(/\s+/u).map(compareForm));
const hindiBeforeOffice = (text: string): string[] => {
  const names: string[] = [];
  const collect = (group: string, legalGuard: ReadonlySet<string> | null = null): void => {
    const words = group.split(/\s+/u).filter((word) => word !== '');
    // A run ends at an ordinary word: only the pieces that are still plausible name words count.
    let run: string[] = [];
    const flushRun = (): void => {
      if (run.length > 0 && !(run.every(isOrdinaryWordAndName) && !run.some(isMostlyName))) names.push(run.join(' '));
      run = [];
    };
    for (const word of words) {
      if (isHindiNameWord(word) && (legalGuard === null || !legalGuard.has(compareForm(word)))) run.push(word);
      else flushRun();
    }
    flushRun();
  };
  for (const match of text.matchAll(HINDI_BEFORE_OFFICE)) collect(match[1] ?? '');
  for (const match of text.matchAll(HINDI_BEFORE_EN_FORUM)) {
    const english = (match[2] ?? '').trim();
    const englishWords = english.split(/\s+/u).map(normalWord).filter((word) => word !== '');
    // The greedy match also takes the English prose that follows the forum ("High Court today"). The forum is the
    // longest leading token-bounded prefix that reads as a known court/institution phrase; the prose after it is
    // not part of the test.
    let isForum = false;
    for (let end = englishWords.length; end >= 1; end -= 1) {
      const prefix = englishWords.slice(0, end);
      const officeWord = prefix.some((word) => LEGAL_WORDS.has(word) || STATUTE_FORUM_WORDS.has(word)
        || ORGANISATION_WORDS.has(word) || PAPER_WORDS.has(word));
      const phrase = prefix.join(' ');
      if (officeWord && (isLegalOrInstitutionRun(phrase) || isPlaceOrPaperRun(phrase))) { isForum = true; break; }
    }
    if (!isForum) continue;
    collect(match[1] ?? '', HINDI_LEGAL_WORDS);
  }
  return names;
};
// A single surname after a title or a post ("Justice Kelvar", "Dr Dorawat") is a name too, though a one-word run
// is never offered on its own. A word the lists know stays clear.
const TITLE_WORD = '(?:Shri|Shree|Sri|Smt|Shrimati|Srimati|Mr|Mrs|Ms|Miss|Dr|Prof|Justice|Judge|Adv|Advocate|Late'
  + '|Kumari|Km|shri|smt|sri|mr|mrs|ms|dr|prof|justice|judge|adv|advocate|late|kumari|km)';
// A private role ("its proprietor", "the partner") stands before a single surname as a title does ("its proprietor
// Dravell, Board"): the role word alone is not a title, so it is named here and never read as a judicial title.
const PRIVATE_ROLE_WORD = '(?:its[ \\t]+|the[ \\t]+)?(?:proprietor|partner|director|secretary|karta|guardian|manager)';
const PRIVATE_ROLE_ONLY = new RegExp(`^${PRIVATE_ROLE_WORD}$`, 'u');
// Round 5 ruling: back to main's four words (the first word plus at most three), so a long sentence after a title is
// not taken into its name. A full stop after Advocate, Judge or Justice ends the title phrase.
const ADVOCATE_STOPS: ReadonlySet<string> = new Set(['advocate', 'judge', 'justice']);
const SINGLE_AFTER_TITLE = new RegExp(
  `(?<![\\p{L}\\p{M}])(${TITLE_WORD}|${PRIVATE_ROLE_WORD})\\.?[ \\t]+(\\p{Lu}[\\p{L}\\p{M}]*)((?:[ \\t]+\\p{Lu}[\\p{L}\\p{M}]*){0,3})`, 'gu');
// Only a judicial title (Judge, Justice, Principal Judge, Chief Justice...) lets a following forum phrase stay in
// clear. Dr, Mr, Smt and the private roles (widow of, son of...) never do: "Dr Daniel Board", "son of Grace Council".
const JUDICIAL_TITLE_WORDS: ReadonlySet<string> = new Set(['judge', 'justice']);
const isJudicialTitle = (title: string): boolean => JUDICIAL_TITLE_WORDS.has(normalWord(title));
// A word standing before a run that names the run as a person: a title or a relation word is evidence even when the
// name itself is also a public-body, statute or forum alias ("Mr Rera", "Judge Dehat", "Justice Nagar Nigam").
// A role word governs the person named after it ("through its proprietor, Rera", "Its proprietor Rera testified."):
// the name is a person even when it is one word or a public body's alias, and a comma may stand between them.
const ROLE_WORDS: readonly string[] = ['proprietor', 'proprietors', 'proprietress', 'partner', 'partners', 'director',
  'directors', 'manager', 'managers', 'secretary', 'secretaries', 'guardian', 'guardians', 'karta', 'kartas',
  'attorney', 'attorneys', 'signatory', 'signatories', 'holder', 'holders', 'trustee', 'trustees', 'executor',
  'executors', 'administrator', 'administrators', 'receiver', 'receivers', 'assignee', 'assignees', 'nominee',
  'nominees', 'agent', 'agents', 'representative', 'representatives'];
const ROLE_WORD_SET: ReadonlySet<string> = new Set(ROLE_WORDS);
const ROLE_TITLE = ROLE_WORDS.map((word) => `${word[0]!.toUpperCase()}${word.slice(1)}|${word}`).join('|');
const TITLE_BEFORE = new RegExp(
  // The title or role is captured: a judicial title is told apart from Mr, Dr or a private role. A comma may stand
  // between a role and the name ("through its proprietor, Rera").
  `(?<![\\p{L}\\p{M}])(${TITLE_WORD}|${ROLE_TITLE}|its\\s+proprietor|its\\s+partner|through\\s+its|son\\s+of`
  + '|daughter\\s+of|wife\\s+of|husband\\s+of|widow\\s+of|father\\s+of|mother\\s+of|s\\/o|w\\/o|d\\/o)\\.?,?[ \\t]+$', 'iu');
// A court or forum follows a Judge/Justice title as often as a person's name does ("Principal Judge Family Court
// Agra", "Judge Motor Accident Claims Tribunal"). A phrase with one of these head words, every word known and none
// also a name, is the forum and no person. The head word list is the court/forum vocabulary of the lists above.
const FORUM_HEAD_WORDS: ReadonlySet<string> = new Set([
  'court', 'courts', 'tribunal', 'tribunals', 'forum', 'forums', 'commission', 'commissions',
  'nyayalaya', 'nyayalayas', 'adalat', 'adalats', 'board', 'boards', 'council', 'councils',
  'authority', 'authorities', 'cbi',
]);
// Words that may stand between a judicial title and the forum head, so the whole phrase is the court. A word outside
// this list and outside place names ("Nagar", "Banks", "Dehat") is a possible surname and stays hidden.
const FORUM_DESIGNATION_WORDS: ReadonlySet<string> = new Set(`
  family commercial district sessions session motor accident accidents claims claim cause causes small fast track
  consumer labour rent control debts debt recovery state revenue lok adalat gram nyayalaya principal additional
  civil senior division high supreme appellate redressal disputes dispute permanent national central metropolitan
  city mofussil subordinate judicial magisterial juvenile women children industrial service railway customs excise
  income tax sales original writ special designated revisional revision execution election elections cooperative
  armed forces of the at in for and
`.trim().split(/\s+/u));
const designationWordAt = (words: readonly string[], index: number): boolean => {
  const word = words[index] ?? '';
  if (!FORUM_DESIGNATION_WORDS.has(word)) return false;
  // "Small" is a designation only in the phrase "Small Causes" / "Small Cause"; alone before a forum head it may be a
  // surname ("Justice Small High Court"). "Sales" is a designation only before "Tax" ("Sales Tax Tribunal"); alone it
  // may be a surname ("Judge Kelvar Sales Tribunal"), so it stays inside the masked name.
  if (word === 'small') return words[index + 1] === 'cause' || words[index + 1] === 'causes';
  if (word === 'sales') return words[index + 1] === 'tax';
  return true;
};
const isForumPhraseWords = (words: readonly string[]): boolean => {
  if (words.length === 0) return false;
  if (!words.some((word) => FORUM_HEAD_WORDS.has(word))) return false;
  if (words.some((word, index) => ALSO_NAMES.has(word) || !knownRunWordAt(words, index))) return false;
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? '';
    if (FORUM_HEAD_WORDS.has(word) || PUBLIC_PLACES.has(word)) continue;
    if (!designationWordAt(words, index)) return false;
  }
  const phrase = words.join(' ');
  return isLegalOrInstitutionRun(phrase) || isPlaceOrPaperRun(phrase);
};
// "the late January rains", "Late Monday": a month or a day after "late" is no name.
const CALENDAR_WORDS: ReadonlySet<string> = new Set(`january february march april may june july august september october
  november december monday tuesday wednesday thursday friday saturday sunday`.trim().split(/\s+/u));
// Words that are verbs or ordinary prose after a lower-case judicial title, never a name before the forum.
const LOWER_NAME_STOP: ReadonlySet<string> = new Set(`heard met signed said stated submitted filed appeared passed
  made gave took went came held saw told asked sent served noted found considered allowed dismissed rejected directed
  ordered observed recorded decided fixed posted listed put read sat had has have been being adjourned reserved
  dismissed transferred returned remanded`.trim().split(/\s+/u));
const LOWER_TITLE_NAME = /(?<![\p{L}\p{M}])(?:judge|justice)\.?[\s,]+((?:[a-z][a-z'-]*)(?:[\s,]+[a-z][a-z'-]*){0,5})/gu;
// A lower-case judicial title and lower-case name before a forum phrase ("judge orvek family court"): the name is
// hidden and the forum stays in clear.
const lowerTitleNames = (text: string): string[] => {
  const found: string[] = [];
  const nameWord = (word: string, earlier: readonly string[]): boolean => {
    if (word.length < 2 || CALENDAR_WORDS.has(word) || isCommonWord(word) || LOWER_NAME_STOP.has(word)) return false;
    if (!LEGAL_WORDS.has(word) && !PAPER_WORDS.has(word) && !STATUTE_FORUM_WORDS.has(word)
      && !ORGANISATION_WORDS.has(word) && !FORUM_DESIGNATION_WORDS.has(word) && !FORUM_HEAD_WORDS.has(word)) return true;
    // Title or name evidence beats the stop list: a court-paper word right after a name word ("kelvar nazir") is
    // part of the name, not a court post word that ends it.
    return PAPER_WORDS.has(word) && earlier.some((previous) => nameWord(previous, []));
  };
  for (const match of text.matchAll(LOWER_TITLE_NAME)) {
    const tokens = (match[1] ?? '').split(/[\s,]+/u).filter((token) => token !== '');
    if (tokens.length < 2) continue;
    for (let start = 1; start < tokens.length; start += 1) {
      if (!tokens.slice(0, start).every((token, index, prefix) => nameWord(token, prefix.slice(0, index)))) continue;
      const rest = tokens.slice(start);
      let matched = false;
      for (let end = 1; end <= rest.length; end += 1) {
        if (!isForumPhraseWords(rest.slice(0, end))) continue;
        const name = tokens.slice(0, start).join(' ');
        found.push(name);
        // Each word of a multi-word name is hidden on its own too, so a later bare mention ("nazir") is hidden.
        if (start > 1) found.push(...tokens.slice(0, start));
        matched = true;
        break;
      }
      if (matched) break;
    }
  }
  return found;
};
const titleSingleNames = (text: string): string[] => {
  const found: string[] = [];
  const notPersonWord = (key: string): boolean => CALENDAR_WORDS.has(key)
    || LEGAL_WORDS.has(key) || PAPER_WORDS.has(key);
  for (const match of text.matchAll(SINGLE_AFTER_TITLE)) {
    let word = match[2] ?? '';
    let rest = (match[3] ?? '').trim().split(/\s+/u).filter((part) => part !== '');
    const title = match[1] ?? '';
    // Round 5 ruling: a role word takes no abbreviation stop. "a manager. Her services" ends a sentence after the
    // role; the capitalised word after the stop is no name it governs.
    if (PRIVATE_ROLE_ONLY.test(title) && text[(match.index ?? 0) + title.length] === '.') continue;
    // Round 5 ruling: a full stop after Advocate, Judge or Justice ends the phrase. Only a single name word right
    // after it may still be hidden (main hides "Justice. Kelvar"); an ordinary word such as IT starts no name.
    if (ADVOCATE_STOPS.has(normalWord(title)) && text[(match.index ?? 0) + title.length] === '.') {
      if (isCommonWord(normalWord(word))) continue;
      rest = [];
    }
    const judicial = isJudicialTitle(title);
    // A known forum phrase right after a judicial title ("Judge Family Court Agra", "Judge Motor Accident Claims
    // Tribunal") is the court, not a person's name. Dr/Mr/Smt and a private role never get the forum exception.
    const allTokens = [word, ...rest];
    const allKeys = allTokens.map(normalWord).filter((key) => key !== '');
    let forumEnd = judicial && isForumPhraseWords(allKeys) ? allKeys.length : 0;
    if (judicial && forumEnd === 0) {
      for (let end = allKeys.length - 1; end >= 1; end -= 1) {
        if (isForumPhraseWords(allKeys.slice(0, end))) { forumEnd = end; break; }
      }
    }
    if (forumEnd > 0) {
      const leftover = allKeys.slice(forumEnd);
      if (leftover.length === 0 || leftover.every((key, index) => !TITLED_PAPER_WORDS.has(key) && (PUBLIC_PLACES.has(key)
        || publicBodyWordAt(leftover, index) || LEGAL_WORDS.has(key) || PAPER_WORDS.has(key)
        || ORGANISATION_WORDS.has(key)))) continue;
    }
    // The capitalised words after the title are the person's name, even when they equal an alias ("Nagar Nigam").
    // A legal word that is no alias ("High Court") ends the name. After a judicial title a forum suffix ("Family
    // Court" in "Judge Nagar Family Court") ends it too, so only the word before the forum is masked. A place word
    // right before the forum is part of the name ("Judge Kelvar Patna Family Court" hides Kelvar Patna).
    let suffixStart = -1;
    if (judicial && forumEnd === 0) {
      for (let start = 1; start < allKeys.length; start += 1) {
        if (PUBLIC_PLACES.has(allKeys[start] ?? '')) continue;
        if (isForumPhraseWords(allKeys.slice(start))) { suffixStart = start; break; }
      }
    }
    const nameRest = suffixStart > 0 ? rest.slice(0, suffixStart - 1) : rest;
    const parts = [word];
    for (const next of nameRest) {
      const nextKey = normalWord(next);
      // Title or name evidence beats the stop list: a court-paper word after the name word ("Kelvar Nazir") stays
      // inside the name. A legal word ("High Court") still ends it.
      if (notPersonWord(nextKey) && !PAPER_WORDS.has(nextKey)) break;
      parts.push(next);
    }
    word = parts.join(' ');
    const key = normalWord(word);
    if (key === '' || CALENDAR_WORDS.has(key)) continue;
    const partsKeys = parts.map(normalWord);
    // A title word that names an office or a paper word ("Justice Board" in "Juvenile Justice Board", "Judge CBI")
    // is no person; an alias word ("Dehat", "Nagar Nigam"), the surname Nagar ("Justice Nagar") or a wholly unlisted
    // name still is.
    const aliasWord = partsKeys.some((partKey) => ALSO_NAMES.has(partKey) || partKey === 'nagar'
      || (STATUTE_FORUM_WORDS.has(partKey) && !LEGAL_WORDS.has(partKey) && !PAPER_WORDS.has(partKey)
        && !ORGANISATION_WORDS.has(partKey)));
    const allNew = partsKeys.every((partKey, index) => !knownRunWordAt(partsKeys, index));
    // Trimming a recognised forum suffix ("Family Court" in "Justice Will West Family Court") only shortens the
    // masked span: the words before the suffix are always a name candidate and stay hidden, even when they are
    // listed words ("Will West"). A whole forum phrase after the title was already cleared above.
    // A name after a title that has no trailing forum stays a name even when a word of it is a listed body word
    // ("Justice Will West heard it", "Judge Senior Orvek heard it", "Dr Daniel Board signed it").
    const mixedKnownName = parts.length > 1
      && partsKeys.some((partKey, index) => !knownRunWordAt(partsKeys, index));
    const titledPaperName = partsKeys.some((partKey) => TITLED_PAPER_WORDS.has(partKey));
    if (suffixStart <= 0 && !aliasWord && !allNew && !mixedKnownName && !titledPaperName) continue;
    found.push(word);
    // Each word of a multi-word name is hidden on its own too, so a later standalone mention ("Kelvar", "Sales"
    // or "Board" after "Judge Kelvar Sales Tribunal" / "Dr Daniel Board") is hidden as well. A place word is not
    // registered alone: a later "Judge Family Court Agra" keeps its place name readable.
    if (parts.length > 1) {
      // A place word that is part of the forum phrase ("Family Court Agra") stays readable; a place word before
      // the surname of a titled name ("Judge Agra Quillon Family Court") is the person's own name and is hidden.
      const forumPart = (index: number): boolean => {
        for (let start = 0; start < index; start += 1) {
          if (isForumPhraseWords(partsKeys.slice(start, index + 1))) return true;
        }
        return false;
      };
      for (let index = 0; index < parts.length; index += 1) {
        const partKey = partsKeys[index] ?? '';
        if (partKey === '') continue;
        if (PUBLIC_PLACES.has(partKey) && forumPart(index)) continue;
        if (FORUM_HEAD_WORDS.has(partKey) && index !== parts.length - 1) continue;
        found.push(parts[index] ?? '');
      }
    }
  }
  return found;
};
// Words that stand in ordinary lower-case prose after a forum or a role and name nobody.
const LOWER_PROSE: ReadonlySet<string> = new Set(`
  rose rises sat sits met meets adjourned convened reconvened assembled resumed reserved pronounced delivered
  today tomorrow yesterday signed executed verified deposed affirmed testified attended appeared filed pending allowed
  dismissed rejected submitted recorded stated observed held directed ordered noted passed issued granted declined
  restrained considered found decided opined framed took heard along besides beside between among within outside
  inside across beyond during till until than then accordingly further furthermore whereas provided except save apart
  together following preceding earlier later now thus hence therefore premises applicant applicant petitioner
  respondent respondents plaintiff defendant deceased deponent complainant accused witness advocate counsel court
  application affidavit petition appeal matter case suit order notice undersigned parties above below herein hereby
  thereof thereon thereto hereinbefore hereinafter aforesaid aforementioned said same both each other one two three
  replied reply replies meet meets met apply applies applied stand stands stood lie lies lay exist exists existed
  come comes came go goes went do does did done say says said claim claims claimed pray prays prayed seek seeks
  sought hold holds take takes taken make makes made give gives given get gets got file files serve serves served
  receive receives received issue issues pass passes dismiss dismisses allow allows reject rejects accept accepts
  decide decides direct directs note notes observe observes hear hears state states submit submits record records
  read reads run runs work works function functions operate operates remain remains remained continue continues
  continued pending heard sitting dated bears bear mention mentions mentioned state states file filed lie live lives
  residing lives carry carries carried pay pays paid charge charges charged deposit deposits deposited
  name names named naming agree agrees agreed disagree consider considers
  firm firms appointed appoint ad litem awarded status quo prima facie quashed ratified
  son sons daughter daughters wife wives husband husbands widow widows father father mother mothers of
`.trim().split(/\s+/u));
// A word token of a text with its position, used to read a forum or role phrase and the name it governs.
interface TextToken { text: string; word: string; start: number; end: number }
const TEXT_TOKEN = /[\p{L}\p{M}]+/gu;
const tokensOf = (text: string): TextToken[] => [...text.matchAll(TEXT_TOKEN)].flatMap((match) => {
  const word = normalWord(match[0]);
  if (word === '') return [];
  const start = match.index ?? 0;
  return [{ text: match[0], word, start, end: start + match[0].length }];
});
const isNameToken = (token: TextToken, words: readonly string[], index: number,
  initial: boolean = false, allowCourtPosts: boolean = false): boolean => {
  if (/^\p{Ll}/u.test(token.text)) {
    if ((token.word.length < 2 && !initial) || isCommonWord(token.word) || LOWER_PROSE.has(token.word)) return false;
  } else if (/^\p{Lu}/u.test(token.text)) {
    if (isCommonWord(token.word) && !ALSO_NAMES.has(token.word)) return false;
  } else if (/\p{Script=Devanagari}/u.test(token.text)) {
    if (!isHindiNameWord(token.text)) return false;
  } else {
    return false;
  }
  // A court post word after a forum ("High Court Nazir signed") may be a person's name: when a forum governs
  // the run it is read as the name too.
  if (allowCourtPosts && /^\p{Lu}/u.test(token.text) && COURT_POST_WORDS.has(token.word)) return true;
  return nameWordAt(words, index);
};
// The run of up to `limit` words that may be a person's name starting at `from`, with the text's own spacing
// and the dots of initials. Stops at a known word, ordinary prose or punctuation.
const nameSpanFrom = (text: string, tokens: readonly TextToken[], from: number, limit: number,
  allowCourtPosts: boolean = false): TextToken[] => {
  const span: TextToken[] = [];
  for (let index = from; index < tokens.length && span.length < limit; index += 1) {
    const token = tokens[index]!;
    if (span.length > 0) {
      const previous = span[span.length - 1]!;
      const gap = text.slice(previous.end, token.start);
      if (!/^[ \t]+$/u.test(gap)
        && !(previous.text.length === 1 && /^\.[ \t]+$/u.test(gap))) break;
    }
    // A role word ("karta", "proprietor") is no part of a name: it governs the name after it, read on its own.
    if (ROLE_WORD_SET.has(token.word)) break;
    const words = [...span.map((part) => part.word), token.word];
    const initial = token.text.length === 1 && text.startsWith('.', token.end);
    if (!isNameToken(token, words, words.length - 1, initial, allowCourtPosts)) break;
    span.push(token);
  }
  return span;
};
// Round 5 ruling: a lower-case word after a forum or a role is a name only when a title, a registered name or a name
// already found in the text supports it. No verb list decides it.
interface LowerSupport { words: ReadonlySet<string>; keys: ReadonlySet<string>; hidden: ReadonlySet<string> }
const isAllCapsToken = (token: TextToken): boolean => /\p{Lu}/u.test(token.text)
  && token.text === token.text.toUpperCase() && token.text !== token.text.toLowerCase();
// Titles and relation words support a lower-case name; a role word is not a title ("The partner refused." stays
// prose).
const SUPPORT_TITLE_BEFORE = new RegExp(
  `(?<![\\p{L}\\p{M}])(${TITLE_WORD}|son\\s+of|daughter\\s+of|wife\\s+of|husband\\s+of|widow\\s+of|father\\s+of`
  + '|mother\\s+of|s\\/o|w\\/o|d\\/o)\\.?,?[ \\t]+$', 'iu');
const titleBeforeToken = (text: string, token: TextToken): boolean => {
  const from = Math.max(0, token.start - 80);
  const before = (from > 0 ? text[from - 1] ?? '' : '') + text.slice(from, token.start);
  return SUPPORT_TITLE_BEFORE.test(before);
};
const supportsLowerName = (text: string, tokens: readonly TextToken[], index: number,
  support: LowerSupport): boolean => {
  const token = tokens[index];
  if (token === undefined) return false;
  if (support.words.has(token.word) || support.hidden.has(token.word)) return true;
  const words = tokens.slice(index, index + 4).map((part) => part.word);
  for (let end = 1; end <= words.length; end += 1) {
    const key = words.slice(0, end).join(' ');
    if (support.keys.has(key) || support.hidden.has(key)) return true;
  }
  return titleBeforeToken(text, token);
};
// Round 5 ruling: a name that starts with a capital ends before the first word in small letters ("Receiver Nazir
// sign it"): with no verb list, the case change is the boundary. A name typed all in small letters keeps only the
// words its support names ("receiver kumar sign it" keeps "kumar" when Kumar is registered).
const capitalSpan = (span: readonly TextToken[], support?: LowerSupport): TextToken[] => {
  const first = span[0];
  if (first === undefined) return [];
  if (/^\p{Ll}/u.test(first.text)) {
    if (support === undefined) return [...span];
    const known = (part: TextToken): boolean => support.words.has(part.word) || support.hidden.has(part.word);
    const cut = span.findIndex((part, index) => index > 0 && !known(part));
    return cut === -1 ? [...span] : span.slice(0, cut);
  }
  const cut = span.findIndex((part, index) => index > 0 && /^\p{Ll}/u.test(part.text));
  return cut === -1 ? [...span] : span.slice(0, cut);
};
// A forum name of two to six words followed by a person name ("Real Estate Regulatory Authority Dravin Qorrel"):
// the forum is a known phrase, so the words after it are read as the name and hidden, even a single word or one
// the five-word name suggester cut off.
const forumThenNames = (text: string, tokens: readonly TextToken[], support: LowerSupport): string[] => {
  const names: string[] = [];
  const connectors = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'from', 'with', 'under',
    'over', 'into', 'upon', 'a', 'an']);
  // Only a phrase with a court or forum head word may govern a following name: a random pair of legal words in
  // ordinary drafting ("order records", "costs paid") is no forum.
  const forumHeads = new Set([...FORUM_HEAD_WORDS, 'judge', 'judges', 'magistrate', 'magistrates', 'bench', 'benches']);
  const joined = (from: number, to: number): boolean => {
    for (let index = from + 1; index <= to; index += 1) {
      if (!/^[ \t]+$/u.test(text.slice(tokens[index - 1]!.end, tokens[index]!.start))) return false;
    }
    return true;
  };
  for (let start = 0; start < tokens.length; start += 1) {
    let forumEnd = -1;
    for (let length = 2; length <= 7 && start + length <= tokens.length; length += 1) {
      const end = start + length;
      if (!joined(start, end - 1)) break;
      const words = tokens.slice(start, end).map((token) => token.word);
      const lastWord = words[words.length - 1] ?? '';
      if (connectors.has(lastWord)) continue;
      // A court post word after the head is no part of the forum name: it may be the person's name.
      if (COURT_POST_WORDS.has(lastWord) && !forumHeads.has(lastWord)) continue;
      if (!words.some((word) => forumHeads.has(word))) continue;
      const phrase = words.join(' ');
      if (isReadablePhrase(words) || isLegalOrInstitutionRun(phrase) || isPlaceOrPaperRun(phrase)) forumEnd = end;
    }
    if (forumEnd === -1 || forumEnd >= tokens.length) continue;
    const lastForum = tokens[forumEnd - 1]!;
    const first = tokens[forumEnd]!;
    // A comma or colon ends the forum phrase: the name after it is read as its own phrase. A word of the forum
    // never reaches across the punctuation (joined stops at it above).
    if (!/^[ \t]*[,:]?[ \t]+$/u.test(text.slice(lastForum.end, first.start))) continue;
    // Round 5 ruling: a lower-case word after a forum needs support (a title, a registered name or a name already
    // found in the text). A forum typed all in small letters keeps its names, as before: hiding that much is safe.
    if (/^\p{Ll}/u.test(first.text)) {
      const lowerForum = tokens.slice(start, forumEnd).every((token) => !/\p{Lu}/u.test(token.text));
      if (!lowerForum && !supportsLowerName(text, tokens, forumEnd, support)) continue;
    }
    const span = capitalSpan(nameSpanFrom(text, tokens, forumEnd, 4, true));
    if (span.length === 0) continue;
    // A single all-capitals word after a forum is an ordinary word in a capitals sentence ("THE BOARD MET.") unless
    // it is supported: a full name of two or more words still hides whole.
    if (span.length === 1 && isAllCapsToken(span[0]!) && !supportsLowerName(text, tokens, forumEnd, support)) continue;
    names.push(text.slice(span[0]!.start, span[span.length - 1]!.end));
  }
  return names;
};
// A role word followed by the person it governs ("through its proprietor, Rera", "Its proprietor Rera testified."):
// the word after the role is the name even when it is one word, also a forum alias, or in small letters.
const roleThenNames = (text: string, tokens: readonly TextToken[], support: LowerSupport): string[] => {
  const names: string[] = [];
  for (let index = 0; index + 1 < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (!ROLE_WORD_SET.has(token.word)) continue;
    const next = tokens[index + 1]!;
    if (!/^[ \t]*,?[ \t]+$/u.test(text.slice(token.end, next.start))) continue;
    const span = capitalSpan(nameSpanFrom(text, tokens, index + 1, 4), support);
    if (span.length === 0) continue;
    // Round 5 ruling: a lower-case word after a role needs support (a title, a registered name or a name already
    // found in the text); a single all-capitals word needs support too.
    const firstPart = span[0]!;
    if (/^\p{Ll}/u.test(firstPart.text) && !supportsLowerName(text, tokens, index + 1, support)) continue;
    if (span.length === 1 && isAllCapsToken(firstPart) && !supportsLowerName(text, tokens, index + 1, support)) {
      continue;
    }
    const keys = span.map((part) => part.word);
    const aliasWord = keys.some((key) => ALSO_NAMES.has(key)
      || (STATUTE_FORUM_WORDS.has(key) && !LEGAL_WORDS.has(key) && !PAPER_WORDS.has(key)
        && !ORGANISATION_WORDS.has(key)));
    const allNew = keys.every((key, at) => !knownRunWordAt(keys, at));
    if (!aliasWord && !allNew) continue;
    if (isForumPhraseWords(keys)) continue;
    if (keys.some((key) => CALENDAR_WORDS.has(key))) continue;
    names.push(text.slice(span[0]!.start, span[span.length - 1]!.end));
  }
  return names;
};
// A trailing name block in a run the five-word suggester cut short: the words after the run that continue the name
// ("... Ramesh" followed by "Kelvar") are taken from the text, with initials and spacing kept.
const extendedTrailingBlock = (text: string, run: string, runTokens: readonly string[],
  first: number, block: string): string[] => {
  const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const found = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'gu'))];
  if (found.length === 0) return [block];
  const names: string[] = [];
  const blockTokens = runTokens.slice(first);
  for (const match of found) {
    const at = match.index ?? 0;
    const end = at + match[0].length;
    const blockStart = at + (run.length - block.length);
    let lastEnd = end;
    let prev = blockTokens[blockTokens.length - 1] ?? '';
    let words = blockTokens.map(normalWord).filter((word) => word !== '');
    while (words.length < 4) {
      const gap = /^(\.?)([ \t]+)(\p{L}[\p{L}\p{M}]*)/u.exec(text.slice(lastEnd));
      if (gap === null) break;
      if (gap[1] === '.' && !/^\p{L}$/u.test(prev)) break;
      const raw = gap[3] ?? '';
      const word = normalWord(raw);
      const nextWords = [...words, word];
      const initial = raw.length === 1 && text.startsWith('.', lastEnd + gap[0].length);
      if (word === '' || !isNameToken({ text: raw, word, start: 0, end: raw.length },
        nextWords, nextWords.length - 1, initial)) break;
      lastEnd += gap[0].length;
      prev = raw;
      words = nextWords;
    }
    names.push(text.slice(blockStart, lastEnd));
  }
  return names;
};
// A Hindi run ending in a place word that stands directly before a Hindi forum word ("क़िल्वर आगरा" in
// "... क़िल्वर आगरा जिला न्यायालय"): the place belongs to the forum and stays readable with it, so the run is cut
// before the place. When the text pairs the run with no forum, the run is left whole.
const stripHindiPlaceBeforeForum = (text: string, run: string): string => {
  const tokens = run.trim().split(/\s+/u).filter((token) => token !== '');
  if (tokens.length === 0) return '';
  const keys = tokens.map(compareForm);
  // A place word followed by a Hindi forum word inside the run cuts the run there ("... आगरा पारिवारिक").
  for (let index = 0; index + 1 < tokens.length; index += 1) {
    if (!HINDI_PLACES.has(keys[index] ?? '') || !HINDI_FORUM_WORDS.has(keys[index + 1] ?? '')) continue;
    let cut = index;
    while (cut > 0 && HINDI_PLACES.has(keys[cut - 1] ?? '')) cut -= 1;
    return tokens.slice(0, cut).join(' ');
  }
  const last = keys[keys.length - 1] ?? '';
  if (!HINDI_PLACES.has(last)) return run;
  // The suggestion may stop at the place word; in the text each occurrence must be followed by a Hindi forum word.
  const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
  const found = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'gu'))];
  if (found.length === 0) return run;
  const forumAfter = found.every((match) => {
    const after = text.slice((match.index ?? 0) + match[0].length);
    const next = /^[ \t\u00a0]+([\p{Script=Devanagari}\p{M}]+)/u.exec(after);
    return next !== null && HINDI_FORUM_WORDS.has(compareForm(next[1] ?? ''));
  });
  if (!forumAfter) return run;
  let cut = tokens.length - 1;
  while (cut > 0 && HINDI_PLACES.has(keys[cut - 1] ?? '')) cut -= 1;
  return tokens.slice(0, cut).join(' ');
};
// The runs of person names, the legal and institutional phrases left in clear. A run with a legal word stays clear
// only when every word is known; when only the unknown words stand together at one end, just those are hidden
// ("Justice" stays, "Ramesh Kelvar" is hidden). A following legal word clears only the run that belongs to the
// same phrase, on the same line, written with a capital letter, and only when every word of the run is known.
const personNameRuns = (text: string, registeredKeys: ReadonlySet<string> = new Set()): string[] => {
  const registeredWords = new Set<string>();
  for (const key of registeredKeys) for (const word of key.split(' ')) if (word !== '') registeredWords.add(word);
  const registeredNameAt = (words: readonly string[], start: number): boolean => {
    for (let end = start + 1; end <= words.length; end += 1) {
      if (registeredKeys.has(words.slice(start, end).join(' '))) return true;
    }
    return false;
  };
  const tokens = tokensOf(text);
  // Lower-case titled names are trusted keys as well, so a later bare lower-case mention ("nazir") stays hidden.
  const titleRuns = [...titleSingleNames(text), ...lowerTitleNames(text)];
  const titleKeys = new Set(titleRuns.map(normalWord));
  const priorRuns = [...suggestNames(text), ...suggestLowercaseNames(text), ...suggestHindiNames(text),
    ...hindiBeforeOffice(text), ...hindiTitleNames(text), ...titleRuns];
  // A name supported by a title, the register or a name already found in the text may stand lower case after a
  // forum or a role (round 5 ruling); the other suggester runs are the names already hidden.
  const hiddenKeys = new Set<string>();
  for (const run of priorRuns) {
    for (const key of [normalWord(run), ...run.split(/\s+/u).map(normalWord)]) {
      if (key !== '') hiddenKeys.add(key);
    }
  }
  const support: LowerSupport = { words: registeredWords, keys: registeredKeys, hidden: hiddenKeys };
  const runs = [...priorRuns, ...forumThenNames(text, tokens, support), ...roleThenNames(text, tokens, support)];
  const followedByLegal = (run: string): boolean => {
    const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const runTokens = run.trim().split(/\s+/u).filter((token) => token !== '');
    const runWords = runTokens.map(normalWord);
    const phraseRun = runWords.length > 0 && runWords.every((word, index) =>
      word !== '' && !nameWordAt(runWords, index) && (LEGAL_WORDS.has(word) || STATUTE_FORUM_WORDS.has(word) || PAPER_WORDS.has(word)));
    const hasOrganisation = runWords.some((word) => ORGANISATION_WORDS.has(word));
    const statuteTitle = plainTitleWords(runWords);
    const occurrences = [...text.matchAll(new RegExp(
      `(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'gu'))];
    if (occurrences.length === 0) return false;
    return occurrences.every((match) => {
      const after = text.slice((match.index ?? 0) + match[0].length);
      const next = /^( +)(\p{L}[\p{L}\p{M}]*)/u.exec(after);
      if (next === null) return false;
      const rawNext = next[2] ?? '';
      const nextWord = normalWord(rawNext);
      if (nextWord === '' || !/^\p{Lu}/u.test(rawNext)) return false;
      if (LEGAL_WORDS.has(nextWord) && phraseRun && !hasOrganisation) return true;
      // "Limited Liability Partnership" before "Act": office words in a statute's title, with no place or name in it.
      if ((nextWord === 'act' || nextWord === 'rules') && statuteTitle) return true;
      return ORGANISATION_WORDS.has(nextWord) && publicOrganisationWords(runWords);
    });
  };
  const outcomes: string[] = [];
  const protectedSpans = readablePhraseSpans(text);
  const insideReadable = (run: string): boolean => {
    if (protectedSpans.length === 0) return false;
    const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const found = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'gu'))];
    return found.length > 0 && found.every((match) => {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      return protectedSpans.some(([from, to]) => start >= from && end <= to);
    });
  };
  const titleBeforeKind = (run: string): 'judicial' | 'other' | null => {
    const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const found = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'gu'))];
    const runKeys = run.trim().split(/\s+/u).map(normalWord).filter((key) => key !== '');
    let allJudicial = true;
    for (const match of found) {
      const at = match.index ?? 0;
      // Only a bounded look-back before the match is read, not the whole text typed so far; the character just
      // before the slice stays so a word boundary at the start of the window is still seen.
      const from = Math.max(0, at - 80);
      const before = (from > 0 ? text[from - 1] ?? '' : '') + text.slice(from, at);
      const titleMatch = TITLE_BEFORE.exec(before);
      if (titleMatch === null) return null;
      if (!isJudicialTitle(titleMatch[1] ?? '')) { allJudicial = false; continue; }
      // The run may be the modifier of a following forum head word ("Judge Small Causes Court"): together they
      // are the court, not a person's name. Only after a judicial title, never after Dr/Mr or a private role.
      const after = text.slice((match.index ?? 0) + match[0].length);
      const next = /^[ \t]+(\p{Lu}[\p{L}\p{M}]*)/u.exec(after);
      if (next !== null && isForumPhraseWords([...runKeys, normalWord(next[1] ?? '')])) return null;
    }
    if (found.length === 0) return null;
    return allJudicial ? 'judicial' : 'other';
  };
  for (const suggestedRun of runs) {
    const suggested = stripHindiPlaceBeforeForum(text, suggestedRun);
    if (suggested === '') continue;
    // A trailing apostrophe or stop belongs to the writing, not to the name: drop it so the mask matches the words.
    const trimmed = suggested.replace(/[^\p{L}\p{M}\s]+$/u, '').trim();
    if (trimmed === '') continue;
    // Round 4 ruling: back to main. A place word before a name after a forum hides with the name.
    const run = trimmed;
    // A word found as part of a name after a title stays a name even when it is also a forum or body word
    // ("Sales" after "Judge Kelvar Sales Tribunal", "Board" after "Dr Daniel Board").
    if (titleKeys.has(normalWord(run))) { outcomes.push(run); continue; }
    // Title or role evidence wins over any alias, except when the words after a judicial title are a known forum
    // phrase: then the forum stays readable (and a name before the forum, as in "Justice Puri High Court", is still
    // hidden). Dr/Mr/Smt and private roles (widow of, son of) never get the forum exception.
    const beforeKind = titleBeforeKind(run);
    if (beforeKind !== null) {
      const runTokens = run.trim().split(/\s+/u).filter((token) => token !== '');
      const runKeys = runTokens.map(normalWord).filter((key) => key !== '');
      if (beforeKind === 'judicial') {
        if (isForumPhraseWords(runKeys)) continue;
        let forumStart = -1;
        for (let start = 1; start < runKeys.length; start += 1) {
          if (isForumPhraseWords(runKeys.slice(start))) { forumStart = start; break; }
        }
        if (forumStart > 0) { outcomes.push(runTokens.slice(0, forumStart).join(' ')); continue; }
      }
      outcomes.push(run);
      continue;
    }
    if (insideReadable(run)) continue;
    const runTokens = run.trim().split(/\s+/u).filter((token) => token !== '');
    const runWords = runTokens.map(normalWord);
    // Round 4 ruling: a lone ordinary word is no name on its own unless a title stands before it (handled above)
    // or the register holds it: main keeps an all-capital common word such as MAY or WILL readable in prose.
    if (runTokens.length === 1 && isCommonWord(runWords[0] ?? '')
      && !registeredWords.has(runWords[0] ?? '')) continue;
    const loneCourtPost = runTokens.length === 1 && /^\p{Lu}/u.test(runTokens[0] ?? '')
      && COURT_POST_WORDS.has(runWords[0] ?? '');
    if (loneCourtPost) { outcomes.push(run); continue; }
    if (isLegalOrInstitutionRun(run) || isPlaceOrPaperRun(run)) continue;
    const unknownSet = new Set<number>();
    runTokens.forEach((_token, index) => { if (nameWordAt(runWords, index)) unknownSet.add(index); });
    // A court-paper word right before an unknown capitalised name belongs to the name run: "Nazir Quillon"
    // hides whole, not as a clear post word beside a hidden surname.
    for (let index = runTokens.length - 2; index >= 0; index -= 1) {
      if (!unknownSet.has(index + 1)) continue;
      if (!PAPER_WORDS.has(runWords[index] ?? '')) continue;
      if (FORUM_DESIGNATION_WORDS.has(runWords[index] ?? '') || FORUM_HEAD_WORDS.has(runWords[index] ?? '')) continue;
      if (!/^\p{Lu}/u.test(runTokens[index] ?? '') || !/^\p{Lu}/u.test(runTokens[index + 1] ?? '')) continue;
      if (registeredNameAt(runWords, index + 1)) continue;
      // A paper word that ends a forum or statute phrase stays with the phrase: "Board of Revenue Qorrel".
      let inPhrase = false;
      for (let start = 0; start <= index && !inPhrase; start += 1) {
        const span = runWords.slice(start, index + 1);
        if (isForumPhraseWords(span) || isReadablePhrase(span)) inPhrase = true;
      }
      if (inPhrase) continue;
      unknownSet.add(index);
    }
    const unknown = [...unknownSet].sort((a, b) => a - b);
    const first = unknown[0] ?? -1;
    const last = unknown[unknown.length - 1] ?? -1;
    const oneEnd = unknown.length > 0 && unknown.length === last - first + 1
      && (first === 0 || last === runTokens.length - 1);
    const hasLegal = runWords.some((word) => LEGAL_WORDS.has(word));
    if (oneEnd) {
      const block = runTokens.slice(first, last + 1).join(' ');
      const knownTokens = first === 0 ? runTokens.slice(last + 1) : runTokens.slice(0, first);
      const knownKeys = knownTokens.map(normalWord);
      const boundedPhrase = knownKeys.some((key) => LEGAL_WORDS.has(key) || PAPER_WORDS.has(key)
        || ORGANISATION_WORDS.has(key) || FORUM_HEAD_WORDS.has(key));
      // Round 4 ruling: back to main. A leading forum or paper phrase before an unknown name stays clear
      // ("Permanent Lok Adalat Qorrel"), while a trailing paper or body phrase after a person's name
      // ("Kelvar Sales Board") stays inside the name.
      const knownClear = first > 0 && boundedPhrase
        && (isLegalOrInstitutionRun(knownTokens.join(' ')) || isPlaceOrPaperRun(knownTokens.join(' ')));
      if (hasLegal || knownClear) {
        if (last === runTokens.length - 1) {
          outcomes.push(...extendedTrailingBlock(text, run, runTokens, first, block));
        } else {
          outcomes.push(block);
        }
        continue;
      }
    }
    if (hasLegal) { outcomes.push(run); continue; }
    if (followedByLegal(run)) continue;
    outcomes.push(run);
  }
  return [...new Set(outcomes)];
};

const namesNotKnown = (texts: readonly string[], registerNames: readonly string[]): string[] => {
  if (texts.length === 0) return [];
  const known = new Set(registerNames.map((name) => name.toLowerCase()));
  const registeredKeys = new Set(registerNames.map((name) =>
    name.split(/\s+/u).map(normalWord).filter((word) => word !== '').join(' ')).filter((key) => key !== ''));
  const found = texts.flatMap((text) => personNameRuns(text, registeredKeys));
  return [...new Set(found)].filter((name) => !known.has(name.toLowerCase()));
};

/** Every free text the outgoing prompt body carries: the prompt matter's own fields plus the type's answers. */
export const outgoingFreeTexts = (definition: DocTypeDefinition | null, matter: MatterBodyV1,
  instruction: string | null = null): string[] => [
  ...promptMatterFreeTexts(toPromptMatter(matter)),
  ...(definition === null ? [] : docAnswerFreeTexts(definition, matter.docAnswers)),
  ...(instruction === null ? [] : [instruction]),
].filter((text) => text.trim() !== '');

/**
 * The names the send preview offers for the register, each asking for a look before the send: those in the answers
 * to the document type's own questions, with the interview answer that stands in for one, and those in the words
 * typed for a revision, which no other step shows. A name in any other text
 * is hidden all the same (withRequestHidden) and the facts step offers it for the register, so it does not stop
 * every send of every section again.
 */
export const outgoingNamesNotInRegister = (definition: DocTypeDefinition | null, matter: MatterBodyV1,
  registerNames: readonly string[], instruction: string | null = null): string[] => {
  const typed = instruction === null ? [] : [instruction];
  if (definition === null) return namesNotKnown(typed, registerNames);
  const topics = new Set(definition.questions.map((question) => question.interviewKey ?? question.key));
  return namesNotKnown([...docAnswerFreeTexts(definition, matter.docAnswers,
    matter.interview.filter((entry) => topics.has(entry.key))), ...typed], registerNames);
};

// Fixed app-generated request fields and enum values: never free text the advocate typed.
const EXCLUDED_KEYS: ReadonlySet<string> = new Set([
  'task', 'matterId', 'requestId', 'docType', 'sectionId', 'language', 'id', 'factIds', 'role', 'basis',
  'key', 'annexure', 'status', 'kind',
  // The cited judgment passage of a support check: published text, like authorities below, never the client's.
  'passage',
]);

// The title and the passages of a cited judgment are published text, fetched and checked, not the client's: the names
// of a reported case stay readable. A name of the register or one found elsewhere in the request is masked there too.
const PUBLIC_TEXT_KEY = 'authorities';

const collectStrings = (value: unknown, key: string | null, out: string[]): void => {
  if (typeof value === 'string') {
    if (key === null || !EXCLUDED_KEYS.has(key)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, key, out);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, item] of Object.entries(value)) if (k !== PUBLIC_TEXT_KEY) collectStrings(item, k, out);
  }
};

/**
 * Every string value in a built request that the relay receives, except cited judgments, fixed app fields and enum values
 * (keys, ids, task/section/role/basis and the like). Walking the built object, not a hand-written list, means a field
 * added to a request is scanned without touching this module.
 */
export const requestFreeTexts = (request: unknown): string[] => {
  const out: string[] = [];
  collectStrings(request, null, out);
  return out.filter((text) => text.trim() !== '');
};

// The app's own random codes, which a drafted text carries inside its citation and paragraph markers. The digits of
// one can look like a phone or an identity number; hiding them would change the code everywhere in the request, and
// the citation the model writes back would then point at nothing and be removed. Only ids the app itself put in this
// request (structured fields, authority/passage ids, and the markers) are skipped: a code-shaped string the advocate
// typed is scanned like any other text.
const UUID_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const APP_CODE = new RegExp(`(?<![0-9a-z])${UUID_SOURCE}(?![0-9a-z])`, 'giu');
const PARA_REF = /\{\{\s*para\s*:([^}]*)\}\}/giu;
// A misspelled citation keyword the guard's debris pattern knows ("{{cte:au#p1}}"): a keyword a little off "cite",
// with the pair still written as authority#passage.
const LOOSE_MARKER = /\{\{\s*(?:cite|cte|cit|ctie|ciet|cites)\s*:([^}]*#[^}]*)\}\}/giu;

const ownCodeIds = (texts: readonly string[], request: unknown, matter: unknown): Set<string> => {
  const ids = new Set<string>();
  const structured = new Set<string>();
  const authorityIds = new Set<string>();
  const passageIds = new Set<string>();
  const addCodes = (value: string, into: Set<string>): void => {
    for (const match of value.matchAll(new RegExp(UUID_SOURCE, 'giu'))) into.add(match[0].toLowerCase());
  };
  const collectAuthorityList = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (entry === null || typeof entry !== 'object') continue;
      const record = entry as Record<string, unknown>;
      // The matter stores { authority: { id }, passages: [{ id }] }; a request carries the authority itself.
      const authority = record.authority !== null && typeof record.authority === 'object'
        ? record.authority as Record<string, unknown> : record;
      if (typeof authority.id === 'string') addCodes(authority.id, authorityIds);
      const passages = Array.isArray(record.passages) ? record.passages
        : Array.isArray(authority.passages) ? authority.passages : [];
      for (const passage of passages) {
        if (passage !== null && typeof passage === 'object'
          && typeof (passage as Record<string, unknown>).id === 'string') {
          addCodes((passage as Record<string, unknown>).id as string, passageIds);
        }
      }
    }
  };
  const walkStructured = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walkStructured(item);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'authorities') {
        collectAuthorityList(item);
      } else if (key === 'factIds' && Array.isArray(item)) {
        for (const factId of item) if (typeof factId === 'string') addCodes(factId, structured);
      } else if ((key === 'id' || key === 'sectionId') && typeof item === 'string') {
        addCodes(item, structured);
      } else {
        walkStructured(item);
      }
    }
  };
  walkStructured(request);
  walkStructured(matter);
  for (const set of [structured, authorityIds, passageIds]) for (const id of set) ids.add(id);

  const addMarker = (marker: string): void => {
    const codes: string[] = [];
    for (const match of marker.matchAll(new RegExp(UUID_SOURCE, 'giu'))) codes.push(match[0].toLowerCase());
    // Only ids the app itself put in this request or matter are trusted: a code the advocate typed inside a
    // marker-shaped string is text and is scanned like any other text.
    for (const code of codes) {
      if (authorityIds.has(code) || passageIds.has(code) || structured.has(code)) ids.add(code);
    }
  };
  for (const text of texts) {
    for (const para of text.matchAll(PARA_REF)) {
      const codes: string[] = [];
      for (const match of (para[1] ?? '').matchAll(new RegExp(UUID_SOURCE, 'giu'))) codes.push(match[0].toLowerCase());
      // A paragraph reference is trusted only for an actual paragraph id of this request or matter.
      for (const code of codes) if (structured.has(code)) ids.add(code);
    }
    // The same marker recognition the section editor's guard uses, so a misspelling it knows ({{cte:...}}) and a
    // damaged marker keep their ids too.
    for (const { mark } of citeMarks(text)) addMarker(mark);
    for (const span of malformedMarks(text)) addMarker(span.text);
    for (const loose of text.matchAll(LOOSE_MARKER)) addMarker(loose[0]);
  }
  return ids;
};

const hiddenMapWith = (map: MaskMap, sentTexts: readonly string[], suitNumber?: string,
  ownIds: ReadonlySet<string> = new Set<string>()): MaskMap => {
  const texts = sentTexts.map((text) => text.replace(APP_CODE,
    (code) => (ownIds.has(code.toLowerCase()) ? ' ' : code)));
  const held = new Set(map.entries.map((entry) => entry.original.trim()));
  const existingByLower = new Map<string, MaskEntry>();
  for (const entry of map.entries) {
    const key = entry.original.trim().toLowerCase();
    if (key !== '' && !existingByLower.has(key)) existingByLower.set(key, entry);
  }
  // A casing of a name already in the map other than the registered spelling (collected here) gets its own fresh
  // token below, so unmask restores both spellings exactly.
  const collision: { spelling: string; same: MaskEntry }[] = [];
  const add: string[] = [];
  const remember = (text: string): void => {
    const trimmed = text.trim();
    if (trimmed === '' || held.has(trimmed) || add.includes(trimmed)) return;
    const same = existingByLower.get(trimmed.toLowerCase());
    const allCaps = trimmed === trimmed.toUpperCase() && trimmed !== trimmed.toLowerCase();
    if (same !== undefined && allCaps) {
      if (!collision.some((item) => item.spelling === trimmed && item.same.token === same.token)) {
        collision.push({ spelling: trimmed, same });
      }
      return;
    }
    add.push(trimmed);
  };
  const foundNames: string[] = [];
  const registeredKeys = new Set(map.entries.map((entry) =>
    entry.original.trim().split(/\s+/u).map(normalWord).filter((word) => word !== '').join(' '))
    .filter((key) => key !== ''));
  for (const text of texts) {
    for (const name of personNameRuns(text, registeredKeys)) {
      foundNames.push(name);
      remember(name);
      // Every casing of the name in the same text keeps its own spelling, so unmask restores each exactly.
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
      for (const match of text.matchAll(new RegExp(escaped, 'giu'))) remember(match[0]);
    }
    for (const contact of personalContactRuns(text)) remember(contact);
  }
  // A casing of a found name in another field of the same request (the revise instruction and paragraph are masked
  // with one map) also gets its own exact spelling, so unmask restores every field exactly.
  const allNames = [...new Set(foundNames)];
  if (allNames.length > 0) {
    for (const text of texts) {
      for (const name of allNames) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
        for (const match of text.matchAll(new RegExp(escaped, 'giu'))) remember(match[0]);
      }
    }
  }
  if (suitNumber !== undefined && suitNumber.trim() !== '') remember(suitNumber);
  const keep = [...new Set([...(map.keepIds ?? []), ...ownIds])];
  if (add.length === 0 && collision.length === 0) return keep.length === 0 ? map : { ...map, keepIds: keep };
  let next = 0;
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
  }
  const extra: MaskEntry[] = add.map((original) => {
    next += 1;
    const entry: MaskEntry = { original, token: `[[PARTY_${String(next)}]]`, hidden: true };
    // A single forum designation or head word registered as a name keeps a context check in the masker and the
    // guard, so a real forum phrase or an article before it stays readable.
    const key = normalWord(original);
    if (!original.includes(' ') && key !== '' && (FORUM_HEAD_WORDS.has(key) || FORUM_DESIGNATION_WORDS.has(key))) {
      entry.forumWord = true;
    }
    return entry;
  });
  // Round 5 ruling: the registered spelling and its aliases keep the register's token; every other casing of the name
  // found in the text (an ALL-CAPS "WILL" beside the party Will) takes a fresh token of its own, so unmask restores
  // each spelling exactly and never turns an alias into the capitals spelling.
  const front: MaskEntry[] = [];
  const freshToken = new Map<string, string>();
  for (const item of collision) {
    let token = freshToken.get(item.spelling);
    if (token === undefined) {
      next += 1;
      token = `[[PARTY_${String(next)}]]`;
      freshToken.set(item.spelling, token);
      front.push({ original: item.spelling, token, hidden: true });
    }
  }
  const entries = map.entries;
  const forumWords = { heads: [...FORUM_HEAD_WORDS], designations: [...FORUM_DESIGNATION_WORDS] };
  return { entries: [...front, ...entries, ...extra], forumWords, ...(keep.length === 0 ? {} : { keepIds: keep }) };
};

const suitNumberOf = (definition: DocTypeDefinition | null, answers: DocAnswers | undefined): string | undefined => {
  const suitKey = definition?.causeTitleQuestions?.suitNumber;
  if (suitKey === undefined) return undefined;
  const suitNumber = docAnswerOf(answers, suitKey);
  return typeof suitNumber === 'string' ? suitNumber : undefined;
};

/**
 * The register's map with every free text of one BUILT request hidden: every string the relay receives (walked from
 * the request object itself, excluding app-generated keys, ids and enum values) is scanned for unregistered person
 * names and phone-like numbers, plus the suit number. The same map is used to unmask the reply, so a saved draft
 * restores exactly.
 */
export const withRequestHidden = (map: MaskMap, definition: DocTypeDefinition | null, matter: MatterBodyV1,
  request: unknown): MaskMap => {
  const texts = requestFreeTexts(request);
  return hiddenMapWith(map, texts, suitNumberOf(definition, matter.docAnswers), ownCodeIds(texts, request, matter));
};

/**
 * The register's map with every free text the outgoing prompt body carries hidden. When the built request is known
 * it is walked directly (withRequestHidden), so every field sent is covered; otherwise the toPromptMatter view is read.
 */
export const withOutgoingHidden = (map: MaskMap, definition: DocTypeDefinition | null, matter: MatterBodyV1,
  instruction: string | null = null, request?: unknown): MaskMap =>
  request !== undefined
    ? withRequestHidden(map, definition, matter, request)
    : (() => {
      const texts = outgoingFreeTexts(definition, matter, instruction);
      return hiddenMapWith(map, texts, suitNumberOf(definition, matter.docAnswers), ownCodeIds(texts, undefined, matter));
    })();
