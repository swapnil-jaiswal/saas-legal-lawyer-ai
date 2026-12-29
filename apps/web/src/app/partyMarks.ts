// A drafted section keeps the names it was written with. When a party is renamed, removed or moved to the other side,
// the sections whose text still names it the old way are marked out of date, in the very edit of the register. The
// register saves on each letter, so every edit is compared with the names as they stood when the party sheet opened
// (the snapshot), never with the letter before, and a half-typed new name is never searched for.
import { useRef, useState } from 'react';
import type { MatterBodyV1, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { realParties } from '@arzi/core/hiddenWords';
import { revisionInForce } from '@arzi/core/sections';
import { namesParty, withParty } from '@arzi/core/staleReasons';
import { saysAny, wrongNames } from '../drafting/partyNames';

/**
 * `names` is the register as the sheet found it; `before` holds each section marked here as it stood; `left` is the
 * draft as last made here; `known` the names already wrong when a section was drafted, corrected or approved.
 */
export interface HeldNames {
  names: readonly Party[]; before: Record<string, SectionDraft>; left: MatterBodyV1; known: Record<string, string[]>;
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const textOf = (section: SectionDraft): unknown => revisionInForce(section)?.paragraphs.map((p) => p.text);
const changed = (was: SectionDraft | undefined, is: SectionDraft): boolean =>
  was !== is && (was === undefined || was.status !== is.status || !same(textOf(was), textOf(is)));

/**
 * The changed draft `to` with its marks in line with the register. Every section with a text is read, the model's and
 * the advocate's own alike, because the file prints both. A section already out of date takes this reason beside its
 * own; the case register's reason stays alone, as its block on the download reads it exactly. A mark made here comes off, and
 * an older one stands again, when the name is back and nothing else has changed since; in any doubt it stays.
 */
export const markForParties = (held: HeldNames | null, from: MatterBodyV1, to: MatterBodyV1): HeldNames => {
  // The snapshot is of the sheet's opening, always: a later register may hold a half-typed name.
  const names = held?.names ?? realParties(from.parties);
  const before = held !== null && same(held.left, from) ? { ...held.before } : {};
  const known = { ...held?.known };
  if (held !== null) {
    const then = wrongNames(names, from.parties).map((name) => name.key);
    for (const [id, section] of Object.entries(from.sections) as [SectionId, SectionDraft][]) {
      if (changed(held.left.sections[id], section)) known[id] = then;
    }
  }
  const wrong = wrongNames(names, to.parties);
  const sections: Record<string, SectionDraft> = {};
  let touched = false;
  for (const [id, section] of Object.entries(to.sections) as [string, SectionDraft][]) {
    sections[id] = section;
    // A name that is right again is forgotten, and may be marked for once more.
    const passed = (known[id] ?? []).filter((key) => wrong.some((name) => name.key === key));
    known[id] = passed;
    const hit = saysAny(revisionInForce(section)?.paragraphs ?? [],
      wrong.filter((name) => !passed.includes(name.key)));
    const was = before[id];
    const holding = namesParty(section.staleBecause) || section.staleBecause === CASE_STALE_REASON;
    if (hit && !(section.status === 'stale' && holding)) {
      before[id] = section;
      sections[id] = withParty(section);
      touched = true;
    } else if (!hit && was !== undefined
      && same(section, withParty(was))) {
      sections[id] = was;
      delete before[id];
      touched = true;
    }
  }
  return { names, before, known, left: touched ? { ...to, sections } : to };
};

export const usePartyMarks = () => {
  const held = useRef<HeldNames | null>(null);
  const seen = useRef<Party[]>([]);
  return useState(() => ({
    /** The draft to store for a register changed from `from` to `to`. */
    mark: (from: MatterBodyV1, to: MatterBodyV1): MatterBodyV1 => {
      if (held.current === null) seen.current.push(...realParties(from.parties));
      held.current = markForParties(held.current, from, to);
      return held.current.left;
    },
    /** The party sheet has closed: the next edit takes the names afresh. */
    close: (): void => { held.current = null; },
    /** Every party as each opening of the sheet found it, for the names a text may still say. */
    seen: (): readonly Party[] => seen.current,
  }))[0];
};
