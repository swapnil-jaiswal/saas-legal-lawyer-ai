// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerFreeTexts, docAnswerOf } from '@arzi/core/docAnswers';
import { promptMatterFreeTexts, toPromptMatter } from '@arzi/core/sections';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { personalContactRuns, suggestLowercaseNames, suggestNames } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { KNOWN_PUBLIC_PLACE_PHRASES, publicBodyWordAt } from '@arzi/core/publicBodies';
import { suggestHindiNames } from '../features/hindi/hindiNames';
import { citeMarks, malformedMarks } from '../features/sections/citeGuard';

// Words that name a statute or a forum, never a person. A capitalised run holding one stays in clear only when every
// other word of the run is a known statute, forum, place or court-paper word.
const LEGAL_WORDS: ReadonlySet<string> = new Set([
  'act', 'acts', 'code', 'codes', 'rule', 'rules', 'order', 'orders', 'section', 'sections', 'regulation',
  'regulations', 'schedule', 'article', 'tribunal', 'tribunals', 'court', 'courts', 'bench', 'judge', 'justice',
  'high', 'supreme', 'district', 'sessions', 'sanhita', 'adhiniyam', 'sahita',
]);
// Subject words that belong to a statute or a forum's name ("Negotiable Instruments", "Hindu Succession",
// "Bharatiya Nyaya Sanhita"). None of them is a common Indian first name or surname: "Sale", "Wills", "Raj",
// "Bharat" and "Christian" are left out on purpose.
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
  children child juvenile welfare women domestic violence trafficking
  transport vehicle vehicles road roads highways highway motor accident claims
  telegraph wireless broadcasting cable
  company law corporate affairs shareholders share shares capital prospectus
  possession forfeiture partition inheritance probate testamentary
  valuation armed forces agency organisation resource victim scheme right rights atrocities emergency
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
]);
export const LEGAL_OR_INSTITUTION_WORDS: ReadonlySet<string> = new Set([...LEGAL_WORDS, ...ORGANISATION_WORDS]);
// The states, cities, office words, bank and insurer names a public body's name may hold live in one shared list
// (@arzi/core/publicBodies), the same one the register mask reads, so the two paths cannot drift apart.
const normalWord = (word: string): string => word.toLowerCase().match(/[\p{L}\p{M}]+/gu)?.join('') ?? '';
// A word known to belong to a statute, a forum, a public body, a place or a court paper.
const knownRunWordAt = (words: readonly string[], index: number): boolean => {
  const word = words[index] ?? '';
  return word === '' || LEGAL_WORDS.has(word) || PAPER_WORDS.has(word) || ORGANISATION_WORDS.has(word)
    || STATUTE_FORUM_WORDS.has(word) || publicBodyWordAt(words, index);
};
const allKnownRunWords = (words: readonly string[]): boolean =>
  words.length > 0 && words.every((_word, index) => knownRunWordAt(words, index));
/** True when every word of the run belongs to a public body's name and at least one is an organisation word. */
const publicOrganisationWords = (words: readonly string[]): boolean =>
  words.some((word) => ORGANISATION_WORDS.has(word)) && allKnownRunWords(words);
/** True when a run names or contains a statute, forum or public body rather than a person. */
export const isLegalOrInstitutionRun = (run: string): boolean => {
  const words = run.split(/\s+/u).map(normalWord).filter((word) => word !== '');
  if (words.length === 0) return false;
  if (KNOWN_PLACES.has(words.join(' '))) return true;
  return allKnownRunWords(words);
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
// A Devanagari name before an English office word ("सरिता Trust") is not a two-word Hindi run, which is all
// suggestHindiNames offers; the name is still a person's name and is hidden.
const HINDI_BEFORE_OFFICE = new RegExp(
  `(\\p{Script=Devanagari}[\\p{Script=Devanagari}\\p{M}]*(?:\\s+\\p{Script=Devanagari}[\\p{Script=Devanagari}\\p{M}]*){0,3})`
  + `\\s+(?:${[...ORGANISATION_WORDS].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])`, 'giu');
const hindiBeforeOffice = (text: string): string[] =>
  [...text.matchAll(HINDI_BEFORE_OFFICE)].map((match) => match[1] ?? '').filter((name) => name !== '');
// A single surname after a title or a post ("Justice Kelvar", "Dr Dorawat") is a name too, though a one-word run
// is never offered on its own. A word the lists know stays clear.
const TITLE_WORD = '(?:Shri|Shree|Sri|Smt|Shrimati|Srimati|Mr|Mrs|Ms|Miss|Dr|Prof|Justice|Judge|Adv|Advocate|Late'
  + '|Kumari|Km|shri|smt|sri|mr|mrs|ms|dr|prof|justice|judge|adv|advocate|late|kumari|km)';
const SINGLE_AFTER_TITLE = new RegExp(
  `(?<![\\p{L}\\p{M}])${TITLE_WORD}\\.?[ \\t]+(\\p{Lu}[\\p{L}\\p{M}]*)(?![\\p{L}\\p{M}])`, 'gu');
const titleSingleNames = (text: string): string[] => {
  const found: string[] = [];
  for (const match of text.matchAll(SINGLE_AFTER_TITLE)) {
    const word = match[1] ?? '';
    const after = text.slice((match.index ?? 0) + match[0].length);
    // A longer run of capitalised words is offered by suggestNames and judged there.
    if (/^\s+\p{Lu}/u.test(after)) continue;
    const key = normalWord(word);
    if (key === '' || isLegalOrInstitutionRun(word) || isPlaceOrPaperRun(word)
      || publicBodyWordAt([key], 0)) continue;
    found.push(word);
  }
  return found;
};
// The runs of person names, the legal and institutional phrases left in clear. A run with a legal word stays clear
// only when every word is known; when only the unknown words stand together at one end, just those are hidden
// ("Justice" stays, "Ramesh Kelvar" is hidden). A following legal word clears only the run that belongs to the
// same phrase, on the same line, written with a capital letter, and only when every word of the run is known.
const personNameRuns = (text: string): string[] => {
  const runs = [...suggestNames(text), ...suggestLowercaseNames(text), ...suggestHindiNames(text),
    ...hindiBeforeOffice(text), ...titleSingleNames(text)];
  const followedByLegal = (run: string): boolean => {
    const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const runTokens = run.trim().split(/\s+/u).filter((token) => token !== '');
    const runWords = runTokens.map(normalWord);
    const phraseRun = runWords.length > 0 && runWords.every((word) =>
      word !== '' && (LEGAL_WORDS.has(word) || STATUTE_FORUM_WORDS.has(word) || PAPER_WORDS.has(word)));
    const hasOrganisation = runWords.some((word) => ORGANISATION_WORDS.has(word));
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
      return ORGANISATION_WORDS.has(nextWord) && publicOrganisationWords(runWords);
    });
  };
  const outcomes: string[] = [];
  for (const suggested of runs) {
    // A trailing apostrophe or stop belongs to the writing, not to the name: drop it so the mask matches the words.
    const run = suggested.replace(/[^\p{L}\p{M}\s]+$/u, '').trim();
    if (run === '') continue;
    if (isLegalOrInstitutionRun(run) || isPlaceOrPaperRun(run)) continue;
    const runTokens = run.trim().split(/\s+/u).filter((token) => token !== '');
    const runWords = runTokens.map(normalWord);
    if (runWords.some((word) => LEGAL_WORDS.has(word))) {
      const unknown = runTokens.map((_token, index) => index)
        .filter((index) => !knownRunWordAt(runWords, index));
      const first = unknown[0] ?? -1;
      const last = unknown[unknown.length - 1] ?? -1;
      const oneEnd = unknown.length > 0 && unknown.length === last - first + 1
        && (first === 0 || last === runTokens.length - 1);
      // A leading or trailing block of unknown words is the name; an unknown word or block in the middle hides
      // the whole run.
      outcomes.push(oneEnd ? runTokens.slice(first, last + 1).join(' ') : run);
      continue;
    }
    if (followedByLegal(run)) continue;
    outcomes.push(run);
  }
  return [...new Set(outcomes)];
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

// The app's own random codes, which a drafted text carries inside its citation and paragraph markers. The digits of
// one can look like a phone or an identity number; hiding them would change the code everywhere in the request, and
// the citation the model writes back would then point at nothing and be removed. Only ids the app itself put in this
// request (structured fields, authority/passage ids, and the markers) are skipped: a code-shaped string the advocate
// typed is scanned like any other text.
const UUID_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const APP_CODE = new RegExp(`(?<![0-9a-z])${UUID_SOURCE}(?![0-9a-z])`, 'giu');
const PARA_REF = /\{\{\s*para\s*:([^}]*)\}\}/giu;
// A misspelled citation keyword the guard's debris pattern knows ("{{cte:au#p1}}"): any word in place of "cite",
// with the pair still written as authority#passage.
const LOOSE_MARKER = /\{\{\s*[A-Za-z]+\s*:([^}]*#[^}]*)\}\}/giu;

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
    if (codes.length === 0) return;
    const hasPair = marker.includes('#');
    for (const code of codes) {
      if (authorityIds.size > 0 || passageIds.size > 0) {
        // An authority list is known: only its own ids are trusted inside a marker.
        if (authorityIds.has(code) || passageIds.has(code)) ids.add(code);
      } else if (hasPair || structured.has(code)) {
        ids.add(code);
      }
    }
  };
  for (const text of texts) {
    for (const para of text.matchAll(PARA_REF)) addCodes(para[1] ?? '', ids);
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
  const keep = [...new Set([...(map.keepIds ?? []), ...ownIds])];
  if (add.length === 0) return keep.length === 0 ? map : { ...map, keepIds: keep };
  let next = 0;
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
  }
  const extra: MaskEntry[] = add.map((original) => {
    next += 1;
    return { original, token: `[[PARTY_${String(next)}]]`, hidden: true };
  });
  return { entries: [...map.entries, ...extra], ...(keep.length === 0 ? {} : { keepIds: keep }) };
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
