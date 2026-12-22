// Names after a Hindi title: one to four Devanagari words that follow श्री, श्रीमती, सुश्री, कुमारी, डॉ., श्रीमान, स्व.,
// अधिवक्ता and the like are added to the mask map when the existing passes do not hold them. This pass only adds
// entries: the existing finder and masking code are left as they are, and the result is the union of both.
import { compareForm, findUnmasked, mask } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { HINDI_COMMON_WORDS, isOrdinaryHindiWord, isOrdinaryWordAndName } from '@arzi/core/hindiOrdinaryWords';

const TITLES: readonly string[] = [
  'श्रीमती', 'श्रीमान्', 'श्रीमान', 'सुश्री', 'कुमारी', 'डॉक्टर', 'डॉ', 'डा', 'प्रोफेसर', 'प्रो', 'स्वर्गीय', 'स्व',
  'अधिवक्ता', 'अधि', 'न्यायमूर्ति', 'न्यायाधीश', 'जज', 'श्री',
];

// Words that end a name run after a title: the function words of a Hindi sentence, the honorifics and the court words.
const STOP_WORDS: ReadonlySet<string> = new Set([
  'और', 'या', 'एवं', 'तथा', 'अथवा', 'ने', 'को', 'का', 'की', 'के', 'से', 'में', 'पर', 'तक', 'द्वारा', 'प्रति', 'विरुद्ध',
  'बनाम', 'उर्फ', 'आदि', 'जी', 'साहब', 'पुत्र', 'पुत्री', 'पत्नी', 'पति', 'पिता', 'माता', 'भाई', 'बहन', 'निवासी',
  'निवासिनी', 'रहने', 'रहनेवाले', 'रहनेवाली', 'स्थित', 'सहित', 'मूल', 'वर्तमान', 'उपरोक्त', 'समक्ष', 'माननीय', 'विद्वान',
  'सरकार', 'न्यायालय', 'अदालत', 'धारा', 'अधिनियम', 'नियम', 'अंतर्गत', 'अधीन', 'प्रार्थी', 'प्रतिवादी', 'याचिकाकर्ता',
  'उत्तरदाता', 'साक्षी', 'गवाह', 'अधिवक्ता', 'वकील', 'जज', 'न्यायाधीश', 'न्यायमूर्ति', 'श्री', 'श्रीमती', 'श्रीमान',
  'सुश्री', 'कुमारी', 'डॉ', 'डॉक्टर', 'प्रो', 'प्रोफेसर', 'स्व', 'स्वर्गीय', 'है', 'हैं', 'था', 'थी', 'थे', 'कि', 'यह',
  'वह', 'ये', 'वे', 'इस', 'उस', 'इसके', 'उसके', 'एक', 'दो', 'तीन', 'नहीं', 'हो', 'होकर', 'कर', 'करते', 'करती', 'हुए',
  'हुआ', 'हुई', 'गया', 'गई', 'गए', 'दिया', 'दी', 'लिया', 'ली', 'रहा', 'रही', 'रहे', 'वाले', 'वाली', 'वाला', 'बताया',
  'कहा', 'आदेश', 'आवेदन', 'याचिका', 'प्रार्थना', 'निवेदन', 'सूचना', 'अनुसार', 'क्रम', 'संख्या', 'दिनांक', 'जिला',
  // Honorifics and collective words name nobody on their own.
  'महोदय', 'महोदया', 'श्रीमान्', 'साहिबान', 'गण',
  // Court and office words that end a name run as well.
  'पीठ', 'नियुक्त', 'लघुवाद', 'प्रथम', 'फीस', 'सीमांकन',
].map(compareForm));

const COMMON: ReadonlySet<string> = new Set(HINDI_COMMON_WORDS.map(compareForm));

// Devanagari letters and their marks; the danda, the double danda, the abbreviation sign and the digits are outside it,
// so a run ends at Devanagari punctuation and at a number.
const DEV_WORD = /^[\u0900-\u0963\u0971-\u097F\u200c\u200d]+$/u;
const DEV_WORD_AT = /^[\u0900-\u0963\u0971-\u097F\u200c\u200d]+/u;
const DEV_MARK = /^[\u0900-\u097F]$/u;

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const TITLE = [...TITLES].sort((a, b) => b.length - a.length).map(escape).join('|');
// A title at a word start, an optional full stop or Devanagari abbreviation sign, then horizontal space only: a line
// break ends the run.
const TITLE_BEFORE_NAME = new RegExp(`(?<![\u0900-\u0963\u0971-\u097F])(${TITLE})(?:[.\u0970])?[ \t\u00A0]+`, 'gu');
const SPACE_AT = /^[ \t\u00A0]+/u;
const LONGEST_RUN = 4;
const TITLE_BEFORE = new RegExp(`(?:^|[^\\u0900-\\u0963\\u0971-\\u097F])(${TITLE})(?:[.\\u0970])?[ \\t\\u00A0]+$`, 'u');

// True when the name stands whole somewhere in the texts outside a title: at that place it is not after its title.
const standsWithoutTitle = (name: string, texts: readonly string[]): boolean => {
  const phrase = name.split(' ').map(escape).join('[ \\t\\u00A0]+');
  const pattern = new RegExp(`(?<![\\u0900-\\u0963\\u0971-\\u097F])${phrase}(?![\\u0900-\\u0963\\u0971-\\u097F])`, 'gu');
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue;
    for (const match of text.matchAll(pattern)) {
      if (!TITLE_BEFORE.test(text.slice(0, match.index ?? 0))) return true;
    }
  }
  return false;
};

const isNameWord = (word: string): boolean => {
  if (!DEV_WORD.test(word)) return false;
  const letters = [...word];
  // A single letter or mark names nobody.
  if (letters.length <= 1 || letters.every((part) => DEV_MARK.test(part) && !/\p{L}/u.test(part))) return false;
  if (!/\p{L}/u.test(word)) return false;
  const key = compareForm(word);
  if (COMMON.has(key) || STOP_WORDS.has(key)) return false;
  return isOrdinaryHindiWord(word) === false || isOrdinaryWordAndName(word);
};

interface TitleRun { name: string; full: string }

const titleRuns = (text: string): TitleRun[] => {
  if (typeof text !== 'string' || text === '') return [];
  const found: TitleRun[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(TITLE_BEFORE_NAME)) {
    const start = match.index ?? 0;
    let at = start + match[0].length;
    const words: string[] = [];
    while (words.length < LONGEST_RUN) {
      const wordMatch = DEV_WORD_AT.exec(text.slice(at));
      if (wordMatch === null) break;
      const word = wordMatch[0];
      if (!isNameWord(word)) break;
      words.push(word);
      at += word.length;
      if (words.length === LONGEST_RUN) break;
      const space = SPACE_AT.exec(text.slice(at));
      if (space === null) break;
      at += space[0].length;
    }
    if (words.length === 0) continue;
    const name = words.join(' ');
    const key = compareForm(name);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    found.push({ name, full: text.slice(start, at) });
  }
  return found;
};

/** The Devanagari name runs that follow a Hindi title in one text, in the order they stand. */
export const hindiTitleNames = (text: string): string[] => titleRuns(text).map((run) => run.name);

const devanagariWords = (text: string): string[] =>
  (text.match(/[\u0900-\u0963\u0971-\u097F\u200c\u200d]+/gu) ?? []).map(compareForm).filter((word) => word !== '');

/** The register map with the names after Hindi titles added as hidden entries; existing entries and tokens stay. */
export const withHindiTitleHidden = (map: MaskMap, texts: readonly string[]): MaskMap => {
  const held = new Set(map.entries.map((entry) => compareForm(entry.original.trim())));
  const baseWords = map.entries.map((entry) => new Set(devanagariWords(entry.original))).filter((set) => set.size > 0);
  const accepted: Set<string>[] = [];
  const add: string[] = [];
  const shares = (set: Set<string>, candidate: Set<string>): boolean => [...set].some((word) => candidate.has(word));
  const inside = (set: Set<string>, candidate: Set<string>): boolean => [...set].every((word) => candidate.has(word));
  let next = 0;
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
  }
  const withAdded = (originals: readonly string[]): MaskMap => ({
    ...map,
    entries: [...map.entries, ...originals.map((original, order) => ({
      original, token: `[[PARTY_${String(next + order + 1)}]]`, hidden: true as const,
    }))],
  });
  const readings = (originals: readonly string[]): string[] => {
    const trial = withAdded(originals);
    const found: string[] = [];
    for (const text of texts) {
      if (typeof text !== 'string' || text === '') continue;
      for (const hit of findUnmasked(mask(text, trial), trial)) if (!found.includes(hit)) found.push(hit);
    }
    return found;
  };
  // True when the entry makes a name readable in the texts that the map without it does not.
  const introducesReading = (chosen: string): boolean => {
    const before = readings(add);
    const after = readings([...add, chosen]);
    return after.some((hit) => !before.includes(hit));
  };
  for (const text of texts) {
    for (const run of titleRuns(text)) {
      const nameKey = compareForm(run.name);
      if (nameKey === '' || held.has(nameKey)) continue;
      const nameSet = new Set(devanagariWords(run.name));
      const fullSet = new Set(devanagariWords(run.full));
      // A one-word name is not added: a map entry hides the name everywhere the whole word stands, and this pass
      // holds no place for a one-word entry beside the title alone.
      if (nameSet.size < 2) continue;
      const elsewhere = standsWithoutTitle(run.name, texts);
      let chosen = run.name;
      let candidate = nameSet;
      let fits = true;
      if (!elsewhere) {
        // An entry already in the map that shares a word but is not inside the name is covered by hiding the title
        // and the name together; a map entry outside that span leaves the run to the entries already there.
        for (const set of [...baseWords, ...accepted]) {
          if (!shares(set, candidate)) continue;
          if (inside(set, candidate)) continue;
          if (inside(set, fullSet)) {
            chosen = run.full;
            candidate = fullSet;
            continue;
          }
          fits = false;
          break;
        }
      }
      if (!fits || held.has(compareForm(chosen)) || accepted.some((set) => shares(set, candidate) && !inside(set, candidate))) continue;
      // A name that stands elsewhere without the title is added as the name itself, so every whole place of it is
      // hidden; when the map already holds a phrase that would then be read beside a token, the entry is left out.
      if (elsewhere && introducesReading(chosen)) continue;
      held.add(nameKey);
      held.add(compareForm(chosen));
      accepted.push(candidate);
      add.push(chosen);
    }
  }
  if (add.length === 0) return map;
  const extra: MaskEntry[] = add.map((original) => {
    next += 1;
    return { original, token: `[[PARTY_${String(next)}]]`, hidden: true };
  });
  return { ...map, entries: [...map.entries, ...extra] };
};
