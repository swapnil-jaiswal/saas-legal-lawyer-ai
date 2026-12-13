// Piece PG1-CORE-PAGES, my own cases beside the written test: every problem message in both languages, every
// problem code reachable from checkPageValues, the order of the problems, and a template that carries bands.
import { describe, expect, it } from 'vitest'
import { loadCatalogue, parseCourtTemplate, unconfirmedPaths } from './courtTemplate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import { PAGE_VALUES_SOURCE } from './pageFormat'
import type { PageProblemCode, PageValueKey, PageValues } from './pageFormat'
import { applyPageValues, checkPageValues, parsePageValues, standardPageValues } from './pageSettings'
import { translate, UI_CATALOGUE } from './i18n'
import { UI_LANGS } from './signaturesNext'

const DEVANAGARI = /[\u0900-\u097F]/

const shipped = (): CourtTemplateV1 => {
  const t = loadCatalogue(COURT_TEMPLATE_DATA).templates[0]
  if (t === undefined) throw new Error('no shipped template')
  return t
}

const CODES: readonly PageProblemCode[] = ['not_a_number', 'too_small', 'too_large', 'unknown_choice', 'font_name',
  'text_too_narrow', 'text_too_short']

// One input that makes checkPageValues report each code, as an advocate could type it.
const REACHED: Readonly<Record<PageProblemCode, PageValues>> = {
  not_a_number: { fontSizePt: 'fourteen' as unknown as number },
  too_small: { fontSizePt: 4 },
  too_large: { fontSizePt: 40 },
  unknown_choice: { alignment: 'centre' as never },
  font_name: { fontFamily: 'Arial"/><w:x' },
  text_too_narrow: { leftMm: 80, rightMm: 80 },
  text_too_short: { paper: { size: 'custom', widthMm: 210, heightMm: 150 } },
}

describe('the words of every problem', () => {
  it('has all seven keys in the area, each with English and Hindi', () => {
    const keys = Object.keys(UI_CATALOGUE).filter((key) => key.startsWith('pages_check.'))
    expect(keys.sort()).toEqual(CODES.map((code) => `pages_check.${code}`).sort())
  })

  it('writes both languages, never falling back to the key, and Hindi in Devanagari', () => {
    for (const code of CODES) {
      const key = `pages_check.${code}`
      for (const lang of UI_LANGS) {
        const words = translate(lang, key, { min: 8, max: 24, unit: 'pt', room: 52.85, need: 60 })
        expect(words, `${key}.${lang}`).not.toBe(key)
        expect(words.trim(), `${key}.${lang}`).not.toBe('')
        if (lang === 'hi') expect(words, key).toMatch(DEVANAGARI)
        else expect(words, key).not.toMatch(DEVANAGARI)
        // No {name} is left as written once its value is given.
        expect(words, `${key}.${lang}`).not.toMatch(/\{[a-z_]+\}/)
      }
    }
  })

  it('fills the range and the text room from the parameters, the same in both languages', () => {
    for (const code of ['too_small', 'too_large'] as const) {
      const params = { min: 8, max: 24, unit: 'pt' }
      expect(translate('en', `pages_check.${code}`, params)).toContain('8')
      expect(translate('en', `pages_check.${code}`, params)).toContain('24')
      expect(translate('en', `pages_check.${code}`, params)).toContain('pt')
      expect(translate('hi', `pages_check.${code}`, params)).toMatch(/8[\s\S]*24[\s\S]*pt/)
    }
    for (const code of ['text_too_narrow', 'text_too_short'] as const) {
      const params = { room: 52.85, need: 60 }
      expect(translate('en', `pages_check.${code}`, params)).toMatch(/52\.85[\s\S]*60/)
      expect(translate('hi', `pages_check.${code}`, params)).toMatch(/52\.85[\s\S]*60/)
    }
  })

  it('reaches every code from a real check, with the catalogue key its words live under', () => {
    for (const code of CODES) {
      const problems = checkPageValues(REACHED[code], shipped(), 'A4')
      expect(problems.map((p) => p.code), code).toContain(code)
      for (const problem of problems) {
        expect(problem.messageKey).toBe(`pages_check.${problem.code}`)
        expect(translate('en', problem.messageKey, problem.params)).not.toBe(problem.messageKey)
      }
    }
  })
})

describe('the order of the problems', () => {
  it('follows PAGE_VALUE_KEYS, whatever order the values were written in', () => {
    const values: PageValues = { pageNumberPlace: 'middle' as never, fontSizePt: 40, paper: { size: 'custom',
      widthMm: 110, heightMm: 120 }, leftMm: 'wide' as unknown as number }
    const problems = checkPageValues(values, shipped(), 'A4')
    const order = (key: PageValueKey): number => ['paper', 'topMm', 'bottomMm', 'leftMm', 'rightMm', 'headerMm',
      'footerMm', 'fontFamily', 'fontSizePt', 'lineSpacingMultiple', 'spaceAfterPt', 'firstLineIndentMm', 'alignment',
      'pageNumbers', 'pageNumberPlace'].indexOf(key)
    expect(problems.map((p) => p.key)).toEqual([...problems.map((p) => p.key)].sort((a, b) => order(a) - order(b)))
    // The two text-room problems name the paper: the only margin written across was refused as not a number.
    expect(problems.map((p) => p.code)).toEqual(['text_too_narrow', 'text_too_short', 'not_a_number', 'too_large',
      'unknown_choice'])
  })

  it('names the paper when the advocate set no margin of the short direction', () => {
    const [problem] = checkPageValues({ paper: { size: 'custom', widthMm: 110, heightMm: 300 } }, shipped(), 'A4')
    expect(problem).toMatchObject({ key: 'paper', code: 'text_too_narrow', params: { room: 52.85, need: 60 } })
  })
})

describe('a template that carries bands', () => {
  const withBands = (): CourtTemplateV1 => {
    const parsed = parseCourtTemplate({ ...shipped(), header: { lines: ['{{court}}', '{{bench}}'], align: 'center' },
      footer: { lines: ['{{case_number}}'], align: 'right' } })
    if (!parsed.ok) throw new Error(parsed.errors.join(', '))
    return parsed.template
  }

  it('is a valid template to begin with', () => {
    expect(withBands().header).toEqual({ lines: ['{{court}}', '{{bench}}'], align: 'center' })
  })

  it('keeps its bands, lays the header and footer distances, and stays valid', () => {
    const t = withBands()
    const applied = applyPageValues(t, { headerMm: 15, footerMm: 18, topMm: 30, bottomMm: 20 }, 'A4')
    expect(applied.dropped).toEqual([])
    expect(applied.template.header).toEqual(t.header)
    expect(applied.template.footer).toEqual(t.footer)
    expect(applied.template.margins).toMatchObject({ headerMm: 15, footerMm: 18, topMm: 30, bottomMm: 20 })
    expect(applied.template.provenance['margins.headerMm']).toEqual({ origin: 'lawyer',
      source: PAGE_VALUES_SOURCE, checkedOn: null, confirmed: true, note: null })
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
    expect(unconfirmedPaths(applied.template)).not.toContain('margins.headerMm')
    expect(unconfirmedPaths(applied.template)).not.toContain('margins.footerMm')
  })

  it('reads its own standard values, and finds nothing wrong with them', () => {
    const t = withBands()
    const standard = standardPageValues(t, 'legal')
    expect(standard.paper).toEqual({ size: 'legal' })
    expect(standard.headerMm).toBe(t.margins.headerMm)
    expect(standard.footerMm).toBe(t.margins.footerMm)
    expect(checkPageValues(standard, t, 'legal')).toEqual([])
    expect(checkPageValues({}, t, 'A4')).toEqual([])
  })
})

describe('the small promises of the lay-over', () => {
  it('marks a custom paper on the two dimensions of the option the file is set on', () => {
    const applied = applyPageValues(shipped(), { paper: { size: 'custom', widthMm: 203, heightMm: 330 } }, 'A4')
    expect(applied.paperSize).toBe('A4')
    expect(applied.template.provenance['paper.options.0.widthMm']).toMatchObject({ origin: 'lawyer',
      confirmed: true })
    expect(applied.template.provenance['paper.options.0.heightMm']).toMatchObject({ origin: 'lawyer',
      confirmed: true })
    expect(unconfirmedPaths(applied.template)).not.toContain('paper.options.0.widthMm')
  })

  it('leaves the identity of the template alone', () => {
    const t = shipped()
    const applied = applyPageValues(t, { paper: { size: 'legal' }, fontSizePt: 12 }, 'A4')
    expect(applied.template.id).toBe(t.id)
    expect(applied.template.name).toBe(t.name)
    expect(applied.template.revision).toBe(t.revision)
    expect(applied.template.kind).toBe(t.kind)
    expect(applied.template.version).toBe(t.version)
  })

  it('reports a value it had to drop on its own, and keeps the rest', () => {
    const applied = applyPageValues(shipped(), { alignment: 'centre' as never, fontSizePt: 12 }, 'A4')
    expect(applied.dropped).toEqual(['alignment'])
    expect(applied.template.body.alignment).toBe(shipped().body.alignment)
    expect(applied.template.body.fontSizePt).toBe(12)
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
  })

  it('takes a font name it is given in safe letters, and trims it', () => {
    expect(parsePageValues({ fontFamily: '  Book Antiqua  ' }).values).toEqual({ fontFamily: 'Book Antiqua' })
    const applied = applyPageValues(shipped(), { fontFamily: 'Cambria' }, 'A4')
    expect(applied.template.body.fontFamily).toBe('Cambria')
    expect(parseCourtTemplate(applied.template).ok).toBe(true)
  })

  it('reads a paper of an unknown size as no value at all', () => {
    const read = parsePageValues({ paper: { size: 'A5' }, fontSizePt: 12 })
    expect(read.values).toEqual({ fontSizePt: 12 })
    expect(read.dropped).toEqual(['paper'])
    expect([...checkPageValues({ paper: { size: 'A5' } as never }, shipped(), 'A4')].map((p) => p.code))
      .toEqual(['unknown_choice'])
  })

  it('stays a valid template at the edge of every range, and never changes the template it was given', () => {
    const t = shipped()
    const before = structuredClone(t)
    const atTheEdge: PageValues[] = [
      { paper: { size: 'custom', widthMm: 100, heightMm: 100 } },
      { paper: { size: 'custom', widthMm: 500, heightMm: 500 } },
      { paper: { size: 'custom', widthMm: 100, heightMm: 500 }, leftMm: 0, rightMm: 0, topMm: 0, bottomMm: 0 },
      { paper: { size: 'legal' }, topMm: 0, bottomMm: 80, leftMm: 0, rightMm: 80, headerMm: 80, footerMm: 80 },
      { fontSizePt: 8, lineSpacingMultiple: 1, spaceAfterPt: 72, firstLineIndentMm: 50 },
      { fontSizePt: 24, lineSpacingMultiple: 3, spaceAfterPt: 0, firstLineIndentMm: 0 },
    ]
    for (const values of atTheEdge) {
      const applied = applyPageValues(t, values, 'A4')
      expect(parseCourtTemplate(applied.template).ok, JSON.stringify(values)).toBe(true)
    }
    expect(t).toEqual(before)
  })

  it('keeps a page whose text room is exactly the minimum', () => {
    // 210 - 75 - 75 = 60 mm across, the least any page may keep.
    const applied = applyPageValues(shipped(), { leftMm: 75, rightMm: 75 }, 'A4')
    expect(applied.dropped).toEqual([])
    expect(applied.template.margins).toMatchObject({ leftMm: 75, rightMm: 75 })
    expect(checkPageValues({ leftMm: 75, rightMm: 75 }, shipped(), 'A4')).toEqual([])
  })
})
