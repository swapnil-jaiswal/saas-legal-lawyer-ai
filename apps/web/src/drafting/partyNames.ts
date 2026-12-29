// Which names a text may no longer say, and whether a text says one. Both a register name and a text are read in one
// normal form, so that one name written two ways is one name.
import type { MatterBodyV1, Paragraph, Party, PartyRole, SectionId } from '@arzi/core/matter';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { PARTY_NAME_REASON } from '@arzi/core/exportGate';
import { realParties } from '@arzi/core/hiddenWords';
import { revisionInForce } from '@arzi/core/sections';

// Composed and decomposed letters, apostrophes, hyphens, spaces, line breaks and the stops of initials read alike;
// soft hyphens, joiners, bold marks and bracket markers are read past.
const plain = (text: string): string => text.normalize('NFC')
  .replace(/[\u00ad\u200b-\u200d\ufeff]|\*\*|\[\[[^\]]*\]\]/g, '').replace(/[\u2018\u2019\u02bc\u2032`\u00b4]/g, "'")
  .replace(/(?<![\p{L}\p{M}\p{N}])(\p{L})\.(?!\p{N})/gu, '$1 ').replace(/[\s\u2010-\u2015\u2212-]+/g, ' ').trim();

const HONORIFIC = /^(?:(?:shri|sri|shrimati|smt|mr|mrs|ms|dr|km|prof|messrs|m\/s|late|श्रीमती|श्रीमति|श्री|सुश्री|कुमारी|डॉ|डा|स्व|मेसर्स)(?:\. ?| ))+/iu;
const RELATION = /[ ,(]+(?:(?:s|w|d|r) ?\/ ?o|पुत्र|पुत्री|पत्नी|निवासी)(?![\p{L}\p{M}]).*$/iu;
// A party's name and other spellings as they are searched for: no honorific, no parentage, no closing stop.
const namesOf = (party: Party): string[] => [party.name, ...party.aliases]
  .map((name) => plain(name).replace(HONORIFIC, '').replace(RELATION, '').replace(/[.,;: ]+$/, ''))
  .filter((name) => name !== '');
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

const INSTITUTION = /(?<![\p{L}\p{M}])(?:state|union|government|govt|ministry|department|board|corporation|council|commission|authority|university|bank|company|limited|ltd|municipal\p{L}*|राज्य|संघ|सरकार|विभाग|मंडल|मण्डल|निगम|परिषद्?|आयोग|विश्वविद्यालय|बैंक)(?![\p{L}\p{M}])/iu;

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
    return namesOf(party).flatMap((name) => {
      const pattern = wholeName(name);
      if (pattern === null) return [];
      const holding = (other: string): boolean => other.length > name.length && other.search(pattern) >= 0;
      const right = carried.some((one) => (side === null || one.side === null || one.side === side)
        && one.names.some((other) => nameKey(other) === nameKey(name)
          || (one.id === party.id && holding(other) && INSTITUTION.test(other))));
      if (right) return [];
      const longer = all.filter(holding).sort((a, b) => b.length - a.length);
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

/** The draft with the section held when its text in force says a name that `before` had and the register now has not. */
export const withOldNamesHeld = (m: MatterBodyV1, sectionId: SectionId, before: readonly Party[]): MatterBodyV1 => {
  const section = m.sections[sectionId];
  if (section === undefined || section.staleBecause === CASE_STALE_REASON
    || !saysAny(revisionInForce(section)?.paragraphs ?? [], wrongNames(before, m.parties))) return m;
  return { ...m, sections: { ...m.sections, [sectionId]: { ...section, status: 'stale', staleBecause: PARTY_NAME_REASON } } };
};
