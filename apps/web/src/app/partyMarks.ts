// A drafted section keeps the names it was written with. When a party is renamed, removed or moved to the other side,
// the sections whose text still names it the old way are marked out of date, in the very edit of the register. The
// register saves on each letter, so every edit is compared with the names as they stood when the party sheet opened
// (the snapshot), never with the letter before, and a half-typed new name is never searched for.
import { useRef, useState } from 'react';
import type { MatterBodyV1, Party, PartyRole, SectionDraft } from '@arzi/core/matter';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { PARTY_NAME_REASON } from '@arzi/core/exportGate';
import { realParties } from '@arzi/core/hiddenWords';
import { revisionInForce } from '@arzi/core/sections';

/**
 * `names` is the register as the sheet found it; `before` holds each section marked here as it stood; `left` is the
 * draft as last made here.
 */
export interface HeldNames { names: readonly Party[]; before: Record<string, SectionDraft>; left: MatterBodyV1 }

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

// Composed and decomposed letters read alike, joiners are dropped and a run of spaces is one space.
const plain = (text: string): string => text.normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '')
  .replace(/\s+/g, ' ').trim();
// A closing stop or comma is no part of a name.
const namesOf = (party: Party): string[] => [party.name, ...party.aliases]
  .map((name) => plain(name).replace(/[.,;: ]+$/, '')).filter((name) => name !== '');
const key = (name: string): string => name.toLowerCase();

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * The name as whole words: a vowel sign is part of its word. The paper prints names in capitals too, so case is not
 * read, except in a name of two characters ("Al", "Om"), which is found only as typed, capitalised or in capitals, so
 * that "et al." is not the party Al. One character alone is never searched for.
 */
const wholeName = (name: string): RegExp | null => {
  const length = Array.from(name).length;
  if (length < 2) return null;
  const short = length < 3;
  const forms = short ? [name, name.charAt(0).toUpperCase() + name.slice(1), name.toUpperCase()] : [name];
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${forms.map(escaped).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
    short ? 'gu' : 'giu');
};

const sideOf = (role: PartyRole, chosen: boolean): string | null => !chosen ? null
  : role === 'petitioner' ? 'petitioner' : role === 'respondent' || role === 'proforma_respondent' ? 'respondent' : null;

// What a text may no longer say: each name of the snapshot that no party carries now, and each name of a party that
// has moved to the other side. Returned with the longer current names that hold it, which are read past.
const wrongNames = (snapshot: readonly Party[], now: readonly Party[]) => {
  const carried = now.flatMap(namesOf);
  const carriedKeys = new Set(carried.map(key));
  const wrong = snapshot.flatMap((party) => {
    const current = now.find((one) => one.id === party.id);
    const was = sideOf(party.role, party.roleChosen !== false);
    const is = current === undefined ? null : sideOf(current.role, current.roleChosen !== false);
    const moved = was !== null && is !== null && was !== is;
    return namesOf(party).filter((name) => moved || !carriedKeys.has(key(name)));
  });
  return wrong.flatMap((name) => {
    const pattern = wholeName(name);
    if (pattern === null) return [];
    const longer = carried.filter((other) => other.length > name.length && other.search(pattern) >= 0)
      .sort((a, b) => b.length - a.length);
    return [{ pattern, longer: longer.flatMap((other) => wholeName(other) ?? []) }];
  });
};

const holds = (section: SectionDraft, wrong: ReturnType<typeof wrongNames>): boolean =>
  (revisionInForce(section)?.paragraphs ?? []).some((paragraph) => wrong.some(({ pattern, longer }) =>
    longer.reduce((text, other) => text.replace(other, '\u0000'), plain(paragraph.text)).search(pattern) >= 0));

/**
 * The changed draft `to` with its marks in line with the register. Every section with a text is read, the model's and
 * the advocate's own alike, because the file prints both. A section already out of date takes this reason too, because
 * this one holds the file back; the case register's own reason does so itself and stays. A mark made here comes off, and
 * an older one stands again, when the name is back and nothing else has changed since; in any doubt it stays.
 */
export const markForParties = (held: HeldNames | null, from: MatterBodyV1, to: MatterBodyV1): HeldNames => {
  // What changed by another path is what the next edit starts from: the register, or a section drafted, corrected or
  // approved while the sheet stayed open, which was read with the names of now. Older marks are stored already.
  const kept = held !== null && same(held.left.parties, from.parties) && same(held.left.sections, from.sections);
  const names = kept ? held.names : realParties(from.parties);
  const before = held !== null && same(held.left, from) ? { ...held.before } : {};
  const wrong = wrongNames(names, realParties(to.parties));
  const sections: Record<string, SectionDraft> = {};
  let touched = false;
  for (const [id, section] of Object.entries(to.sections) as [string, SectionDraft][]) {
    sections[id] = section;
    const hit = holds(section, wrong);
    const was = before[id];
    const holding = section.staleBecause === PARTY_NAME_REASON || section.staleBecause === CASE_STALE_REASON;
    if (hit && !(section.status === 'stale' && holding)) {
      before[id] = section;
      sections[id] = { ...section, status: 'stale', staleBecause: PARTY_NAME_REASON };
      touched = true;
    } else if (!hit && was !== undefined
      && same(section, { ...was, status: 'stale', staleBecause: PARTY_NAME_REASON })) {
      sections[id] = was;
      delete before[id];
      touched = true;
    }
  }
  return { names, before, left: touched ? { ...to, sections } : to };
};

export const usePartyMarks = () => {
  const held = useRef<HeldNames | null>(null);
  return useState(() => ({
    /** The draft to store for a register changed from `from` to `to`. */
    mark: (from: MatterBodyV1, to: MatterBodyV1): MatterBodyV1 => {
      held.current = markForParties(held.current, from, to);
      return held.current.left;
    },
    /** The party sheet has closed: the next edit takes the names afresh. */
    close: (): void => { held.current = null; },
  }))[0];
};
