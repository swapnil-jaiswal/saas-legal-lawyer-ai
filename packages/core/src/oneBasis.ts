// One basis for the whole draft (piece d-one-basis). A paragraph with no stated basis of its own reads the draft's
// choice; a paragraph that states one always keeps it. Pure and small: setOneBasis writes only the top-level field and
// never touches a paragraph, so every stored basis stays exactly as the advocate chose it.
import type { Basis, MatterBodyV1, Paragraph, SectionId } from './matter'

/** The section id the existing onSetBasis callback carries the draft-wide choice through, with no paragraph id. */
export const ONE_BASIS_SECTION = '__one_basis__' as SectionId

/** The basis a paragraph is sworn on: its own when stated, else the draft-wide choice, else none. */
export const basisOf = (m: Pick<MatterBodyV1, 'oneBasis'>, p: Pick<Paragraph, 'basis'>): Basis | null =>
  p.basis ?? m.oneBasis ?? null

/** The matter with its draft-wide basis set, or with the key removed when cleared back to no choice. */
export const setOneBasis = (m: MatterBodyV1, basis: Basis | null): MatterBodyV1 => {
  if (basis === null) {
    if (m.oneBasis === undefined) return m
    const { oneBasis: _removed, ...rest } = m
    return rest
  }
  return { ...m, oneBasis: basis }
}

// The draft-wide choice shown beside the cards and the paper, which receive only the sections map. The workspace
// remembers it for the sections object it hands out; a screen given no memory reads no draft-wide choice.
const shownBySections = new WeakMap<object, Basis | null>()

/** Remembers the matter's draft-wide choice for the sections map it carries to the screen; returns the matter. */
export const rememberOneBasis = (m: MatterBodyV1): MatterBodyV1 => {
  shownBySections.set(m.sections, m.oneBasis ?? null)
  return m
}

/** The draft-wide choice shown for one sections map, or null when none is remembered. */
export const oneBasisOfSections = (sections: object): Basis | null => shownBySections.get(sections) ?? null
