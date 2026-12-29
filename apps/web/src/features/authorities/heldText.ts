// Text that would leave for a search or a support check is held when it still shows a part of a party's name, a
// telephone or an Aadhaar-like number. The warning names what is visible, never the digits of a number.
import type { MaskMap } from '@arzi/core/masking';
import { previewMask, visibleNameParts } from '@arzi/core/masking';
import type { Party } from '@arzi/core/matter';

export interface HeldText {
  names: string[];
  numbers: ('phone' | 'aadhaar_like')[];
}

type NamedParty = Pick<Party, 'id' | 'name' | 'aliases' | 'hidden'>;

export const heldTextOf = (text: string, map: MaskMap, parties: NamedParty[]): HeldText | null => {
  const preview = previewMask(text, map);
  const names = [...new Set(visibleNameParts(preview.masked, parties).map((part) => part.word))];
  const numbers = [...preview.warnings];
  if (names.length === 0 && numbers.length === 0) return null;
  return { names, numbers };
};

/**
 * heldTextOf for one register, each distinct text read once. The citation rows ask for the same sentences on every
 * key typed anywhere in the draft. A changed register needs a new reader, so no answer outlives the names it was
 * read against. Bounded, as typing in a cited sentence adds a text per letter.
 */
export const heldTextReader = (map: MaskMap, parties: NamedParty[]): ((text: string) => HeldText | null) => {
  const known = new Map<string, HeldText | null>();
  return (text) => {
    let held = known.get(text);
    if (held === undefined) {
      held = heldTextOf(text, map, parties);
      if (known.size >= 1000) known.clear();
      known.set(text, held);
    }
    return held;
  };
};

/** The exact texts and warnings a tick was given on: any change to either takes the tick away. */
export const heldTicket = (held: HeldText, texts: readonly string[]): string =>
  JSON.stringify([held.names, held.numbers, texts]);

export const mergeHeld = (first: HeldText | null, second: HeldText | null): HeldText | null => {
  if (first === null) return second;
  if (second === null) return first;
  return {
    names: [...new Set([...first.names, ...second.names])],
    numbers: [...new Set([...first.numbers, ...second.numbers])],
  };
};

/** What a support check of this claim and this passage would still show, with the ticket that covers it, or null. */
export const supportHeldTicket = (claim: string, passage: string, map: MaskMap,
  parties: NamedParty[]): { held: HeldText; ticket: string } | null => {
  const held = mergeHeld(heldTextOf(claim, map, parties), heldTextOf(passage, map, parties));
  return held === null ? null : { held, ticket: heldTicket(held, [claim, passage]) };
};
