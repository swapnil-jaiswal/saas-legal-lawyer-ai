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

// Titles of a post: the name after one of them is taken only when it holds two or more name words or the next word
// is ने, को, के, की or का.
const OFFICE_TITLES: ReadonlySet<string> = new Set(['न्यायाधीश', 'जज', 'न्यायमूर्ति', 'अधिवक्ता', 'प्रो']);
const AFTER_OFFICE = /^[ \t\u00A0]*(?:ने|को|के|की|का)(?![\u0900-\u0963\u0971-\u097F])/u;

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
  'महोदय', 'महोदया', 'साहिबान', 'साहिबा', 'गण', 'संघ', 'परिषद', 'मंडल', 'पीठ', 'नियुक्त', 'लघुवाद', 'बोनो',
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
    const title = match[1] ?? '';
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
    // After a title of a post one word is a name only when ने, को, के, की or का follows it.
    if (OFFICE_TITLES.has(title) && words.length < 2 && !AFTER_OFFICE.test(text.slice(at))) continue;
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
  const added: { chosen: string; bare: string }[] = [];
  const shares = (set: Set<string>, candidate: Set<string>): boolean => [...set].some((word) => candidate.has(word));
  const inside = (set: Set<string>, candidate: Set<string>): boolean => [...set].every((word) => candidate.has(word));
  for (const text of texts) {
    for (const run of titleRuns(text)) {
      const nameKey = compareForm(run.name);
      if (nameKey === '' || held.has(nameKey)) continue;
      const nameSet = new Set(devanagariWords(run.name));
      const fullSet = new Set(devanagariWords(run.full));
      if (nameSet.size === 0) continue;
      // An entry already in the map that shares a word but is not inside the name is covered by hiding the title
      // and the name together; a map entry outside that span leaves the run to the entries already there.
      let chosen = run.name;
      let candidate = nameSet;
      let fits = true;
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
      if (!fits || held.has(compareForm(chosen)) || accepted.some((set) => shares(set, candidate) && !inside(set, candidate))) continue;
      held.add(nameKey);
      held.add(compareForm(chosen));
      accepted.push(candidate);
      add.push(chosen);
      added.push({ chosen, bare: run.name });
    }
  }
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
  const withExtra: MaskMap = { ...map, entries: [...map.entries, ...extra] };
  // A titled entry whose bare name stands in the texts is taken together with the bare name, so every place of the
  // name is hidden and the guard reads none of it.
  if (added.some((item) => compareForm(item.chosen) !== compareForm(item.bare))) {
    const refuses = (candidate: MaskMap): boolean =>
      texts.some((text) => text !== '' && findUnmasked(mask(text, candidate), candidate).length > 0);
    if (refuses(withExtra) && !refuses(map)) {
      const known = new Set(withExtra.entries.map((entry) => compareForm(entry.original.trim())));
      let bareNext = next;
      const bareEntries: MaskEntry[] = [];
      for (const item of added) {
        const key = compareForm(item.bare);
        if (key === '' || known.has(key)) continue;
        known.add(key);
        bareNext += 1;
        bareEntries.push({ original: item.bare, token: `[[PARTY_${String(bareNext)}]]` });
      }
      if (bareEntries.length > 0) return { ...withExtra, entries: [...withExtra.entries, ...bareEntries] };
    }
  }
  return withExtra;
};
