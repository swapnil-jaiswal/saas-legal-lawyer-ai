import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS } from './contract'
import type { PageFacts, ScanOptions, ScanPdfFacts } from './contract'
import { scanFileName, scanReport } from './report'
import { translate } from '../i18n'
import { scansWords } from '../i18n-areas/scans'

const page = (dpi: number | null, hadText = false, extra: Partial<PageFacts> = {}): PageFacts => ({ dpi, hadText, ...extra })
const facts = (pages: readonly PageFacts[], options: Partial<ScanOptions> = {}, bytes = 18_000_000): ScanPdfFacts =>
  ({ bytes, pages, options: { ...DEFAULT_OPTIONS, ...options } })
const line = (f: ScanPdfFacts, key: string) => scanReport(f).find((one) => one.key === key)
const said = (f: ScanPdfFacts): string[] => scanReport(f).map((one) => translate('en', one.key, one.params))

describe('the size line', () => {
  it('says how the file stands to the limit', () => {
    expect(line(facts([page(300)], { sizeLimitMb: 20 }), 'scans.report.size_under')).toEqual({ key: 'scans.report.size_under', params: { size: '18', limit: '20' }, met: true })
    expect(line(facts([page(300)], { sizeLimitMb: 5, colour: 'grey' }), 'scans.report.size_over')?.met).toBe(false)
    // Black and white is already the smallest, so it isn't offered as the way out.
    expect(line(facts([page(300, false, { colour: 'black_white' })], { sizeLimitMb: 5 }), 'scans.report.size_over_bw')?.met).toBe(false)
  })
  it('counts a file of exactly the limit as under it', () => {
    expect(line(facts([page(300)], { sizeLimitMb: 18 }), 'scans.report.size_under')?.met).toBe(true)
  })
  it('never shows a file over the limit with the same number as the limit', () => {
    expect(line(facts([page(300)], { sizeLimitMb: 20, colour: 'grey' }, 20_000_001), 'scans.report.size_over')?.params).toEqual({ size: '20.1', limit: '20' })
  })
  it('never shows a small file as 0 MB', () => {
    expect(line(facts([page(300)], {}, 900), 'scans.report.size_no_limit')?.params).toEqual({ size: '0.1' })
  })
  it('says plainly that no limit was given and judges nothing', () => {
    expect(line(facts([page(300)]), 'scans.report.size_no_limit')?.met).toBeNull()
  })
})

describe('the resolution lines', () => {
  it('passes when every page has 300 dpi, a rounding apart', () => {
    expect(line(facts([page(300), page(299.6)]), 'scans.report.dpi_ok')?.met).toBe(true)
  })
  it('names one page under 300 dpi, and several', () => {
    expect(said(facts([page(300), page(180)]))).toContain('Page 2 is likely under 300 dpi. Scan it again if you can.')
    expect(said(facts([page(150), page(300), page(180)]))).toContain('Pages 1, 3 are likely under 300 dpi. Scan them again if you can.')
    expect(line(facts([page(150)]), 'scans.report.low_page')?.met).toBe(false)
    expect(line(facts([page(150)]), 'scans.report.dpi_ok')).toBeUndefined()
  })
  it('shortens a run of pages', () => {
    expect(said(facts([page(100), page(100), page(100), page(300), page(100)]))).toContain('Pages 1-3, 5 are likely under 300 dpi. Scan them again if you can.')
  })
  it('does not pass or fail a page whose own detail is not known', () => {
    const f = facts([page(300), page(null)])
    expect(line(f, 'scans.report.dpi_unknown_page')).toEqual({ key: 'scans.report.dpi_unknown_page', params: { pages: '2' }, met: null })
    expect(line(f, 'scans.report.dpi_ok')).toBeUndefined()
    expect(line(facts([page(null), page(null)]), 'scans.report.dpi_unknown_pages')?.params).toEqual({ pages: '1-2' })
  })
})

describe('the plain notes', () => {
  it('always says that the text cannot be searched, where bookmarks come from and that the court rule must be checked', () => {
    const keys = scanReport(facts([page(300)])).map((one) => one.key)
    for (const key of ['scans.report.not_searchable', 'scans.report.bookmarks', 'scans.report.check_rule']) expect(keys).toContain(key)
  })
  it('names pages whose typed text became a picture', () => {
    expect(line(facts([page(300), page(null, true)]), 'scans.report.typed_page')).toEqual({ key: 'scans.report.typed_page', params: { pages: '2' }, met: false })
    expect(line(facts([page(null, true), page(null, true)]), 'scans.report.typed_pages')?.params).toEqual({ pages: '1-2' })
  })
  it('still judges the dots of a scan that has a text layer', () => {
    expect(line(facts([page(150, true)]), 'scans.report.low_page')?.params).toEqual({ pages: '1' })
    expect(line(facts([page(300, true)]), 'scans.report.typed_page')?.met).toBe(false)
  })
  it('names the colour and the paper', () => {
    const keys = scanReport(facts([page(300)], { colour: 'grey', paper: 'a4' })).map((one) => one.key)
    expect(keys).toContain('scans.report.colour_grey')
    expect(keys).toContain('scans.report.paper_a4')
  })
  it('has English and Hindi words for every line', () => {
    const all = [facts([page(100), page(null, true)], { sizeLimitMb: 1 }), facts([page(300)], { colour: 'grey', paper: 'a4', sizeLimitMb: 20 }), facts([page(100, true), page(1, true), page(null), page(null)])]
    for (const one of all.flatMap(scanReport)) for (const lang of ['en', 'hi'] as const) {
      const words = translate(lang, one.key, one.params)
      expect(words).not.toContain(one.key)
      expect(words).not.toMatch(/[{}]/)
    }
  })
})

describe('the pages whose notes and form values will not be drawn', () => {
  it('names one page holding a sticky note, and several', () => {
    expect(line(facts([page(300), page(300, false, { undrawnNote: true })]), 'scans.report.note_page')).toEqual({ key: 'scans.report.note_page', params: { pages: '2' }, met: false })
    expect(line(facts([page(300, false, { undrawnNote: true }), page(300, false, { undrawnNote: true })]), 'scans.report.note_pages')?.params).toEqual({ pages: '1-2' })
  })
  it('names one page holding a form value with no stored appearance, and several', () => {
    expect(line(facts([page(300, false, { undrawnField: true })]), 'scans.report.field_page')).toEqual({ key: 'scans.report.field_page', params: { pages: '1' }, met: false })
    expect(line(facts([page(300), page(300, false, { undrawnField: true }), page(300, false, { undrawnField: true })]), 'scans.report.field_pages')?.params).toEqual({ pages: '2-3' })
  })
  it('says nothing about notes or fields when no page holds one', () => {
    const keys = scanReport(facts([page(300)])).map((one) => one.key)
    expect(keys.filter((key) => key.includes('note') || key.includes('field'))).toEqual([])
  })
  it('has English and Hindi words for the annotation lines too', () => {
    const f = facts([page(300, false, { undrawnNote: true }), page(300, false, { undrawnField: true })])
    for (const one of scanReport(f)) for (const lang of ['en', 'hi'] as const) {
      const words = translate(lang, one.key, one.params)
      expect(words).not.toContain(one.key)
      expect(words).not.toMatch(/[{}]/)
    }
  })
})

describe('the colour of the pages', () => {
  it('says grey, black and white or mixed from the pages themselves', () => {
    const keys = (pages: PageFacts[]) => scanReport(facts(pages)).map((one) => one.key).filter((key) => key.includes('colour'))
    expect(keys([page(300), page(300, false, { colour: 'black_white' })])).toEqual(['scans.report.colour_mixed'])
    expect(keys([page(300, false, { colour: 'grey' }), page(300, false, { colour: 'grey' })])).toEqual(['scans.report.colour_grey'])
    expect(keys([page(300, false, { colour: 'black_white' }), page(300, false, { colour: 'black_white' })])).toEqual(['scans.report.colour_bw'])
  })
  it('warns to check faint print, stamps and signatures when any page is black and white', () => {
    const warning = 'Check faint print, stamps and signatures before you use black and white'
    expect(said(facts([page(300, false, { colour: 'black_white' })]))).toContain(warning)
    expect(said(facts([page(300, false, { colour: 'grey' }), page(300, false, { colour: 'black_white' })]))).toContain(warning)
    expect(translate('hi', 'scans.bw_warning')).toMatch(/[\u0900-\u097F]/)
    expect(said(facts([page(300, false, { colour: 'grey' })]))).not.toContain(warning)
  })
  it('has English and Hindi words for each line', () => {
    const pages = [page(300, false, { colour: 'black_white' }), page(300, false, { colour: 'grey' })]
    for (const one of scanReport(facts(pages))) for (const lang of ['en', 'hi'] as const) {
      const words = translate(lang, one.key, one.params)
      expect(words).not.toContain(one.key)
      expect(words).not.toMatch(/[{}]/)
    }
  })
})

describe('a file pressed lower to fit the limit', () => {
  it('names the pages saved at lower quality, one or several', () => {
    const one = line(facts([page(300), page(300, false, { loweredQuality: true })], { sizeLimitMb: 20 }), 'scans.report.quality_page')
    expect(one).toEqual({ key: 'scans.report.quality_page', params: { pages: '2' }, met: false })
    expect(line(facts([page(300, false, { loweredQuality: true }), page(300, false, { loweredQuality: true })]), 'scans.report.quality_pages')?.params).toEqual({ pages: '1-2' })
    expect(scanReport(facts([page(300)])).some((one0) => one0.key.includes('quality'))).toBe(false)
  })
  it('over the limit still, the advice for black and white carries its warning, and has English and Hindi words', () => {
    const over = facts([page(300, false, { loweredQuality: true, colour: 'grey' })], { sizeLimitMb: 5 })
    const saidOver = line(over, 'scans.report.size_over_lowered')
    expect(saidOver?.met).toBe(false)
    for (const lang of ['en', 'hi'] as const) {
      const words = translate(lang, saidOver!.key, saidOver!.params)
      expect(words).not.toContain(saidOver!.key)
      expect(words).not.toMatch(/[{}]/)
    }
    expect(translate('en', saidOver!.key, saidOver!.params)).toMatch(/black and white can lose/i)
  })
})

describe('a page kept grey because its dark edge shadow could not be told from a solid mark', () => {
  it('names one page, and several', () => {
    const one = line(facts([page(300), page(300, false, { colour: 'grey', keptGrey: true })]), 'scans.report.kept_grey_page')
    expect(one).toEqual({ key: 'scans.report.kept_grey_page', params: { pages: '2' }, met: null })
    const many = line(facts([page(300, false, { keptGrey: true }), page(300, false, { keptGrey: true })]), 'scans.report.kept_grey_pages')
    expect(many?.params).toEqual({ pages: '1-2' })
    expect(scanReport(facts([page(300)])).some((one0) => one0.key.includes('kept_grey'))).toBe(false)
    for (const lang of ['en', 'hi'] as const) {
      const words = translate(lang, one!.key, one!.params)
      expect(words).not.toContain(one!.key)
      expect(words).not.toMatch(/[{}]/)
    }
  })
})

describe('no kept-grey report rule is left', () => {
  it('ignores an old keptGrey field on a page fact and names no page as kept in grey', () => {
    const legacy = { ...page(300), keptGrey: true } as unknown as PageFacts
    const keys = scanReport(facts([legacy])).map((one) => one.key)
    expect(keys.some((key) => key.includes('kept_grey'))).toBe(false)
  })
  it('has no kept_grey report words in English or Hindi, while the one card warning line stays', () => {
    expect(Object.keys(scansWords).filter((key) => key.startsWith('scans.report.kept_grey'))).toEqual([])
    expect(scansWords['scans.kept_grey_warning']?.en).toBe('Check faint print, stamps and signatures before you use black and white')
    expect(scansWords['scans.kept_grey_warning']?.hi).toBe('ब्लैक एंड व्हाइट चुनने से पहले हल्की छपाई, मुहर और हस्ताक्षर जाँच लें')
  })
  it('has no keptGrey field in the page facts contract', () => {
    const source = readFileSync(new URL('./contract.ts', import.meta.url), 'utf8')
    expect(source).not.toContain('keptGrey')
  })
})

describe('the file name', () => {
  it('comes from the name of the draft', () => {
    expect(scanFileName('Invented Writ: Asha / State')).toBe('invented-writ-asha-state-scans.pdf')
    expect(scanFileName('आविष्कृत याचिका')).toBe('scans.pdf')
    expect(scanFileName('')).toBe('scans.pdf')
    expect(scanFileName('a'.repeat(300)).length).toBeLessThanOrEqual(80)
  })
})


