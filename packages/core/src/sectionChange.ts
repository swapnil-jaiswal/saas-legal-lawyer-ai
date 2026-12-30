// Piece C2: changing a section returns only what changed.
//
// The answer lists the changed, added and removed paragraphs by id. The merge below is the one pure place that turns
// that answer into the next paragraphs of the section: every paragraph the answer does not name is kept exactly as it
// was, basis, facts and hand edit marks included. An unknown id, a repeated id, an empty change or a removed paragraph
// that a remaining paragraph still refers to is refused whole, so the old text stays.
import type { Paragraph } from './matter'

/** One paragraph the answer writes: a changed one names an id the section holds, an added one a new id. */
export interface ChangeParagraph { id: string; text: string; factIds: string[] }

/** The answer of a change-only revision: paragraphs by id, never the whole section. */
export interface SectionChange { changed: ChangeParagraph[]; added: ChangeParagraph[]; removed: string[] }

/** The questions a change-only answer may raise, in the shape the other section answers use. */
export interface ChangeQuestion { text: string; factKey: string | null }

export interface SectionChangeOutput extends SectionChange { questions: ChangeQuestion[] }

export type ChangeRefusal = 'unknown_id' | 'repeated_id' | 'empty_change' | 'removed_referenced' | 'bad_paragraph'

export type MergeOutcome =
  | { ok: true; paragraphs: Paragraph[]; changedIds: string[]; addedIds: string[]; removedIds: string[] }
  | { ok: false; reason: ChangeRefusal; id: string | null }

/** True when the text holds a reference to the paragraph id, as stored text writes it ({{para:<id>}}). */
export const refersTo = (text: string, id: string): boolean => text.includes(`{{para:${id}}}`)

const blank = (value: string): boolean => value.trim() === ''

const refused = (reason: ChangeRefusal, id: string | null = null): MergeOutcome => ({ ok: false, reason, id })

/**
 * Applies a change-only answer to the paragraphs in force.
 *
 * - Every paragraph not named by the answer is the very same paragraph object as before.
 * - A changed paragraph keeps its place and its id, takes the new text and facts, and loses its basis (the words
 *   changed, so the basis no longer stands) and any hand-edit mark.
 * - Removed paragraphs leave; added paragraphs come last, in the order the answer gives them.
 * - Unknown, repeated or blank ids, a removed id still referred to by a remaining paragraph, and a change that
 *   changes nothing are all refused; nothing is returned but the refusal.
 */
export const mergeSectionChange = (previous: readonly Paragraph[], change: SectionChange): MergeOutcome => {
  const before = new Map(previous.map((paragraph) => [paragraph.id, paragraph]))
  const seen = new Set<string>()
  const claim = (id: string): boolean => {
    if (seen.has(id)) return false
    seen.add(id)
    return true
  }
  for (const entry of [...change.changed, ...change.added]) {
    if (blank(entry.id) || blank(entry.text)) return refused('bad_paragraph', blank(entry.id) ? null : entry.id)
  }
  for (const entry of change.changed) {
    if (!claim(entry.id)) return refused('repeated_id', entry.id)
    if (!before.has(entry.id)) return refused('unknown_id', entry.id)
  }
  for (const entry of change.added) {
    if (!claim(entry.id)) return refused('repeated_id', entry.id)
    if (before.has(entry.id)) return refused('repeated_id', entry.id)
  }
  for (const id of change.removed) {
    if (blank(id)) return refused('bad_paragraph')
    if (!claim(id)) return refused('repeated_id', id)
    if (!before.has(id)) return refused('unknown_id', id)
  }
  if (change.changed.length === 0 && change.added.length === 0 && change.removed.length === 0) {
    return refused('empty_change')
  }

  const changedAt = new Map(change.changed.map((entry) => [entry.id, entry]))
  const removed = new Set(change.removed)
  const paragraphs: Paragraph[] = []
  for (const paragraph of previous) {
    if (removed.has(paragraph.id)) continue
    const next = changedAt.get(paragraph.id)
    if (next === undefined) {
      paragraphs.push(paragraph)
      continue
    }
    if (next.text === paragraph.text && sameFacts(next.factIds, paragraph.factIds)) {
      paragraphs.push(paragraph)
      continue
    }
    paragraphs.push({ id: paragraph.id, text: next.text, factIds: [...next.factIds], basis: null })
  }
  for (const entry of change.added) {
    paragraphs.push({ id: entry.id, text: entry.text, factIds: [...entry.factIds], basis: null })
  }

  // A removed paragraph that a remaining paragraph still refers to would print a reference that resolves to nothing.
  const kept = paragraphs.filter((paragraph) => !removed.has(paragraph.id))
  for (const id of change.removed) {
    if (kept.some((paragraph) => refersTo(paragraph.text, id))) return refused('removed_referenced', id)
  }

  const unchanged = change.added.length === 0 && change.removed.length === 0 && unchangedParagraphs(previous, paragraphs)
  if (unchanged) return refused('empty_change')
  const reallyChanged = change.changed.filter((entry) => {
    const old = before.get(entry.id)
    return old !== undefined && (entry.text !== old.text || !sameFacts(entry.factIds, old.factIds))
  }).map((entry) => entry.id)

  return { ok: true, paragraphs, changedIds: reallyChanged, addedIds: change.added.map((entry) => entry.id),
    removedIds: [...change.removed] }
}

const sameFacts = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index])

const unchangedParagraphs = (previous: readonly Paragraph[], next: readonly Paragraph[]): boolean =>
  previous.length === next.length
  && previous.every((paragraph, index) => {
    const other = next[index]
    return other !== undefined && other.id === paragraph.id && other.text === paragraph.text
      && sameFacts(other.factIds, paragraph.factIds)
  })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFilled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const readParagraph = (raw: unknown): ChangeParagraph | null => {
  if (!isRecord(raw)) return null
  if (!isFilled(raw.id) || !isFilled(raw.text) || !isStringList(raw.factIds)) return null
  return { id: raw.id, text: raw.text, factIds: [...raw.factIds] }
}

const readList = (raw: unknown): ChangeParagraph[] | null => {
  if (!Array.isArray(raw)) return null
  const out: ChangeParagraph[] = []
  for (const item of raw) {
    const paragraph = readParagraph(item)
    if (paragraph === null) return null
    out.push(paragraph)
  }
  return out
}

const readQuestions = (raw: unknown): ChangeQuestion[] | null => {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) return null
  const out: ChangeQuestion[] = []
  for (const item of raw) {
    if (!isRecord(item) || !isFilled(item.text)) return null
    const key = item.factKey
    if (key !== undefined && key !== null && typeof key !== 'string') return null
    out.push({ text: item.text, factKey: typeof key === 'string' && key.trim() !== '' ? key : null })
  }
  return out
}

/**
 * Reads a change-only answer. The three lists must be there and whole; a missing or damaged entry rejects the whole
 * answer, so a damaged answer can never become a change. Questions are optional and read like the other answers.
 */
export const parseSectionChangeOutput = (raw: unknown): SectionChangeOutput | null => {
  const value = isRecord(raw) ? raw : null
  if (value === null) return null
  const changed = readList(value.changed)
  const added = readList(value.added)
  if (changed === null || added === null) return null
  if (!Array.isArray(value.removed) || !value.removed.every((id) => isFilled(id))) return null
  const questions = readQuestions(value.questions)
  if (questions === null) return null
  return { changed, added, removed: [...value.removed], questions }
}
