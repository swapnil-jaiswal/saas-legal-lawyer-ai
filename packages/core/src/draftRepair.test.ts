// Contract of repairDraft (improvement 3, "draft check before saving"): one repair every stored draft goes through, so a
// damaged detail can never make a whole backup unreadable. Made-up names only.
import { describe, expect, it } from 'vitest'
import type { DraftRecord } from './types'
import { validateMeta } from './drafts'
import { mergeDrafts } from './drafts'
import { bodyHasTypedWords, REPAIRED_TITLE, REPAIRED_VERSION_KEY, repairDraft } from './draftRepair'

const EPOCH = '1970-01-01T00:00:00.000Z'
const MARGINS = { topIn: 1, bottomIn: 1, leftIn: 1.5, rightIn: 1 }
const good = (over: Record<string, unknown> = {}, body: unknown = { note: 'invented words' }): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented petition', status: 'ready', dueDate: '2027-01-05', urgent: true, nextDate: null,
    orderNote: 'Invented note', paperSize: 'legal',
    createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z',
    versions: { devA: 2, devB: 1 }, revision: 3, deleted: false, ...over,
  },
  body,
}) as unknown as DraftRecord
const without = (key: string): DraftRecord => {
  const draft = good()
  delete (draft.meta as unknown as Record<string, unknown>)[key]
  return draft
}
const metaOf = (over: Record<string, unknown>) => repairDraft(good(over)).meta as unknown as Record<string, unknown>

describe('repairDraft: a sound draft', () => {
  it('is returned as the same object, with every optional and unknown field', () => {
    for (const draft of [
      good(), good({ deleted: true, status: 'archived' }), good({ margins: MARGINS, marginsByDoc: { petition: MARGINS, stay: null } }),
      good({ docType: 'invented_type', court: 'Invented Court', nextDateFrom: 'some other word', restoredAt: EPOCH, conflictOf: 'd0', futureField: { a: 1 } }),
      good({}, {}),
    ]) expect(repairDraft(draft)).toBe(draft)
  })

  it('is left alone where another step already repairs and names the fault: bad dates and a missing paper size', () => {
    for (const draft of [good({ dueDate: '0202-01-01' }), good({ nextDate: '' }), without('dueDate'), without('paperSize')]) {
      expect(repairDraft(draft)).toBe(draft)
    }
  })

  it('keeps an over-long note whole: words are never cut', () => {
    const draft = good({ orderNote: 'x'.repeat(400) })
    expect(repairDraft(draft)).toBe(draft)
  })

  it('never touches a record of another form, or one with no meta or id', () => {
    for (const odd of [
      { ...good({ status: 'odd' }), schemaVersion: 2 }, { schemaVersion: 1, body: {} }, { schemaVersion: 1, meta: null, body: {} },
      good({ id: '', status: 'odd' }), null, undefined, 'text', [],
    ]) expect(repairDraft(odd as unknown as DraftRecord)).toBe(odd)
  })
})

describe('repairDraft: one damaged detail', () => {
  it.each([
    ['title', '', REPAIRED_TITLE], ['title', '   ', REPAIRED_TITLE], ['title', 7, REPAIRED_TITLE],
    ['status', 'done', 'in_progress'], ['status', undefined, 'in_progress'],
    ['urgent', 'yes', false], ['urgent', undefined, false],
    // A damaged mark never hides a draft: only a true tombstone is one.
    ['deleted', 'true', false], ['deleted', 1, false], ['deleted', undefined, false],
    ['orderNote', null, ''], ['orderNote', undefined, ''],
    ['createdAt', 'yesterday', '2026-12-02T10:00:00.000Z'], ['updatedAt', undefined, '2026-12-01T10:00:00.000Z'],
    // The same instant written another way is kept as that instant.
    ['updatedAt', '2026-12-02T15:30:00+05:30', '2026-12-02T10:00:00.000Z'],
    ['updatedAt', '2026-12-02T10:00:00.123456Z', '2026-12-02T10:00:00.123Z'],
    // A time with no zone, or a day that does not exist, would be read differently by two devices.
    ['updatedAt', '2026-12-02T10:00:00', '2026-12-01T10:00:00.000Z'],
    ['updatedAt', '2026-02-30T10:00:00Z', '2026-12-01T10:00:00.000Z'],
    ['revision', 9, 3], ['revision', undefined, 3], ['revision', '3', 3],
  ])('%s %j becomes %j and nothing else changes', (key, value, expected) => {
    const draft = good({ [key]: value })
    const before = structuredClone(draft)
    const repaired = repairDraft(draft)
    expect(repaired).toEqual(good({ [key]: expected }))
    expect(validateMeta(repaired.meta)).toEqual([])
    expect(draft).toEqual(before)
  })

  it('takes a wrong paper size out, so the draft is read as one saved without a size', () => {
    expect(metaOf({ paperSize: 'letter' })).not.toHaveProperty('paperSize')
    expect(metaOf({ paperSize: undefined })).not.toHaveProperty('paperSize')
  })

  it('uses a fixed instant when neither stamp can be read', () => {
    expect(metaOf({ createdAt: 'x', updatedAt: 5 })).toMatchObject({ createdAt: EPOCH, updatedAt: EPOCH })
  })

  it('drops damaged margins, and gives a document with a damaged entry the court default as today', () => {
    expect(metaOf({ margins: { topIn: 'x' } })).not.toHaveProperty('margins')
    expect(metaOf({ marginsByDoc: [] })).not.toHaveProperty('marginsByDoc')
    expect(metaOf({ marginsByDoc: null })).not.toHaveProperty('marginsByDoc')
    expect(metaOf({ margins: MARGINS, marginsByDoc: { petition: { topIn: -4 }, stay: MARGINS, notice: null } }))
      .toMatchObject({ margins: MARGINS, marginsByDoc: { petition: null, stay: MARGINS, notice: null } })
  })

  it('gives a draft with no body an empty one, and leaves any other body as it is', () => {
    const bodyless = good()
    delete (bodyless as { body?: unknown }).body
    expect(repairDraft(bodyless).body).toEqual({})
    expect(repairDraft(good({}, null)).body).toEqual({})
    const odd = good({}, 'invented words in the wrong place')
    expect(repairDraft(odd)).toBe(odd)
  })
})

describe('repairDraft: the save counts', () => {
  it.each([
    ['missing', undefined, {}], ['a list', [1], {}], ['text', 'x', {}], ['empty', {}, {}],
    ['one bad count', { devA: 2, devB: -1 }, { devA: 2 }], ['a count as text', { devA: 2, devB: '1' }, { devA: 2 }],
    ['a sum past the exact numbers', { devA: Number.MAX_SAFE_INTEGER, devB: 5 }, {}],
  ])('%s: keeps the sound counts and adds the repair mark', (_name, versions, kept) => {
    const meta = repairDraft(good({ versions })).meta
    expect(meta.versions).toEqual({ ...kept, [REPAIRED_VERSION_KEY]: 1 })
    expect(validateMeta(meta)).toEqual([])
  })

  it('a repaired draft is never beaten in silence: a merge keeps both texts', () => {
    const damaged = repairDraft(good({ versions: { devA: 1, devB: -1 } }, { note: 'words of the damaged draft' }))
    const other = good({ versions: { devA: 4, devB: 3 }, revision: 7 }, { note: 'words of the other draft' })
    const merged = mergeDrafts(damaged, other, '2026-12-03T10:00:00.000Z', () => 'copy-1')
    expect([merged.record?.body.note, merged.conflictCopy?.body.note].sort())
      .toEqual(['words of the damaged draft', 'words of the other draft'])
  })
})

describe('repairDraft: app-filled fields are not typed words', () => {
  const PAGE_SETTINGS = {
    kind: 'arzi-draft-page', version: 1, setId: 's1', setName: 'Invented set',
    fromSet: { alignment: 'justify', fontFamily: 'Times New Roman', paper: { size: 'A4' } }, own: {},
  }

  it('reads a body holding only app fields as no typed words', () => {
    for (const body of [
      { pageSettings: PAGE_SETTINGS },
      { docTypeId: 'petition', templateId: 'invented-tpl', draftLanguage: 'hi', draftNumerals: 'devanagari' },
      { caseLink: { caseId: 'c1', title: 'Invented case' }, caseRegister: { judge: 'Invented Judge' } },
      { groundsNumbering: 'roman', pageSettings: PAGE_SETTINGS },
      { oneBasis: 'records' },
      { oneBasis: 'records', groundsNumbering: 'roman' },
    ]) expect(bodyHasTypedWords(body)).toBe(false)
    expect(bodyHasTypedWords({ pageSettings: PAGE_SETTINGS, bareFacts: 'Invented words.' })).toBe(true)
  })

  it('drops a flag-only body beside app fields and keeps the page set', () => {
    const draft = good({}, { groundsNumbering: 'roman', pageSettings: PAGE_SETTINGS })
    expect(repairDraft(draft).body).toEqual({ pageSettings: PAGE_SETTINGS })
    const withWords = good({}, { groundsNumbering: 'roman', pageSettings: PAGE_SETTINGS, bareFacts: 'Invented words.' })
    expect(repairDraft(withWords)).toBe(withWords)
  })

  it('keeps a draft-wide basis beside app settings and drops the grounds flag there', () => {
    const flagOnly = good({}, { oneBasis: 'records', groundsNumbering: 'roman' })
    expect(repairDraft(flagOnly).body).toEqual({ oneBasis: 'records' })
    const basisOnly = good({}, { oneBasis: 'records' })
    expect(repairDraft(basisOnly)).toBe(basisOnly)
  })
})

describe('repairDraft: the same answer everywhere', () => {
  it('repairing twice changes nothing more, and two devices repair alike', () => {
    const wreck = { schemaVersion: 1, meta: { id: 'd1' } } as unknown as DraftRecord
    const once = repairDraft(wreck)
    expect(repairDraft(once)).toBe(once)
    expect(repairDraft(structuredClone(wreck))).toEqual(once)
    // Only what other steps repair and name is left: the dates and the paper size.
    expect(validateMeta(once.meta)).toEqual(['paperSize is not a known size', 'dueDate is not a valid date', 'nextDate is not a valid date'])
  })
})
