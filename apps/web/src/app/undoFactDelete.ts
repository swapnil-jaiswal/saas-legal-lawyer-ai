// Deleting a fact marks the sections drafted from it as out of date. Taking the delete back must also take back that
// mark, or the page says that a fact changed when none did and an approval is lost.
import type { Fact, MatterBodyV1 } from '@arzi/core/matter';

/** One deleted fact: the sections before the delete, and the draft the delete left behind. */
export interface FactDelete { fact: Fact; before: MatterBodyV1['sections']; after: MatterBodyV1 }

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const besidesSections = (body: MatterBodyV1): unknown => ({ ...body, sections: null, bareFacts: null });

/**
 * The sections to store with the facts when this change only brings the deleted fact back; null for any other change.
 * A section that was touched since the delete keeps what it holds now. When anything else of the draft but
 * the bare facts has changed since, null as well: the ordinary rule then keeps the mark, because something the sections
 * lean on may have moved.
 */
export const undoneFactDelete = (
  deleted: FactDelete | null, matter: MatterBodyV1, facts: readonly Fact[],
): MatterBodyV1['sections'] | null => {
  if (deleted === null) return null;
  const { fact, before, after } = deleted;
  if (!same(facts.find((one) => one.id === fact.id), fact)) return null;
  // A reading between Delete and Undo may have proposed the deleted words once more; the undo drops that proposal, so
  // it is no change of the facts.
  const twin = (one: Fact): boolean => one.status === 'proposed' && one.text === fact.text
    && !after.facts.some((old) => old.id === one.id);
  const current = matter.facts.filter((one) => !twin(one));
  if (!same(facts.filter((one) => one.id !== fact.id), current)) return null;
  if (!same(besidesSections({ ...matter, facts: current }), besidesSections(after))) return null;
  const sections = { ...matter.sections };
  for (const key of Object.keys(sections) as (keyof typeof sections)[]) {
    if (before[key] !== undefined && same(sections[key], after.sections[key])) sections[key] = before[key];
  }
  return sections;
};
