// Piece N3: a draft beside its conflict copy, and taking one paragraph of a copy into the draft.
//
// A conflict copy is the record mergeDrafts writes when two devices save different texts: the same title with one
// fixed suffix, a new id and a version vector of its own. No stored field names the draft a copy was made from, so
// the title mergeDrafts writes is the one link a copy keeps, and this module reads exactly that. A copy is only ever
// read: nothing here writes, deletes or renames a record, and a damaged body is left out rather than repaired.
//
// Taking a paragraph adds it to the draft as a new revision, beside every revision the draft already had. The copy
// and its own text stay as they are, so nothing the advocate wrote is lost by taking.
import type { MatterBodyV1, Paragraph, SectionId } from './matter'
import { appendRevision, revisionInForce } from './sections'
import type { IsoDateTime, DraftRecord } from './types'

/** What mergeDrafts adds to the title of a losing edit. One space, then the words in brackets. */
export const CONFLICT_COPY_SUFFIX = ' (conflict copy)'

const isMatter = (body: Record<string, unknown>): boolean => body.kind === 'matter' && body.version === 1

/** True when this record is a conflict copy of the draft with that title. A deleted record and the draft itself are not. */
export const isConflictCopyOf = (draft: { id: string; title: string }, record: DraftRecord): boolean =>
  record.meta.id !== draft.id
  && record.meta.deleted !== true
  && record.meta.title === `${draft.title}${CONFLICT_COPY_SUFFIX}`

/**
 * The conflict copies of one draft, in the order the store gave them. A record whose body is not a readable matter is
 * left out: a damaged copy is never opened, and no copy ever blocks the draft.
 */
export const conflictCopiesOf = (
  draft: { id: string; title: string },
  records: readonly DraftRecord[],
): DraftRecord[] => records.filter((record) => isConflictCopyOf(draft, record) && isMatter(record.body))

/**
 * The matter with one paragraph of a copy added to the section as a new revision. Every earlier revision is kept, the
 * copy is not touched, and a paragraph with the same id as one already in the draft takes a fresh id, so taking the
 * same paragraph twice never blends two texts. A paragraph whose text the draft already holds changes nothing: there
 * is nothing to take, and the matter comes back as it was.
 */
export const takeParagraphIntoSection = (
  m: MatterBodyV1,
  sectionId: SectionId,
  paragraph: Paragraph,
  meta: { at: IsoDateTime },
  newId: () => string,
): MatterBodyV1 => {
  const current = revisionInForce(m.sections[sectionId])
  const paragraphs = current === undefined || current === null ? [] : current.paragraphs
  if (paragraphs.some((held) => held.text === paragraph.text)) return m
  const takenIds = new Set(paragraphs.map((held) => held.id))
  const id = takenIds.has(paragraph.id) ? newId() : paragraph.id
  const taken: Paragraph = { id, text: paragraph.text, factIds: [...paragraph.factIds], basis: paragraph.basis }
  return appendRevision(m, sectionId, [...paragraphs, taken],
    { instruction: null, model: null, promptVersion: null, at: meta.at })
}
