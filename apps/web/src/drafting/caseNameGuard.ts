// C4-3: the guard before each request of a paper that holds register links. Built on withCaseNames.
import type { CasePerson } from '@arzi/core/caseTypes';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import { paperStateOf } from '@arzi/core/caseMembership';
import { decideNames, sentenceKeyOf, type NameDecision, type OpenNameWord, type PaperLeaves, type PlaceSource } from '@arzi/core/caseNameDecisions';
import { devanagariRunsForHidden, latinRunsForHidden, withCaseNames } from '@arzi/core/caseWords';
import { hiddenPeople } from '@arzi/core/casePeople';
import { foldName } from '@arzi/core/caseNameForms';
import { addGuardEntries } from '@arzi/core/hiddenWords';
import { sharedWordKeepsOwnMark } from '@arzi/core/paperLayout';
import { buildMaskMapFromParties, findUnmaskedPlaces, hiddenPlaces, isCommonWord, maskDeep, suggestNames, unmask, type MaskMap } from '@arzi/core/masking';
import { suggestHindiNames } from '../features/hindi/hindiNames';

// Fixed app-generated request fields and enum values: ids, keys and the task names, never free text.
const NOT_TEXT_KEYS: ReadonlySet<string> = new Set([
  'task', 'matterId', 'requestId', 'docType', 'sectionId', 'language', 'id', 'factIds', 'role', 'basis',
  'key', 'annexure', 'status', 'kind', 'authorityId', 'passageId', 'docId',
]);

/** The fields of a request that hold the words of a judgment, or the pages of a document being read. */
const SOURCE_KEYS: Readonly<Record<string, PlaceSource>> = { authorities: 'judgment', passages: 'judgment', passage: 'judgment', pages: 'document' };
const sourceAt = (key: string, above: PlaceSource): PlaceSource =>
  (Object.prototype.hasOwnProperty.call(SOURCE_KEYS, key) ? SOURCE_KEYS[key] as PlaceSource : above);

interface TextAt { text: string; where: PlaceSource }
const collectStrings = (value: unknown, key: string | null, out: TextAt[], where: PlaceSource = 'draft'): void => {
  if (typeof value === 'string') {
    if (key === null || !NOT_TEXT_KEYS.has(key)) out.push({ text: value, where });
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, key, out, where);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [itemKey, item] of Object.entries(value)) collectStrings(item, itemKey, out, sourceAt(itemKey, where));
  }
};

/** Every string the built request carries that can hold free text: the whole body is walked, so a support-check
 *  passage, an authority title or a passage text is read like any other field. Only ids, keys and enum values are
 *  left out. */
const requestTexts = (request: unknown): TextAt[] => {
  const out: TextAt[] = [];
  collectStrings(request, null, out);
  return out.filter((one) => one.text.trim() !== '');
};

const MAX_PASSES = 4;
type Piece = NameDecision['places'][number];

/** The words of the found pieces that the map would leave readable: a gap between what the finder and the masker read. */
const uncovered = (texts: readonly string[], pieces: readonly Piece[], map: MaskMap): { text: string; textIndex: number }[] => {
  if (pieces.length === 0) return [];
  const hidden = hiddenPlaces(texts, map);
  const left: { text: string; textIndex: number }[] = [];
  for (const piece of pieces) {
    const text = texts[piece.textIndex] as string;
    const places = hidden[piece.textIndex] ?? [];
    if (places.some((place) => place.start <= piece.start && piece.end <= place.end)) continue;
    for (const word of text.slice(piece.start, piece.end).matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      const start = piece.start + word.index;
      const end = start + word[0].length;
      if (places.some((place) => place.start <= start && end <= place.end)) continue;
      // A lone initial can't be hidden by itself: the whole piece is offered instead.
      const alone = Array.from(word[0].replace(/[^\p{L}]/gu, '')).length < 2;
      const whole = alone ? wholeWordsAt(text, piece.start, piece.end) : wholeWordsAt(text, start, end);
      if (!left.some((one) => one.text === whole && one.textIndex === piece.textIndex)) left.push({ text: whole, textIndex: piece.textIndex });
    }
  }
  return left;
};

const WORD_CHAR = /[\p{L}\p{M}\p{N}\u200b-\u200d\u2060\ufeff\u00ad]/u;
/** The piece with the letters, marks and digits written against it: hiding "Ltd" alone would not hide "Ltd1". */
const wholeWordsAt = (text: string, start: number, end: number): string => {
  let from = start;
  let to = end;
  while (from > 0 && WORD_CHAR.test(text[from - 1] as string)) from -= 1;
  while (to < text.length && WORD_CHAR.test(text[to] as string)) to += 1;
  return text.slice(from, to).trim();
};

/** Where the letters of a name stand in a text with a few other marks between them, or null. */
const lettersApart = (text: string, name: string): { start: number; end: number } | null => {
  const letters = Array.from(name.normalize('NFC')).filter((char) => /[\p{L}\p{M}\p{N}]/u.test(char));
  if (letters.length < 2) return null;
  const match = new RegExp(letters.join('(?:%[0-9a-f]{2}|[^\\p{L}\\p{N}]){0,8}?'), 'iu').exec(text);
  return match === null ? null : { start: match.index, end: match.index + match[0].length };
};

const placeRow = (piece: string, tried: ReadonlySet<string>, where: PlaceSource, words: readonly string[] = [piece]): OpenNameWord => ({
  word: foldName(piece), shown: piece, people: [], visibleParty: null, sentences: [], joined: [...words], place: piece, where,
  ...(words.every((word) => tried.has(word)) ? { stuck: true as const } : {}),
});

/** The same words stand in a second text too. A text the advocate can't change is the one to tell. */
const alsoAt = (rows: readonly OpenNameWord[], word: string, where: PlaceSource): void => {
  const row = rows.find((one) => one.word === word && one.where === 'draft');
  if (row !== undefined) row.where = where;
};

/** The words of a name that still stand in a text when another part of it is hidden already. */
const wordsLeft = (text: string, name: string): string[] => {
  const standing = new Set((text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []));
  return (name.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).flatMap((word) => {
    if (Array.from(word.replace(/[^\p{L}]/gu, '')).length < 3 || isCommonWord(word)) return [];
    return [...standing].filter((one) => foldName(one) === foldName(word));
  });
};

/** The places the last check would refuse, read before anything is sent. The case's own names are looked for whether
 *  or not the finder saw them, so a spelling it misses is asked about and never sent. */
const refusedRows = (i: { request: unknown; map: MaskMap; have: Set<string>; tried: ReadonlySet<string>;
  open: readonly OpenNameWord[] }): OpenNameWord[] => {
  const rows: OpenNameWord[] = [];
  const visit = (value: unknown, where: PlaceSource): void => {
    if (typeof value === 'string') {
      for (const hit of findUnmaskedPlaces(value, i.map)) {
        const at = hit.piece === null ? -1 : value.indexOf(hit.piece);
        const found = at < 0 ? lettersApart(value, hit.name) : { start: at, end: at + (hit.piece as string).length };
        const words = found === null ? wordsLeft(value, hit.name) : [];
        const piece = found !== null ? wholeWordsAt(value, found.start, found.end)
          : words.length > 0 ? words.join(' ') : hit.piece ?? hit.name;
        const word = foldName(piece);
        if (word === '') continue;
        if (i.have.has(word)) {
          alsoAt([...i.open, ...rows], word, where);
          continue;
        }
        i.have.add(word);
        rows.push(placeRow(piece, i.tried, where, words.length > 0 ? words : [piece]));
      }
    } else if (Array.isArray(value)) value.forEach((item) => visit(item, where));
    else if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) visit(item, sourceAt(key, where));
    }
  };
  visit(maskDeep(i.request, i.map), 'draft');
  return rows;
};

/** A hidden person's whole name in the other script, when that spelling was never confirmed: it is asked about and
 *  never hidden by itself. Only names of two words or more: a single word of the other script (कमल, राज) is most
 *  often an ordinary word, and is looked for only once the advocate has added the spelling. */
const otherScriptRows = (i: { texts: readonly string[]; people: readonly CasePerson[]; parties: readonly Party[];
  leaves: PaperLeaves; have: Set<string> }): OpenNameWord[] => {
  const hidden = hiddenPeople(i.people);
  const formsOf = (person: CasePerson): string[] => [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]
    .filter((raw) => typeof raw === 'string');
  const wholeRuns = (found: readonly string[]): string[] => [...new Set(found)].filter((run) => /\S\s+\S/u.test(run.trim()));
  const hindi = wholeRuns(i.texts.flatMap((text) => suggestHindiNames(text)));
  const noLatin = hidden.filter((person) => !formsOf(person).some((raw) => /\p{Script=Latin}/u.test(raw)));
  const latin = noLatin.length === 0 ? [] : wholeRuns(i.texts.flatMap((text) => suggestNames(text)));
  const runs = [...devanagariRunsForHidden(hindi, hidden, i.parties), ...latinRunsForHidden(latin, noLatin, i.parties)];
  const covered = new Set(i.parties.filter((party) => party.hidden === true).map((party) => foldName(party.name)));
  const rows: OpenNameWord[] = [];
  for (const run of [...new Set(runs)].sort()) {
    const word = foldName(run);
    if (word === '' || i.have.has(word) || covered.has(word)) continue;
    // One person must own every word of it, and must not hold this very spelling already.
    const owners = hidden.filter((person) => !formsOf(person).some((raw) => foldName(raw) === word)
      && (devanagariRunsForHidden([run], [person], []).length > 0 || latinRunsForHidden([run], [person], []).length > 0));
    if (owners.length === 0) continue;
    const typed = new Set<string>();
    const sentences: string[] = [];
    const letters = new RegExp(run.trim().split(/\s+/u).map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('\\s+'), 'giu');
    for (const text of i.texts) {
      for (const match of text.matchAll(letters)) typed.add(match[0]);
      for (const sentence of text.split(/(?<=[।॥.!?])\s+|\n+/u).map((part) => part.trim())) {
        if (!sentences.includes(sentence) && foldName(sentence).includes(word)) sentences.push(sentence);
      }
    }
    const left = new Set(i.leaves[word] ?? []);
    if (sentences.length > 0 && sentences.every((sentence) => left.has(sentenceKeyOf(sentence)))) continue;
    i.have.add(word);
    rows.push({ word, shown: run, people: owners.map((person) => person.name), visibleParty: null, sentences,
      sentenceCounts: sentences.map(() => 1), joined: typed.size === 0 ? [run] : [...typed] });
  }
  return rows;
};

/** Builds the request, looks for the case's names in every text of it, and builds it again from the matter that hides
 *  them when one was missing. people null (no register, or the switch is off): exactly build(matter). */
export const guardRequest = <R>(i: { matter: MatterBodyV1; people: readonly CasePerson[] | null; build(matter: MatterBodyV1): R;
  newId(): string; names?: { choices: CaseNameChoices | null; leaves: PaperLeaves; hideWords?: readonly string[] } }):
  { matter: MatterBodyV1; request: R; added: string[]; open: OpenNameWord[]; leave: string[] } => {
  let matter = i.matter;
  let request = i.build(matter);
  if (i.people === null) return { matter: i.matter, request, added: [], open: [], leave: [] };
  // The card's sentences are the advocate's own text: the request's stand-in marks are put back on screen only,
  // never in the request. Every text read here (for the rows and their sentence keys) is read the same way.
  const shownTexts = (req: unknown, parties: readonly Party[]): string[] => {
    const map = buildMaskMapFromParties([...parties], { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) });
    return [...new Set(requestTexts(req).map((one) => unmask(one.text, map)))];
  };
  const sourcesOf = (req: unknown, parties: readonly Party[], texts: readonly string[]): PlaceSource[] => {
    const map = buildMaskMapFromParties([...parties], { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) });
    const held = new Map<string, PlaceSource>();
    for (const one of requestTexts(req)) {
      const text = unmask(one.text, map);
      if (held.get(text) === undefined || held.get(text) === 'draft') held.set(text, one.where);
    }
    return texts.map((text) => held.get(text) ?? 'draft');
  };
  const added: string[] = [];
  if (i.names !== undefined) {
    if (paperStateOf(matter as unknown as Record<string, unknown>) === null) {
      return { matter: i.matter, request, added: [], open: [], leave: [] };
    }
    const names = i.names;
    const hideWords = (names.hideWords ?? []).filter((word) => typeof word === 'string' && word.trim() !== '');
    const partiesOf = (body: MatterBodyV1): readonly Party[] => (Array.isArray(body.parties) ? body.parties : []);
    const add = (pieces: readonly string[]): boolean => {
      const before = new Set<Party>(partiesOf(matter));
      const guarded = addGuardEntries(matter, pieces, i.newId) as MatterBodyV1;
      const fresh = partiesOf(guarded).filter((party) => !before.has(party));
      if (fresh.length === 0) return false;
      added.push(...fresh.map((party) => party.name));
      matter = guarded;
      request = i.build(matter);
      return true;
    };
    // The paper's own map, and with it every confirmed form and every word marked Hide, found or not. The extra
    // entries serve this check only: they are never saved on the paper and never sent.
    const mapWith = (extra: readonly string[], leave: readonly string[]): MaskMap => {
      const parties = extra.length === 0 ? partiesOf(matter) : addGuardEntries({ parties: partiesOf(matter) }, extra).parties;
      const map = buildMaskMapFromParties([...parties], { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) });
      const skip = leave.filter((word) => word !== '');
      return skip.length === 0 ? map : { ...map, skip };
    };
    let texts = shownTexts(request, partiesOf(matter));
    const decide = (): NameDecision => decideNames({ texts, people: i.people as readonly CasePerson[],
      parties: partiesOf(matter), choices: names.choices, leaves: names.leaves });
    let decision = decide();
    // Names in a shape the finder does not read (a tab, a wrapped line) but the masker does are hidden as they stand.
    const seenByMask = (): string[] => {
      const map = mapWith(decision.watch, decision.leave);
      const own = new Set(partiesOf(matter).map((party) => party.name));
      const guards = new Map(map.entries.filter((entry) => entry.guard === true).map((entry) => [entry.token, entry.original]));
      // A name not on the paper yet, or one that stands here in another spelling: each spelling gets an entry of its
      // own, so it comes back exactly as typed.
      return hiddenPlaces(texts, map).flatMap((places, index) => places.flatMap((place) => {
        const original = guards.get(place.token);
        if (original === undefined) return [];
        const typed = (texts[index] as string).slice(place.start, place.end);
        return typed !== original || !own.has(original) ? [typed] : [];
      }));
    };
    for (let pass = 0; pass < MAX_PASSES; pass += 1) {
      const wanted = [...decision.hide, ...hideWords, ...seenByMask()];
      if (!add(wanted)) break;
      texts = shownTexts(request, partiesOf(matter));
      decision = decide();
    }
    const { leave } = decision;
    const open = [...decision.open];
    // The longer words shown on a row are answered there, never a second time as a place of their own.
    const have = new Set(open.flatMap((row) => [row.word, ...row.joined.map(foldName)]));
    open.push(...otherScriptRows({ texts, people: i.people, parties: partiesOf(matter), leaves: names.leaves, have }));
    const tried = new Set(hideWords);
    // Words that stand both in the draft and in a judgment can't all be changed by the advocate, so the other text counts.
    const sources = sourcesOf(request, partiesOf(matter), texts);
    for (const piece of uncovered(texts, decision.places, mapWith([], leave))) {
      const row = placeRow(piece.text, tried, sources[piece.textIndex] ?? 'draft');
      if (row.word === '') continue;
      if (have.has(row.word)) {
        alsoAt(open, row.word, row.where ?? 'draft');
        continue;
      }
      have.add(row.word);
      open.push(row);
    }
    open.push(...refusedRows({ request, map: mapWith(decision.watch, leave), have, tried, open: [...open] }));
    return { matter, request, added, open, leave };
  }
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const texts = shownTexts(request, Array.isArray(matter.parties) ? matter.parties : []);
    // The Devanagari spelling of a Latin-registered hidden person is found by the Hindi name detector, but only a
    // run that matches a hidden person (and no visible party) is passed as a hidden word on the paper.
    const hindi = [...new Set(texts.flatMap((text) => suggestHindiNames(text)))];
    const runs = devanagariRunsForHidden(hindi, i.people, Array.isArray(matter.parties) ? matter.parties : []);
    const guarded = withCaseNames(matter, texts, i.people, i.newId, runs);
    if (guarded.added.length === 0) break;
    added.push(...guarded.added);
    matter = guarded.matter;
    request = i.build(matter);
  }
  return { matter, request, added, open: [], leave: [] };
};
