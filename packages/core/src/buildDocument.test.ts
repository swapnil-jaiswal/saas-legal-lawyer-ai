import { describe, expect, it, vi } from 'vitest'
import { buildCaseDocument, requiredSectionsFor } from './buildDocument'
import { BLANK_DETAIL, buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { printedTexts } from './printedTexts'
import { PAPER_CHOICES_KEY } from './paperChoices';
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1, EmphasisUse, IndexColumnKey } from './courtFormat'
import type { Annexure, ChronologyEntry, MatterBodyV1, SectionDraft, SectionId, DocumentId } from './matter'
import type { CaseDocument, DocBlock, DocCell, DocParagraph, DocTable } from './document'
import type { AuthorityEntry, CitationConfirmation } from './citations'
import type { BuildIndexPlanFn, BuildPartFn, ResolveExportRefsFn } from './signatures45'
import type { PartValues } from './export'
import type { PaperSize } from './types'

const NOW = '2030-01-10T10:00:00.000Z'
const ALL_USES: EmphasisUse[] = ['annexure_marking', 'index', 'extract', 'court_reference', 'statutory_provision', 'heading']
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string][], rev = 1): SectionDraft => ({
  sectionId, status: 'approved', currentRev: rev, staleBecause: null,
  revisions: [{ rev, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  sections: {
    facts: sec('facts', [['f1', 'Invented fact one.'], ['f2', 'Invented fact two.']]),
    grounds: sec('grounds', [['g1', 'Invented ground.']]),
    prayer: sec('prayer', [['pr1', 'Invented prayer.']]),
    stay_application: sec('stay_application', [['s1', 'Invented stay paragraph.']]),
    stay_affidavit: sec('stay_affidavit', [['sa1', 'Invented stay affidavit paragraph.']]),
  },
  ...over,
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

function deps() {
  let n = 0
  const partId = () => `part-${++n}`
  const refs = vi.fn<ResolveExportRefsFn>((text) => ({ text: `R(${text})`, missingRefs: [], citations: [], damaged: [] }))
  const part = vi.fn<BuildPartFn>((id, _ctx, newId) => ({
    blocks: [{ kind: 'paragraph', id: newId(), label: null, runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }],
      align: 'left', keepWithNext: false, bookmark: null } as DocParagraph],
    warnings: [],
  }))
  const indexPlan = vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }))
  return { refs, part, indexPlan, partId }
}

function build(o: { m?: MatterBodyV1; t?: CourtTemplateV1; document?: DocumentId; usedFallback?: boolean;
  unconfirmed?: string[]; paperSize?: PaperSize; labels?: Map<string, string>; deponent?: string;
  d?: { refs: ResolveExportRefsFn; part: BuildPartFn; indexPlan: BuildIndexPlanFn } } = {}): CaseDocument {
  let n = 0
  const d = o.d ?? deps()
  return buildCaseDocument({
    matter: o.m ?? matter(), document: o.document ?? 'petition', template: o.t ?? tpl(), usedFallback: o.usedFallback ?? false,
    unconfirmed: o.unconfirmed ?? [], paperSize: o.paperSize ?? 'A4', title: 'Invented petition',
    labels: o.labels ?? new Map([['f1', 'L-f1'], ['f2', 'L-f2'], ['g1', 'L-g1'], ['pr1', 'L-pr1']]),
    values: { ...values, deponent: o.deponent ?? null }, now: NOW, newId: () => `id-${++n}`,
  }, { refs: d.refs, part: d.part, indexPlan: d.indexPlan })
}

const blocks = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((s) => [...s.blocks])
const paras = (doc: CaseDocument): DocParagraph[] => blocks(doc).filter((b): b is DocParagraph => b.kind !== 'table' && b.kind !== 'pageBreak')
const textOf = (p: DocParagraph) => p.runs.map((r) => r.text).join('')
const firstIndex = (doc: CaseDocument, id: SectionId) => doc.sections.findIndex((s) => s.sectionId === id)

describe('buildCaseDocument', () => {
  it('stamps the document, title, template id, revision and the given clock', () => {
    const t = tpl(); t.revision = 7; t.id = 'made-up-id'
    const doc = build({ t })
    expect(doc.kind).toBe('case-document')
    expect(doc.version).toBe(1)
    expect(doc.document).toBe('petition')
    expect(doc.title).toBe('Invented petition')
    expect(doc.templateId).toBe('made-up-id')
    expect(doc.templateRevision).toBe(7)
    expect(doc.builtAt).toBe(NOW)
  })

  it('takes the paper size from the argument, not the template default', () => {
    const t = tpl()
    const other = t.paper.options.find((o) => o.size !== t.paper.defaultSize)!
    expect(build({ t, paperSize: other.size }).paperSize).toBe(other.size)
  })

  it('resolves every paragraph through the injected refs function and keeps its text', () => {
    const d = deps()
    const doc = build({ d })
    const texts = d.refs.mock.calls.map((c) => c[0])
    for (const t of ['Invented fact one.', 'Invented fact two.', 'Invented ground.', 'Invented prayer.']) expect(texts).toContain(t)
    const out = paras(doc).map(textOf)
    for (const t of ['Invented fact one.', 'Invented fact two.', 'Invented ground.', 'Invented prayer.']) expect(out).toContain(`R(${t})`)
  })

  it('uses only the current revision of a section', () => {
    const facts = sec('facts', [['f1', 'Old invented text.']], 1)
    facts.revisions.push({ rev: 2, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'f1', text: 'New invented text.', factIds: [], basis: null }] })
    facts.currentRev = 2
    const m = matter(); m.sections.facts = facts
    const out = paras(build({ m })).map(textOf).join('\n')
    expect(out).toContain('New invented text.')
    expect(out).not.toContain('Old invented text.')
  })

  it('puts the marks of the template around a label', () => {
    const t = tpl()
    t.numbering = { ...t.numbering, prayer: { group: 'prayer', style: 'lower_alpha', prefix: '<', suffix: '>' } }
    const ps = paras(build({ t, labels: new Map([['f1', 'ZZ-9'], ['pr1', 'x']]) }))
    expect(ps.find((p) => textOf(p) === 'R(Invented prayer.)')!.label).toBe('<x>')
  })

  it('takes paragraph labels from the map as given, never computing them', () => {
    const labels = new Map([['f1', 'ZZ-9'], ['f2', 'QQ'], ['g1', '§'], ['pr1', '(x)']])
    const ps = paras(build({ labels }))
    const by = (txt: string) => ps.find((p) => textOf(p) === `R(${txt})`)!
    expect(by('Invented fact one.').label).toBe('ZZ-9.')
    expect(by('Invented fact two.').label).toBe('QQ.')
    expect(by('Invented ground.').label).toBe('§.')
    expect(by('Invented prayer.').label).toBe('((x))')
  })

  it('leaves a paragraph without a label in the map unlabelled', () => {
    const ps = paras(build({ labels: new Map() }))
    const p = ps.find((x) => textOf(x) === 'R(Invented fact one.)')!
    expect(p.label).toBeNull()
  })

  it('orders sections by filing order, not by object key order', () => {
    const base = matter()
    const m = matter({ sections: { prayer: base.sections.prayer, grounds: base.sections.grounds, facts: base.sections.facts } })
    const doc = build({ m })
    expect(firstIndex(doc, 'facts')).toBeGreaterThanOrEqual(0)
    expect(firstIndex(doc, 'facts')).toBeLessThan(firstIndex(doc, 'grounds'))
    expect(firstIndex(doc, 'grounds')).toBeLessThan(firstIndex(doc, 'prayer'))
  })

  it('keeps the stay sections out of the petition and the petition sections out of the stay document', () => {
    const pet = build({ document: 'petition' })
    expect(firstIndex(pet, 'stay_application')).toBe(-1)
    const stay = build({ document: 'stay' })
    expect(firstIndex(stay, 'facts')).toBe(-1)
    expect(firstIndex(stay, 'stay_application')).toBeGreaterThanOrEqual(0)
    expect(stay.document).toBe('stay')
  })

  it('reports a missing section once as section_missing, with no placeholder paragraph', () => {
    const m = matter(); delete m.sections.grounds
    const doc = build({ m })
    const w = doc.warnings.filter((x) => x.code === 'section_missing')
    expect(w.filter((x) => x.detail === 'grounds')).toHaveLength(1)
    const gr = doc.sections.filter((s) => s.sectionId === 'grounds').flatMap((s) => s.blocks)
    expect(gr.filter((b) => b.kind === 'paragraph')).toEqual([])
  })

  it('does not report petition sections missing in the stay document', () => {
    const m = matter(); delete m.sections.facts; delete m.sections.grounds
    const doc = build({ m, document: 'stay' })
    expect(doc.warnings.filter((x) => x.code === 'section_missing' && (x.detail === 'facts' || x.detail === 'grounds'))).toEqual([])
  })

  it('adds template_fallback only when a fallback was used', () => {
    expect(build({ usedFallback: true }).warnings.filter((w) => w.code === 'template_fallback')).toHaveLength(1)
    expect(build({ usedFallback: false }).warnings.filter((w) => w.code === 'template_fallback')).toHaveLength(0)
  })

  it('adds template_unconfirmed exactly once for any number of unconfirmed paths', () => {
    expect(build({ unconfirmed: ['a.b', 'c.d', 'e'] }).warnings.filter((w) => w.code === 'template_unconfirmed')).toHaveLength(1)
    expect(build({ unconfirmed: [] }).warnings.filter((w) => w.code === 'template_unconfirmed')).toHaveLength(0)
  })

  it('names the F9 note only when the index really prints a page field', () => {
    // A template whose index has no page column prints no PAGEREF at all, so there is nothing for F9 to fill in and
    // the note would send the advocate to a key that changes nothing.
    const t = tpl()
    t.index = { ...t.index, columns: t.index.columns.filter((c) => c.key !== 'page') }
    expect(build({ t }).warnings.filter((w) => w.code === 'index_pages_by_field')).toEqual([])
    // The shipped columns do hold a page column, and the plan says the pages come from a field: the note prints.
    expect(build({}).warnings.filter((w) => w.code === 'index_pages_by_field')).toHaveLength(1)
  })

  it('carries warnings from the injected part function into the document', () => {
    const d = deps()
    d.part.mockImplementation(() => ({ blocks: [], warnings: [{ code: 'placeholder_missing', detail: '{{place}}' }] }))
    const doc = build({ d })
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === '{{place}}')).toBe(true)
  })

  it('reports a cross reference the refs function could not resolve', () => {
    const d = deps()
    d.refs.mockImplementation((text) => ({ text, missingRefs: text.includes('fact one') ? ['gone-id'] : [], citations: [], damaged: [] }))
    expect(build({ d }).warnings.some((w) => w.code === 'ref_missing')).toBe(true)
  })

  it('never makes a run bold or italic that the template does not allow', () => {
    const t = tpl(); t.emphasis = { bold: [], italic: [], neverItalic: [] }
    const runs = paras(build({ t })).flatMap((p) => [...p.runs])
    expect(runs.length).toBeGreaterThan(0)
    for (const r of runs) { expect(r.bold).toBe(false); expect(r.italic).toBe(false) }
  })

  it('sets bold and italic only for uses the template lists', () => {
    const cases: [EmphasisUse[], EmphasisUse[]][] = [[['heading'], []], [[], ['heading']], [ALL_USES, ALL_USES]]
    for (const [bold, italic] of cases) {
      const t = tpl(); t.emphasis = { bold, italic, neverItalic: [] }
      for (const r of paras(build({ t })).flatMap((p) => [...p.runs])) {
        if (r.bold) expect(bold).toContain(r.use)
        if (r.italic) expect(italic).toContain(r.use)
      }
    }
  })

  it('never italicises anything in a neverItalic section', () => {
    const t = tpl(); t.emphasis = { bold: ALL_USES, italic: ALL_USES, neverItalic: ['prayer', 'facts'] }
    const doc = build({ t })
    for (const s of doc.sections.filter((x) => x.sectionId === 'prayer' || x.sectionId === 'facts')) {
      for (const b of s.blocks) if (b.kind === 'paragraph' || b.kind === 'heading') for (const r of b.runs) expect(r.italic).toBe(false)
    }
  })

  it('prints a section heading from template.sectionTitles, falls back to the definition title and prints none for an empty one', () => {
    const t = tpl(); t.sectionTitles = { ...t.sectionTitles, facts: 'Zq Invented Facts Heading' }; delete t.sectionTitles.grounds
    const doc = build({ t })
    const all = paras(doc).map(textOf)
    expect(all.some((x) => x.includes('Zq Invented Facts Heading'))).toBe(true)
    // The template's title wins over the definition's own.
    expect(all).not.toContain('FACTS')
    // A section the template names no title for prints the title from its own definition.
    const gr = doc.sections.filter((s) => s.sectionId === 'grounds').flatMap((s) => s.blocks)
    const heads = gr.filter((b) => b.kind === 'heading')
    expect(heads).toHaveLength(1)
    expect(heads.flatMap((b) => (b.kind === 'heading' ? b.runs.map((r) => r.text) : []))).toEqual(['Grounds'])
    // A section that is meant to have no heading says so in data: an empty title in the template.
    const quiet = tpl(); quiet.sectionTitles = { ...quiet.sectionTitles, facts: '', grounds: '' }
    const bare = build({ t: quiet })
    for (const id of ['facts', 'grounds'] as const) {
      const blocks = bare.sections.filter((s) => s.sectionId === id).flatMap((s) => s.blocks)
      expect(blocks.filter((b) => b.kind === 'heading'), id).toEqual([])
    }
  })

  it('calls the injected index planner and index part only when the template asks for an index', () => {
    const on = tpl(); on.components.index = true
    const d1 = deps(); build({ t: on, d: d1 })
    expect(d1.indexPlan).toHaveBeenCalled()
    const off = tpl(); off.components.index = false
    const d2 = deps(); build({ t: off, d: d2 })
    expect(d2.indexPlan).not.toHaveBeenCalled()
    expect(d2.part.mock.calls.map((c) => c[0])).not.toContain('index')
  })

  it('leaves out the memo of parties when the template component is off', () => {
    const t = tpl(); t.components.memoOfParties = false
    const d = deps(); build({ t, d })
    expect(d.part.mock.calls.map((c) => c[0])).not.toContain('memo_of_parties')
    const t2 = tpl(); t2.components.memoOfParties = true
    const d2 = deps(); build({ t: t2, d: d2 })
    expect(d2.part.mock.calls.map((c) => c[0])).toContain('memo_of_parties')
  })

  it('builds the cause title through the part function and the stay title for the stay document', () => {
    const d = deps(); build({ d })
    expect(d.part.mock.calls.map((c) => c[0])).toContain('cause_title')
    const d2 = deps(); build({ d: d2, document: 'stay' })
    expect(d2.part.mock.calls.map((c) => c[0])).toContain('stay_title')
  })

  it('gives every block a unique id', () => {
    const ids = blocks(build()).map((b) => b.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('lists every bookmark used in a block, each once', () => {
    const doc = build()
    const used = blocks(doc).flatMap((b) => ('bookmark' in b && b.bookmark ? [b.bookmark] : []))
    for (const b of used) expect(doc.bookmarks).toContain(b)
    expect(new Set(doc.bookmarks).size).toBe(doc.bookmarks.length)
  })

  it('does not mutate the matter or the template', () => {
    const m = matter(); const t = tpl()
    const before = JSON.stringify([m, t])
    build({ m, t })
    expect(JSON.stringify([m, t])).toBe(before)
  })
})

// ---- a real build: the actual part and index functions, so the index and the body are the ones a file gets ---------

const realDeps = () => ({ refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })

const annexure = (id: string, label: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: '2030-01-02', attached: true, scanned: false, ...over })

// Every section both documents need, plus a verified body, plus two annexures: one the register says is attached and
// one it says is not, because neither has pages in this file.
const fullMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => matter({
  sections: {
    synopsis: sec('synopsis', [['sy1', 'Invented synopsis.']]),
    facts: sec('facts', [['f1', 'Invented fact one.'], ['f2', 'Invented fact two.']]),
    grounds: sec('grounds', [['g1', 'Invented ground.']]),
    prayer: sec('prayer', [['pr1', 'Invented prayer.']]),
    affidavit: sec('affidavit', [['a1', 'Invented affidavit paragraph.']]),
    verification: sec('verification', [['v1', 'Invented verification paragraph.']]),
    stay_application: sec('stay_application', [['s1', 'Invented stay paragraph.']]),
    stay_affidavit: sec('stay_affidavit', [['sa1', 'Invented stay affidavit paragraph.']]),
  },
  annexures: [annexure('an1', 'Zq-1'), annexure('an2', 'Zq-2', { attached: false, date: null })],
  chronology: [{ id: 'c1', date: '2030-01-02', dateText: '2 of Month, 2030', event: 'Invented event.',
    factIds: [], annexureId: 'an1', quote: null, status: 'confirmed' }],
  ...over,
})

const tablesOf = (doc: CaseDocument): DocTable[] =>
  doc.sections.flatMap((s) => s.blocks.filter((b): b is DocTable => b.kind === 'table'))
const cellsOf = (doc: CaseDocument): DocCell[] => tablesOf(doc).flatMap((t) => t.rows.flatMap((r) => [...r.cells]))
const pageRefsOf = (doc: CaseDocument): string[] =>
  cellsOf(doc).flatMap((c) => ('pageRef' in c.value ? [c.value.pageRef] : []))
const placed = (doc: CaseDocument): string[] =>
  doc.sections.flatMap((s) => s.blocks.flatMap((b) => ('bookmark' in b && b.bookmark !== null ? [b.bookmark] : [])))
const sectionTexts = (doc: CaseDocument, sectionId: SectionId): string[] => {
  const s = doc.sections.find((x) => x.sectionId === sectionId)
  return (s?.blocks ?? []).flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.runs.map((r) => r.text).join('')]))
}
const partTexts = (doc: CaseDocument, part: string): string[] => {
  const s = doc.sections.find((x) => x.part === part)
  return (s?.blocks ?? []).flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.runs.map((r) => r.text).join('')]))
}
const indexTable = (doc: CaseDocument): DocTable => {
  const table = doc.sections.find((s) => s.part === 'index')?.blocks.find((b) => b.kind === 'table')
  if (table === undefined || table.kind !== 'table') throw new Error('no index table')
  return table
}

describe('buildCaseDocument: every index target is a bookmark the file places', () => {
  for (const document of ['petition', 'stay'] as const) {
    it(`points every page cell in the ${document} at a placed bookmark and places no bookmark twice`, () => {
      const doc = build({ m: fullMatter(), document, d: realDeps() })
      const refs = pageRefsOf(doc)
      expect(refs.length).toBeGreaterThan(0)
      for (const ref of refs) expect(doc.bookmarks, ref).toContain(ref)
      const names = placed(doc)
      expect(new Set(names).size, 'a bookmark is placed twice').toBe(names.length)
      // Every name the document claims is placed, and every placed name is claimed: no orphans either way.
      expect([...doc.bookmarks].sort()).toEqual([...new Set(names)].sort())
    })

    it(`leaves the page cell of every ${document} annexure row empty, because an annexure has no pages here`, () => {
      const doc = build({ m: fullMatter(), document, d: realDeps() })
      const t = tpl()
      const pageAt = t.index.columns.findIndex((c) => c.key === 'page')
      const annexAt = t.index.columns.findIndex((c) => c.key === 'annexure')
      const rows = indexTable(doc).rows.filter((r) => !r.header)
      const annexRows = rows.filter((r) => (r.cells[annexAt]?.value as { text?: string } | undefined)?.text !== '')
      // The annexures belong to the writ: the stay's own index lists none of them.
      expect(annexRows).toHaveLength(document === 'petition' ? 2 : 0)
      for (const row of annexRows) expect(row.cells[pageAt]?.value).toEqual({ text: '' })
    })
  }

  it('prints no index when the template turns the component off, a layout that holds one included', () => {
    const t = tpl(); t.components.index = false
    const doc = build({ m: fullMatter(), document: 'petition', t, d: realDeps() })
    expect(doc.sections.some((s) => s.part === 'index')).toBe(false)
  })

  it('still gives a page cell to a section row, since the section heading is in the file', () => {
    const doc = build({ m: fullMatter(), d: realDeps() })
    const t = tpl()
    const pageAt = t.index.columns.findIndex((c) => c.key === 'page')
    const rows = indexTable(doc).rows.filter((r) => !r.header)
    const sectionRows = rows.filter((r) => 'pageRef' in (r.cells[pageAt]?.value ?? { text: '' }))
    expect(sectionRows.length).toBeGreaterThan(0)
  })
})

describe('buildCaseDocument: the drafted verification is printed, once, under the heading', () => {
  it('prints the verification paragraphs between the heading and the closing lines', () => {
    const doc = build({ m: fullMatter(), d: realDeps() })
    const texts = sectionTexts(doc, 'verification')
    const headingAt = texts.findIndex((x) => x.trim() !== '')
    expect(texts[headingAt]).toContain('VERIFICATION')
    const at = texts.indexOf('Invented verification paragraph.')
    expect(at).toBeGreaterThan(headingAt)
    expect(at).toBeLessThan(texts.length - 1)
    // The template's closing lines still follow it: the deponent, the place and the date, blank for the hand.
    expect(texts.slice(at + 1).length).toBeGreaterThanOrEqual(2)
    expect(texts.filter((x) => x === 'Invented verification paragraph.')).toHaveLength(1)
  })

  it('prints no verification at all when the matter holds nothing sworn, and says so', () => {
    const m = fullMatter(); delete m.sections.verification
    const doc = build({ m, d: realDeps() })
    // Nothing sworn is held, so neither the heading nor the template's own lines print under it.
    expect(doc.sections.some((s) => s.part === 'verification_block')).toBe(false)
    expect(sectionTexts(doc, 'verification')).toEqual([])
    expect(doc.warnings.filter((w) => w.code === 'verification_empty')).toEqual([{ code: 'verification_empty', detail: null }])
  })

  it('prints nothing twice when the drafted text repeats a template line', () => {
    const m = fullMatter()
    m.sections.verification = sec('verification', [['v1', '__________']])
    const doc = build({ m, d: realDeps() })
    const texts = sectionTexts(doc, 'verification')
    // The drafted paragraph is printed once, and the template's own blanks still follow it.
    expect(texts.filter((x) => x === '__________').length).toBe(1)   // Place and Date now carry labels (FMT contract)
  })

  it('prints no verification in the stay document, whose verification slot names no section', () => {
    const doc = build({ m: fullMatter(), document: 'stay', d: realDeps() })
    // The stay file names no verification section, so nothing is sworn for it and nothing prints under that heading.
    expect(doc.sections.some((s) => s.part === 'verification_block')).toBe(false)
    expect(partTexts(doc, 'verification_block')).toEqual([])
    expect(doc.warnings.filter((w) => w.code === 'verification_empty')).toHaveLength(1)
  })
})

describe('buildCaseDocument: one rule for the revision in force', () => {
  it('prints no older revision when the pointer names none, and warns revision_missing', () => {
    const m = fullMatter()
    const facts = m.sections.facts as SectionDraft
    m.sections.facts = { ...facts, currentRev: 9 }
    const doc = build({ m, d: realDeps() })
    const all = paras(doc).map(textOf).join('\n')
    expect(all).not.toContain('Invented fact one.')
    expect(doc.warnings.filter((w) => w.code === 'revision_missing' && w.detail === 'facts')).toHaveLength(1)
    expect(doc.warnings.filter((w) => w.code === 'section_missing' && w.detail === 'facts')).toEqual([])
  })

  it('keeps a draft that has no revision at all as an empty section, not a broken pointer', () => {
    const m = fullMatter()
    m.sections.facts = { sectionId: 'facts', status: 'drafted', currentRev: 0, staleBecause: null, revisions: [] }
    const doc = build({ m, d: realDeps() })
    expect(doc.warnings.filter((w) => w.code === 'revision_missing')).toEqual([])
    expect(doc.warnings.filter((w) => w.code === 'section_missing' && w.detail === 'facts')).toHaveLength(1)
  })

  it('reports a broken pointer on a section no slot prints as text, as the gate does', () => {
    const m = fullMatter()
    m.sections.cause_title = { sectionId: 'cause_title', status: 'approved', currentRev: 42, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'ct1', text: 'Invented cause title draft.', factIds: [], basis: null }] }] }
    const doc = build({ m, d: realDeps() })
    expect(doc.warnings.filter((w) => w.code === 'revision_missing' && w.detail === 'cause_title')).toHaveLength(1)
    // The cause title itself still comes from the template and the party register, not from that draft.
    expect(paras(doc).map(textOf).join('\n')).not.toContain('Invented cause title draft.')
  })

  it('prints the drafted verification even when the template part holds no heading of its own', () => {
    const t = tpl()
    t.parts.verification = { ...t.parts.verification, heading: '' }
    delete t.sectionTitles.verification
    const doc = build({ t, m: fullMatter(), d: realDeps() })
    const texts = partTexts(doc, 'verification_block')
    expect(texts).toContain('Invented verification paragraph.')
    expect(texts.filter((x) => x === 'Invented verification paragraph.')).toHaveLength(1)
    // The closing lines still follow the drafted text.
    expect(texts.length).toBeGreaterThan(1)
  })
})

describe('buildCaseDocument: text that no slot prints is reported', () => {
  it('warns section_not_printed for a restored section with text and no slot for it', () => {
    const m = fullMatter()
    const stray = { sectionId: 'restored_notes', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'n1', text: 'Invented stray text.', factIds: [], basis: null }] }] } as unknown as SectionDraft
    m.sections = { ...m.sections, restored_notes: stray } as MatterBodyV1['sections']
    const doc = build({ m, d: realDeps() })
    const w = doc.warnings.filter((x) => x.code === 'section_not_printed')
    expect(w).toHaveLength(1)
    expect(w[0]?.detail).toBe('restored_notes')
    // And the stray text is nowhere in the file.
    expect(paras(doc).map(textOf).join('\n')).not.toContain('Invented stray text.')
  })

  it('does not warn for a section that belongs to the other document', () => {
    const pet = build({ m: fullMatter(), document: 'petition', d: realDeps() })
    expect(pet.warnings.filter((w) => w.code === 'section_not_printed')).toEqual([])
    const stay = build({ m: fullMatter(), document: 'stay', d: realDeps() })
    expect(stay.warnings.filter((w) => w.code === 'section_not_printed')).toEqual([])
  })

  it('ignores a slot section with no text of its own', () => {
    const m = fullMatter()
    m.sections.verification = { sectionId: 'verification', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'v1', text: '   ', factIds: [], basis: null }] }] }
    const doc = build({ m, d: realDeps() })
    expect(doc.warnings.filter((w) => w.code === 'section_not_printed')).toEqual([])
  })
})

// ---- the stored time of each confirmation, carried with the document --------------------------------------------

// A citation is put together from parts, as the worker rules ask of any citation written in a test.
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ')
const CITE_LATER = ['(2032)', '1', 'ZQX', '77'].join(' ')

const authorityEntry = (id: string, ikDocId: string, citation: string): AuthorityEntry => ({
  authority: { id, ikDocId, title: 'Made-up judgment on seed licences', citation, court: 'Made-up High Court',
    date: '2031-05-04', fetchedAt: NOW },
  source: 'search', addedAt: NOW, identity: 'found',
  passages: [{ id: 'ps1', start: 0, end: 12, sha256: 'aa'.repeat(32) }],
})

const confirmationOf = (o: { paragraphId: string; authorityId: string } & Partial<CitationConfirmation>): CitationConfirmation => ({
  key: `${o.paragraphId}:${o.authorityId}#ps1:0`, passageId: 'ps1', ikDocId: 'made-up-1',
  confirmedAt: '2030-01-05T06:07:08.000Z',
  paragraphHash: 'bb'.repeat(32), propositionHash: 'cc'.repeat(32), passageHash: 'dd'.repeat(32),
  ...o,
})

// A matter whose facts and grounds each print one citation from the list, and nothing is confirmed yet.
const citingMatter = (): MatterBodyV1 => {
  const m = fullMatter({ authorities: [authorityEntry('au1', 'made-up-1', CITE), authorityEntry('au2', 'made-up-2', CITE_LATER)] })
  m.sections.facts = sec('facts', [['f1', 'Invented fact citing {{cite:au1#ps1}} here.']])
  m.sections.grounds = sec('grounds', [['g1', 'Invented ground citing {{cite:au2#ps1}} here.']])
  return m
}

describe('buildCaseDocument: the time of a confirmation travels with the document', () => {
  it('lists each printed citation that is confirmed, in the order the file prints it, with its stored time', () => {
    const m = citingMatter()
    // The confirmations are given in the other order, so the answer comes from printing, not from the stored order.
    m.confirmations = [
      confirmationOf({ paragraphId: 'g1', authorityId: 'au2', ikDocId: 'made-up-2', confirmedAt: '2030-01-06T00:00:00.000Z' }),
      confirmationOf({ paragraphId: 'f1', authorityId: 'au1' }),
    ]
    const doc = build({ m, d: realDeps() })
    const printed = paras(doc).map(textOf).join('\n')
    expect(printed).toContain(CITE)
    expect(printed).toContain(CITE_LATER)
    expect(doc.confirmedCitations).toEqual([
      { citation: CITE, confirmedAt: '2030-01-05T06:07:08.000Z' },
      { citation: CITE_LATER, confirmedAt: '2030-01-06T00:00:00.000Z' },
    ])
  })

  it('takes the order inside one paragraph from the printing, not from the confirmations', () => {
    const m = citingMatter()
    m.sections.facts = sec('facts', [['f1', 'First {{cite:au2#ps1}}, then {{cite:au1#ps1}}.']])
    m.confirmations = [
      confirmationOf({ paragraphId: 'f1', authorityId: 'au1' }),
      confirmationOf({ paragraphId: 'f1', authorityId: 'au2', ikDocId: 'made-up-2', confirmedAt: '2030-01-07T00:00:00.000Z' }),
    ]
    expect(build({ m, d: realDeps() }).confirmedCitations).toEqual([
      { citation: CITE_LATER, confirmedAt: '2030-01-07T00:00:00.000Z' },
      { citation: CITE, confirmedAt: '2030-01-05T06:07:08.000Z' },
    ])
  })

  it('lists a citation printed twice once for each time it prints', () => {
    const m = citingMatter()
    m.sections.facts = sec('facts', [['f1', 'One {{cite:au1#ps1}} and two {{cite:au1#ps1}} in one paragraph.']])
    m.confirmations = [confirmationOf({ paragraphId: 'f1', authorityId: 'au1' })]
    expect(build({ m, d: realDeps() }).confirmedCitations).toEqual([
      { citation: CITE, confirmedAt: '2030-01-05T06:07:08.000Z' },
      { citation: CITE, confirmedAt: '2030-01-05T06:07:08.000Z' },
    ])
  })

  it('leaves a printed citation out when no confirmation of that paragraph, authority and passage stands', () => {
    const cases: [string, CitationConfirmation[], CitationConfirmation | null][] = [
      ['no confirmation at all', [], null],
      ['a confirmation of another paragraph', [confirmationOf({ paragraphId: 'f2', authorityId: 'au1' })], null],
      ['a confirmation of another authority', [confirmationOf({ paragraphId: 'f1', authorityId: 'au9' })], null],
      ['a confirmation of another passage', [confirmationOf({ paragraphId: 'f1', authorityId: 'au1', passageId: 'ps9',
        key: 'f1:au1#ps9:0' })], null],
      ['a confirmation that names another judgment', [confirmationOf({ paragraphId: 'f1', authorityId: 'au1',
        ikDocId: 'made-up-9' })], null],
    ]
    for (const [why, confirmations] of cases) {
      const m = citingMatter()
      m.confirmations = confirmations
      expect(build({ m, d: realDeps() }).confirmedCitations, why).toBeUndefined()
    }
  })

  it('carries no field at all when nothing is confirmed, so a plain file gains nothing', () => {
    const doc = build({ m: citingMatter(), d: realDeps() })
    expect('confirmedCitations' in doc).toBe(false)
  })

  it('never lists the blank a marker prints when it names no authority on the list', () => {
    const m = citingMatter()
    m.sections.facts = sec('facts', [['f1', 'Invented fact citing {{cite:au9#ps1}} here.']])
    m.confirmations = [confirmationOf({ paragraphId: 'f1', authorityId: 'au9', ikDocId: 'made-up-9' })]
    const doc = build({ m, d: realDeps() })
    expect(paras(doc).map(textOf).join('\n')).not.toContain(CITE)
    expect(doc.confirmedCitations).toBeUndefined()
  })

  it('lists only the confirmed citation of a paragraph that prints three', () => {
    const m = citingMatter()
    m.sections.facts = sec('facts', [['f1', 'A {{cite:au1#ps1}}, B {{cite:au2#ps1}}, C {{cite:au1#ps2}}.']])
    m.confirmations = [confirmationOf({ paragraphId: 'f1', authorityId: 'au2', ikDocId: 'made-up-2',
      confirmedAt: '2030-01-08T00:00:00.000Z' })]
    expect(build({ m, d: realDeps() }).confirmedCitations).toEqual([
      { citation: CITE_LATER, confirmedAt: '2030-01-08T00:00:00.000Z' },
    ])
  })

  it('carries the citation exactly as the list prints it, characters and all', () => {
    const odd = 'Report & <Commentary> "of 2031"'
    const m = citingMatter()
    m.authorities = [authorityEntry('au1', 'made-up-1', odd), authorityEntry('au2', 'made-up-2', CITE_LATER)]
    m.confirmations = [confirmationOf({ paragraphId: 'f1', authorityId: 'au1' })]
    const doc = build({ m, d: realDeps() })
    expect(paras(doc).map(textOf).join('\n')).toContain(odd)
    expect(doc.confirmedCitations).toEqual([{ citation: odd, confirmedAt: '2030-01-05T06:07:08.000Z' }])
  })

  it('lists nothing for a confirmed citation that only the other document prints', () => {
    const m = citingMatter()
    m.sections.stay_application = sec('stay_application', [['s1', 'Invented stay citing {{cite:au1#ps1}} here.']])
    m.confirmations = [confirmationOf({ paragraphId: 's1', authorityId: 'au1' })]
    const petition = build({ m, d: realDeps() })
    expect(paras(petition).map(textOf).join('\n')).not.toContain('Invented stay citing')
    expect(petition.confirmedCitations).toBeUndefined()
    // The stay document does print it, so there the time travels.
    expect(build({ m, document: 'stay', d: realDeps() }).confirmedCitations).toEqual([
      { citation: CITE, confirmedAt: '2030-01-05T06:07:08.000Z' },
    ])
  })

  it('reads a matter whose confirmations field is not a list without failing', () => {
    for (const broken of [undefined, null, {}, 'none'] as unknown[]) {
      const m = citingMatter()
      m.confirmations = broken as never
      expect(build({ m, d: realDeps() }).confirmedCitations, String(broken)).toBeUndefined()
    }
  })

  it('lists a citation whose confirmation stands even when its time is not a timestamp the app wrote', () => {
    const m = citingMatter()
    m.confirmations = [confirmationOf({ paragraphId: 'f1', authorityId: 'au1', confirmedAt: 'not a time' })]
    // The stored value is copied, never parsed: the file says what the matter holds, and escaping is the writer's job.
    expect(build({ m, d: realDeps() }).confirmedCitations).toEqual([{ citation: CITE, confirmedAt: 'not a time' }])
  })
})

describe('requiredSectionsFor', () => {
  it('names the required model sections of each document kind', () => {
    expect(requiredSectionsFor('petition')).toEqual(['synopsis', 'facts', 'grounds', 'prayer', 'affidavit'])
    expect(requiredSectionsFor('stay')).toEqual(['stay_application', 'stay_affidavit'])
  })
})

// ---- a reference prints the same paragraph number wherever the matter's own text reaches the page ---------------
// The index, the cause title, the advocate block and the two written answers are cells of a table or lines of a part,
// and a {{para:...}} there must print the number a paragraph prints, not the mark itself and not a blank line.
describe('buildCaseDocument: a reference in a cell', () => {
  const REF = '{{para:g1}}'
  const cell = (doc: CaseDocument, wanted: string): string | undefined =>
    cellsOf(doc).map((c) => ('text' in c.value ? c.value.text : '')).find((text) => text.includes(wanted))
  const whenDated = (event: string): MatterBodyV1 => fullMatter({ chronology: [{ id: 'c1', date: '2030-01-02',
    dateText: '2 of Month, 2030', event, factIds: [], annexureId: 'an1', quote: null, status: 'confirmed' }] })

  it('prints the number in a dated event, and the mark itself nowhere', () => {
    const doc = build({ m: whenDated(`The order was passed as stated in ${REF} above.`), d: realDeps() })
    expect(cell(doc, 'The order was passed')).toBe('The order was passed as stated in L-g1 above.')
    expect(JSON.stringify(doc)).not.toContain('{{para:')
    expect(doc.warnings.filter((w) => w.code === 'ref_missing')).toEqual([])
  })

  it('prints the same number a paragraph of the same document prints', () => {
    const m = whenDated(`The order was passed as stated in ${REF} above.`)
    m.sections.grounds = sec('grounds', [['g1', `The ground relies on ${REF}.`]])
    const doc = build({ m, d: realDeps() })
    expect(sectionTexts(doc, 'grounds').join('\n')).toContain('The ground relies on L-g1.')
    expect(cell(doc, 'The order was passed')).toBe('The order was passed as stated in L-g1 above.')
  })

  it('prints the number in a case detail and in a written answer', () => {
    const m = fullMatter({
      caseDetails: { court: 'Zq Invented Court', counselFor: `Zq Invented Side, as in ${REF}`, earlierPetition: 'filed' },
      earlierProceedingRefs: ['A made-up earlier matter'],
      interview: [{ key: 'earlier_proceedings', answer: `Nothing was filed, see ${REF}.`, notApplicable: false,
        answeredAt: NOW }],
    })
    const doc = build({ m, d: realDeps() })
    // The case detail prints in whichever part of the template carries it, so every part is read.
    const partLines = doc.sections.flatMap((section) => section.blocks.flatMap((block) => (block.kind === 'table' || block.kind === 'pageBreak' ? []
      : [block.runs.map((run) => run.text).join('')])))
    expect(partLines.join('\n')).toContain('Zq Invented Side, as in L-g1')
    expect(partTexts(doc, 'earlier_proceedings').join('\n')).toContain('Nothing was filed, see L-g1.')
    expect(JSON.stringify(doc)).not.toContain('{{para:')
  })

  it('says so when the number cannot be found, wherever the reference stands', () => {
    const doc = build({ m: whenDated('The order was passed as stated in {{para:gone-9}} above.'), d: realDeps() })
    expect(doc.warnings.filter((w) => w.code === 'ref_missing')).toEqual([{ code: 'ref_missing', detail: 'gone-9' }])
  })

  // The index lists an annexure in the advocate's own description, so a reference there is printed text like any
  // other: it prints the paragraph number, and one that resolves to nothing is said before the file is written.
  it('prints the number in an annexure description the index lists', () => {
    const m = fullMatter({ annexures: [annexure('an1', 'Zq-1', { description: `Copy of the order described in ${REF}` })] })
    const doc = build({ m, d: realDeps() })
    expect(cell(doc, 'Copy of the order')).toBe('Copy of the order described in L-g1')
    expect(JSON.stringify(doc)).not.toContain('{{para:')
    expect(doc.warnings.filter((w) => w.code === 'ref_missing')).toEqual([])
  })

  it('says so when a reference in an annexure description points at nothing', () => {
    const m = fullMatter({ annexures: [annexure('an1', 'Zq-1', { description: 'See the order in {{para:gone-9}}' })] })
    const doc = build({ m, d: realDeps() })
    expect(cell(doc, 'See the order in')).toBe(`See the order in ${BLANK_DETAIL}`)
    expect(doc.warnings.filter((w) => w.code === 'ref_missing')).toEqual([{ code: 'ref_missing', detail: 'gone-9' }])
    expect(printedTexts(m, 'petition', tpl()).filter((p) => p.place === 'Annexure list, row 1').map((p) => p.text))
      .toContain('See the order in {{para:gone-9}}')
  })
})

// ---- point 3: the writer and the gate take the list of dates' fields from one record ---------------------------
// A column a template names is a cell the file prints, and the gate reads exactly those fields. A field no column
// prints reaches no page, so it is neither written nor checked: the two cannot drift apart.
describe('buildCaseDocument: the list of dates prints the fields its columns name', () => {
  const FIELDS: readonly { key: IndexColumnKey; text: string }[] = [
    { key: 'date', text: '2 of Month, 2030' },
    { key: 'description', text: 'Invented event.' },
    { key: 'annexure', text: 'Zq-1' },
  ]
  const withColumns = (keys: readonly IndexColumnKey[]): CourtTemplateV1 => {
    const t = tpl()
    t.listOfDates = { title: 'Dates', columns: keys.map((key, at) => ({ key, label: `Column ${String(at)}`,
      widthPct: 100 / keys.length, align: 'left' })) }
    return t
  }
  const listCells = (doc: CaseDocument): string[] => {
    const section = doc.sections.find((x) => x.sectionId === 'list_of_dates')
    const table = section?.blocks.find((b) => b.kind === 'table')
    return table?.kind === 'table' ? table.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : ''))) : []
  }
  const SETS: readonly IndexColumnKey[][] = [['date', 'description', 'annexure'], ['description'],
    ['annexure', 'serial'], ['date'], ['page']]
  for (const keys of SETS) {
    it(`with the columns ${keys.join(', ')}: one cell per column, and no other field of the matter`, () => {
      const t = withColumns(keys)
      const m = fullMatter()
      const cells = listCells(build({ m, t }))
      expect(cells).toHaveLength(keys.length)
      const printed = cells.join('\n')
      // The gate's own list for the same row names the same texts, which is what keeps the two from drifting apart.
      const gated = printedTexts(m, 'petition', t).filter((p) => p.place === 'List of dates, row 1').map((p) => p.text)
      for (const field of FIELDS) {
        expect(printed.includes(field.text), field.key).toBe(keys.includes(field.key))
        expect(gated.includes(field.text), field.key).toBe(keys.includes(field.key))
      }
    })
  }
})

// ---- the template's own lines inside a drafted section, against the real template and the real parts ------------
describe('buildCaseDocument: the wording the template sets around a drafted section', () => {
  it('sets the prayer lead between the heading and the reliefs', () => {
    expect(sectionTexts(build({ m: fullMatter(), d: realDeps() }), 'prayer'))
      .toEqual(['PRAYER', 'It is, therefore, most respectfully prayed that this Hon\'ble Court may be pleased to:', 'Invented prayer.'])
  })

  it('opens and signs the affidavit around its paragraph', () => {
    expect(sectionTexts(build({ m: fullMatter(), d: realDeps(), deponent: 'Zq Typed Deponent' }), 'affidavit'))
      .toEqual(['AFFIDAVIT', expect.stringMatching(/^I, Zq Typed Deponent, aged about _+ years, .* solemnly affirm and state as under:$/),
        'Invented affidavit paragraph.', 'DEPONENT'])
  })

  it('ends the printed verification with the signature, after the template lines it prints', () => {
    const texts = sectionTexts(build({ m: fullMatter(), d: realDeps() }), 'verification')
    expect(texts[0]).toContain('VERIFICATION')
    expect(texts).toContain('Invented verification paragraph.')
    expect(texts[texts.length - 1]).toBe('DEPONENT')
  })

  it('keeps the signature line with the last paragraph, the place and the date', () => {
    const doc = build({ m: fullMatter(), d: realDeps() })
    const verification = doc.sections.find((s) => s.sectionId === 'verification')
    const blocks = (verification?.blocks ?? []).flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? []
      : [b]))
    const at = blocks.findIndex((b) => b.runs.map((r) => r.text).join('') === 'Invented verification paragraph.')
    expect(at).toBeGreaterThanOrEqual(0)
    // From the last drafted paragraph through the date, every line keeps with the one after it; DEPONENT closes.
    expect(blocks.slice(at).map((b) => b.keepWithNext)).toEqual([true, true, true, false])
    expect(blocks[blocks.length - 1]?.runs.map((r) => r.text).join('')).toBe('DEPONENT')
    for (const [documentId, sectionId] of [['petition', 'affidavit'], ['stay', 'stay_affidavit']] as const) {
      const built = build({ m: fullMatter(), document: documentId, d: realDeps() })
      const sec = built.sections.find((s) => s.sectionId === sectionId)
      const ps = (sec?.blocks ?? []).flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b]))
      expect(ps[ps.length - 1]?.runs.map((r) => r.text).join(''), documentId).toBe('DEPONENT')
      expect(ps[ps.length - 1]?.keepWithNext, documentId).toBe(false)
      expect(ps[ps.length - 2]?.keepWithNext, documentId).toBe(true)
    }
  })

  it('sets no line around a stay affidavit with no paragraph of its own', () => {
    const m = fullMatter(); delete m.sections.stay_affidavit
    const doc = build({ m, document: 'stay', d: realDeps() })
    const texts = doc.sections.flatMap((s) => (s.sectionId === 'stay_affidavit' ? [s.blocks.length] : []))
    expect(texts).toEqual([])
    expect(doc.warnings.filter((w) => w.code === 'section_missing' && w.detail === 'stay_affidavit')).toHaveLength(1)
  })
})

// ---- point 1: the list of dates prints the rows the advocate confirmed, and says what it left out -----------------
// One rule, read by the writer and by every reader of printed texts: a row the model proposed and the advocate has not
// confirmed reaches no page, and a section with no confirmed row does not print at all.
describe('buildCaseDocument: the list of dates prints the rows the advocate confirmed', () => {
  // A row the model proposed carries the passage it was read from; a row the advocate typed carries none.
  const PROPOSED = 'Invented passage of the source.'
  const row = (id: string, dateText: string, status: ChronologyEntry['status'],
    quote: string | null = null): ChronologyEntry =>
    ({ id, date: null, dateText, event: `Invented event ${id}.`, factIds: [], annexureId: null, quote, status })
  const listCells = (doc: CaseDocument): string[] => {
    const section = doc.sections.find((x) => x.sectionId === 'list_of_dates')
    const table = section?.blocks.find((b) => b.kind === 'table')
    return table?.kind === 'table' ? table.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : ''))) : []
  }
  const leftOut = (doc: CaseDocument) => doc.warnings.filter((w) => w.code === 'dates_not_confirmed')

  it('leaves a row the model proposed out of the file, and says how many rows it left out', () => {
    const m = fullMatter({ chronology: [row('c1', '2 of Month, 2030', 'confirmed'),
      row('c2', '31 February 2031', 'proposed', PROPOSED)] })
    const doc = build({ m, d: realDeps() })
    const cells = listCells(doc)
    expect(cells).toContain('2 of Month, 2030')
    expect(cells).not.toContain('31 February 2031')
    expect(cells.join('\n')).not.toContain('Invented event c2.')
    expect(leftOut(doc)).toEqual([{ code: 'dates_not_confirmed', detail: '1' }])
  })

  it('says nothing when every row is confirmed', () => {
    const m = fullMatter({ chronology: [row('c1', '2 of Month, 2030', 'confirmed')] })
    const doc = build({ m, d: realDeps() })
    expect(listCells(doc)).toContain('2 of Month, 2030')
    expect(leftOut(doc)).toEqual([])
  })

  it('prints no list of dates at all when no row is confirmed, and still says how many were left out', () => {
    const m = fullMatter({ chronology: [row('c1', '2 of Month, 2030', 'proposed', PROPOSED),
      row('c2', '3 of Month, 2030', 'proposed', PROPOSED)] })
    const doc = build({ m, d: realDeps() })
    expect(doc.sections.some((s) => s.sectionId === 'list_of_dates')).toBe(false)
    expect(leftOut(doc)).toEqual([{ code: 'dates_not_confirmed', detail: '2' }])
  })

  it('keeps printing a row the advocate typed by hand, and one an older draft stored with no status', () => {
    // A row the panel adds is the advocate's own: it carries no passage from a source, so nothing holds it back, and
    // the file prints it before any confirmation. A row an older draft holds may carry no status at all, and a file
    // that printed it keeps printing it.
    const typed = row('c1', '2 of Month, 2030', 'proposed')
    const noStatus = { ...row('c2', '3 of Month, 2030', 'confirmed', PROPOSED) } as unknown as Record<string, unknown>
    delete noStatus.status
    const alsoNoStatus = { ...row('c3', '4 of Month, 2030', 'confirmed') } as unknown as Record<string, unknown>
    delete alsoNoStatus.status
    const doc = build({ m: fullMatter({ chronology: [typed, noStatus as unknown as ChronologyEntry,
      alsoNoStatus as unknown as ChronologyEntry] }), d: realDeps() })
    const cells = listCells(doc)
    expect(cells).toContain('2 of Month, 2030')
    expect(cells).toContain('3 of Month, 2030')
    expect(cells).toContain('4 of Month, 2030')
    expect(leftOut(doc)).toEqual([])
  })

  it('prints a proposed row as soon as the advocate confirms it', () => {
    const proposed = row('c2', '31 February 2031', 'proposed', PROPOSED)
    const before = build({ m: fullMatter({ chronology: [proposed] }), d: realDeps() })
    expect(before.sections.some((x) => x.sectionId === 'list_of_dates')).toBe(false)
    const after = build({ m: fullMatter({ chronology: [{ ...proposed, status: 'confirmed' }] }), d: realDeps() })
    expect(listCells(after)).toContain('31 February 2031')
    expect(leftOut(after)).toEqual([])
  })

  it('the gate reads exactly the rows the file prints', () => {
    const m = fullMatter({ chronology: [row('c1', '2 of Month, 2030', 'confirmed'),
      row('c2', '31 February 2031', 'proposed', PROPOSED)] })
    const read = printedTexts(m, 'petition', tpl()).filter((p) => p.section === 'List of dates')
    expect(read.map((p) => p.text)).toContain('2 of Month, 2030')
    expect(read.map((p) => p.text)).not.toContain('31 February 2031')
    expect(read.map((p) => p.text)).not.toContain('Invented event c2.')
  })
})

// ---- point 2: an old draft keeps the earlier cases it recorded, as references -------------------------------------
// The choice was never made, so the file states nothing about an earlier petition; the cases the record names still
// print, one to a line, as the build before the choice printed them.
describe('buildCaseDocument: the earlier cases an old draft recorded', () => {
  const REFS = ['Invented Writ Petition No. 701 of 2021', 'Invented Appeal No. 402 of 2022']

  it('prints the references when no choice was made, and still asks for the choice', () => {
    const m = fullMatter({ earlierProceedingRefs: [...REFS] })
    const doc = build({ m, d: realDeps() })
    expect(partTexts(doc, 'earlier_proceedings')).toEqual(REFS)
    expect(doc.warnings.filter((w) => w.code === 'earlier_petition_unset')).toEqual([{ code: 'earlier_petition_unset', detail: null }])
  })

  it('adds no sentence of its own: the template line for the opposite answer never prints', () => {
    const m = fullMatter({ earlierProceedingRefs: [...REFS] })
    const texts = partTexts(build({ m, d: realDeps() }), 'earlier_proceedings').join('\n')
    expect(texts).not.toContain('No earlier petition on this cause has been filed')
  })

  it('prints them as references, so the gate reads them too', () => {
    const m = fullMatter({ earlierProceedingRefs: [...REFS] })
    const read = printedTexts(m, 'petition', tpl()).filter((p) => p.section === 'Earlier proceedings')
    expect(read.map((p) => p.text)).toEqual(REFS)
    expect(read.map((p) => p.place)).toEqual(['Earlier proceedings, row 1', 'Earlier proceedings, row 2'])
  })

  it('states nothing at all when the choice contradicts the record', () => {
    const m = fullMatter({ earlierProceedingRefs: [...REFS], caseDetails: { earlierPetition: 'none_filed' } })
    const doc = build({ m, d: realDeps() })
    expect(partTexts(doc, 'earlier_proceedings')).toEqual([])
    expect(doc.warnings.filter((w) => w.code === 'earlier_petition_conflict')).toEqual([{ code: 'earlier_petition_conflict', detail: null }])
  })

  it('keeps printing the references and the written answer when the advocate declared one', () => {
    const m = fullMatter({ earlierProceedingRefs: [...REFS], caseDetails: { earlierPetition: 'filed' },
      interview: [{ key: 'earlier_proceedings', answer: 'Invented written answer.', notApplicable: false, answeredAt: NOW }] })
    expect(partTexts(build({ m, d: realDeps() }), 'earlier_proceedings')).toEqual([...REFS, 'Invented written answer.'])
  })

  // Decision: a sentence answer is not one of the fixed plain-no list, so with no choice the statement is not
  // declared; the new draft prints the written answer alone and the existing unset warning stands.
  it('prints the interview answer alone and warns unset when the choice is unset', () => {
    const m = fullMatter({ paperLayout: 2,
      interview: [{ key: 'earlier_proceedings',
        answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false, answeredAt: NOW }],
    })
    const doc = build({ m, d: realDeps() })
    expect(doc.warnings.filter((w) => w.code === 'earlier_petition_unset'))
      .toEqual([{ code: 'earlier_petition_unset', detail: null }])
    const texts = partTexts(doc, 'earlier_proceedings')
    expect(texts).toContain('The order has not been challenged in any earlier proceeding.')
    expect(texts.join('\n')).not.toContain('No earlier petition on this cause has been filed')
  })

  // Decision: none_filed with a written answer that is not itself a plain no is a conflict; neither line prints.
  it('prints neither line and warns a conflict for none_filed with a written sentence answer', () => {
    const m = fullMatter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [{ key: 'earlier_proceedings',
        answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false, answeredAt: NOW }] })
    const doc = build({ m, d: realDeps() })
    expect(doc.warnings.filter((w) => w.code === 'earlier_petition_conflict'))
      .toEqual([{ code: 'earlier_petition_conflict', detail: null }])
    expect(partTexts(doc, 'earlier_proceedings')).toEqual([])
  })

  // A plain no typed in the interview with no stored choice: the declaration prints as it did before the question
  // existed, the question stands open, and the bare no never prints as a paragraph, also after No to the question.
  it('prints the declaration and never a bare no for a typed plain no, until the advocate turns the declaration off', () => {
    const interview = [{ key: 'earlier_proceedings' as const, answer: 'No.', notApplicable: false, answeredAt: NOW }]
    const open = partTexts(build({ m: fullMatter({ paperLayout: 2, interview }), d: realDeps() }), 'earlier_proceedings')
    expect(open.join('\n')).toContain('No earlier petition on this cause has been filed')
    expect(open).not.toContain('No.')
    const off = partTexts(build({ m: fullMatter({ paperLayout: 2, interview,
      caseDetails: { earlierQuestionDismissed: 'No.' } }), d: realDeps() }), 'earlier_proceedings')
    expect(off.join('\n')).not.toContain('No earlier petition on this cause has been filed')
    expect(off).not.toContain('No.')
  })

  it('prints the none_filed declaration once for a stored none_filed choice, hiding the typed plain no', () => {
    const m = fullMatter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [{ key: 'earlier_proceedings', answer: 'No.', notApplicable: false, answeredAt: NOW }] })
    const texts = partTexts(build({ m, d: realDeps() }), 'earlier_proceedings')
    expect(texts.join('\n')).toContain('No earlier petition on this cause has been filed')
    expect(texts).not.toContain('No.')
  })

  it('prints no none_filed declaration when the written answer also says the order was challenged (answer: new draft only)', () => {
    const answerText = 'The order was challenged in Invented W.P. No. 9 of 2025, which was dismissed on 1 April 2025; it has not been challenged since.'
    for (const layout of [undefined, 2] as const) {
      const m = fullMatter({ ...(layout === undefined ? {} : { paperLayout: layout }),
        interview: [{ key: 'earlier_proceedings', answer: answerText, notApplicable: false, answeredAt: NOW }] })
      const doc = build({ m, d: realDeps() })
      expect(doc.warnings.filter((w) => w.code === 'earlier_petition_unset'))
        .toEqual([{ code: 'earlier_petition_unset', detail: null }])
      expect(doc.warnings.filter((w) => w.code === 'earlier_petition_conflict')).toEqual([])
      const texts = partTexts(doc, 'earlier_proceedings')
      // An old draft prints no answer with no choice made, as 1.57.0 did; a new draft prints it.
      if (layout === 2) expect(texts).toContain(answerText)
      else expect(texts).not.toContain(answerText)
      expect(texts.join('\n')).not.toContain('No earlier petition on this cause has been filed')
    }
  })

  it('keeps the recorded earlier case and the written no answer of an old draft (answer: new draft only)', () => {
    const answerText = 'The order has not been challenged in any earlier proceeding.'
    for (const layout of [undefined, 2] as const) {
      const m = fullMatter({ ...(layout === undefined ? {} : { paperLayout: layout }),
        earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'],
        interview: [{ key: 'earlier_proceedings', answer: answerText, notApplicable: false, answeredAt: NOW }] })
      const doc = build({ m, d: realDeps() })
      expect(doc.warnings.filter((w) => w.code === 'earlier_petition_unset'))
        .toEqual([{ code: 'earlier_petition_unset', detail: null }])
      expect(doc.warnings.filter((w) => w.code === 'earlier_petition_conflict')).toEqual([])
      expect(partTexts(doc, 'earlier_proceedings'))
        .toEqual(layout === 2 ? ['Invented W.P. No. 12 of 2024', answerText] : ['Invented W.P. No. 12 of 2024'])
    }
  })
})

// Decision: a date chosen in the calendar is kept in the file. The row prints the words written by hand when that box
// is filled, and otherwise the calendar date in the form this document writes the dates it makes itself; a row with
// neither prints a blank date.
describe('buildCaseDocument: the date a row of the list of dates prints', () => {
  const row = (date: ChronologyEntry['date'], dateText: string): ChronologyEntry =>
    ({ id: 'c1', date, dateText, event: 'Invented event.', factIds: [], annexureId: null, quote: null, status: 'confirmed' })
  const listCells = (doc: CaseDocument): string[] => {
    const section = doc.sections.find((x) => x.sectionId === 'list_of_dates')
    const table = section?.blocks.find((b) => b.kind === 'table')
    return table?.kind === 'table' ? table.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : ''))) : []
  }
  const dated = (entry: ChronologyEntry, dateStyle?: 'dmy_dot' | 'dmy_words' | 'dmy_slash',
    extra: Record<string, unknown> = {}): CaseDocument =>
    build({ m: fullMatter({
      chronology: [entry],
      ...(dateStyle === undefined ? {} : { [PAPER_CHOICES_KEY]: { dateStyle } }),
      ...extra,
    } as Partial<MatterBodyV1>), d: realDeps() })

  it('prints the date as written when it is filled, even when a different calendar date is also held', () => {
    const cells = listCells(dated(row('2030-01-09', '2 of Month, 2030'), 'dmy_words'))
    expect(cells).toContain('2 of Month, 2030')
    expect(cells).not.toContain('2 January 2030')
    expect(cells).not.toContain('2030-01-09')
  })

  it('prints the calendar date in the document date style when the date as written is empty', () => {
    expect(listCells(dated(row('2030-01-02', ''), 'dmy_words'))).toContain('2 January 2030')
    expect(listCells(dated(row('2030-01-02', ''), 'dmy_dot'))).toContain('02.01.2030')
    expect(listCells(dated(row('2030-01-02', ''), 'dmy_slash'))).toContain('02/01/2030')
  })

  it('prints a calendar date as 02.01.2030, never as it is stored, when the draft asks for no date style', () => {
    const cells = listCells(dated(row('2030-01-02', '')))
    expect(cells).toContain('02.01.2030')
    expect(cells).not.toContain('2030-01-02')
    expect(cells).not.toContain('2 January 2030')
  })

  it('prints a Hindi calendar date in Hindi words', () => {
    const cells = listCells(dated(row('2030-01-02', ''), 'dmy_words', { draftLanguage: 'hi' }))
    expect(cells).toContain('2 जनवरी 2030')
  })

  it('prints a blank date when neither box is filled, and the event still prints', () => {
    const cells = listCells(dated(row(null, ''), 'dmy_words'))
    expect(cells).toContain('Invented event.')
    expect(cells).not.toContain('2030-01-02')
  })

  it('reads the same calendar date in the printed texts the export checks read', () => {
    const m = fullMatter({ chronology: [row('2030-01-02', '')],
      [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_words' } } as Partial<MatterBodyV1>)
    const read = printedTexts(m, 'petition', tpl()).filter((p) => p.section === 'List of dates')
    expect(read.map((p) => p.text)).toContain('2 January 2030')
  })

  it('prints no list of dates and no blank row for a row left empty, alone or beside a dated row', () => {
    const proposed = { quote: null, status: 'proposed' } as const
    const empty = { id: 'c1', date: null, dateText: '', event: '', factIds: [], annexureId: null, ...proposed } as ChronologyEntry
    const alone = build({ m: fullMatter({ chronology: [empty] }), d: realDeps() })
    expect(alone.sections.some((x) => x.sectionId === 'list_of_dates')).toBe(false)
    const beside = build({ m: fullMatter({ chronology: [empty, row('2030-01-02', '')] }), d: realDeps() })
    const table = beside.sections.find((x) => x.sectionId === 'list_of_dates')?.blocks.find((b) => b.kind === 'table')
    expect(table?.kind === 'table' ? table.rows.length : -1).toBe(1)
    expect(listCells(beside)).toContain('02.01.2030')
  })
})
