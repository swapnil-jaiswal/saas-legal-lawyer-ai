// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerFreeTexts, docAnswerOf } from '@arzi/core/docAnswers';
import { promptMatterFreeTexts, toPromptMatter } from '@arzi/core/sections';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { personalContactRuns, suggestLowercaseNames, suggestNames } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { suggestHindiNames } from '../features/hindi/hindiNames';

// Words that name a statute or a forum, never a person. A capitalised run holding one stays in clear: "Hindu
// Succession Act", "Negotiable Instruments Act", "Motor Accident Claims Tribunal", "Delhi High Court".
const LEGAL_WORDS: ReadonlySet<string> = new Set([
  'act', 'acts', 'code', 'codes', 'rule', 'rules', 'order', 'orders', 'section', 'sections', 'regulation',
  'regulations', 'schedule', 'article', 'tribunal', 'tribunals', 'court', 'courts', 'bench', 'judge', 'justice',
  'high', 'supreme', 'district', 'sessions',
]);
// Words that name a public body or an office. A run holding one of these stays in clear only when every word of the
// run is itself a public-body, office, place or court-paper word: "State Bank of India", "Board of Revenue" and
// "Central Board of Secondary Education" do, while "Ramesh Kelvar Trust" and "Sunita Dorawat Company" hold a
// person's name and are hidden and offered.
const ORGANISATION_WORDS: ReadonlySet<string> = new Set([
  'bank', 'banks', 'corporation', 'authority', 'government', 'govt', 'state', 'states', 'union', 'india', 'indian',
  'limited', 'ltd', 'liability', 'llp', 'company', 'co', 'pvt', 'commission', 'commissioner', 'board', 'council',
  'ministry', 'department', 'insurance', 'university', 'institute', 'institution', 'committee', 'society', 'trust',
  'municipal', 'municipality', 'panchayat', 'police',
]);
export const LEGAL_OR_INSTITUTION_WORDS: ReadonlySet<string> = new Set([...LEGAL_WORDS, ...ORGANISATION_WORDS]);
// Single-word states, union territories and major cities that may stand in a public body's name ("Punjab National
// Bank"). A word outside these, the paper words and the office words is read as a person's name.
const PUBLIC_PLACES: ReadonlySet<string> = new Set(`
  andhra pradesh arunachal assam bihar chhattisgarh goa gujarat haryana himachal jharkhand karnataka kerala madhya
  maharashtra manipur meghalaya mizoram nagaland odisha orissa punjab rajasthan sikkim tamil nadu telangana tripura
  uttar uttarakhand bengal delhi chandigarh jammu kashmir ladakh lakshadweep puducherry pondicherry andaman nicobar
  dadra haveli daman diu mumbai bombay kolkata calcutta chennai madras bengaluru bangalore hyderabad ahmedabad pune
  surat jaipur lucknow kanpur nagpur indore thane bhopal visakhapatnam patna vadodara ghaziabad ludhiana agra nashik
  faridabad meerut rajkot varanasi srinagar amritsar prayagraj allahabad ranchi coimbatore jabalpur gwalior
  vijayawada jodhpur madurai raipur kota guwahati solapur bareilly noida gurugram gurgaon aurangabad mysuru mysore
  thiruvananthapuram kochi cochin ernakulam dehradun shimla panaji imphal shillong aizawl kohima gangtok agartala
  itanagar dispur bhubaneswar cuttack blair kavaratti new old greater
`.trim().split(/\s+/u));
// Connectors and qualifiers of a body's name that name no person: "Life Insurance Corporation", "Northern Railway
// Board", "Reserve Bank of India".
const ORGANISATION_QUALIFIERS: ReadonlySet<string> = new Set([
  'of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'life', 'north', 'south', 'east', 'west', 'northern',
  'southern', 'eastern', 'western', 'reserve',
]);
const normalWord = (word: string): string => word.toLowerCase().replace(/[^a-z]/gu, '');
/** True when every word of the run belongs to a public body's name and at least one is an office word. */
const publicOrganisationWords = (words: readonly string[]): boolean =>
  words.some((word) => ORGANISATION_WORDS.has(word))
  && words.every((word) => LEGAL_WORDS.has(word) || ORGANISATION_WORDS.has(word) || PAPER_WORDS.has(word)
    || PUBLIC_PLACES.has(word) || ORGANISATION_QUALIFIERS.has(word));
/** True when a run names or contains a statute, forum or public body rather than a person. */
export const isLegalOrInstitutionRun = (run: string): boolean => {
  const words = run.split(/\s+/u).map(normalWord).filter((word) => word !== '');
  return words.some((word) => LEGAL_WORDS.has(word)) || publicOrganisationWords(words);
};
// States and cities written in two words, which the name check reads as a first name and a surname.
const KNOWN_PLACES: ReadonlySet<string> = new Set(['andhra pradesh', 'arunachal pradesh', 'himachal pradesh',
  'madhya pradesh', 'uttar pradesh', 'tamil nadu', 'west bengal', 'new delhi', 'old delhi', 'greater noida',
  'greater mumbai', 'navi mumbai', 'port blair', 'andaman nicobar', 'dadra nagar haveli', 'daman diu']);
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
  vehicle voter welfare witness work works writ written zonal`.trim().split(/\s+/u));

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
/** The runs of person names, the legal and institutional phrases left in clear. A run followed by a legal word
 *  ("Negotiable Instruments" before "Act") is part of the phrase, not a name. */
const personNameRuns = (text: string): string[] => {
  const runs = [...suggestNames(text), ...suggestLowercaseNames(text), ...suggestHindiNames(text)];
  const followedByLegal = (run: string): boolean => {
    const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const pattern = new RegExp(`${escaped}\\s+(\\p{L}+)`, 'gu');
    const runWords = run.split(/\s+/u).map(normalWord).filter((word) => word !== '');
    for (const match of text.matchAll(pattern)) {
      const next = normalWord(match[1] ?? '');
      if (next !== '' && (LEGAL_WORDS.has(next)
        || (ORGANISATION_WORDS.has(next) && publicOrganisationWords(runWords)))) return true;
    }
    return false;
  };
  return runs.filter((run) => !isLegalOrInstitutionRun(run) && !isPlaceOrPaperRun(run)
    && !followedByLegal(run));
};

const namesNotKnown = (texts: readonly string[], registerNames: readonly string[]): string[] => {
  if (texts.length === 0) return [];
  const known = new Set(registerNames.map((name) => name.toLowerCase()));
  const found = texts.flatMap(personNameRuns);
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

// The app's own random codes, which a drafted text carries inside its citation markers. The digits of one can look
// like a phone or an identity number; hiding them would change the code everywhere in the request, and the citation
// the model writes back would then point at nothing and be removed.
const APP_CODE = /(?<![0-9a-z])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-z])/giu;

const hiddenMapWith = (map: MaskMap, sentTexts: readonly string[], suitNumber?: string): MaskMap => {
  const texts = sentTexts.map((text) => text.replace(APP_CODE, ' '));
  const held = new Set(map.entries.map((entry) => entry.original.trim()));
  const add: string[] = [];
  const remember = (text: string): void => {
    const trimmed = text.trim();
    if (trimmed === '' || held.has(trimmed) || add.includes(trimmed)) return;
    add.push(trimmed);
  };
  for (const text of texts) {
    for (const name of personNameRuns(text)) {
      remember(name);
      // Every casing of the name in the same text keeps its own spelling, so unmask restores each exactly.
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
      for (const match of text.matchAll(new RegExp(escaped, 'giu'))) remember(match[0]);
    }
    for (const contact of personalContactRuns(text)) remember(contact);
  }
  if (suitNumber !== undefined && suitNumber.trim() !== '') remember(suitNumber);
  if (add.length === 0) return map;
  let next = 0;
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
  }
  const extra: MaskEntry[] = add.map((original) => {
    next += 1;
    return { original, token: `[[PARTY_${String(next)}]]`, hidden: true };
  });
  return { entries: [...map.entries, ...extra] };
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
  request: unknown): MaskMap =>
  hiddenMapWith(map, requestFreeTexts(request), suitNumberOf(definition, matter.docAnswers));

/**
 * The register's map with every free text the outgoing prompt body carries hidden. When the built request is known
 * it is walked directly (withRequestHidden), so every field sent is covered; otherwise the toPromptMatter view is read.
 */
export const withOutgoingHidden = (map: MaskMap, definition: DocTypeDefinition | null, matter: MatterBodyV1,
  instruction: string | null = null, request?: unknown): MaskMap =>
  request !== undefined
    ? withRequestHidden(map, definition, matter, request)
    : hiddenMapWith(map, outgoingFreeTexts(definition, matter, instruction), suitNumberOf(definition, matter.docAnswers));
