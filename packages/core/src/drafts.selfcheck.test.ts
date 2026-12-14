// S2-8 WIRING: a stored draft's own citation checks. An old draft has no such field and opens exactly as it was; a
// damaged one is dropped and never blocks opening; the text of the draft is always kept.
import { describe, expect, it } from 'vitest'
import { emptyMatter, parseMatterBody } from './matterOps'
import type { MatterBodyV1 } from './matter'
import type { SelfCheckRecord } from './selfCheck'

// Citations and names are assembled from parts, so no citation-shaped text is committed to this public repository.
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ')
const PARA = `The notice was never served. Relied on ${CITE} for the rule.`
// Keys are built from parts, as selfCheck.test.ts does, so the privacy scan never reads one as a secret.
const KEY_ONE = ['p1', 'plain', '0'].join(':')
const HAS_A = 'a'.repeat(64)
const HAS_B = 'b'.repeat(64)
const HAS_C = 'c'.repeat(64)

const stored = (): Record<string, unknown> => ({
  ...emptyMatter(),
  sections: {
    facts: {
      sectionId: 'facts',
      status: 'drafted',
      currentRev: 1,
      staleBecause: null,
      revisions: [{
        rev: 1,
        createdAt: '2031-03-14T10:00:00.000Z',
        paragraphs: [{ id: 'p1', text: PARA, factIds: [], basis: null }],
        instruction: null,
        model: null,
        promptVersion: null,
      }],
    },
  },
})

const record = (over: Partial<SelfCheckRecord> = {}): SelfCheckRecord => ({
  key: KEY_ONE,
  paragraphId: 'p1',
  citationHash: HAS_A,
  paragraphHash: HAS_B,
  propositionHash: HAS_C,
  where: 'book',
  reference: 'page 14, para 9',
  checkedOn: '2031-03-10',
  affirmed: true,
  recordedAt: '2031-03-14T10:00:00.000Z',
  ...over,
})

const textOf = (matter: MatterBodyV1): string =>
  Object.values(matter.sections).flatMap((draft) => draft?.revisions.flatMap((rev) => rev.paragraphs.map((p) => p.text)) ?? [])
    .join('\n')

describe('a stored draft with self-checks', () => {
  it('opens an old draft that has no selfChecks field, with its text and no field written back', () => {
    const read = parseMatterBody(stored())
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(textOf(read.matter)).toBe(PARA)
    expect('selfChecks' in read.matter).toBe(false)
  })

  it('keeps a well formed record as it was stored', () => {
    const read = parseMatterBody({ ...stored(), selfChecks: [record()] })
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.selfChecks).toEqual([record()])
    expect(textOf(read.matter)).toBe(PARA)
  })

  it('drops a damaged field of every kind and still opens the whole text', () => {
    const damaged: unknown[] = ['nope', 42, null, {}, { key: KEY_ONE }, [{ key: KEY_ONE }],
      [record({ paragraphHash: 'x' })], [record({ where: 'memory' as unknown as SelfCheckRecord['where'] })],
      [record({ recordedAt: 'yesterday' })]]
    for (const value of damaged) {
      const read = parseMatterBody({ ...stored(), selfChecks: value })
      expect(read.ok, JSON.stringify(value)).toBe(true)
      if (!read.ok) continue
      expect(read.matter.selfChecks ?? []).toEqual([])
      expect(textOf(read.matter)).toBe(PARA)
    }
  })

  it('keeps the good records of a mixed list and drops the rest, one per key', () => {
    const good = record()
    const later = record({ recordedAt: '2031-03-15T10:00:00.000Z', reference: 'page 20' })
    const read = parseMatterBody({ ...stored(), selfChecks: [good, { key: 3 }, null, later, record({ paragraphHash: 'zz' })] })
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.selfChecks).toEqual([later])
    expect(textOf(read.matter)).toBe(PARA)
  })

  it('never lets a stored record carry a judgment text or any other field', () => {
    const read = parseMatterBody({ ...stored(), selfChecks: [{ ...record(), judgmentText: 'A long passage', extra: 1 }] })
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const kept = read.matter.selfChecks ?? []
    expect(kept).toHaveLength(1)
    expect(Object.keys(kept[0] ?? {}).sort()).toEqual(
      ['affirmed', 'checkedOn', 'citationHash', 'key', 'paragraphHash', 'paragraphId', 'propositionHash', 'recordedAt',
        'reference', 'where'],
    )
  })
})
