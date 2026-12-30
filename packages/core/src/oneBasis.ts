// One basis for the whole draft (piece d-one-basis). A paragraph with no stated basis of its own reads the draft's
// choice; a paragraph that states one always keeps it. Pure and small: setOneBasis writes only the top-level field and
// never touches a paragraph, so every stored basis stays exactly as the advocate chose it.
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { BASIS_STALE_REASON, withReason } from './staleReasons'
import { sectionAsksBasis } from './buildDocument'

/** The section id the existing onSetBasis callback carries the draft-wide choice through, with no paragraph id. */
export const ONE_BASIS_SECTION = '__one_basis__' as SectionId

/** The basis a paragraph is sworn on: its own when stated, else the draft-wide choice, else none. An explicit
 * "not set" (the stored mark, or an empty text from a card) is no basis and never inherits the draft-wide choice. */
export const basisOf = (m: Pick<MatterBodyV1, 'oneBasis'>, p: Pick<Paragraph, 'basis' | 'basisNotSet'>): Basis | null => {
  if (p.basisNotSet === true || (p.basis as string | null) === '') return null
  return p.basis ?? m.oneBasis ?? null
}

// A section approved while it leaned on the draft-wide choice waits for approval again when that choice changes: its
// paragraphs without a stored basis read a different basis now.
const lapseInherited = (sections: Partial<Record<SectionId, SectionDraft>>,
  changed: (id: SectionId, section: SectionDraft) => boolean): Partial<Record<SectionId, SectionDraft>> => {
  const out: Partial<Record<SectionId, SectionDraft>> = {}
  for (const [key, section] of Object.entries(sections)) {
    if (section === undefined) continue
    if (section.status === 'approved' && changed(key as SectionId, section)) {
      out[key as SectionId] = withReason(section, BASIS_STALE_REASON)
    } else out[key as SectionId] = section
  }
  return out
}

// Only a section the open paper asks a basis for inherits the draft-wide choice; the grounds, the prayer and a
// section the paper does not swear to never do. A draft with no document type is the version 1 petition, which keeps
// both the petition and stay documents in one matter, so its stay sections inherit the choice too.
const inheritsDraftBasis = (documents: readonly DocumentId[], id: SectionId, section: SectionDraft): boolean => {
  if (!documents.some((document) => sectionAsksBasis(document, id))) return false
  let revision: SectionDraft['revisions'][number] | undefined
  for (let index = section.revisions.length - 1; index >= 0; index -= 1) {
    const one = section.revisions[index]
    if (one !== undefined && one.rev === section.currentRev) { revision = one; break }
  }
  return revision !== undefined && revision.paragraphs.some((p) =>
    p.basis === null && p.basisNotSet !== true && (p.basis as string | null) !== '' && p.text.trim() !== '')
}

/** The matter with its draft-wide basis set, or with the key removed when cleared back to no choice. */
export const setOneBasis = (m: MatterBodyV1, basis: Basis | null): MatterBodyV1 => {
  const current = m.oneBasis ?? null
  if (current === basis) return m
  const next = basis === null
    ? (() => {
      const { oneBasis: _removed, ...rest } = m
      return rest
    })()
    : { ...m, oneBasis: basis }
  const document = next.docTypeId ?? 'petition'
  const documents: readonly DocumentId[] = document === 'petition' ? [document, 'stay'] : [document]
  return { ...next, sections: lapseInherited(next.sections, (id, section) => inheritsDraftBasis(documents, id, section)) }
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
