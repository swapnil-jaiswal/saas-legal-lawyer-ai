// Piece PG1-CORE-PAGES. Fails today: pageSettings.ts is a stub. Contract and decisions: pageFormat.ts.
import { describe, expect, it } from 'vitest'
import { loadCatalogue, parseCourtTemplate, unconfirmedPaths } from './courtTemplate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import { PAGE_VALUES_SOURCE } from './pageFormat'
import type { PageValues } from './pageFormat'
import { applyPageValues, checkPageValues, parsePageValues, standardPageValues } from './pageSettings'
import { translate } from './i18n'

const shipped = (): CourtTemplateV1 => {
  const t = loadCatalogue(COURT_TEMPLATE_DATA).templates[0]
  if (t === undefined) throw new Error('no shipped template')
  return t
}

describe('parsePageValues', () => {
  it('keeps every good value and drops each bad one on its own', () => {
    const read = parsePageValues({ topMm: 30, leftMm: 'wide', fontSizePt: 99, alignment: 'left', colour: 'red',
      paper: { size: 'custom', widthMm: 210, heightMm: 330 }, pageNumberPlace: 'footer_right', pageNumbers: 'yes' })
    expect(read.values).toEqual({ topMm: 30, alignment: 'left', paper: { size: 'custom', widthMm: 210, heightMm: 330 },
      pageNumberPlace: 'footer_right' })
    expect([...read.dropped].sort()).toEqual(['colour', 'fontSizePt', 'leftMm', 'pageNumbers'])
  })

  it('never throws on damaged input and reads it as no values', () => {
    for (const raw of [null, undefined, 7, 'x', [], { __proto__: { topMm: 1 } }]) {
      expect(parsePageValues(raw).values).toEqual({})
    }
  })

  it('refuses a font name that is not a plain name', () => {
    expect(parsePageValues({ fontFamily: 'Arial"/><w:x' }).values).toEqual({})
    expect(parsePageValues({ fontFamily: '  Georgia  ' }).values).toEqual({ fontFamily: 'Georgia' })
  })
})

describe('checkPageValues', () => {
  it('finds nothing wrong with the standard values', () => {
    const t = shipped()
    expect(checkPageValues({}, t, 'A4')).toEqual([])
    expect(checkPageValues(standardPageValues(t, 'A4'), t, 'A4')).toEqual([])
  })

  it('names the value, the reason and the range, in a catalogue key with plain words', () => {
    const [problem] = checkPageValues({ fontSizePt: 40 }, shipped(), 'A4')
    expect(problem?.key).toBe('fontSizePt')
    expect(problem).toMatchObject({ code: 'too_large', messageKey: 'pages_check.too_large',
      params: { min: 8, max: 24, unit: 'pt' } })
    const words = translate('en', problem!.messageKey, problem!.params)
    expect(words).not.toBe(problem!.messageKey)
    expect(words).toContain('24')
    expect(translate('hi', problem!.messageKey, problem!.params)).toMatch(/[\u0900-\u097F]/)
  })

  it('refuses margins that leave less than 60 mm of text across the paper', () => {
    const problems = checkPageValues({ leftMm: 80, rightMm: 80 }, shipped(), 'A4')
    expect(problems.map((p) => p.code)).toContain('text_too_narrow')
  })

  it('checks the text room on a custom paper', () => {
    const problems = checkPageValues({ paper: { size: 'custom', widthMm: 110, heightMm: 300 } }, shipped(), 'A4')
    expect(problems.map((p) => p.code)).toContain('text_too_narrow')
  })
})

describe('applyPageValues', () => {
  it('with no values gives the template as it is and never changes the template given', () => {
    const t = shipped()
    const before = structuredClone(t)
    const applied = applyPageValues(t, {}, 'A4')
    expect(applied.template).toEqual(t)
    expect(applied.paperSize).toBe('A4')
    expect(applied.dropped).toEqual([])
    const all: PageValues = { topMm: 20, fontFamily: 'Arial', fontSizePt: 12, alignment: 'left', pageNumbers: false }
    applyPageValues(t, all, 'A4')
    expect(t).toEqual(before)
  })

  it('lays each value on its path, and the result is a valid template', () => {
    const applied = applyPageValues(shipped(), { topMm: 20, bottomMm: 20, leftMm: 30, rightMm: 20, headerMm: 10,
      footerMm: 10, fontFamily: 'Georgia', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 6,
      firstLineIndentMm: 10, alignment: 'left', pageNumbers: true, pageNumberPlace: 'header_right' }, 'A4')
    const t = applied.template
    expect(t.margins).toMatchObject({ topMm: 20, bottomMm: 20, leftMm: 30, rightMm: 20, headerMm: 10, footerMm: 10 })
    expect(t.body).toMatchObject({ fontFamily: 'Georgia', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 6,
      firstLineIndentMm: 10, alignment: 'left' })
    expect(t.pageNumbers).toMatchObject({ show: true, place: 'header_right' })
    expect(parseCourtTemplate(t).ok).toBe(true)
  })

  it('marks what the advocate set as his, so only shipped values stay not confirmed', () => {
    const t = shipped()
    const applied = applyPageValues(t, { topMm: 20, fontSizePt: 12 }, 'A4')
    expect(applied.template.provenance['margins.topMm']).toEqual({ origin: 'lawyer', source: PAGE_VALUES_SOURCE,
      checkedOn: null, confirmed: true, note: null })
    const still = unconfirmedPaths(applied.template)
    expect(still).not.toContain('margins.topMm')
    expect(still).not.toContain('body.fontSizePt')
    expect(still).toEqual(unconfirmedPaths(t).filter((p) => p !== 'margins.topMm' && p !== 'body.fontSizePt'))
  })

  it('a named paper wins over the paper the draft was made with', () => {
    const applied = applyPageValues(shipped(), { paper: { size: 'legal' } }, 'A4')
    expect(applied.paperSize).toBe('legal')
    expect(applied.template.paper.defaultSize).toBe('legal')
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
  })

  it('a custom paper is laid on the option the file is set on, and the list of sizes stays whole', () => {
    const t = shipped()
    const applied = applyPageValues(t, { paper: { size: 'custom', widthMm: 203, heightMm: 330 } }, 'A4')
    const option = applied.template.paper.options.find((o) => o.size === applied.paperSize)
    expect(option).toMatchObject({ widthMm: 203, heightMm: 330 })
    expect(applied.template.paper.options.map((o) => o.size)).toEqual(t.paper.options.map((o) => o.size))
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
  })

  it('drops the margins of a direction that leaves too little text room, then the paper, and says so', () => {
    // A4 is 210 mm across: 80 + 80 leaves 50. 150 mm down less the shipped 38.1 and 25.4 leaves 86.5.
    const t = shipped()
    const narrow = applyPageValues(t, { leftMm: 80, rightMm: 80, topMm: 20 }, 'A4')
    expect([...narrow.dropped].sort()).toEqual(['leftMm', 'rightMm'])
    expect(narrow.template.margins.leftMm).toBe(t.margins.leftMm)
    expect(narrow.template.margins.topMm).toBe(20)
    const tiny = applyPageValues(t, { paper: { size: 'custom', widthMm: 100, heightMm: 150 }, leftMm: 10 }, 'A4')
    expect(tiny.dropped).toContain('paper')
    expect(parseCourtTemplate(tiny.template).ok).toBe(true)
  })

  it('drops a value out of range that reached it anyway, and the result stays valid', () => {
    const t = shipped()
    const applied = applyPageValues(t, { fontSizePt: 99, lineSpacingMultiple: Number.NaN } as PageValues, 'A4')
    expect([...applied.dropped].sort()).toEqual(['fontSizePt', 'lineSpacingMultiple'])
    expect(applied.template.body.fontSizePt).toBe(t.body.fontSizePt)
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
  })
})

describe('standardPageValues', () => {
  it('reads every value from the template and names the paper the file is set on', () => {
    const t = shipped()
    const standard = standardPageValues(t, 'A4')
    expect(standard.paper).toEqual({ size: 'A4' })
    expect(standard.topMm).toBe(t.margins.topMm)
    expect(standard.fontFamily).toBe(t.body.fontFamily)
    expect(standard.pageNumbers).toBe(t.pageNumbers.show)
    expect(standard.pageNumberPlace).toBe(t.pageNumbers.place)
  })
})