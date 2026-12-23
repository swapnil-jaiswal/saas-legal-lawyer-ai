// The Hindi title pass and the added-entries keep step read the texts once and index them. On 2,000 generated
// inputs (Hindi names and titles, English names, long numbers) the indexed versions give the same map as the
// earlier whole-text versions, which are kept here as copies. Invented names, numbers and facts only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, compareForm, findUnmasked, mask, maskDeep } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { HINDI_COMMON_WORDS, isOrdinaryHindiWord, isOrdinaryWordAndName } from '@arzi/core/hindiOrdinaryWords';
import { withHindiTitleHidden } from './hindiTitleNames';
import { withAddedEntriesKept } from './docAnswerNames';

// ---- earlier withHindiTitleHidden (whole-text readings, for comparison only) ----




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
const _oldHindiTitleNames = (text: string): string[] => titleRuns(text).map((run) => run.name);

const devanagariWords = (text: string): string[] =>
  (text.match(/[\u0900-\u0963\u0971-\u097F\u200c\u200d]+/gu) ?? []).map(compareForm).filter((word) => word !== '');

/** The register map with the names after Hindi titles added as hidden entries; existing entries and tokens stay. */
const oldWithHindiTitleHidden = (map: MaskMap, texts: readonly string[]): MaskMap => {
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

// ---- earlier withAddedEntriesKept (for comparison only) ----
/** True when the final check of the outgoing body would find a name still readable with this map. */
const checkRefuses = (subject: unknown, map: MaskMap): boolean => {
  const json = JSON.stringify(maskDeep(subject, map));
  return typeof json === 'string' && findUnmasked(json, map).length > 0;
};

const entryKey = (entry: MaskEntry): string => `${entry.original}\u0000${entry.token}`;
const TOKEN_IN_TEXT = /\[\[[A-Z]+_\d+\]\]/gu;

/**
 * The stretches of a text that a map hides, as [start, end) pairs: the masked text is read as the text's own runs
 * between tokens, each found in order in the text, and every stretch between two runs is hidden.
 */
const hiddenStretches = (text: string, map: MaskMap): (readonly [number, number])[] => {
  const masked = mask(text, map);
  if (masked === text) return [];
  const runs = masked.split(TOKEN_IN_TEXT);
  const stretches: (readonly [number, number])[] = [];
  let from = 0;
  runs.forEach((run, index) => {
    const at = run === '' ? from : text.indexOf(run, from);
    const start = at < 0 ? from : at;
    if (index > 0 && start > from) stretches.push([from, start]);
    from = at < 0 ? from : start + run.length;
  });
  if (runs.length > 1 && from < text.length && runs[runs.length - 1] === '') stretches.push([from, text.length]);
  return stretches;
};

/** The places (not spaces) inside the given stretches of a text. */
const placesIn = (text: string, stretches: readonly (readonly [number, number])[]): Set<number> => {
  const places = new Set<number>();
  for (const [start, end] of stretches) for (let i = start; i < end; i += 1) if (!/\s/u.test(text.charAt(i))) places.add(i);
  return places;
};

/** By text, the stretches the base map hides in which the given map leaves a place readable. */
const placesLeftReadable = (texts: readonly string[], base: MaskMap, map: MaskMap): Map<number, (readonly [number, number])[]> => {
  const out = new Map<number, (readonly [number, number])[]>();
  texts.forEach((text, index) => {
    const before = hiddenStretches(text, base);
    if (before.length === 0) return;
    const after = placesIn(text, hiddenStretches(text, map));
    const open = before.filter((stretch) => [...placesIn(text, [stretch])].some((place) => !after.has(place)));
    if (open.length > 0) out.set(index, open);
  });
  return out;
};

/** The added entries whose own spelling stands in a text over one of the given stretches. */
const entriesOver = (added: readonly MaskEntry[], texts: readonly string[],
  stretches: Map<number, (readonly [number, number])[]>): Set<string> => {
  const found = new Set<string>();
  for (const [index, list] of stretches) {
    const text = texts[index] ?? '';
    for (const entry of added) {
      if (entry.original === '' || found.has(entryKey(entry))) continue;
      for (let at = text.indexOf(entry.original); at !== -1; at = text.indexOf(entry.original, at + 1)) {
        const end = at + entry.original.length;
        if (list.some(([start, stop]) => at < stop && end > start)) {
          found.add(entryKey(entry));
          break;
        }
      }
    }
  }
  return found;
};

/**
 * The full map kept to the added entries that keep two conditions: every place of the texts that the base map hides
 * is still hidden, and the final check refuses nothing it does not refuse with the base map. Added entries over a
 * place left readable are dropped (all of them when none is found there); then, when the check refuses with the
 * added entries and not without them, they are tried in groups, halving a group the check refuses. When nothing has
 * to be dropped this costs one reading of the places and one check.
 */
const oldWithAddedEntriesKept = (base: MaskMap, full: MaskMap, texts: readonly string[], subject: unknown): MaskMap => {
  const baseKeys = new Set(base.entries.map(entryKey));
  const added = full.entries.filter((entry) => !baseKeys.has(entryKey(entry)));
  if (added.length === 0) return full;
  const mapOf = (keys: ReadonlySet<string>): MaskMap =>
    ({ ...full, entries: full.entries.filter((entry) => baseKeys.has(entryKey(entry)) || keys.has(entryKey(entry))) });

  let keys = new Set(added.map(entryKey));
  for (let round = 0; round < 4 && keys.size > 0; round += 1) {
    const left = placesLeftReadable(texts, base, mapOf(keys));
    if (left.size === 0) break;
    const over = entriesOver(added.filter((entry) => keys.has(entryKey(entry))), texts, left);
    keys = over.size === 0 || round === 3 ? new Set() : new Set([...keys].filter((key) => !over.has(key)));
  }
  if (keys.size > 0 && placesLeftReadable(texts, base, mapOf(keys)).size > 0) keys = new Set();

  const candidates = added.filter((entry) => keys.has(entryKey(entry)));
  if (candidates.length === 0) return mapOf(new Set());
  if (!checkRefuses(subject, mapOf(keys)) || checkRefuses(subject, base)) return mapOf(keys);
  const kept = new Set<string>();
  const tryGroup = (group: readonly MaskEntry[]): void => {
    if (group.length === 0) return;
    const trial = new Set([...kept, ...group.map(entryKey)]);
    if (!checkRefuses(subject, mapOf(trial)) && placesLeftReadable(texts, base, mapOf(trial)).size === 0) {
      for (const entry of group) kept.add(entryKey(entry));
      return;
    }
    if (group.length === 1) return;
    const half = Math.ceil(group.length / 2);
    tryGroup(group.slice(0, half));
    tryGroup(group.slice(half));
  };
  tryGroup(candidates);
  return mapOf(kept);
};

const makeRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const HINDI_FIRST = ['ज़ोरवन', 'मिरेल', 'टोरविक', 'पेल्सर', 'ओंद्रेक', 'ब्रामिल'];
const HINDI_SECOND = ['क्विलफ़ेदर', 'टंडाकर', 'भंडरी', 'घुमरो', 'वाल्वी', 'कोरवा'];
const LATIN_FIRST = ['Torvik', 'Mirel', 'Zorvan', 'Pelsar', 'Ondrek', 'Bramil'];
const LATIN_LAST = ['Quillfeather', 'Tandakar', 'Bhandry', 'Ghumro', 'Valvi', 'Korwa'];
const GEN_TITLES = ['श्री', 'श्रीमती', 'सुश्री', 'कुमारी', 'डॉ.', 'प्रोफेसर', 'स्व.', 'अधिवक्ता', 'श्रीमान'];

interface Generated { map: MaskMap; full: MaskMap; texts: string[] }

const generate = (index: number): Generated => {
  const random = makeRandom(5000 + index * 7919);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const first = pick(LATIN_FIRST);
  const last = pick(LATIN_LAST);
  const hindiFirst = pick(HINDI_FIRST);
  const hindiSecond = pick(HINDI_SECOND);
  const otherFirst = pick(HINDI_FIRST);
  const otherSecond = pick(HINDI_SECOND);
  const number = String(100000000 + Math.floor(random() * 800000000));
  const groups = `${number.slice(0, 4)} ${number.slice(4, 8)} ${number.slice(8)}`;
  const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: `${first} ${last}`, aliases: [],
    description: '' }];
  const base = buildMaskMapFromParties(parties);
  const entries: MaskEntry[] = [...base.entries];
  let next = entries.length;
  // Sometimes a Hindi name word is already held by the map, so the sharing rules of the title pass are exercised.
  if (random() < 0.4) {
    next += 1;
    entries.push({ original: `${hindiFirst} ${otherSecond}`, token: `[[PARTY_${String(next)}]]`, hidden: true });
  }
  if (random() < 0.3) {
    next += 1;
    entries.push({ original: pick(HINDI_SECOND), token: `[[PARTY_${String(next)}]]`, hidden: true });
  }
  const map: MaskMap = { entries };
  const pieces: string[] = [
    `${pick(GEN_TITLES)} ${hindiFirst} ${hindiSecond} ने कहा।`,
    `${hindiFirst} ${hindiSecond} आए।`,
  ];
  if (random() < 0.6) pieces.push(`${hindiFirst} ${hindiSecond} ने ${pick(GEN_TITLES)} ${otherFirst} ${otherSecond} को सूचना दी।`);
  if (random() < 0.5) pieces.push(`${pick(GEN_TITLES)} ${otherFirst} ${otherSecond}, ${pick(GEN_TITLES)} ${hindiFirst} ${hindiSecond} पुत्र ${otherFirst} ${otherSecond}`);
  if (random() < 0.5) pieces.push(`The tenant ${first} ${last} paid to ${pick(LATIN_FIRST)} ${pick(LATIN_LAST)} on 12-03-2024.`);
  if (random() < 0.5) pieces.push(`The account ${number} was read.`);
  if (random() < 0.3) pieces.push(`The card ${groups} was read beside ${first}.`);
  if (random() < 0.3) pieces.push(`${hindiFirst} ${hindiSecond} ने कहा।\n${pick(GEN_TITLES)} ${otherFirst} ${otherSecond} आए।`);
  if (random() < 0.25) pieces.push(`The account ${number.slice(0, 5)}-${number.slice(5)} was read by ${hindiFirst} ${hindiSecond}.`);
  const texts = random() < 0.5 ? pieces : [pieces.join(' ')];

  // The full map for the keep step adds hidden entries of both kinds over the same texts.
  const fullEntries: MaskEntry[] = entries.map((entry) => ({ ...entry }));
  let fullNext = next;
  const addOne = (original: string): void => {
    if (fullEntries.some((entry) => entry.original === original)) return;
    fullNext += 1;
    fullEntries.push({ original, token: `[[PARTY_${String(fullNext)}]]`, hidden: true });
  };
  addOne(`${hindiFirst} ${hindiSecond}`);
  addOne(number);
  if (random() < 0.4) addOne(groups);
  if (random() < 0.3) addOne(`${first} ${last}`);
  if (random() < 0.3) addOne(otherFirst);
  const full: MaskMap = { entries: fullEntries };
  return { map, full, texts };
};

describe('texts read once', () => {
  it('the indexed Hindi title pass and keep step give the same maps as the whole-text versions', () => {
    for (let index = 0; index < 2000; index += 1) {
      const { map, full, texts } = generate(index);
      const before = oldWithHindiTitleHidden(map, texts);
      const after = withHindiTitleHidden(map, texts);
      expect(after, `hindi index ${String(index)}`).toEqual(before);
      const keptBefore = oldWithAddedEntriesKept(map, full, texts, texts);
      const keptAfter = withAddedEntriesKept(map, full, texts, texts);
      expect(keptAfter, `kept index ${String(index)}`).toEqual(keptBefore);
    }
  }, 300000);
});
