// Which save wrote each entry of a case diary, kept in the draft's meta beside its versions.
//
// Two devices can write over the same hearing before they sync. The merge keeps the later entry (caseDiaryMerge.ts),
// and the words of the other one must then be kept somewhere: in a conflict copy. But the entry that loses is far more
// often only an older form that the later one was written from, and a copy for that would be noise. The two entries
// alone can't tell the two cases apart. The save can: the entry that lost was unknown to the other device exactly when
// the other record has not seen the save that wrote it, which its versions say.
//
// The mark holds the entry's own stamp too, so an entry changed by a build that writes no marks is not taken for the
// entry the mark was made for. No mark, or one that doesn't fit, says nothing, and then no copy is made.
import { readDiary } from './caseDiary'
import type { DiaryEntry } from './caseDiary'
import type { DeviceId, DraftMeta, DraftRecord, IsoDateTime } from './types'

/** The device, its save count, and the stamp of the entry as that save wrote it. */
export type DiaryMark = [device: DeviceId, count: number, stamp: IsoDateTime]
export type DiaryMarks = Record<string, DiaryMark>

const markOf = (meta: DraftMeta, entry: DiaryEntry): DiaryMark | null => {
  const marks: unknown = meta.diaryBy
  if (marks === null || typeof marks !== 'object' || !Object.hasOwn(marks, entry.id)) return null
  const mark: unknown = (marks as Record<string, unknown>)[entry.id]
  if (!Array.isArray(mark)) return null
  const [device, count, stamp] = mark as unknown[]
  if (typeof device !== 'string' || typeof count !== 'number' || stamp !== entry.updatedAt) return null
  // A mark the record's own versions don't cover was not made in this draft.
  return Object.hasOwn(meta.versions, device) && (meta.versions[device] ?? 0) >= count ? [device, count, stamp] : null
}

const withMarks = (meta: DraftMeta, marks: readonly (readonly [string, DiaryMark])[]): DraftMeta => {
  const { diaryBy: _old, ...rest } = meta
  // fromEntries writes data properties, so an id such as "__proto__" stays one.
  return marks.length === 0 ? rest : { ...rest, diaryBy: Object.fromEntries(marks) }
}

/** The record a save is about to write, its changed diary entries marked with that save. `next.meta` is bumped already. */
export const markDiarySave = (base: DraftRecord, next: DraftRecord, device: DeviceId): DraftRecord => {
  const held = new Map(readDiary(base.body.diary).map((entry) => [entry.id, entry]))
  const count = next.meta.versions[device] ?? 0
  const marks = readDiary(next.body.diary).flatMap((entry): [string, DiaryMark][] => {
    if (held.get(entry.id)?.updatedAt !== entry.updatedAt) return [[entry.id, [device, count, entry.updatedAt]]]
    const mark = markOf(base.meta, entry)
    return mark === null ? [] : [[entry.id, mark]]
  })
  return { ...next, meta: withMarks(next.meta, marks) }
}

/** The meta of a joined record: each entry keeps the mark of the side it came from. */
export const joinDiaryMarks = (meta: DraftMeta, joined: readonly DiaryEntry[], a: DraftMeta, b: DraftMeta): DraftMeta =>
  withMarks(meta, joined.flatMap((entry): [string, DiaryMark][] => {
    const marks = [markOf(a, entry), markOf(b, entry)].filter((mark) => mark !== null)
      .sort((left, right) => (JSON.stringify(left) < JSON.stringify(right) ? -1 : 1))
    return marks[0] === undefined ? [] : [[entry.id, marks[0]]]
  }))

/** A draft of its own (a conflict copy) starts its versions again, so the marks of the draft it came from say nothing. */
export const withoutDiaryMarks = (meta: DraftMeta): DraftMeta => withMarks(meta, [])

/** Text that went on from the other: the same words, with more after them. */
const goesOn = (held: string, text: string): boolean =>
  held === text || (held.startsWith(text) && /^\s/u.test(held.slice(text.length)))

const holdsAll = (held: DiaryEntry, entry: DiaryEntry): boolean =>
  (['orderNote', 'courtOrJudge', 'toDo'] as const).every((field) => goesOn(held[field], entry[field]))
  && (['hearingDate', 'nextDate'] as const).every((field) => entry[field] === null || entry[field] === held[field])

/**
 * The joined diary with every entry the join left out put back in its place, or null when no words were left out: both
 * devices wrote the same hearing, neither had seen the other's save, and the kept entry does not hold what the other
 * said. An entry that was removed holds nothing the advocate still wanted.
 */
export const leftOutOfJoin = (a: DraftRecord, b: DraftRecord, joined: readonly DiaryEntry[]): DiaryEntry[] | null => {
  const kept = new Map(joined.map((entry) => [entry.id, entry]))
  const left = new Map<string, DiaryEntry>()
  for (const [own, other] of [[a, b], [b, a]] as const) {
    for (const entry of readDiary(own.body.diary)) {
      const held = kept.get(entry.id)
      const mark = markOf(own.meta, entry)
      if (held === undefined || mark === null || entry.removedAt !== null) continue
      const seen = (Object.hasOwn(other.meta.versions, mark[0]) ? other.meta.versions[mark[0]] ?? 0 : 0) >= mark[1]
      if (!seen && (held.removedAt !== null || !holdsAll(held, entry))) left.set(entry.id, entry)
    }
  }
  return left.size === 0 ? null : joined.map((entry) => left.get(entry.id) ?? entry)
}
