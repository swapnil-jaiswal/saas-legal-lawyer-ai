// Piece N3: a draft beside its conflict copy, and taking one paragraph of a copy into the draft. A copy is the one
// mergeDrafts writes: the same title with the fixed suffix, a new id and its own version. Nothing here deletes: every
// revision the draft had is kept, and the copy is read, never written.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'
import { CONFLICT_COPY_SUFFIX, conflictCopiesOf, isConflictCopyOf, takeParagraphIntoSection } from './conflictCopies'
import { mergeDrafts, validateMeta } from './drafts'
import { hasAdvocateEdits } from './paragraphEdit'
import type { DraftRecord } from './types'

const AT = '2026-12-13T10:00:00.000Z'
const LATER = '2026-12-13T10:05:00.000Z'

const para = (id: string, text: string, over: Partial<Paragraph> = {}): Paragraph =>
  ({ id, text, factIds: [], basis: null, ...over })

const section = (revisions: SectionDraft['revisions'], currentRev: number): SectionDraft =>
  ({ sectionId: 'grounds', status: 'drafted', currentRev, staleBecause: null, revisions })

const rev = (n: number, paragraphs: Paragraph[]): SectionDraft['revisions'][number] =>
  ({ rev: n, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null })

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})

const record = (id: string, title: string, body: Record<string, unknown> = {}, over: Record<string, unknown> = {}): DraftRecord => ({
  schemaVersion: 1,
  meta: { id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { [id]: 1 }, revision: 1, deleted: false, ...over },
  body,
})

describe('taking a paragraph from another draft', () => {
  it('keeps the edited mark on a paragraph taken from a conflict copy', () => {
    const source = para('p2', 'The notice was served on 1 March 2027.', {
      factIds: ['f1'], editedBy: 'advocate', editedAt: AT,
    })
    const m = matter({
      sections: {
        grounds: section([rev(1, [para('p1', 'The order was not complied with.')])], 1),
      },
    })
    const next = takeParagraphIntoSection(m, 'grounds', source, { at: LATER }, () => 'fresh')
    const taken = next.sections.grounds?.revisions.at(-1)?.paragraphs[1]
    expect(taken).toMatchObject({ editedBy: 'advocate', editedAt: AT })
    expect(hasAdvocateEdits(next, 'grounds')).toBe(true)
  })

  it('keeps the edited mark on the paragraphs already in the section', () => {
    const held = para('p1', 'The order was not complied with.', { editedBy: 'advocate', editedAt: AT })
    const source = para('p2', 'The notice was served on 1 March 2027.')
    const m = matter({ sections: { grounds: section([rev(1, [held])], 1) } })
    const next = takeParagraphIntoSection(m, 'grounds', source, { at: LATER }, () => 'fresh')
    const kept = next.sections.grounds?.revisions.at(-1)?.paragraphs[0]
    expect(kept).toMatchObject({ editedBy: 'advocate', editedAt: AT })
    expect(hasAdvocateEdits(next, 'grounds')).toBe(true)
  })
})

describe('isConflictCopyOf', () => {
  it('reads the title mergeDrafts writes, and only that title', () => {
    const parent = record('d1', 'Invented writ petition')
    expect(isConflictCopyOf(parent.meta, record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`))).toBe(true)
    expect(isConflictCopyOf(parent.meta, record('c2', 'Invented writ petition'))).toBe(false)
    expect(isConflictCopyOf(parent.meta, record('c3', 'Another draft (conflict copy)'))).toBe(false)
    expect(isConflictCopyOf(parent.meta, record('c4', `Invented writ petition ${CONFLICT_COPY_SUFFIX}`))).toBe(false)
  })

  it('matches an old copy with an empty source id by its title', () => {
    const parent = record('d1', 'Invented writ petition')
    const oldCopy = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`,
      matter() as unknown as Record<string, unknown>, { conflictOf: '' })
    expect(conflictCopiesOf(parent.meta, [parent, oldCopy]).map((copy) => copy.meta.id)).toEqual(['c1'])
  })

  it('keeps a copy with a stored source id with that draft only', () => {
    const other = record('d2', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const copy = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`,
      matter() as unknown as Record<string, unknown>, { conflictOf: 'd1' })
    expect(conflictCopiesOf(other.meta, [other, copy])).toEqual([])
  })

  it('counts the draft itself when the records do not list it', () => {
    const parent = record('d1', 'Invented writ petition')
    const oldCopy = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`)
    expect(isConflictCopyOf(parent.meta, oldCopy, [oldCopy])).toBe(true)
  })

  it('leaves out a copy whose body is not a matter, though the version reads 1', () => {
    const parent = record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const notMatter = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`, { version: 1 })
    expect(conflictCopiesOf(parent.meta, [parent, notMatter])).toEqual([])
  })

  it('never calls a deleted record or the draft itself a copy', () => {
    const parent = record('d1', 'Invented writ petition')
    expect(isConflictCopyOf(parent.meta, record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`, {}, { deleted: true })))
      .toBe(false)
    expect(isConflictCopyOf(parent.meta, record('d1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`))).toBe(false)
  })
})

describe('conflictCopiesOf', () => {
  it('lists the copies of one draft that hold a matter, and nothing else', () => {
    const parent = record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const good = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`, matter() as unknown as Record<string, unknown>)
    const damaged = record('c2', `Invented writ petition${CONFLICT_COPY_SUFFIX}`, { kind: 'matter', version: 99 })
    const empty = record('c3', `Invented writ petition${CONFLICT_COPY_SUFFIX}`, {})
    const other = record('c4', `Other draft${CONFLICT_COPY_SUFFIX}`, matter() as unknown as Record<string, unknown>)
    const copies = conflictCopiesOf(parent.meta, [parent, good, damaged, empty, other])
    expect(copies.map((copy) => copy.meta.id)).toEqual(['c1'])
  })

  it('hands back nothing when the draft has no copy', () => {
    const parent = record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    expect(conflictCopiesOf(parent.meta, [parent])).toEqual([])
  })

  it('matches an old copy by title only when one draft has that title', () => {
    const first = record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const second = record('d2', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const oldCopy = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`,
      matter() as unknown as Record<string, unknown>)
    expect(conflictCopiesOf(first.meta, [first, second, oldCopy])).toEqual([])
    expect(conflictCopiesOf(second.meta, [first, second, oldCopy])).toEqual([])
    expect(conflictCopiesOf(first.meta, [first, oldCopy]).map((copy) => copy.meta.id)).toEqual(['c1'])
    // A deleted draft is no longer one the advocate can open, so the live title is unique again.
    const gone = record('d2', 'Invented writ petition', {}, { deleted: true })
    expect(conflictCopiesOf(first.meta, [first, gone, oldCopy]).map((copy) => copy.meta.id)).toEqual(['c1'])
  })

  it('matches a new copy by the stored id of its draft, though two drafts share the title', () => {
    const first = record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const second = record('d2', 'Invented writ petition', matter() as unknown as Record<string, unknown>)
    const copy = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`,
      matter() as unknown as Record<string, unknown>, { conflictOf: 'd1' })
    expect(conflictCopiesOf(first.meta, [first, second, copy]).map((one) => one.meta.id)).toEqual(['c1'])
    expect(conflictCopiesOf(second.meta, [first, second, copy])).toEqual([])
    // A copy renamed after it was made still belongs to the draft it came from.
    const renamed = record('c1', 'Renamed copy', matter() as unknown as Record<string, unknown>, { conflictOf: 'd1' })
    expect(conflictCopiesOf(first.meta, [first, second, renamed]).map((one) => one.meta.id)).toEqual(['c1'])
  })

  it('stores the id of the draft it came from on a new copy from mergeDrafts', () => {
    const local: DraftRecord = {
      ...record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>),
      meta: {
        ...record('d1', 'Invented writ petition').meta,
        versions: { devA: 2 }, revision: 2, updatedAt: '2026-12-10T10:00:00.000Z',
      },
    }
    const remote: DraftRecord = {
      ...record('d1', 'Invented writ petition', matter() as unknown as Record<string, unknown>),
      meta: {
        ...record('d1', 'Invented writ petition').meta,
        versions: { devA: 1, devB: 1 }, revision: 2, updatedAt: '2026-12-11T10:00:00.000Z',
      },
      body: { ...matter(), bareFacts: 'A different invented fact.' } as unknown as Record<string, unknown>,
    }
    const merged = mergeDrafts(local, remote, '2026-12-12T10:00:00.000Z', () => 'copy-1')
    expect(merged.conflictCopy?.meta.conflictOf).toBe('d1')
    expect(merged.conflictCopy?.meta.title).toBe(`Invented writ petition${CONFLICT_COPY_SUFFIX}`)
    expect(validateMeta(merged.conflictCopy!.meta)).toEqual([])
    expect(isConflictCopyOf(local.meta, merged.conflictCopy!, [local, remote, merged.conflictCopy!])).toBe(true)
  })
})

describe('takeParagraphIntoSection', () => {
  it('adds the paragraph as a new revision and keeps every earlier one', () => {
    const m = matter({ sections: { grounds: section([rev(1, [para('g1', 'The notice was served.')]),
      rev(2, [para('g2', 'The order was not complied with.')])], 2) } })
    const taken = para('c1', 'The copy holds a further ground.')
    const next = takeParagraphIntoSection(m, 'grounds', taken, { at: LATER }, () => 'fresh-id')
    const draft = next.sections.grounds!
    expect(draft.revisions.map((r) => r.rev)).toEqual([1, 2, 3])
    expect(draft.currentRev).toBe(3)
    expect(draft.revisions[0]?.paragraphs.map((p) => p.text)).toEqual(['The notice was served.'])
    expect(draft.revisions[2]?.paragraphs.map((p) => p.id)).toEqual(['g2', 'c1'])
    expect(draft.revisions[2]?.paragraphs[1]).toMatchObject({ text: 'The copy holds a further ground.', basis: null })
    // The draft it was given is untouched: the copy is added beside it, never written over.
    expect(m.sections.grounds?.revisions).toHaveLength(2)
    expect(m.sections.grounds?.currentRev).toBe(2)
  })

  it('dates the new revision at the time the paragraph was taken', () => {
    const m = matter({ sections: { grounds: section([rev(1, [para('g1', 'The notice was served.')])], 1) } })
    const next = takeParagraphIntoSection(m, 'grounds', para('c1', 'A further ground.'), { at: LATER }, () => 'x')
    expect(next.sections.grounds?.revisions.at(-1)?.createdAt).toBe(LATER)
  })

  it('keeps the facts behind the paragraph and gives it a fresh id when the id is taken', () => {
    const m = matter({ sections: { grounds: section([rev(1, [para('g1', 'The notice was served.')])], 1) } })
    const taken = para('g1', 'The order was not complied with.', { factIds: ['f1'], basis: 'records' })
    const next = takeParagraphIntoSection(m, 'grounds', taken, { at: LATER }, () => 'fresh-id')
    const added = next.sections.grounds?.revisions[1]?.paragraphs[1]
    expect(added).toEqual({ id: 'fresh-id', text: 'The order was not complied with.', factIds: ['f1'], basis: 'records' })
  })

  it('keeps a paragraph whose id is free under its own id', () => {
    const m = matter({ sections: { grounds: section([rev(1, [para('g1', 'The notice was served.')])], 1) } })
    const next = takeParagraphIntoSection(m, 'grounds', para('c1', 'A further ground.'), { at: LATER }, () => 'fresh-id')
    expect(next.sections.grounds?.revisions[1]?.paragraphs[1]?.id).toBe('c1')
  })

  it('takes a paragraph into a section that has no draft yet, as its first revision', () => {
    const next = takeParagraphIntoSection(matter(), 'grounds', para('c1', 'A first ground.'), { at: LATER }, () => 'x')
    expect(next.sections.grounds).toMatchObject({ currentRev: 1, status: 'drafted' })
    expect(next.sections.grounds?.revisions[0]?.paragraphs).toEqual([{ id: 'c1', text: 'A first ground.', factIds: [], basis: null }])
  })

  it('does nothing when the draft already holds that very paragraph', () => {
    const m = matter({ sections: { grounds: section([rev(1, [para('g1', 'The notice was served.')])], 1) } });
    expect(takeParagraphIntoSection(m, 'grounds', para('g1', 'The notice was served.'), { at: LATER }, () => 'x')).toBe(m);
  });

  it('takes a second copy of a paragraph the draft holds once under another id', () => {
    const draft = [para('g1', 'The notice was served.'), para('g2', 'Costs are sought.')];
    const m = matter({ sections: { grounds: section([rev(1, draft)], 1) } });
    const next = takeParagraphIntoSection(m, 'grounds', para('c2', 'The notice was served.'), { at: LATER }, () => 'x');
    expect(next.sections.grounds?.revisions[1]?.paragraphs.map((p) => p.text))
      .toEqual(['The notice was served.', 'Costs are sought.', 'The notice was served.']);
    // Taking that same second copy again changes nothing.
    expect(takeParagraphIntoSection(next, 'grounds', para('c2', 'The notice was served.'), { at: LATER }, () => 'y'))
      .toBe(next);
  });

  it('keeps a paragraph that differs in any word, even when its id is the same', () => {
    const m = matter({ sections: { grounds: section([rev(1, [para('g1', 'The notice was served.')])], 1) } })
    const next = takeParagraphIntoSection(m, 'grounds', para('g1', 'The notice was served twice.'), { at: LATER }, () => 'x')
    expect(next.sections.grounds?.revisions[1]?.paragraphs.map((p) => p.text))
      .toEqual(['The notice was served.', 'The notice was served twice.'])
  })
})
