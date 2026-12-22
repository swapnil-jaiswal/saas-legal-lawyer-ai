// Names that stand right after a court, authority or person-role word. The register path hides a registered name
// anywhere, and the document-answer finder hides the runs it can read; a name written only after such a word (its
// proprietor Dravell, the Tehsildar Orvek Quill, Respondent No. 2 Kelvar Zent) is left as typed. This pass reads
// those words and adds the name words after them as hidden entries beside the map's own entries.
//
// The pass is additive only. Every entry of the map keeps its original and its token, the added entries take numbers
// after the last one, and the added word set is the name alone: the court, authority or role word stays as typed
// unless the map hides it already. Each added entry keeps the exact spelling found in the text, so unmask restores
// the text as it was typed.
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { compareForm, isCommonWord } from '@arzi/core/masking';
import { PUBLIC_PLACES } from '@arzi/core/publicBodies';
import { LEGAL_OR_INSTITUTION_WORDS, isLegalOrInstitutionRun, isPlaceOrPaperRun } from './docAnswerNames';

// A person-role word, a court or forum word. Matched in any letter case as a whole word; the word itself is never
// part of the name that follows it.
const PERSON_ROLE_WORDS = `proprietor proprietress partner director manager secretary chairman chairperson chairwoman
  president treasurer convener convenor member trustee karta pairokar guardian agent caretaker attorney counsel
  advocate advocates judge justice magistrate registrar superintendent inspector constable commissioner collector
  tehsildar naib patwari lekhpal pradhan sarpanch mutawalli sarvarakar headmaster headmistress principal teacher
  lecturer professor doctor surgeon physician nurse clerk cashier accountant auditor typist stenographer peon watchman
  chowkidar driver conductor engineer supervisor technician operator foreman surveyor pharmacist attendant
  instructor librarian warden counsellor counselor speaker executor administrator receiver liquidator nominee
  signatory holder owner occupier lessor lessee landlord tenant vendor purchaser seller buyer debtor creditor
  borrower guarantor surety shareholder employer employee workman contractor supplier servant master
  respondent respondents petitioner petitioners applicant applicants plaintiff plaintiffs defendant defendants
  appellant appellants complainant complainants accused informant witness witnesses deponent deceased opponent
  opposite`.split(/\s+/u);
const COURT_WORDS = `court courts tribunal tribunals bench forum forums commission commissions nyayalaya adalat
  adalats authority authorities`.split(/\s+/u);
const ROLE_WORDS: ReadonlySet<string> = new Set([...PERSON_ROLE_WORDS, ...COURT_WORDS]);
const COURT_WORD_SET: ReadonlySet<string> = new Set(COURT_WORDS);

// Words that read as a name word in shape but name no person here: court and forum vocabulary, role modifiers and
// the words that only open or join a sentence. Surnames Service, Tax, Nagar and Gautam are names and stay out.
const NOT_NAME_HERE: ReadonlySet<string> = new Set(`the a an and or of in on at to for from by with as is are was
  were be been being shall should would could has have had this that these those it its he she they his her their
  our your my we you said such vide dated per through vs versus new greater navi gram khasra khatauni
  party parties dept deptt
  family motor accident accidents claims claim cause causes small special designated commercial rent control debts
  debt recovery cooperative labour industrial consumer elections election revenue appellate original writ revisional
  revision execution permanent national central metropolitan city mofussil subordinate judicial magisterial juvenile
  women children railway railways customs excise income sales
  finance home defence health education works planning welfare development agriculture transport power energy water
  rural urban food supplies personnel public administration
  additional deputy assistant joint senior junior general executive zonal regional circle divisional sub
  head chief vice`.split(/\s+/u));
// Role modifiers that stand between a role word and the person: "Inspector General Orvek Quill", "Joint Director
// Zorvan Quill". They are skipped, never taken as the name.
const LEADING_MODIFIERS: ReadonlySet<string> = new Set(`additional deputy assistant joint senior junior general
  executive zonal regional circle divisional sub head chief vice principal`.split(/\s+/u));

// Surnames that are ordinary words elsewhere in the app's lists but are names here.
const SURNAME_WORDS: ReadonlySet<string> = new Set(['service', 'tax', 'nagar', 'gautam']);
// Court, registry and office words that name no person when they stand after a court or role word. Nazir is left
// alone except after a court word, because it is also a person's name.
const COURT_OFFICE_WORDS: ReadonlySet<string> = new Set(`registry registrar mediator bailiff sheriff bench office
  nazir`.split(/\s+/u));
// English verbs, legal action words and legal abbreviations that are capitalised by grammar or by a heading, never
// names of a person.
const ACTION_WORDS: ReadonlySet<string> = new Set(`
  lj file files filed filing pass passes passed passing sign signs signed signing
  sat sit sits sitting rose rise rises risen rising
  remand remands remanded remanding quash quashes quashed quashing
  award awards awarded awarding ratify ratifies ratified ratifying
  allow allows allowed allowing dismiss dismisses dismissed dismissing
  grant grants granted granting hear hears heard hearing
  issue issues issued issuing serve serves served serving reply replies replied
  decide decides decided deciding reject rejects rejected rejecting
  submit submits submitted submitting record records recorded recording
  state states stated stating make makes made take takes taken
  give gives gave given pay pays paid paying present presents presented presenting
  place places placed placing admit admits admitted admitting deny denies denied denying
  claim claims claimed claiming allege alleges alleged alleging confirm confirms confirmed confirming
  attest attests attested attesting register registers registered registering certify certifies certified certifying
  adjourn adjourns adjourned adjourning pronounce pronounces pronounced pronouncing
  reserve reserves reserved reserving direct directs directed directing
  notify notifies notified notifying dispose disposes disposed disposing
  observe observes observed observing contend contends contended contending
  aver avers averred averring pray prays prayed praying argue argues argued arguing
  examine examines examined examining exhibit exhibits exhibited exhibiting
  mark marks marked marking
  executed verified deposed affirmed produced deposited returned received sent brought carried kept held shown seen
  known found wanted needed used tried called named
`.split(/\s+/u).filter((word) => word !== ''));

const HONORIFIC = /^(?:Shri|Shree|Sri|Smt|Shrimati|Srimati|Mr|Mrs|Ms|Miss|Dr|Prof|Late|Kumari|Km)\b\.?[ \t]+/iu;
const NUMBER_PART = /^(?:nos?\.?|no\.)[ \t]*\d{1,4}(?=[ \t])/iu;
const SPACE_RUN = /^[ \t]+/u;
const CAPITAL_WORD = /^\p{Lu}[\p{L}\p{M}'\u2019-]*/u;
const LETTER = /\p{L}/gu;

const keyOf = (word: string): string => word.toLowerCase();
const lettersOf = (word: string): number => (word.match(LETTER) ?? []).length;
const isNameWord = (word: string, roleKey: string): boolean => {
  const key = keyOf(word);
  if (lettersOf(word) < 2 || ROLE_WORDS.has(key)) return false;
  if (key !== 'nazir' && COURT_OFFICE_WORDS.has(key)) return false;
  if (key === 'nazir' && COURT_WORD_SET.has(roleKey)) return false;
  if (ACTION_WORDS.has(key)) return false;
  if (SURNAME_WORDS.has(key)) return true;
  if (NOT_NAME_HERE.has(key) || isCommonWord(word) || LEGAL_OR_INSTITUTION_WORDS.has(key)
    || PUBLIC_PLACES.has(key) || isPlaceOrPaperRun(word)) return false;
  return true;
};

// True when the line that holds `at` is written in capitals: a role-word run in such a line is taken for a name
// only when none of its words is an ordinary English or legal word.
const isAllCapsLine = (text: string, at: number): boolean => {
  let start = at;
  while (start > 0 && text.charAt(start - 1) !== '\n' && text.charAt(start - 1) !== '\r') start -= 1;
  let end = at;
  while (end < text.length && text.charAt(end) !== '\n' && text.charAt(end) !== '\r') end += 1;
  const line = text.slice(start, end);
  return /\p{Lu}/u.test(line) && !/\p{Ll}/u.test(line);
};

interface RoleWord { word: string; start: number; end: number }
interface RoleName { name: string; words: string[]; wordSpans: RoleWord[] }

// The name words that follow one role match at `at`: one to four capitalised words, stopping at punctuation, at a
// line end, at an ordinary word and at a legal, organisation, place or role word. A leading "No. 2" and a leading
// honorific are skipped rather than taken as the name.
const nameAfter = (text: string, at: number, roleKey: string): RoleName | null => {
  let pos = at;
  const skip = (pattern: RegExp): boolean => {
    const match = pattern.exec(text.slice(pos));
    if (match === null) return false;
    pos += match[0].length;
    return true;
  };
  skip(SPACE_RUN);
  skip(NUMBER_PART);
  skip(SPACE_RUN);
  skip(HONORIFIC);
  for (;;) {
    const match = CAPITAL_WORD.exec(text.slice(pos));
    if (match === null || !LEADING_MODIFIERS.has(keyOf(match[0]))) break;
    const spaces = SPACE_RUN.exec(text.slice(pos + match[0].length));
    if (spaces === null) break;
    pos += match[0].length + spaces[0].length;
  }
  // In an ALL-CAPS line a run is taken only when none of its words is an ordinary English or legal word.
  if (isAllCapsLine(text, at)) {
    let scan = pos;
    let checked = 0;
    while (checked < 4 && scan < text.length) {
      const upper = CAPITAL_WORD.exec(text.slice(scan));
      if (upper === null) break;
      const word = upper[0].replace(/['\u2019-]+$/u, '');
      if (!isNameWord(word, roleKey)) return null;
      checked += 1;
      scan += word.length;
      const spaces = SPACE_RUN.exec(text.slice(scan));
      if (spaces === null) break;
      scan += spaces[0].length;
    }
  }
  const words: string[] = [];
  const wordSpans: RoleWord[] = [];
  let start = -1;
  let end = -1;
  while (words.length < 4 && pos < text.length) {
    const match = CAPITAL_WORD.exec(text.slice(pos));
    if (match === null) break;
    const word = match[0].replace(/['\u2019-]+$/u, '');
    if (!isNameWord(word, roleKey)) break;
    if (start === -1) start = pos;
    words.push(word);
    wordSpans.push({ word, start: pos, end: pos + word.length });
    pos += word.length;
    end = pos;
    const spaces = SPACE_RUN.exec(text.slice(pos));
    if (spaces === null) break;
    const next = text.charAt(pos + spaces[0].length);
    if (next === '' || !/\p{Lu}/u.test(next)) break;
    pos += spaces[0].length;
  }
  if (words.length === 0 || start === -1) return null;
  const name = text.slice(start, end);
  // A court, forum or statute phrase after a role word ("Judge CBI", "Judge Fast Track Court", "Magistrate First
  // Class") names no person and stays as typed.
  if (isLegalOrInstitutionRun(name) || isPlaceOrPaperRun(name)) return null;
  return { name, words, wordSpans };
};

// A role word with word edges either side, in any letter case.
const ROLE_ALTERNATION = [...ROLE_WORDS].sort((a, b) => b.length - a.length)
  .map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|');
const ROLE_HERE = new RegExp(`(?<![\\p{L}\\p{M}])(?:${ROLE_ALTERNATION})(?![\\p{L}\\p{M}])`, 'giu');

const roleNameMatchesIn = (text: string): RoleName[] => {
  if (text === '') return [];
  const found: RoleName[] = [];
  for (const match of text.matchAll(new RegExp(ROLE_HERE.source, ROLE_HERE.flags))) {
    const at = (match.index ?? 0) + match[0].length;
    const after = nameAfter(text, at, match[0].toLowerCase());
    if (after !== null) found.push(after);
  }
  return found;
};

/** The names written right after a court, authority or person-role word in one text, as typed there. */
export const roleNamesIn = (text: string): string[] => {
  const found: string[] = [];
  for (const { name } of roleNameMatchesIn(text)) if (!found.includes(name)) found.push(name);
  return found;
};

// The words of every hidden entry the map holds. A word already hidden as part of an entry's phrase must not
// stand inside an added phrase: a longer added phrase laid first would otherwise take part of the entry's span
// and leave the rest as typed. Such a word is left to the map and the other words of the run are added apart.
const hiddenWordKeys = (map: MaskMap): Set<string> => {
  const keys = new Set<string>();
  for (const entry of map.entries) {
    if (entry.hidden !== true) continue;
    for (const word of entry.original.split(/\s+/u)) {
      const trimmed = word.replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, '');
      const key = compareForm(trimmed);
      if (key !== '') keys.add(key);
    }
  }
  return keys;
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
// Every spelling of a name that the matcher will read in this text: the matcher matches a hidden entry in any
// letter case, so each typed spelling is recorded with its own entry and unmask gives back the spelling typed.
const spellingsIn = (text: string, words: readonly string[]): string[] => {
  const source = words.map(escapeRegExp).join('[\\s\\u00a0]+');
  const pattern = new RegExp(source, 'giu');
  const found: string[] = [];
  for (const match of text.matchAll(pattern)) {
    if (match[0] !== '' && !found.includes(match[0])) found.push(match[0]);
  }
  return found;
};

/**
 * The map with an added hidden entry for every name word run after a court, authority or person-role word in the
 * texts, one entry for each spelling typed there. The map's own entries are untouched: the added entries are
 * appended with fresh token numbers, and a name the map already holds (under any spelling) is left to the map.
 */
export const withRoleNamesHidden = (map: MaskMap, texts: readonly string[]): MaskMap => {
  let next = 0;
  const held = new Set<string>();
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
    held.add(entry.original.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase());
  }
  const exact = new Set(map.entries.map((entry) => entry.original));
  const hiddenKeys = hiddenWordKeys(map);
  const added: MaskEntry[] = [];
  for (const text of texts) {
    for (const roleName of roleNameMatchesIn(text)) {
      const blocks: { words: string[]; phrase: string }[] = [];
      let block: RoleWord[] = [];
      const flush = (): void => {
        if (block.length === 0) return;
        const first = block[0] as RoleWord;
        const lastOne = block[block.length - 1] as RoleWord;
        blocks.push({ words: block.map((item) => item.word), phrase: text.slice(first.start, lastOne.end) });
        block = [];
      };
      for (const span of roleName.wordSpans) {
        if (hiddenKeys.has(compareForm(span.word))) flush();
        else block.push(span);
      }
      flush();
      for (const { words, phrase } of blocks) {
        if (words.length === 0 || phrase === '') continue;
        const key = phrase.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase();
        if (held.has(key)) continue;
        held.add(key);
        for (const spelling of spellingsIn(text, words)) {
          if (exact.has(spelling)) continue;
          exact.add(spelling);
          next += 1;
          added.push({ original: spelling, token: `[[PARTY_${String(next)}]]`, hidden: true });
        }
      }
    }
  }
  if (added.length === 0) return map;
  return { ...map, entries: [...map.entries, ...added] };
};
