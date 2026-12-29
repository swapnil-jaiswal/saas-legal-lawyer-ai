import { describe, expect, it, vi } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { formatSuitCourtAnswer } from './civilCourts'
import { BLANK_DETAIL } from './parts'
import { printedTexts } from './printedTexts'
import { validateDefinition } from './doctypeRegistry'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId, MatterBodyV1 } from './matter'
import type { CaseDocument, DocParagraph, DocTable } from './document'
import type { PartValues } from './export'
import type { ResolveExportRefsFn, BuildPartFn, BuildIndexPlanFn } from './signatures45'

// An invented definition with the table of particulars. It is added to the shipped list for this file only.
const probe = vi.hoisted(() => ({
  kind: 'arzi-doctype',
  version: 1,
  id: 'answers_probe',
  title: 'Invented answers paper',
  family: 'application',
  forum: 'high_court',
  confirmed: false,
  parent: null,
  parties: [],
  sections: [],
  layout: [
    { kind: 'part', part: 'cause_title', sectionId: null },
    { kind: 'answers_table' },
    { kind: 'part', part: 'advocate_block', sectionId: null },
  ],
  questions: [
    { key: 'sworn_by', label: 'Invented question one', interviewKey: null },
    { key: 'has_order', label: 'Invented question two', interviewKey: null, kind: 'yes_no' },
    { key: 'extra_line', label: 'Invented question three', interviewKey: null },
  ],
  dateFields: [],
  limitationCheck: false,
  numbering: {},
  titleHeading: true,
  answersTable: {
    rows: [
      { kind: 'heading', label: 'Invented heading', labelHi: 'आविष्कृत शीर्षक' },
      { kind: 'answer', question: 'sworn_by', label: 'Invented label one', labelHi: 'आविष्कृत लेबल एक' },
      { kind: 'answer', question: 'has_order', label: 'Invented label two', labelHi: 'आविष्कृत लेबल दो' },
      { kind: 'answer', question: 'extra_line', label: 'Invented label three', labelHi: 'आविष्कृत लेबल तीन' },
    ],
  },
}))

vi.mock('./doctypes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./doctypes')>()
  return { ...actual, ALL_DEFINITIONS: [...actual.ALL_DEFINITIONS, probe] }
})

const NOW = '2030-01-10T10:00:00.000Z'
const DOC = 'answers_probe' as DocumentId
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], sections: {},
  docAnswers: {
    sworn_by: '  Invented answer\nsecond line  ',
    has_order: true,
    extra_line: '',
  },
  ...over,
} as MatterBodyV1)

function deps() {
  let n = 0
  const newId = () => `id-${++n}`
  const refs = vi.fn<ResolveExportRefsFn>((text) => ({ text, missingRefs: [], citations: [], damaged: [] }))
  const part = vi.fn<BuildPartFn>((id, _ctx, nid) => ({
    blocks: [{ kind: 'paragraph', id: nid(), label: null, runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }],
      align: 'left', keepWithNext: false, bookmark: null } as DocParagraph],
    warnings: [],
  }))
  const indexPlan = vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }))
  return { refs, part, indexPlan, newId }
}

function build(m: MatterBodyV1): CaseDocument {
  const d = deps()
  return buildCaseDocument({
    matter: m, document: DOC, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented answers paper', labels: new Map(), values, now: NOW, newId: d.newId,
  }, { refs: d.refs, part: d.part, indexPlan: d.indexPlan })
}

const tableOf = (doc: CaseDocument): DocTable => {
  const block = doc.sections.flatMap((s) => [...s.blocks]).find((b): b is DocTable => b.kind === 'table')
  if (block === undefined) throw new Error('no table printed')
  return block
}
const cellText = (cell: DocTable['rows'][number]['cells'][number]): string =>
  'text' in cell.value ? cell.value.text : ''

describe('the table of particulars', () => {
  it('prints the cause title, the title and then the table, before the rest of the paper', () => {
    const doc = build(matter())
    const at = (test: (s: CaseDocument['sections'][number]) => boolean) => doc.sections.findIndex(test)
    const cause = at((s) => s.part === 'cause_title')
    const title = at((s) => s.blocks.some((b) => b.kind === 'heading'
      && 'runs' in b && b.runs.map((r) => r.text).join('') === 'Invented answers paper'))
    const table = at((s) => s.blocks.some((b) => b.kind === 'table'))
    const advocate = at((s) => s.part === 'advocate_block')
    expect(cause).toBeGreaterThanOrEqual(0)
    expect(title).toBe(cause + 1)
    expect(table).toBe(title + 1)
    expect(advocate).toBe(table + 1)
    expect(doc.sections[table]?.part).toBeNull()
    expect(doc.sections[table]?.sectionId).toBeNull()
  })

  it('prints two columns of 40 and 60 per cent, left aligned, with no header row', () => {
    const tbl = tableOf(build(matter()))
    expect(tbl.columns.map((c) => [c.widthPct, c.align])).toEqual([[40, 'left'], [60, 'left']])
    expect(tbl.rows.some((row) => row.header)).toBe(false)
  })

  it('prints a heading in bold with an empty second cell and each answer word for word', () => {
    const rows = tableOf(build(matter())).rows.map((row) => row.cells.map(cellText))
    expect(rows).toEqual([
      ['Invented heading', ''],
      ['Invented label one', 'Invented answer\nsecond line'],
      ['Invented label two', 'Yes'],
      ['Invented label three', BLANK_DETAIL],
    ])
    const heading = tableOf(build(matter())).rows[0]?.cells[0]
    expect(heading?.bold).toBe(true)
  })

  it('prints a chosen civil court in the cause title words, not its stored mark', () => {
    const answer = formatSuitCourtAnswer('district_judge', '3')
    expect(printedTexts(matter({ docAnswers: { ...matter().docAnswers, extra_line: answer } }), DOC, tpl())
      .filter((p) => p.place === 'Table of particulars').map((p) => p.text)).toContain('District Judge, Court No. 3')
  })

  it('prints a chosen civil court as its heading in the cause title text the checks read', () => {
    const answer = formatSuitCourtAnswer('district_judge', '3')
    const m = { ...matter(), docTypeId: 'injunction_application',
      docAnswers: { court: answer, suit_number: 'Original Suit No. 17 of 2031' } } as MatterBodyV1
    expect(printedTexts(m, 'injunction_application', tpl())
      .filter((p) => p.place === 'Cause title, court line').map((p) => p.text))
      .toContain('BEFORE THE COURT OF District Judge, Court No. 3')
  })

  it('prints a chosen civil court answer in the table as the court name and number, not its stored mark', () => {
    const doc = build(matter({ docAnswers: {
      sworn_by: '  Invented answer\nsecond line  ', has_order: true,
      extra_line: formatSuitCourtAnswer('district_judge', '3'),
    } }))
    const rows = tableOf(doc).rows.map((row) => row.cells.map(cellText))
    expect(rows).toContainEqual(['Invented label three', 'District Judge, Court No. 3'])
  })

  it('prints No for a no and the Hindi labels and yes word in a Hindi draft', () => {
    // translator: check
    const rows = tableOf(build(matter({ draftLanguage: 'hi', docAnswers: { has_order: false } }))).rows
      .map((row) => row.cells.map(cellText))
    expect(rows[0]?.[0]).toBe('आविष्कृत शीर्षक')
    expect(rows[1]?.[0]).toBe('आविष्कृत लेबल एक')
    expect(rows[2]?.[1]).toBe('नहीं')
  })

  it('lists each typed answer of the table once under its own place and no yes or no or blank', () => {
    const texts = printedTexts(matter(), DOC, tpl()).filter((p) => p.place === 'Table of particulars')
    expect(texts.map((p) => p.text)).toEqual(['  Invented answer\nsecond line  '])
  })

  it('accepts the invented definition', () => {
    expect(validateDefinition(probe).ok).toBe(true)
  })

  it('rejects a table with no slot, a slot with no table and a second slot', () => {
    const noTable = structuredClone(probe) as Record<string, unknown>
    delete noTable.answersTable
    expect(validateDefinition(noTable)).toMatchObject({ ok: false, errors: ['invalid doctype: layout (no answers table)'] })

    const noSlot = structuredClone(probe) as Record<string, unknown>
    noSlot.layout = (probe.layout as unknown[]).filter((s) => (s as { kind: string }).kind !== 'answers_table')
    expect(validateDefinition(noSlot)).toMatchObject({ ok: false, errors: ['invalid doctype: answersTable (no answers slot)'] })

    const twoSlots = structuredClone(probe) as Record<string, unknown>
    twoSlots.layout = [...(probe.layout as unknown[]), { kind: 'answers_table' }]
    expect(validateDefinition(twoSlots)).toMatchObject({ ok: false, errors: ['invalid doctype: layout.3 (repeated slot)'] })
  })

  it('rejects an answer that names no question of the definition and a table with no rows', () => {
    const unknown = structuredClone(probe) as { answersTable: { rows: unknown[] } }
    unknown.answersTable.rows.push({ kind: 'answer', question: 'nope', label: 'Invented', labelHi: 'आविष्कृत' })
    expect(validateDefinition(unknown)).toMatchObject({ ok: false,
      errors: ['invalid doctype: answersTable.rows.4.question (unknown question)'] })

    const empty = structuredClone(probe) as { answersTable: { rows: unknown[] } }
    empty.answersTable.rows = []
    expect(validateDefinition(empty)).toMatchObject({ ok: false,
      errors: ['invalid doctype: answersTable.rows (needs 1 to 40 rows)'] })
  })
})
