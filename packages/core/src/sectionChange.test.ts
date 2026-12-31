import { describe, expect, it } from 'vitest'
import type { Paragraph } from './matter'
import { mergeSectionChange, parseSectionChangeOutput, refersTo } from './sectionChange'

const para = (id: string, text: string, factIds: string[] = [], basis: Paragraph['basis'] = null): Paragraph =>
  ({ id, text, factIds, basis })

const withBasis = (id: string, text: string, factIds: string[] = []): Paragraph =>
  ({ ...para(id, text, factIds), basis: 'records', editedBy: 'advocate',
    editedAt: '2026-12-30T10:00:00.000Z' as Paragraph['editedAt'] })

const empty = { changed: [], added: [], removed: [] }

const section = (): Paragraph[] => [
  withBasis('p1', 'The tenant paid rent up to March.'),
  para('p2', 'The notice was served on 1 April.', ['f2']),
  withBasis('p3', 'No reply came to the notice.', ['f3']),
]

describe('mergeSectionChange', () => {
  it('keeps every paragraph the answer does not name exactly, basis and facts included', () => {
    const before = section()
    const result = mergeSectionChange(before, { changed: [{ id: 'p2', text: 'The notice was served on 2 April.',
      factIds: ['f2', 'f9'] }], added: [], removed: [] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.paragraphs).toHaveLength(3)
    expect(result.paragraphs[0]).toBe(before[0])
    expect(result.paragraphs[2]).toBe(before[2])
    expect(result.paragraphs[0]?.basis).toBe(before[0]?.basis)
    expect(result.paragraphs[0]?.factIds).toEqual(before[0]?.factIds)
    expect(result.paragraphs[0]?.editedBy).toBe('advocate')
    expect(result.paragraphs[2]?.factIds).toEqual(['f3'])
    const changed = result.paragraphs[1]
    expect(changed?.id).toBe('p2')
    expect(changed?.text).toBe('The notice was served on 2 April.')
    expect(changed?.factIds).toEqual(['f2', 'f9'])
    expect(changed?.basis).toBeNull()
    expect(result.changedIds).toEqual(['p2'])
  })

  it('a changed paragraph loses its basis because its words changed', () => {
    const before = section()
    const result = mergeSectionChange(before, { changed: [{ id: 'p1', text: 'The tenant paid rent up to June.',
      factIds: [] }], added: [], removed: [] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.paragraphs[0]?.basis).toBeNull()
    expect(result.paragraphs[0]?.editedBy).toBeUndefined()
  })

  it('removes a paragraph and leaves the rest in place', () => {
    const before = section()
    const result = mergeSectionChange(before, { ...empty, removed: ['p2'] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.paragraphs.map((p) => p.id)).toEqual(['p1', 'p3'])
    expect(result.removedIds).toEqual(['p2'])
    expect(result.paragraphs[0]).toBe(before[0])
  })

  it('puts added paragraphs last, in the order the answer gives them', () => {
    const before = section()
    const result = mergeSectionChange(before, { ...empty, added: [
      { id: 'new-2', text: 'Second new paragraph.', factIds: ['f5'] },
      { id: 'new-1', text: 'First new paragraph.', factIds: [] },
    ] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.paragraphs.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'new-2', 'new-1'])
    expect(result.addedIds).toEqual(['new-2', 'new-1'])
    expect(result.paragraphs[3]).toEqual({ id: 'new-2', text: 'Second new paragraph.', factIds: ['f5'],
      basis: null })
  })

  it('refuses an unknown id in changed and leaves the old text', () => {
    const result = mergeSectionChange(section(), { ...empty, changed: [{ id: 'p9', text: 'Something.', factIds: [] }] })
    expect(result).toEqual({ ok: false, reason: 'unknown_id', id: 'p9' })
  })

  it('refuses an unknown id in removed', () => {
    const result = mergeSectionChange(section(), { ...empty, removed: ['p9'] })
    expect(result).toEqual({ ok: false, reason: 'unknown_id', id: 'p9' })
  })

  it('refuses a repeated id inside one list, across lists, and an added id the section already holds', () => {
    const twice = { ...empty, changed: [
      { id: 'p1', text: 'One.', factIds: [] }, { id: 'p1', text: 'Two.', factIds: [] }] }
    expect(mergeSectionChange(section(), twice)).toEqual({ ok: false, reason: 'repeated_id', id: 'p1' })
    const across = { ...empty, changed: [{ id: 'p1', text: 'One.', factIds: [] }], removed: ['p1'] }
    expect(mergeSectionChange(section(), across)).toEqual({ ok: false, reason: 'repeated_id', id: 'p1' })
    const clash = { ...empty, added: [{ id: 'p2', text: 'Again.', factIds: [] }] }
    expect(mergeSectionChange(section(), clash)).toEqual({ ok: false, reason: 'repeated_id', id: 'p2' })
    const addedTwice = { ...empty, added: [
      { id: 'new-1', text: 'One.', factIds: [] }, { id: 'new-1', text: 'Two.', factIds: [] }] }
    expect(mergeSectionChange(section(), addedTwice)).toEqual({ ok: false, reason: 'repeated_id', id: 'new-1' })
  })

  it('refuses an empty change and a change that changes nothing', () => {
    expect(mergeSectionChange(section(), empty)).toEqual({ ok: false, reason: 'empty_change', id: null })
    const noop = { ...empty, changed: [{ id: 'p2', text: 'The notice was served on 1 April.', factIds: ['f2'] }] }
    expect(mergeSectionChange(section(), noop)).toEqual({ ok: false, reason: 'empty_change', id: null })
  })

  it('refuses a blank paragraph and a blank removed id', () => {
    const blankText = { ...empty, added: [{ id: 'new-1', text: '   ', factIds: [] }] }
    expect(mergeSectionChange(section(), blankText)).toEqual({ ok: false, reason: 'bad_paragraph', id: 'new-1' })
    const blankId = { ...empty, removed: [''] }
    expect(mergeSectionChange(section(), blankId)).toEqual({ ok: false, reason: 'bad_paragraph', id: null })
  })

  it('refuses removing a paragraph that a remaining paragraph refers to', () => {
    const before = [para('p1', 'The notice was served.'), para('p2', 'See {{para:p1}} for the date.'),
      para('p3', 'The reply is late.')]
    const result = mergeSectionChange(before, { ...empty, removed: ['p1'] })
    expect(result).toEqual({ ok: false, reason: 'removed_referenced', id: 'p1' })
  })

  it('refuses removing a paragraph that an added paragraph refers to, and allows removing the one that refers', () => {
    const before = [para('p1', 'The notice was served.'), para('p2', 'The reply is late.')]
    const addedRef = { ...empty, removed: ['p1'], added: [{ id: 'new-1', text: 'As in {{para:p1}}.', factIds: [] }] }
    expect(mergeSectionChange(before, addedRef)).toEqual({ ok: false, reason: 'removed_referenced', id: 'p1' })
    const both = mergeSectionChange(before, { ...empty, removed: ['p1'] })
    expect(both.ok).toBe(true)
    const referrerAlsoRemoved = [para('p1', 'The notice was served.'), para('p2', 'See {{para:p1}}.')]
    const gone = mergeSectionChange(referrerAlsoRemoved, { ...empty, removed: ['p1', 'p2'] })
    expect(gone.ok).toBe(true)
  })

  it('reads a reference only in the stored mark form', () => {
    expect(refersTo('See {{para:p1}} here.', 'p1')).toBe(true)
    expect(refersTo('See {{para:p10}} here.', 'p1')).toBe(false)
    expect(refersTo('See paragraph p1 here.', 'p1')).toBe(false)
  })
})

describe('parseSectionChangeOutput', () => {
  const good = { changed: [{ id: 'p1', text: 'One.', factIds: ['f1'] }], added: [], removed: ['p2'],
    questions: [{ text: 'A question.', factKey: null }] }

  it('reads a whole answer', () => {
    expect(parseSectionChangeOutput(good)).toEqual(good)
  })

  it('accepts an answer without questions and with a null factKey left out', () => {
    const bare = { changed: [], added: [], removed: [], questions: [{ text: 'A question.' }] }
    expect(parseSectionChangeOutput(bare)).toEqual({ changed: [], added: [], removed: [],
      questions: [{ text: 'A question.', factKey: null }] })
  })

  it('refuses a missing or damaged list or entry', () => {
    expect(parseSectionChangeOutput(null)).toBeNull()
    expect(parseSectionChangeOutput({ changed: [], added: [] })).toBeNull()
    expect(parseSectionChangeOutput({ ...good, removed: [3] })).toBeNull()
    expect(parseSectionChangeOutput({ ...good, changed: [{ id: 'p1', text: '', factIds: [] }] })).toBeNull()
    expect(parseSectionChangeOutput({ ...good, changed: [{ id: 'p1', text: 'One.', factIds: [1] }] })).toBeNull()
    expect(parseSectionChangeOutput({ ...good, questions: [{ factKey: null }] })).toBeNull()
    expect(parseSectionChangeOutput({ ...good, questions: [{ text: 'A question.', factKey: 5 }] })).toBeNull()
  })
})
