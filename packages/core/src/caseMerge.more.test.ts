// C2a-2: the laws of the merge over records generated from a fixed seed. Invented data only.
import { describe, expect, it } from 'vitest'
import { AT, LATER, caseRecordOf, entryOf, factOf, personOf, versionOf } from './caseFixtures'
import { mergeCaseRecords as merge, sameCaseRecord } from './caseMerge'
import { entryState } from './caseState'
import type { CaseRecord } from './caseTypes'

// A small generator written by hand: mulberry32 from a fixed seed, so every run sees the same records.
const mulberry32 = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20311)
const chance = (p: number): boolean => rand() < p
const upTo = (max: number): number => Math.floor(rand() * (max + 1))
const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T

const LATEST = '2031-05-01T10:00:00.000Z'
const TIMES = [AT, LATER, LATEST]
const DEVICES = ['dev-a', 'dev-b', 'dev-c']
const TEXTS = ['Invented one.', 'Invented two.', 'Invented three.']
const NAMES = ['Invented Alpha', 'Invented Beta', 'Invented Gamma']
const ALIASES = ['Alpha', 'Beta A', 'Gam']
const FILED = ['as_it_stands', 'changed_after_download', 'not_set'] as const
const ODD = [{ odd: true }, 7, null, { id: 'v9', broken: 'yes' }]

const stamp = <T>(value: T) => ({ value, at: pick(TIMES), device: pick(DEVICES) })
const change = <T>(id: string, value: T) => ({ id, value, after: [], at: pick(TIMES), device: pick(DEVICES) })
// An entry never holds the same version twice, so the generator does not write one twice either.
const versionsFor = (): unknown[] => {
  const made = Array.from({ length: upTo(3) }, () => (chance(0.15)
    ? pick(ODD)
    : versionOf(`v${1 + upTo(4)}`, { content: factOf(pick(TEXTS)) })))
  return made.filter((one, i) => made.findIndex((other) => JSON.stringify(other) === JSON.stringify(one)) === i)
}

const generated = (count: number): CaseRecord[] => Array.from({ length: count }, () => caseRecordOf({
  name: stamp(pick(['Invented case A', 'Invented case B'])),
  deleted: chance(0.1),
  entries: ['e1', 'e2', 'e3', 'e4'].filter(() => chance(0.5)).map((id) => entryOf(id, ...versionsFor())),
  people: ['p1', 'p2', 'p3'].filter(() => chance(0.6)).map((id) => ({
    ...personOf(id, pick(NAMES), ALIASES.filter(() => chance(0.3))),
    kind: pick(['party', 'word'] as const),
    hide: Array.from({ length: upTo(2) }, (_, n) => change(`h${n + 1}`, chance(0.5))),
  })),
  papers: ['d1', 'd2', 'd3'].filter(() => chance(0.5)).map((draftId) => ({
    draftId,
    title: stamp(pick(['Invented petition', 'Invented reply'])),
    purpose: chance(0.5) ? null : stamp(pick(['Purpose one', 'Purpose two'])),
    filed: Array.from({ length: upTo(2) }, (_, n) => change(`f${n + 1}`, pick(FILED))),
  })),
}))

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

const records = generated(36)
const snapshot = JSON.stringify(records)
records.forEach(deepFreeze)

const pairs: [CaseRecord, CaseRecord][] = []
for (let i = 0; i < records.length; i++) for (let j = i + 1; j < records.length; j++) pairs.push([records[i]!, records[j]!])
const triples: [CaseRecord, CaseRecord, CaseRecord][] = records.map((_, i) => [
  records[i]!, records[(i * 7 + 3) % records.length]!, records[(i * 11 + 5) % records.length]!,
])
const orders = (x: CaseRecord, y: CaseRecord, z: CaseRecord): CaseRecord[][] =>
  [[x, y, z], [x, z, y], [y, x, z], [y, z, x], [z, x, y], [z, y, x]]

describe('mergeCaseRecords laws over generated records', () => {
  it('generates the cases the laws are meant to meet', () => {
    expect(records.some((one) => one.deleted)).toBe(true)
    expect(records.some((one) => one.entries.some((entry) => entry.versions.some((v) => !(typeof v === 'object' && v !== null && 'content' in v))))).toBe(true)
    expect(records.some((one) => one.people.some((person) => person.id === 'p1'))).toBe(true)
  })

  it('is commutative for every pair', () => {
    for (const [x, y] of pairs) expect(merge(x, y)).toEqual(merge(y, x))
  })

  it('is associative and the same in every order for sampled triples', () => {
    for (const [x, y, z] of triples) {
      const base = merge(merge(x, y), z)
      expect(merge(x, merge(y, z))).toEqual(base)
      for (const [p, q, r] of orders(x, y, z)) expect(merge(merge(p!, q!), r!)).toEqual(base)
    }
  })

  it('is idempotent: a copy merged with itself is the same record and a result merged with itself does not change', () => {
    // A deleted record that still holds words is not a stored form (caseTypes.ts, decision 5), so it merges to the marker.
    for (const one of records) {
      if (one.deleted) expect(merge(one, one)).toMatchObject({ deleted: true, entries: [], people: [], papers: [], name: { value: '' } })
      else expect(sameCaseRecord(merge(one, one), one)).toBe(true)
    }
    for (const [x, y] of pairs) {
      const both = merge(x, y)
      expect(merge(both, both)).toEqual(both)
      expect(merge(both, y)).toEqual(both)
    }
  })

  it('drops no version, person, name, alias, paper or change of either side', () => {
    for (const [x, y] of pairs) {
      if (x.deleted || y.deleted) continue
      const both = merge(x, y)
      expect([x.name, y.name]).toContainEqual(both.name)
      for (const side of [x, y]) {
        for (const entry of side.entries) {
          const kept = both.entries.find((one) => one.id === entry.id)
          expect(kept).toBeDefined()
          for (const version of entry.versions) expect(kept!.versions).toContainEqual(version)
        }
        for (const person of side.people) {
          const kept = both.people.find((one) => one.id === person.id)
          expect(kept).toBeDefined()
          for (const word of [person.name, ...person.aliases]) expect([kept!.name, ...kept!.aliases]).toContain(word)
          for (const change of person.hide) expect(kept!.hide).toContainEqual(change)
        }
        for (const paper of side.papers) {
          const kept = both.papers.find((one) => one.draftId === paper.draftId)
          expect(kept).toBeDefined()
          const titles = [x, y].flatMap((one) => one.papers.filter((p) => p.draftId === paper.draftId).map((p) => p.title))
          expect(titles).toContainEqual(kept!.title)
          for (const mark of paper.filed) expect(kept!.filed).toContainEqual(mark)
        }
      }
    }
  })

  it('lets a deleted side win and holds no client words in any order', () => {
    let checked = 0
    for (const [x, y] of pairs) {
      if (!x.deleted && !y.deleted) continue
      checked++
      for (const both of [merge(x, y), merge(y, x)]) {
        expect(both).toMatchObject({ deleted: true, entries: [], people: [], papers: [], name: { value: '' } })
        expect(JSON.stringify(both)).not.toMatch(/Invented|Purpose|petition|reply/)
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('never changes its inputs', () => {
    for (const [x, y] of pairs) merge(x, y)
    for (const [x, y, z] of triples) merge(merge(x, y), z)
    expect(JSON.stringify(records)).toBe(snapshot)
  })
})

describe('mergeCaseRecords on hand-made cases', () => {
  const v1 = versionOf('v1')
  const withText = (text: string) => caseRecordOf({ entries: [entryOf('e1', v1, versionOf('v2', { content: factOf(text), reason: 'corrected', after: ['v1'] }))] })

  it('keeps both contents of one version id in every order and the entry cannot be read in full', () => {
    const one = caseRecordOf({ entries: [entryOf('e1', { ...v1, content: factOf('Invented one.') })] })
    const two = caseRecordOf({ entries: [entryOf('e1', { ...v1, content: factOf('Invented two.') })] })
    const three = caseRecordOf({ entries: [entryOf('e1', v1)] })
    for (const [p, q, r] of orders(one, two, three)) {
      const all = merge(merge(p!, q!), r!)
      expect(all.entries[0]?.versions).toHaveLength(3)
      expect(entryState(all.entries[0]!).kind).toBe('unreadable')
    }
    expect(merge(one, two)).toEqual(merge(two, one))
  })

  it('keeps unknown version shapes as received in every order', () => {
    const odd = caseRecordOf({ entries: [entryOf('e1', { odd: true }, 7, null)] })
    const other = caseRecordOf({ entries: [entryOf('e1', 'text', v1)] })
    const all = merge(merge(odd, other), caseRecordOf({ entries: [entryOf('e1', null)] }))
    expect(all.entries[0]?.versions).toEqual(expect.arrayContaining([{ odd: true }, 7, null, 'text', v1]))
    expect(merge(other, odd)).toEqual(merge(odd, other))
    expect(entryState(all.entries[0]!).kind).toBe('unreadable')
  })

  it('does not bring an older version into force when the newest one cannot be read', () => {
    const damaged = { ...versionOf('v2', { reason: 'corrected', after: ['v1'] }), standing: 'bogus' }
    const a = caseRecordOf({ entries: [entryOf('e1', v1)] })
    const b = caseRecordOf({ entries: [entryOf('e1', v1, damaged)] })
    for (const both of [merge(a, b), merge(b, a)]) expect(entryState(both.entries[0]!).kind).toBe('unreadable')
  })

  it('keeps both names of one person id, the later name in front and the other as an alias', () => {
    const a = caseRecordOf({ people: [personOf('p1', 'Invented Alpha')] })
    const b = caseRecordOf({ people: [{ ...personOf('p1', 'Invented Beta', ['Beta A']), kind: 'word' }] })
    const both = merge(a, b)
    expect(both.people).toHaveLength(1)
    expect([both.people[0]!.name, ...both.people[0]!.aliases]).toEqual(expect.arrayContaining(['Invented Alpha', 'Invented Beta', 'Beta A']))
    expect(merge(b, a)).toEqual(both)
  })

  it('keeps two changes with one id and the later title of one paper', () => {
    const paper = (title: string, at: string, filed: 'as_it_stands' | 'not_set') => ({
      draftId: 'd1', title: { value: title, at, device: 'dev-a' }, purpose: null,
      filed: [{ id: 'f1', value: filed, after: [], at, device: 'dev-a' }],
    })
    const a = caseRecordOf({ papers: [paper('Invented petition', AT, 'not_set')] })
    const b = caseRecordOf({ papers: [paper('Invented reply', LATER, 'as_it_stands')] })
    const both = merge(a, b)
    expect(both.papers).toHaveLength(1)
    expect(both.papers[0]?.title).toEqual({ value: 'Invented reply', at: LATER, device: 'dev-a' })
    expect(both.papers[0]?.filed).toHaveLength(2)
    expect(merge(b, a)).toEqual(both)
  })

  it('refuses two different cases in either order', () => {
    expect(() => merge(withText('Invented.'), caseRecordOf({ id: 'other' }))).toThrow(TypeError)
    expect(() => merge(caseRecordOf({ id: 'other' }), withText('Invented.'))).toThrow(TypeError)
  })
})
