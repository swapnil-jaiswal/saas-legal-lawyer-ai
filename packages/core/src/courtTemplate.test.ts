import { describe, expect, it } from 'vitest'
import { fillPlaceholders, loadCatalogue, paperSpec, parseCourtTemplate, resolveTemplate, unconfirmedPaths } from './courtTemplate'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData'
import type { CourtTemplateV1, ProvenanceEntry, TemplateCatalogue } from './courtFormat'
import { PAPER_OPTIONS } from './template'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
type Mut = { -readonly [K in keyof CourtTemplateV1]: any }   // eslint-disable-line @typescript-eslint/no-explicit-any
const mut = (): Mut => tpl() as Mut
const prov = (confirmed: boolean): ProvenanceEntry => ({ origin: 'lawyer', source: 'invented', checkedOn: null, confirmed, note: null })

function errorsOf(raw: unknown): string[] {
  const r = parseCourtTemplate(raw)
  expect(r.ok).toBe(false)
  return r.ok ? [] : r.errors
}
function expectOk(raw: unknown): CourtTemplateV1 {
  const r = parseCourtTemplate(raw)
  if (!r.ok) throw new Error(`expected ok, got ${r.errors.join('; ')}`)
  return r.template
}
const cat = (...ts: CourtTemplateV1[]): TemplateCatalogue => ({ templates: ts, rejected: [] })

describe('parseCourtTemplate', () => {
  it('loads the shipped data file', () => {
    expect(expectOk(COURT_TEMPLATE_DATA[0])).toEqual(COURT_TEMPLATE_DATA[0])
  })

  it('rejects non-objects and the wrong kind or version', () => {
    for (const raw of [null, undefined, 'x', 3, []]) expect(parseCourtTemplate(raw).ok).toBe(false)
    const k = mut(); k.kind = 'registry-defects'; expect(parseCourtTemplate(k).ok).toBe(false)
    const v = mut(); v.version = 2; expect(parseCourtTemplate(v).ok).toBe(false)
  })

  it('rejects a page size outside 100..500 mm and accepts the bounds', () => {
    for (const w of [99.875, 500.25]) {
      const t = mut(); t.paper.options[0].widthMm = w
      expect(errorsOf(t).length).toBe(1)
    }
    const h = mut(); h.paper.options[1].heightMm = 99.875; expect(errorsOf(h).length).toBe(1)
    const ok = mut(); ok.paper.options[0].widthMm = 100; ok.paper.options[0].heightMm = 500; expectOk(ok)
  })

  it('rejects margins and header/footer distances outside 0..80 mm and accepts the bounds', () => {
    for (const key of ['topMm', 'bottomMm', 'leftMm', 'rightMm', 'headerMm', 'footerMm']) {
      for (const v of [-0.25, 80.25]) { const t = mut(); t.margins[key] = v; expect(errorsOf(t).some((e) => e.includes(`margins.${key}`))).toBe(true) }
    }
    const ok = mut(); ok.margins.topMm = 0; ok.margins.leftMm = 80; expectOk(ok)
  })

  it('rejects a font size outside 8..24 pt in body and headings and accepts the bounds', () => {
    for (const v of [7.5, 24.5]) {
      const b = mut(); b.body.fontSizePt = v; expect(errorsOf(b).some((e) => e.includes('body.fontSizePt'))).toBe(true)
      const h = mut(); h.headings.fontSizePt = v; expect(errorsOf(h).some((e) => e.includes('headings.fontSizePt'))).toBe(true)
    }
    const ok = mut(); ok.body.fontSizePt = 8; ok.headings.fontSizePt = 24; expectOk(ok)
  })

  it('rejects line spacing outside 1..3 and accepts the bounds', () => {
    for (const v of [0.75, 3.25]) { const t = mut(); t.body.lineSpacingMultiple = v; expect(errorsOf(t).some((e) => e.includes('body.lineSpacingMultiple'))).toBe(true) }
    const a = mut(); a.body.lineSpacingMultiple = 1; expectOk(a)
    const b = mut(); b.body.lineSpacingMultiple = 3; expectOk(b)
  })

  it('rejects column widths that do not sum to 100 ± 0.5', () => {
    const i = mut(); i.index.columns[0].widthPct += 0.75; expect(errorsOf(i).some((e) => e.includes('index'))).toBe(true)
    const l = mut(); l.listOfDates.columns[0].widthPct -= 0.75; expect(errorsOf(l).some((e) => e.includes('listOfDates'))).toBe(true)
    const ok = mut(); ok.index.columns[0].widthPct += 0.4; expectOk(ok)
  })

  it('rejects a column width of zero or less, naming the column', () => {
    for (const width of [0, -10]) {
      const t = mut(); t.index.columns[0].widthPct = width
      const errs = errorsOf(t)
      expect(errs.some((e) => e.includes('index.columns.0.widthPct'))).toBe(true)
    }
  })

  it('gives one error per fault, naming the path and never the value', () => {
    const t = mut(); t.margins.rightMm = 93.123; t.body.fontSizePt = 41.777
    const errs = errorsOf(t)
    expect(errs).toHaveLength(2)
    expect(errs.some((e) => e.includes('margins.rightMm'))).toBe(true)
    expect(errs.some((e) => e.includes('body.fontSizePt'))).toBe(true)
    for (const e of errs) { expect(e).not.toContain('93.123'); expect(e).not.toContain('41.777') }
  })

  it('requires every paper option exactly once', () => {
    const dup = mut(); dup.paper.options = [dup.paper.options[0], { ...dup.paper.options[0] }]
    expect(errorsOf(dup).length).toBeGreaterThan(0)
    const miss = mut(); miss.paper.options = [miss.paper.options[0]]
    expect(PAPER_OPTIONS.length).toBeGreaterThan(1)
    expect(errorsOf(miss).length).toBeGreaterThan(0)
    const bad = mut(); bad.paper.options[0].size = 'zz-paper'; expect(errorsOf(bad).length).toBeGreaterThan(0)
  })

  it('rejects an unknown placeholder anywhere a template line holds text', () => {
    const p = mut(); p.parts.verification.lines = [...p.parts.verification.lines, '{{judge}}']
    expect(errorsOf(p).some((e) => e.includes('parts.verification'))).toBe(true)
    const c = mut(); c.causeTitle.caseNumberLine = 'No. {{x}}'
    expect(errorsOf(c).some((e) => e.includes('causeTitle'))).toBe(true)
    for (const e of errorsOf(c)) expect(e).not.toContain('No. ')
  })

  it('rejects a numbering key that is not a section id', () => {
    const t = mut(); t.numbering.zz_section = { group: 'g', style: 'arabic', prefix: '', suffix: '' }
    expect(errorsOf(t).some((e) => e.includes('numbering'))).toBe(true)
  })

  it('rejects a provenance key that names no real path', () => {
    const t = mut(); t.provenance['margins.gutterMm'] = prov(false)
    expect(errorsOf(t).some((e) => e.includes('margins.gutterMm'))).toBe(true)
    const g = mut(); g.provenance.zzGroup = prov(true)
    expect(errorsOf(g).some((e) => e.includes('zzGroup'))).toBe(true)
  })

  it('accepts a leaf with no covering provenance key', () => {
    const t = mut(); delete t.provenance.components
    expectOk(t)
  })

  it('never patches invalid data and does not mutate the input', () => {
    const t = mut(); t.body.fontSizePt = 2
    const before = JSON.stringify(t)
    const r = parseCourtTemplate(t)
    expect(r.ok).toBe(false)
    expect('template' in r).toBe(false)
    expect(JSON.stringify(t)).toBe(before)
  })

  it('reports a missing required group', () => {
    const t = mut(); delete t.margins
    expect(errorsOf(t).some((e) => e.includes('margins'))).toBe(true)
  })
})

describe('unconfirmedPaths', () => {
  it('lists every unconfirmed leaf of the shipped data as unconfirmed, sorted', () => {
    const t = expectOk(COURT_TEMPLATE_DATA[0])
    const u = unconfirmedPaths(t)
    // Decision: the paper default was confirmed by a practising advocate, so the paper leaves are covered.
    for (const p of ['margins.topMm', 'body.fontFamily', 'body.spaceAfterPt', 'annexures.labelPattern',
      'components.index', 'causeTitle.versus', 'pageNumbers.place']) expect(u).toContain(p)
    for (const p of ['paper.defaultSize', 'paper.options.0.widthMm']) expect(u).not.toContain(p)
    expect([...u].sort()).toEqual(u)
    expect(u.some((p) => p.startsWith('provenance'))).toBe(false)
  })

  it('drops leaves covered by a confirmed group key', () => {
    const t = mut(); t.provenance.margins = prov(true)
    const u = unconfirmedPaths(expectOk(t))
    expect(u.filter((p) => p.startsWith('margins.'))).toEqual([])
    expect(u).toContain('body.fontSizePt')
  })

  it('lets the most specific key win in both directions', () => {
    const t = mut(); t.provenance.body = prov(true); t.provenance['body.fontFamily'] = prov(false)
    let u = unconfirmedPaths(expectOk(t))
    expect(u).toContain('body.fontFamily')
    expect(u).not.toContain('body.spaceAfterPt')
    const s = mut(); s.provenance.body = prov(false); s.provenance['body.fontFamily'] = prov(true)
    u = unconfirmedPaths(expectOk(s))
    expect(u).not.toContain('body.fontFamily')
    expect(u).toContain('body.spaceAfterPt')
  })

  it('counts a leaf with no covering key as unconfirmed', () => {
    const t = mut()
    for (const k of Object.keys(t.provenance)) t.provenance[k] = prov(true)
    delete t.provenance.components
    const u = unconfirmedPaths(expectOk(t))
    expect(u).toContain('components.index')
    expect(u.every((p) => p.startsWith('components.'))).toBe(true)
  })
})

describe('loadCatalogue', () => {
  it('keeps valid templates and rejects invalid ones whole, by index', () => {
    const bad = mut(); bad.body.fontSizePt = 99
    const other = mut(); other.id = 'invented-other'
    const c = loadCatalogue([COURT_TEMPLATE_DATA[0], bad, other])
    expect(c.templates.map((t) => t.id)).toEqual([DEFAULT_COURT_TEMPLATE_ID, 'invented-other'])
    expect(c.rejected.map((r) => r.index)).toEqual([1])
    expect(c.rejected[0]?.errors.some((e) => e.includes('body.fontSizePt'))).toBe(true)
  })

  it('loads the shipped catalogue without rejections', () => {
    const c = loadCatalogue(COURT_TEMPLATE_DATA)
    expect(c.rejected).toEqual([])
    expect(c.templates.map((t) => t.id)).toContain(DEFAULT_COURT_TEMPLATE_ID)
  })
})

describe('resolveTemplate', () => {
  const a = tpl(); a.id = 'invented-a'
  const b = tpl(); b.id = 'invented-b'
  it('returns the named template without fallback', () => {
    expect(resolveTemplate('invented-b', cat(a, b), 'invented-a')).toEqual({ template: b, usedFallback: false })
  })
  it('falls back to the default id for an unknown id', () => {
    expect(resolveTemplate('zz-unknown', cat(a, b), 'invented-b')).toEqual({ template: b, usedFallback: true })
  })
  // A matter that names no template has not failed to find one: the default is the answer, not a fallback from it.
  it('takes the default id as the answer when no id is set', () => {
    expect(resolveTemplate(undefined, cat(a, b), 'invented-b')).toEqual({ template: b, usedFallback: false })
  })
  it('gives null for an empty catalogue', () => {
    expect(resolveTemplate('invented-a', cat(), 'invented-a')).toBeNull()
    expect(resolveTemplate(undefined, cat(), 'invented-a')).toBeNull()
  })
})

describe('paperSpec', () => {
  it('reads the size from the template data', () => {
    const t = tpl()
    t.paper = { ...t.paper, options: t.paper.options.map((o, i) => ({ ...o, widthMm: 123 + i, heightMm: 321 + i })) }
    t.paper.options.forEach((o, i) => expect(paperSpec(t, o.size)).toEqual({ widthMm: 123 + i, heightMm: 321 + i }))
  })
  it('throws for an unknown paper size', () => {
    const t = tpl()
    expect(() => paperSpec(t, 'zz' as never)).toThrow('unknown paper: zz')
  })
})

describe('fillPlaceholders', () => {
  it('fills known placeholders', () => {
    expect(fillPlaceholders('At {{place}} on {{date}}', { place: 'Invented Town', date: '2030-01-10' }))
      .toEqual({ text: 'At Invented Town on 2030-01-10', missing: [] })
  })
  it('leaves a missing value visible and lists it by name', () => {
    const r = fillPlaceholders('At {{place}} on {{date}}', { place: null, date: '2030-01-10' })
    expect(r.text).toBe('At {{place}} on 2030-01-10')
    expect(r.missing.map((m) => m.replace(/[{}]/g, ''))).toEqual(['place'])
  })
  it('treats an absent key like a missing value and does not guess', () => {
    const r = fillPlaceholders('{{deponent}}', {})
    expect(r.text).toBe('{{deponent}}')
    expect(r.missing.map((m) => m.replace(/[{}]/g, ''))).toEqual(['deponent'])
  })
  it('does not expand placeholders inside a filled value', () => {
    const r = fillPlaceholders('{{place}} / {{date}}', { place: 'Zz {{date}}', date: 'D' })
    expect(r.text).toBe('Zz {{date}} / D')
  })
})
