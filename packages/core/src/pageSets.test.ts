// Piece PG2-CORE-SETS. Fails today: pageSets.ts is a stub. Contract and decisions: pageFormat.ts.
import { describe, expect, it } from 'vitest'
import { emptyMatter, parseMatterBody } from './matterOps'
import { EMPTY_PAGE_SET_LIBRARY, MAX_PAGE_SETS } from './pageFormat'
import type { DraftPageSettings, LibraryResult, PageSetLibrary } from './pageFormat'
import {
  copyPageSet, createPageSet, defaultPageSetFor, draftSetLink, draftSettingsFromSet, effectivePageValues,
  parsePageSetLibrary, readDraftPageSettings, refreshFromSet, removePageSet, setDefaultPageSet, setOwnPageValue,
  updatePageSet, withDraftPageSettings,
} from './pageSets'

const T1 = '2026-12-01T10:00:00.000Z'
const T2 = '2026-12-02T10:00:00.000Z'
const ok = (r: LibraryResult): PageSetLibrary => {
  if (!r.ok) throw new Error(r.problem)
  return r.library
}
const withTwo = (): PageSetLibrary => {
  const a = ok(createPageSet(EMPTY_PAGE_SET_LIBRARY, 'High Court, Invented Bench', { topMm: 30 }, 'set-a', T1))
  return ok(createPageSet(a, 'Invented Authority', { paper: { size: 'legal' }, fontSizePt: 12 }, 'set-b', T1))
}

describe('the library of sets', () => {
  it('makes a set with a trimmed, unique name and never changes the library given', () => {
    const before = structuredClone(EMPTY_PAGE_SET_LIBRARY)
    const lib = ok(createPageSet(EMPTY_PAGE_SET_LIBRARY, '  Invented Forum  ', { leftMm: 30 }, 'id-1', T1))
    expect(lib.sets).toEqual([{ id: 'id-1', name: 'Invented Forum', values: { leftMm: 30 }, updatedAt: T1 }])
    expect(EMPTY_PAGE_SET_LIBRARY).toEqual(before)
    expect(createPageSet(lib, 'invented forum', {}, 'id-2', T1)).toEqual({ ok: false, problem: 'name_taken' })
    expect(createPageSet(lib, '   ', {}, 'id-2', T1)).toEqual({ ok: false, problem: 'name_empty' })
    expect(createPageSet(lib, 'x'.repeat(81), {}, 'id-2', T1)).toEqual({ ok: false, problem: 'name_too_long' })
  })

  it('stops at the most sets allowed', () => {
    let lib = EMPTY_PAGE_SET_LIBRARY
    for (let i = 0; i < MAX_PAGE_SETS; i += 1) lib = ok(createPageSet(lib, `Set ${i}`, {}, `id-${i}`, T1))
    expect(createPageSet(lib, 'One more', {}, 'id-x', T1)).toEqual({ ok: false, problem: 'too_many_sets' })
  })

  it('edits, copies and removes a set; removal also clears its defaults', () => {
    let lib = withTwo()
    lib = ok(updatePageSet(lib, 'set-a', { values: { topMm: 25 } }, T2))
    expect(lib.sets.find((s) => s.id === 'set-a')).toMatchObject({ values: { topMm: 25 }, updatedAt: T2 })
    expect(updatePageSet(lib, 'set-a', { name: 'Invented Authority' }, T2)).toEqual({ ok: false, problem: 'name_taken' })
    expect(updatePageSet(lib, 'nope', { name: 'Z' }, T2)).toEqual({ ok: false, problem: 'no_such_set' })
    lib = ok(copyPageSet(lib, 'set-a', 'set-c', 'Copy of the bench', T2))
    const copy = lib.sets.find((s) => s.id === 'set-c')
    expect(copy).toMatchObject({ name: 'Copy of the bench', values: { topMm: 25 } })
    lib = ok(setDefaultPageSet(lib, 'petition', 'set-a'))
    expect(defaultPageSetFor(lib, 'petition')?.id).toBe('set-a')
    expect(defaultPageSetFor(lib, 'stay')).toBeNull()
    lib = ok(removePageSet(lib, 'set-a'))
    expect(lib.sets.map((s) => s.id)).toEqual(['set-b', 'set-c'])
    expect(lib.defaults).toEqual({})
    expect(setDefaultPageSet(lib, 'petition', 'set-a')).toEqual({ ok: false, problem: 'no_such_set' })
  })

  it('reads a damaged library by dropping only what is damaged, and never throws', () => {
    const raw = { kind: 'arzi-page-sets', version: 1, defaults: { petition: 'gone', stay: 'good' }, sets: [
      { id: 'good', name: 'Good', values: { topMm: 30, leftMm: 'x' }, updatedAt: T1 },
      { id: 7, name: 'Bad id', values: {}, updatedAt: T1 },
      'not a set',
    ] }
    const read = parsePageSetLibrary(raw)
    expect(read.library.sets).toEqual([{ id: 'good', name: 'Good', values: { topMm: 30 }, updatedAt: T1 }])
    expect(read.library.defaults).toEqual({ stay: 'good' })
    expect(read.dropped).toBe(2)
    for (const bad of [null, 'x', [], { kind: 'other' }]) expect(parsePageSetLibrary(bad).library).toEqual(EMPTY_PAGE_SET_LIBRARY)
  })
})

describe("a draft's copy", () => {
  it('copies the values, so an edit or removal of the set never reaches the draft', () => {
    let lib = withTwo()
    const set = lib.sets[0]!
    const draft = draftSettingsFromSet(set)
    expect(draft).toEqual({ kind: 'arzi-draft-page', version: 1, setId: 'set-a', setName: 'High Court, Invented Bench',
      fromSet: { topMm: 30 }, own: {} })
    expect(draftSetLink(draft, lib)).toBe('same')
    lib = ok(updatePageSet(lib, 'set-a', { values: { topMm: 10 } }, T2))
    expect(draftSetLink(draft, lib)).toBe('set_changed')
    expect(effectivePageValues(draft)).toEqual({ topMm: 30 })
    lib = ok(removePageSet(lib, 'set-a'))
    expect(draftSetLink(draft, lib)).toBe('set_missing')
    expect(effectivePageValues(draft)).toEqual({ topMm: 30 })
    expect(draftSetLink(null, lib)).toBe('none')
  })

  it("takes the set's new values only when asked, and keeps the draft's own changes", () => {
    let lib = withTwo()
    let draft = setOwnPageValue(draftSettingsFromSet(lib.sets[0]!), 'fontSizePt', 13)
    lib = ok(updatePageSet(lib, 'set-a', { name: 'Renamed bench', values: { topMm: 10 } }, T2))
    draft = refreshFromSet(draft, lib)
    expect(draft).toMatchObject({ setName: 'Renamed bench', fromSet: { topMm: 10 }, own: { fontSizePt: 13 } })
    expect(effectivePageValues(draft)).toEqual({ topMm: 10, fontSizePt: 13 })
  })

  it('lays own values over the set and clears one with undefined', () => {
    const lib = withTwo()
    let draft: DraftPageSettings = setOwnPageValue(draftSettingsFromSet(lib.sets[0]!), 'topMm', 22)
    expect(effectivePageValues(draft)).toEqual({ topMm: 22 })
    draft = setOwnPageValue(draft, 'topMm', undefined)
    expect(draft.own).toEqual({})
    expect(effectivePageValues(draft)).toEqual({ topMm: 30 })
    const loose = setOwnPageValue(null, 'alignment', 'left')
    expect(loose).toEqual({ kind: 'arzi-draft-page', version: 1, setId: null, setName: null, fromSet: {},
      own: { alignment: 'left' } })
    expect(effectivePageValues(null)).toEqual({})
  })
})

describe('the matter body', () => {
  it('stores the copy under pageSettings, keeps it through a parse, and removes it for the standard values', () => {
    const draft = draftSettingsFromSet(withTwo().sets[1]!)
    const body = withDraftPageSettings(emptyMatter(), draft)
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(body)))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(readDraftPageSettings(parsed.matter)).toEqual(draft)
    const back = withDraftPageSettings(parsed.matter, null)
    expect('pageSettings' in back).toBe(false)
    expect(back).toEqual(emptyMatter())
  })

  it('reads an old draft and a damaged value as no page settings, so the draft still opens and exports', () => {
    expect(readDraftPageSettings(emptyMatter())).toBeNull()
    for (const bad of ['x', 3, [], { kind: 'arzi-draft-page', version: 9 }, { kind: 'other' }]) {
      expect(readDraftPageSettings({ ...emptyMatter(), pageSettings: bad } as never)).toBeNull()
    }
    const half = { kind: 'arzi-draft-page', version: 1, setId: 'a', setName: 'A', fromSet: { topMm: 'x', leftMm: 30 },
      own: 'broken' }
    expect(readDraftPageSettings({ ...emptyMatter(), pageSettings: half } as never)).toEqual({ kind: 'arzi-draft-page',
      version: 1, setId: 'a', setName: 'A', fromSet: { leftMm: 30 }, own: {} })
  })

  it('a page change never touches approved text or anything else in the body', () => {
    const approved = { ...emptyMatter(), sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1,
      staleBecause: null, revisions: [{ rev: 1, createdAt: T1, paragraphs: [{ id: 'p1', text: 'Invented fact.',
        factIds: [], basis: null }], instruction: null, model: null, promptVersion: null }] } } } as never
    const changed = withDraftPageSettings(approved, setOwnPageValue(null, 'fontSizePt', 12))
    const { pageSettings: _ignored, ...rest } = changed as unknown as Record<string, unknown>
    expect(rest).toEqual(approved)
  })
})

// Added for piece PG2-CORE-SETS: a stored library and a stored draft copy are data, so a key such as __proto__ is
// never a written property, and copying a set that is not there says so.
describe('keys that must never be written as properties', () => {
  it('drops __proto__ from a stored library without reaching a prototype', () => {
    const raw = JSON.parse(`{"kind":"arzi-page-sets","version":1,"defaults":{"__proto__":"good","stay":"good"},
      "sets":[{"__proto__":{"polluted":true},"id":"good","name":"Good",
      "values":{"__proto__":{"polluted":true},"topMm":30},"updatedAt":"${T1}"}]}`)
    const read = parsePageSetLibrary(raw)
    expect(read.library.sets).toEqual([{ id: 'good', name: 'Good', values: { topMm: 30 }, updatedAt: T1 }])
    expect(read.library.defaults).toEqual({ stay: 'good' })
    expect(read.dropped).toBe(0)
    expect(Object.prototype).not.toHaveProperty('polluted')
    expect(Object.getOwnPropertyNames(read.library.sets[0]!.values)).not.toContain('__proto__')
  })

  it('drops __proto__ from a stored draft copy and keeps the rest', () => {
    const raw = JSON.parse(`{"kind":"arzi-draft-page","version":1,"setId":"good","setName":"Good",
      "fromSet":{"__proto__":{"polluted":true},"leftMm":30},"own":{"__proto__":{"polluted":true}}}`)
    const draft = readDraftPageSettings({ ...emptyMatter(), pageSettings: raw } as never)
    expect(draft).toEqual({ kind: 'arzi-draft-page', version: 1, setId: 'good', setName: 'Good',
      fromSet: { leftMm: 30 }, own: {} })
    expect(Object.prototype).not.toHaveProperty('polluted')
    const loose = setOwnPageValue(null, 'leftMm', 30)
    const stored = withDraftPageSettings(emptyMatter(), loose)
    expect(readDraftPageSettings(stored)).toEqual(loose)
    expect(Object.prototype).not.toHaveProperty('polluted')
  })
})

describe('a set that is not there', () => {
  it('cannot be copied or removed, and the library comes back untouched', () => {
    const lib = withTwo()
    const before = structuredClone(lib)
    expect(copyPageSet(lib, 'gone', 'set-z', 'Another copy', T2)).toEqual({ ok: false, problem: 'no_such_set' })
    expect(removePageSet(lib, 'gone')).toEqual({ ok: false, problem: 'no_such_set' })
    expect(lib).toEqual(before)
    expect(copyPageSet(lib, 'set-a', 'set-z', 'High Court, Invented Bench', T2))
      .toEqual({ ok: false, problem: 'name_taken' })
  })
})
