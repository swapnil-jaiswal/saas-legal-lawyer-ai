import { describe, expect, it } from 'vitest'
import {
  applyMarginOverride, defaultMarginInches, inchesToMm, marginRangeProblem, marginRoomProblem, mmToInches,
  overrideToMm, parseMarginText, readMarginOverride, validateMarginOverride, marginsForDocument,
  withDocumentMargins,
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

// Decision (review n21, Opus 2 and Sol 5 follow-up): the accepted range is 0.25 to 3 inches a side, as the DraftMeta
// type always documented. The older 0 to 3.15 inch range let two 3 inch sides print on a page the screen had dropped.
describe('margin validation: 0.25 to 3 inches each', () => {
  it('accepts the inclusive bounds and rejects just outside them', () => {
    expect(readMarginOverride({ topIn: 0.25, bottomIn: 3, leftIn: 1, rightIn: 2 })).toEqual(
      { topIn: 0.25, bottomIn: 3, leftIn: 1, rightIn: 2 })
    expect(readMarginOverride({ topIn: 0.24, bottomIn: 1, leftIn: 1, rightIn: 1 })).toBeNull()
    expect(readMarginOverride({ topIn: 0, bottomIn: 1, leftIn: 1, rightIn: 1 })).toBeNull()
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
    expect(marginRangeProblem(0)).toBe('too_small')
    expect(marginRangeProblem(0.25)).toBeNull()
    expect(marginRangeProblem(3)).toBeNull()
    expect(marginRangeProblem(3.15)).toBe('too_large')
    expect(marginRangeProblem(-0.1)).toBe('too_small')
    expect(marginRangeProblem(3.16)).toBe('too_large')
    expect(marginRangeProblem('x')).toBe('not_a_number')
  })

  it('names every out-of-range path in validation', () => {
    expect(validateMarginOverride(VALID)).toEqual([])
    expect(validateMarginOverride('none')).toEqual(['margins is not an object'])
    expect(validateMarginOverride({ topIn: -0.5, bottomIn: 4, leftIn: 1, rightIn: 'x' })).toEqual([
      'margins.topIn too_small', 'margins.bottomIn too_large', 'margins.rightIn not_a_number',
    ])
  })
})

describe('margin text: a comma is a decimal separator', () => {
  it('reads dot and comma decimals alike and refuses everything else', () => {
    expect(parseMarginText('1.5')).toBe(1.5)
    expect(parseMarginText('1,5')).toBe(1.5)
    expect(parseMarginText(' 0,25 ')).toBe(0.25)
    expect(parseMarginText(',5')).toBe(0.5)
    expect(parseMarginText('2,')).toBe(2)
    expect(parseMarginText('3')).toBe(3)
    for (const bad of ['', ' ', '1,5,0', '1.5,2', '1,5.2', '1..5', '1,,5', '-1', '1e2', '+1', '2 mm', 'x', '1.000,5']) {
      expect(parseMarginText(bad)).toBeNull()
    }
    // A value that parses is still range-checked by the caller: the comma changes the spelling, not the range.
    expect(marginRangeProblem(parseMarginText('3,5'))).toBe('too_large')
    expect(marginRangeProblem(parseMarginText('0,2'))).toBe('too_small')
  })
})

describe('text room after an override', () => {
  it('names a direction that leaves too little room on the paper, and passes a fitting override', () => {
    // 3 in left and right on A4 (210 mm) leaves 57.6 mm across, below the 60 mm minimum.
    expect(marginRoomProblem(SHIPPED, { topIn: 1, bottomIn: 1, leftIn: 3, rightIn: 3 }, 'A4'))
      .toBe('text_too_narrow')
    expect(marginRoomProblem(SHIPPED, VALID, 'A4')).toBeNull()
    // On a 120 mm tall sheet, 1 in top and bottom leaves 69.2 mm down, below the 100 mm minimum.
    const short = structuredClone(SHIPPED)
    const option = short.paper.options.find((o) => o.size === 'A4')
    if (option === undefined) throw new Error('no A4')
    option.heightMm = 120
    expect(marginRoomProblem(short, { topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1 }, 'A4')).toBe('text_too_short')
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
    expect(validateMeta({ ...baseMeta(), margins: { topIn: -0.1, bottomIn: 1, leftIn: 1, rightIn: 1 } }))
      .toEqual(['margins.topIn too_small'])
  })

  // A draft saved by an earlier build with 0 to 3.15 inches must still open, never be refused as damaged. It is read
  // as no override (readMarginOverride), so the file prints with the template margins and the screen shows them.
  it('reads a draft stored with the earlier 0 to 3.15 inch range as no override, and it still opens', () => {
    // Stored values keep the old tolerance so the draft still opens; the settings name each out-of-range side.
    const old = { topIn: 0, bottomIn: 3.15, leftIn: 0.1, rightIn: 3.1 }
    expect(validateMeta({ ...baseMeta(), margins: old })).toEqual([])
    expect(readMarginOverride(old)).toBeNull()
  })
})

// Review n21, Sol 7: petition and stay application each keep their own margins in one draft.
describe('margins kept per document', () => {
  const OTHER: MarginOverride = { topIn: 2, bottomIn: 2, leftIn: 2, rightIn: 2 }

  it('reads nothing for a draft that has no margins at all', () => {
    expect(marginsForDocument({}, 'petition')).toBeNull()
    expect(marginsForDocument({}, 'stay')).toBeNull()
  })

  it('applies the one shared value of an old draft to every document', () => {
    expect(marginsForDocument({ margins: VALID }, 'petition')).toEqual(VALID)
    expect(marginsForDocument({ margins: VALID }, 'stay')).toEqual(VALID)
  })

  it('keeps a change to one document off the other, whether or not the draft held a shared value', () => {
    const fresh = withDocumentMargins({}, 'stay', OTHER)
    expect(marginsForDocument(fresh, 'stay')).toEqual(OTHER)
    expect(marginsForDocument(fresh, 'petition')).toBeNull()
    const old = withDocumentMargins({ margins: VALID }, 'stay', OTHER)
    expect(marginsForDocument(old, 'stay')).toEqual(OTHER)
    expect(marginsForDocument(old, 'petition')).toEqual(VALID)
  })

  it('resets one document to the court default without touching the other', () => {
    const both = withDocumentMargins(withDocumentMargins({}, 'petition', VALID), 'stay', OTHER)
    const reset = withDocumentMargins(both, 'stay', null)
    expect(marginsForDocument(reset, 'stay')).toBeNull()
    expect(marginsForDocument(reset, 'petition')).toEqual(VALID)
    // Reset on a draft that held the old shared value must not bring that value back for the reset document.
    const old = withDocumentMargins({ margins: VALID }, 'petition', null)
    expect(marginsForDocument(old, 'petition')).toBeNull()
    expect(marginsForDocument(old, 'stay')).toEqual(VALID)
    // With nothing left to hide, a reset leaves no entry behind.
    expect(withDocumentMargins(withDocumentMargins({}, 'stay', OTHER), 'stay', null)).toEqual({})
  })

  it('does not change its input and copies the override it stores', () => {
    const input = { margins: VALID }
    const before = JSON.stringify(input)
    const next = withDocumentMargins(input, 'stay', OTHER)
    expect(JSON.stringify(input)).toBe(before)
    expect(next.marginsByDoc?.stay).not.toBe(OTHER)
  })

  it('reads a damaged or hostile entry as no override, and never through the prototype', () => {
    expect(marginsForDocument({ marginsByDoc: { stay: { topIn: 'x' } as never } }, 'stay')).toBeNull()
    expect(marginsForDocument({ marginsByDoc: {} }, 'toString')).toBeNull()
    expect(marginsForDocument({ marginsByDoc: {} }, '__proto__')).toBeNull()
    expect(marginsForDocument({ marginsByDoc: null as never, margins: VALID }, 'stay')).toEqual(VALID)
  })

  it('validates marginsByDoc on the draft meta without echoing a key or a value', () => {
    const meta: DraftMeta = {
      id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
      orderNote: '', paperSize: 'A4', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      versions: { dev: 1 }, revision: 1, deleted: false,
    }
    expect(validateMeta({ ...meta, marginsByDoc: { petition: VALID, stay: null } })).toEqual([])
    expect(validateMeta({ ...meta, marginsByDoc: { stay: { topIn: -1, bottomIn: 1, leftIn: 1, rightIn: 1 } } }))
      .toEqual(['marginsByDoc entry: margins.topIn too_small'])
    expect(validateMeta({ ...meta, marginsByDoc: [] as never })).toEqual(['marginsByDoc is not an object'])
    expect(validateMeta({ ...meta, marginsByDoc: 'x' as never })).toEqual(['marginsByDoc is not an object'])
  })
})
