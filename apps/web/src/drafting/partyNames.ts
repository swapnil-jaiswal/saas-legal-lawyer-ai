// Which names a text may no longer say, and whether a text says one. Both a register name and a text are read in one
// normal form, so that one name written two ways is one name.
import type { MatterBodyV1, Paragraph, Party, PartyRole, SectionDraft, SectionId } from '@arzi/core/matter';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { realParties } from '@arzi/core/hiddenWords';
import { partyNameTexts } from '@arzi/core/partyWords';
import { revisionInForce } from '@arzi/core/sections';
import { namesParty, PARTY_NAME_REASON, reasonsOf, withParty } from '@arzi/core/staleReasons';

// Composed and decomposed letters, apostrophes, hyphens, spaces, line breaks and the stops of initials read alike;
// soft hyphens, joiners, bold marks and bracket markers are read past.
const plain = (text: string): string => text.normalize('NFC')
  .replace(/[\u00ad\u200b-\u200d\ufeff]|\*\*|\[\[[^\]]*\]\]/g, '').replace(/[\u2018\u2019\u02bc\u2032`\u00b4]/g, "'")
  .replace(/(?<![\p{L}\p{M}\p{N}])(\p{L})\.(?!\p{N})/gu, '$1 ').replace(/[\s\u2010-\u2015\u2212-]+/g, ' ').trim();

// Titles that are also names ("Kumari Devi") are read past only when two words or more are left before a comma.
const HONORIFIC = /^(?:(?:shri|sri|shrimati|smt|sh|mr|mrs|ms|km|dr|prof|adv|advocate|capt|col|maj|lt|er|the|messrs|m\/s|late|श्रीमान|श्रीमती|श्रीमति|श्री|सुश्री|अधिवक्ता|डॉ|डा|स्व|मेसर्स)(?:\. ?| ))+/iu;
const NAME_TITLE = /^(?:miss|kumari|justice|ca|कुमारी)(?:\. ?| )/iu;
const unTitled = (name: string): string => {
  let left = name;
  for (;;) {
    const bare = left.replace(HONORIFIC, '');
    if (bare !== left) { left = bare; continue; }
    const cut = left.replace(NAME_TITLE, '');
    if (cut !== left && cut.split(',')[0]!.trim().split(/\s+/).length > 1) { left = cut; continue; }
    return left;
  }
};
// What follows the name itself: parentage, another name, who stands for it, age or place.
const RELATION = /(?:@|[ ,(]+(?:(?:s|w|d|r) ?\/ ?o|(?:son|wife|daughter|widow|resident) of|alias|through|(?:since )?deceased|dead|d\)|पुत्र|पुत्री|पत्नी|निवासी|उर्फ|द्वारा|मृतक|(?:&(?:amp;)?|and) ?(?:ors|anr|others|another)|(?:व|और|एवं|तथा) अन्य|आयु|aged (?:about )?\p{N}+|c ?\/ ?o|\(minor\)|minor\)?$)(?![\p{L}\p{M}])).*$/iu;
/** A name without honorific, parentage and closing stop, and its part before a comma: an office, or the name alone. */
interface Spelling { full: string; head: string }
const namesOf = (party: Party): Spelling[] => partyNameTexts(party)
  .map((name) => unTitled(plain(name)).replace(RELATION, '').replace(/[.,;: ]+$/, ''))
  .filter((name) => name !== '').map((full) => ({ full, head: full.split(',')[0]!.trim() || full }));
export const nameKey = (name: string): string => name.toLowerCase();

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * The name as whole words: a vowel sign is part of its word, and a Hindi postposition written on to a name is still the
 * name. The paper prints names in capitals too, so case is not read, except in a single Latin word ("State", "Will")
 * or a name of two characters, found only as typed, capitalised or in capitals. One character is never searched for.
 */
const wholeName = (name: string): RegExp | null => {
  const length = Array.from(name).length;
  if (length < 2) return null;
  const asWritten = length < 3 || (!name.includes(' ') && /\p{Script=Latin}/u.test(name));
  const forms = asWritten
    ? [name, name.charAt(0).toUpperCase() + name.slice(1).toLowerCase(), name.toUpperCase()] : [name];
  const joined = /\p{Script=Devanagari}$/u.test(name) ? '(?:ने|को|का|की|के|से|में|पर)?' : '';
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${forms.map(escaped).join('|')})${joined}(?![\\p{L}\\p{M}\\p{N}])`,
    asWritten ? 'gu' : 'giu');
};

const INSTITUTION = /(?<![\p{L}\p{M}])(?:state|union|government|govt|ministry|department|board|corporation|council|commission|authority|university|bank|company|limited|ltd|collector|commissioner|magistrate|panchayat|society|trust|committee|tribunal|court|college|school|hospital|municipal\p{L}*|राज्य|संघ|सरकार|विभाग|मंडल|मण्डल|निगम|परिषद्?|आयोग|विश्वविद्यालय|बैंक|कलेक्टर|आयुक्त|पंचायत|समिति|न्यास|न्यायालय)(?![\p{L}\p{M}])/iu;

// An unchosen role, a deponent or another person stands on no side, and matches either.
const sideOf = (party: Party): string | null => {
  const role: PartyRole | null = party.roleChosen === false ? null : party.role;
  return role === 'petitioner' ? 'petitioner'
    : role === 'respondent' || role === 'proforma_respondent' ? 'respondent' : null;
};

export interface WrongName { key: string; pattern: RegExp; longer: RegExp[] }

/**
 * Each name of `before` that no party of `now` carries on the same side (any side when `sides` is off). A party's own
 * name made longer into an institution's ("State" to "State of ...") is still carried. With each, the longer current
 * names that hold it, which are read past.
 */
export const wrongNames = (before: readonly Party[], now: readonly Party[], sides = true): WrongName[] => {
  const carried = realParties(now).map((party) => ({ id: party.id, side: sideOf(party), names: namesOf(party) }));
  const all = carried.flatMap((party) => party.names);
  return realParties(before).flatMap((party) => {
    const side = sides ? sideOf(party) : null;
    return namesOf(party).flatMap(({ full, head }) => {
      // "Secretary, Ministry of ..." is the same office only with the same ministry; a place or a detail added after a
      // comma to a name that stood alone is no change on any party, but a detail taken off is no change only on the
      // party that held the name, never on another party that holds the head alone.
      const sameName = (one: string, other: Spelling): boolean => nameKey(other.full) === nameKey(full)
        || ((one === party.id || full === head) && nameKey(other.head) === nameKey(head)
          && (other.full === other.head || full === head));
      const whole = wholeName(full);
      const right = carried.some((one) => (side === null || one.side === null || one.side === side)
        && one.names.some((other) => sameName(one.id, other) || (one.id === party.id && whole !== null
          && other.full.length > full.length && other.full.search(whole) >= 0 && INSTITUTION.test(other.full))));
      if (right) return [];
      // The part before the comma is searched for by itself only when it is more than one word and no party has it now.
      const name = head.includes(' ') && !all.some((other) => nameKey(other.head) === nameKey(head)) ? head : full;
      const pattern = wholeName(name);
      if (pattern === null) return [];
      const longer = all.flatMap((other) => [other.full, other.head])
        .filter((other) => other.length > name.length && other.search(pattern) >= 0).sort((a, b) => b.length - a.length);
      return [{ key: nameKey(name), pattern, longer: longer.flatMap((other) => wholeName(other) ?? []) }];
    });
  });
};

// A paragraph keeps its object through an edit of the register, so its normal form is made once.
const read = new WeakMap<Paragraph, string>();
const plainOf = (paragraph: Paragraph): string => {
  let text = read.get(paragraph);
  if (text === undefined) read.set(paragraph, text = plain(paragraph.text));
  return text;
};

export const saysAny = (paragraphs: readonly Paragraph[], wrong: readonly WrongName[]): boolean =>
  wrong.length > 0 && paragraphs.some((paragraph) => wrong.some(({ pattern, longer }) =>
    longer.reduce((text, other) => text.replace(other, '\u0000'), plainOf(paragraph)).search(pattern) >= 0));

/**
 * The names of the register as the draft was opened that a new text of a section may not say. A name that the section's
 * text said while nothing held it was let stand by the advocate, and is not asked about again. With `sides`, a name
 * that has moved to the other side counts too, let stand or not: the new text may be the older one.
 */
export const oldNamesFor = (opened: readonly Party[], now: readonly Party[], was: SectionDraft | undefined,
  sides: boolean): WrongName[] => {
  const gone = wrongNames(opened, now, false);
  const free = was !== undefined && !(was.status === 'stale'
    && (namesParty(was.staleBecause) || was.staleBecause === CASE_STALE_REASON));
  const text = free ? revisionInForce(was)?.paragraphs ?? [] : [];
  const asked = gone.filter((name) => !saysAny(text, [name]));
  if (!sides) return asked;
  const keys = new Set(gone.map((name) => name.key));
  return [...asked, ...wrongNames(opened, now).filter((name) => !keys.has(name.key))];
};

/** The draft with the section held when its new text in force brings back an old name; `was` is the section before. */
export const withOldNamesHeld = (m: MatterBodyV1, sectionId: SectionId, opened: readonly Party[],
  was: SectionDraft | undefined, sides = true): MatterBodyV1 => {
  const section = m.sections[sectionId];
  if (section === undefined || (section.status === 'stale' && section.staleBecause === CASE_STALE_REASON)
    || !saysAny(revisionInForce(section)?.paragraphs ?? [], oldNamesFor(opened, m.parties, was, sides))) return m;
  return { ...m, sections: { ...m.sections, [sectionId]: withParty(section) } };
};

/**
 * The draft with the party mark ended when its text in force says none of the names `known` had and the register now has
 * not. Another reason left beside it stays; alone, the section is a drafted one again.
 */
export const withPartyMarkEnded = (m: MatterBodyV1, sectionId: SectionId, known: readonly Party[]): MatterBodyV1 => {
  const section = m.sections[sectionId];
  if (section === undefined || !namesParty(section.staleBecause) || section.status !== 'stale'
    || saysAny(revisionInForce(section)?.paragraphs ?? [], wrongNames(known, m.parties))) return m;
  const older = reasonsOf(section.staleBecause).find((reason) => reason !== PARTY_NAME_REASON) ?? null;
  return { ...m, sections: { ...m.sections,
    [sectionId]: { ...section, status: older === null ? 'drafted' : 'stale', staleBecause: older } } };
};
