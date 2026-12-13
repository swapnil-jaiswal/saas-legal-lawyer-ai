// Piece PG1-CORE-PAGES. Fails today: pageSettings.ts is a stub. Contract and decisions: pageFormat.ts.
import { describe, expect, it } from 'vitest'
import { loadCatalogue, parseCourtTemplate, unconfirmedPaths } from './courtTemplate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import { MIN_TEXT_HEIGHT_MM, MIN_TEXT_WIDTH_MM, PAGE_VALUES_SOURCE } from './pageFormat'
import type { PageValues, PaperChoice } from './pageFormat'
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

// Part C finding 1: when the paper of the second direction falls back to the standard one, the width is checked
// again. A custom 230 x 150 mm paper with 80 mm side margins keeps 70 mm across and passes that check, then loses
// its height and falls back to A4, where the same side margins leave 50 mm: below the 60 mm minimum. All numbers here
// are invented.
describe('the page it lays always passes its own check', () => {
  // The paper values the returned layout really holds, as the check would be given them.
  const valuesOf = (applied: ReturnType<typeof applyPageValues>, base: CourtTemplateV1): PageValues => {
    const option = applied.template.paper.options.find((o) => o.size === applied.paperSize)
    const original = base.paper.options.find((o) => o.size === applied.paperSize)
    if (option === undefined || original === undefined) throw new Error('the paper size is not in the template')
    const custom = option.widthMm !== original.widthMm || option.heightMm !== original.heightMm
    const m = applied.template.margins
    return {
      paper: custom ? { size: 'custom', widthMm: option.widthMm, heightMm: option.heightMm } : { size: applied.paperSize },
      topMm: m.topMm, bottomMm: m.bottomMm, leftMm: m.leftMm, rightMm: m.rightMm, headerMm: m.headerMm, footerMm: m.footerMm,
    }
  }
  const room = (applied: ReturnType<typeof applyPageValues>): { across: number; down: number } => {
    const option = applied.template.paper.options.find((o) => o.size === applied.paperSize)
    if (option === undefined) throw new Error('the paper size is not in the template')
    const m = applied.template.margins
    return { across: Math.round((option.widthMm - m.leftMm - m.rightMm) * 100) / 100,
      down: Math.round((option.heightMm - m.topMm - m.bottomMm) * 100) / 100 }
  }

  it('checks the width again after the paper falls back to the standard one', () => {
    const t = shipped()
    const applied = applyPageValues(t,
      { paper: { size: 'custom', widthMm: 230, heightMm: 150 }, leftMm: 80, rightMm: 80, topMm: 40 }, 'A4')
    expect(applied.paperSize).toBe('A4')
    expect(applied.dropped).toContain('paper')
    expect([...applied.dropped].sort()).toEqual(['leftMm', 'paper', 'rightMm', 'topMm'])
    expect(applied.template.margins).toMatchObject({ leftMm: t.margins.leftMm, rightMm: t.margins.rightMm,
      topMm: t.margins.topMm })
    const laid = room(applied)
    expect(laid.across).toBeGreaterThanOrEqual(MIN_TEXT_WIDTH_MM)
    expect(laid.down).toBeGreaterThanOrEqual(MIN_TEXT_HEIGHT_MM)
    expect(checkPageValues(valuesOf(applied, t), t, applied.paperSize)).toEqual([])
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
  })

  // One seeded generator, no dependency. Every combination of a paper and up to four margins, each of them written,
  // left out or put back to the standard page.
  const seeded = (seed: number): (() => number) => {
    let state = seed
    return () => {
      state = (state + 0x6D2B79F5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('holds through many invented combinations of paper and margins', () => {
    const base = shipped()
    const next = seeded(20310617)
    const at = (length: number): number => Math.floor(next() * length)
    const pick = <T>(list: readonly T[]): T => list[at(list.length)] as T
    const papers: readonly PaperChoice[] = [
      { size: 'A4' }, { size: 'legal' },
      { size: 'custom', widthMm: 100, heightMm: 100 }, { size: 'custom', widthMm: 110, heightMm: 150 },
      { size: 'custom', widthMm: 150, heightMm: 140 }, { size: 'custom', widthMm: 150, heightMm: 300 },
      { size: 'custom', widthMm: 210, heightMm: 120 }, { size: 'custom', widthMm: 230, heightMm: 150 },
      { size: 'custom', widthMm: 230, heightMm: 300 }, { size: 'custom', widthMm: 300, heightMm: 180 },
      { size: 'custom', widthMm: 400, heightMm: 400 }, { size: 'custom', widthMm: 500, heightMm: 500 },
    ]
    const marginValues = [0, 5, 10, 15, 20, 25.4, 30, 38.1, 40, 50, 60, 70, 80] as const
    const marginKeys = ['topMm', 'bottomMm', 'leftMm', 'rightMm'] as const

    // First the combinations the fault lives in: a wide page, wide side margins and a tall top margin, side by side
    // with the same page and no margins at all. Then the same generator's free combinations.
    const cases: PageValues[] = []
    const sides: readonly [number, number][] = [[80, 80], [70, 70], [60, 60], [80, 0], [0, 80], [0, 0]]
    const tops = [0, 30, 40, 50, 60, 80] as const
    for (const paper of papers.slice(2)) {
      for (const [leftMm, rightMm] of sides) for (const topMm of tops) cases.push({ paper, leftMm, rightMm, topMm })
    }
    for (let step = 0; step < 300; step += 1) {
      const values: PageValues = { paper: pick(papers) }
      for (const key of marginKeys) if (next() < 0.6) values[key] = pick(marginValues)
      if (next() < 0.3) values.fontSizePt = 8 + at(17)
      cases.push(values)
    }

    const bad: string[] = []
    for (const values of cases) {
      for (const paperSize of ['A4', 'legal'] as const) {
        const applied = applyPageValues(base, values, paperSize)
        const laid = room(applied)
        const problems = checkPageValues(valuesOf(applied, base), base, applied.paperSize)
        const valid = parseCourtTemplate(applied.template).ok
        if (problems.length > 0 || !valid || laid.across < MIN_TEXT_WIDTH_MM || laid.down < MIN_TEXT_HEIGHT_MM) {
          bad.push(`${JSON.stringify(values)} on ${paperSize}: across ${String(laid.across)}, down ${String(laid.down)}, ` +
            `problems ${problems.map((p) => p.code).join('/')}, valid ${String(valid)}, dropped ${applied.dropped.join('/')}`)
        }
        // Every key it names as dropped is a key the advocate wrote.
        for (const key of applied.dropped) if (!Object.hasOwn(values, key)) bad.push(`${JSON.stringify(values)}: dropped ${key} was never written`)
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(bad).toHaveLength(0)
    // Hundreds of combinations of paper and margins, each checked by the module itself.
  }, 30_000)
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