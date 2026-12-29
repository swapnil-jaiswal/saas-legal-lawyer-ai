// Piece N3: a draft beside its conflict copy, and taking one paragraph of a copy into the draft.
//
// A conflict copy is the record mergeDrafts writes when two devices save different texts: the same title with one
// fixed suffix, a new id and a version vector of its own. A copy made by this build also stores in its meta the id
// of the draft it came from, and is matched by that id. An older copy has no such field: it is matched by the title
// mergeDrafts writes only when exactly one live draft has that title. A copy is only ever read: nothing here writes,
// deletes or renames a record, and a damaged body is left out rather than repaired.
//
// Taking a paragraph adds it to the draft as a new revision, beside every revision the draft already had. The copy
// and its own text stay as they are, so nothing the advocate wrote is lost by taking.
import type { MatterBodyV1, Paragraph, SectionId, SectionDraft } from './matter'
import { appendRevision, revisionInForce } from './sections'
import type { IsoDateTime, DraftRecord } from './types'

// The optional field a new conflict copy carries, kept out of types.ts so that an older build reads the same
// record unchanged: its meta validator accepts unknown fields and its title rule still finds the copy.
declare module './types' {
  export interface DraftMeta {
    /** The id of the draft this conflict copy came from. Absent on copies made by earlier builds. */
    conflictOf?: string
  }
}

/** What mergeDrafts adds to the title of a losing edit. One space, then the words in brackets. */
export const CONFLICT_COPY_SUFFIX = ' (conflict copy)'

const isMatter = (body: Record<string, unknown>): boolean => body.kind === 'matter' && body.version === 1

const sourceOfCopy = (record: DraftRecord): string | null => {
  const value = (record.meta as { conflictOf?: unknown }).conflictOf
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * True when this record is a conflict copy of the draft. A deleted record and the draft itself are not. A copy
 * with a stored source id is matched by it; an older copy is matched by the title only when the records show
 * exactly one live draft with that title (the draft argument itself counts as one).
 */
export const isConflictCopyOf = (
  draft: { id: string; title: string },
  record: DraftRecord,
  records?: readonly DraftRecord[],
): boolean => {
  if (record.meta.id === draft.id || record.meta.deleted === true) return false
  const source = sourceOfCopy(record)
  if (source !== null) return source === draft.id
  if (record.meta.title !== `${draft.title}${CONFLICT_COPY_SUFFIX}`) return false
  if (records === undefined) return true
  const titled = new Set<string>([draft.id])
  for (const other of records) {
    if (other.meta.deleted !== true && other.meta.title === draft.title) titled.add(other.meta.id)
  }
  return titled.size === 1
}

/**
 * The conflict copies of one draft, in the order the store gave them. A record whose body is not a readable matter is
 * left out: a damaged copy is never opened, and no copy ever blocks the draft.
 */
export const conflictCopiesOf = (
  draft: { id: string; title: string },
  records: readonly DraftRecord[],
): DraftRecord[] => records.filter((record) => isConflictCopyOf(draft, record, records) && isMatter(record.body))

/**
 * The matter with one paragraph of a copy added to the section as a new revision. Every earlier revision is kept, the
 * copy is not touched, and a paragraph with the same id as one already in the draft takes a fresh id, so taking the
 * same paragraph twice never blends two texts. A paragraph the draft already holds under its own id changes nothing:
 * there is nothing to take, and the matter comes back as it was. A copy that holds a paragraph twice where the
 * draft holds it once still offers the second: it is counted apart from the first, and taking it adds a second.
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
  if (paragraphs.some((held) => held.id === paragraph.id && held.text === paragraph.text)) return m
  const takenIds = new Set(paragraphs.map((held) => held.id))
  const id = takenIds.has(paragraph.id) ? newId() : paragraph.id
  const taken: Paragraph = { id, text: paragraph.text, factIds: [...paragraph.factIds], basis: paragraph.basis }
  if (paragraph.editedBy !== undefined) taken.editedBy = paragraph.editedBy
  if (paragraph.editedAt !== undefined) taken.editedAt = paragraph.editedAt
  const appended = appendRevision(m, sectionId, [...paragraphs, taken],
    { instruction: null, model: null, promptVersion: null, at: meta.at })
  return withStaleKept(withEditedMarks(appended, sectionId, [...paragraphs, taken]), sectionId, m.sections[sectionId])
}

// Taking a paragraph redrafts none of the ones already there, so a stale section stays stale with its reason: the
// reason is what holds the download after a change in the case register.
const withStaleKept = (m: MatterBodyV1, sectionId: SectionId, before: SectionDraft | undefined): MatterBodyV1 => {
  const draft = m.sections[sectionId]
  if (draft === undefined || before?.status !== 'stale') return m
  return {
    ...m,
    sections: { ...m.sections, [sectionId]: { ...draft, status: 'stale', staleBecause: before.staleBecause } },
  }
}

// appendRevision builds the new revision from the four fields it always writes, so the edited mark an advocate's
// paragraph carries is put back here on every paragraph of the new revision that held one.
const withEditedMarks = (m: MatterBodyV1, sectionId: SectionId, sources: readonly Paragraph[]): MatterBodyV1 => {
  const draft = m.sections[sectionId]
  const last = draft?.revisions.at(-1)
  if (draft === undefined || last === undefined) return m
  const byId = new Map<string, Paragraph>()
  for (const source of sources) byId.set(source.id, source)
  const paragraphs = last.paragraphs.map((p) => {
    const source = byId.get(p.id)
    if (source === undefined) return p
    const kept: Paragraph = { ...p }
    if (source.editedBy !== undefined) kept.editedBy = source.editedBy
    if (source.editedAt !== undefined) kept.editedAt = source.editedAt
    return kept
  })
  return {
    ...m,
    sections: { ...m.sections, [sectionId]: { ...draft, revisions: [...draft.revisions.slice(0, -1), { ...last, paragraphs }] } },
  }
}
