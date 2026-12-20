import { describe, expect, it } from 'vitest'
import {
  applyMarginOverride, defaultMarginInches, inchesToMm, marginRangeProblem, mmToInches, overrideToMm,
  readMarginOverride, validateMarginOverride,
} from './margins'
import type { MarginOverride } from './margins'
import { validateMeta } from './drafts'
import { loadCatalogue } from './courtTemplate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { DraftMeta } from './types'

const SHIPPED = (() => {
  const cat = loadCatalogue(COURT_TEMPLATE_DATA)
  const t = cat.templates[0]
  if (t === undefined) throw new Error('no template')
  return t
})()

const VALID: MarginOverride = { topIn: 1.25, bottomIn: 1, leftIn: 1.5, rightIn: 0.75 }

describe('margin override units and defaults', () => {
  it('reads the court default margins in inches', () => {
    expect(defaultMarginInches(SHIPPED)).toEqual({ topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 })
  })

  it('converts inches to millimetres and back within a thousandth', () => {
    expect(inchesToMm(1)).toBe(25.4)
    expect(inchesToMm(0.25)).toBe(6.35)
    expect(inchesToMm(3)).toBe(76.2)
    expect(mmToInches(38.1)).toBe(1.5)
    expect(overrideToMm(VALID)).toEqual({ topMm: 31.75, bottomMm: 25.4, leftMm: 38.1, rightMm: 19.05 })
  })
})

describe('margin validation: 0.25 to 3 inches each', () => {
  it('accepts the inclusive bounds and rejects just outside them', () => {
    expect(readMarginOverride({ topIn: 0.25, bottomIn: 3, leftIn: 1, rightIn: 2 })).toEqual(
      { topIn: 0.25, bottomIn: 3, leftIn: 1, rightIn: 2 })
    expect(readMarginOverride({ topIn: 0.24, bottomIn: 1, leftIn: 1, rightIn: 1 })).toBeNull()
    expect(readMarginOverride({ topIn: 1, bottomIn: 3.01, leftIn: 1, rightIn: 1 })).toBeNull()
    expect(readMarginOverride({ topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1.5 })).toEqual(
      { topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1.5 })
  })

  it('rejects missing, non-numeric and non-object values on read', () => {
    for (const raw of [null, undefined, 7, 'x', [], {}, { topIn: 1, bottomIn: 1, leftIn: 1 },
      { topIn: Number.NaN, bottomIn: 1, leftIn: 1, rightIn: 1 },
      { topIn: '1', bottomIn: 1, leftIn: 1, rightIn: 1 }]) {
      expect(readMarginOverride(raw)).toBeNull()
    }
    expect(marginRangeProblem(0.25)).toBeNull()
    expect(marginRangeProblem(0.2)).toBe('too_small')
    expect(marginRangeProblem(3.5)).toBe('too_large')
    expect(marginRangeProblem('x')).toBe('not_a_number')
  })

  it('names every out-of-range path in validation', () => {
    expect(validateMarginOverride(VALID)).toEqual([])
    expect(validateMarginOverride('none')).toEqual(['margins is not an object'])
    expect(validateMarginOverride({ topIn: 0, bottomIn: 4, leftIn: 1, rightIn: 'x' })).toEqual([
      'margins.topIn too_small', 'margins.bottomIn too_large', 'margins.rightIn not_a_number',
    ])
  })
})

describe('applying the override', () => {
  it('returns the template unchanged when there is no override, byte for byte', () => {
    expect(applyMarginOverride(SHIPPED, null)).toBe(SHIPPED)
    expect(applyMarginOverride(SHIPPED, undefined)).toBe(SHIPPED)
    expect(JSON.stringify(applyMarginOverride(SHIPPED, null))).toBe(JSON.stringify(SHIPPED))
  })

  it('lays the four sides over a copy and marks them chosen by the advocate', () => {
    const applied = applyMarginOverride(SHIPPED, VALID)
    expect(applied).not.toBe(SHIPPED)
    expect(applied.margins).toEqual({
      ...SHIPPED.margins, topMm: 31.75, bottomMm: 25.4, leftMm: 38.1, rightMm: 19.05,
    })
    // Header and footer distances are not part of the four body margins.
    expect(applied.margins.headerMm).toBe(SHIPPED.margins.headerMm)
    expect(applied.margins.footerMm).toBe(SHIPPED.margins.footerMm)
    for (const path of ['margins.topMm', 'margins.bottomMm', 'margins.leftMm', 'margins.rightMm']) {
      expect(applied.provenance[path]).toMatchObject({ origin: 'lawyer', confirmed: true })
    }
    expect(SHIPPED.margins.topMm).toBe(38.1)
  })
})

describe('DraftMeta carries the margins like paperSize', () => {
  const baseMeta = (): DraftMeta => ({
    id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    versions: { dev: 1 }, revision: 1, deleted: false,
  })

  it('validates an absent override as before, accepts a valid one and rejects a bad one', () => {
    expect(validateMeta(baseMeta())).toEqual([])
    expect(validateMeta({ ...baseMeta(), margins: VALID })).toEqual([])
    expect(validateMeta({ ...baseMeta(), margins: { topIn: 0.1, bottomIn: 1, leftIn: 1, rightIn: 1 } }))
      .toEqual(['margins.topIn too_small'])
  })
})
