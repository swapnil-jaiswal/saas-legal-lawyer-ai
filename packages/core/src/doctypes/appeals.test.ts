// Piece N-5-doctype-appeals. Fails today: APPEAL_DEFINITIONS is empty.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from '../doctype'
import type { MatterBodyV1 } from '../matter'
import { appealFieldsOf, appealParticularsView, suggestedAnnexuresFor, suggestedApplicationsFor,
  APPEAL_DEFINITIONS } from './appeals'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan, listedAnnexures } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { parseMatterBody } from '../matterOps'
import { doctypeWords } from '../i18n-areas/doctypes'
import { exportGate } from '../exportGate'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { AnnexureReport, PartValues } from '../export'

const KEY = /^[a-z][a-z0-9_]{0,39}$/
// The structural rules every definition keeps, checked here without the registry so this file stands alone.
const assertWellFormed = (d: DocTypeDefinition): void => {
  expect(d.kind).toBe('arzi-doctype')
  expect(d.version).toBe(1)
  expect(d.id).toMatch(KEY)
  expect(d.confirmed).toBe(false)
  expect(d.parent).toBeNull()
  const keys = d.sections.map((s) => s.key)
  expect(new Set(keys).size).toBe(keys.length)
  for (const k of keys) expect(k).toMatch(KEY)
  for (const s of d.sections) for (const c of s.contextFrom) expect(keys).toContain(c)
  for (const slot of d.layout) {
    if (slot.kind === 'model') {
      expect(keys).toContain(slot.section)
      expect(d.sections.find((s) => s.key === slot.section)?.source).toBe('model')
    }
    if (slot.kind === 'part' && slot.sectionId !== null) expect(keys).toContain(slot.sectionId)
  }
  // Every model section is printed somewhere.
  for (const s of d.sections.filter((x) => x.source === 'model')) {
    expect(d.layout.some((slot) => (slot.kind === 'model' && slot.section === s.key)
      || (slot.kind === 'part' && slot.sectionId === s.key))).toBe(true)
  }
  const roles = d.parties.map((p) => p.role)
  expect(new Set(roles).size).toBe(roles.length)
  const dates = d.dateFields.map((f) => f.key)
  expect(new Set(dates).size).toBe(dates.length)
  for (const k of Object.keys(d.numbering)) expect(keys).toContain(k)
  // Neutral placeholders: no period, no section of a statute as a number of days, no citation, no address.
  const text = JSON.stringify(d)
  expect(text).not.toMatch(/\bdays?\b/i)
  expect(text).not.toMatch(/\b(months?|years?)\b/i)
  expect(text).not.toMatch(/@|\bv\.\s|\bvs\.?\s|\bAIR\b|\bSCC\b/)
}
const sworn = (d: DocTypeDefinition): string[] => d.sections.filter((s) => s.sworn).map((s) => s.key)
const parts = (d: DocTypeDefinition): string[] => d.layout.flatMap((s) => (s.kind === 'part' ? [s.part] : []))

const byId = (id: string): DocTypeDefinition => {
  const d = APPEAL_DEFINITIONS.find((x) => x.id === id)
  if (!d) throw new Error(`no definition ${id}`)
  return d
}

describe('appeal definitions', () => {
  it('are the four appeals with their forums, in this order', () => {
    expect(APPEAL_DEFINITIONS.map((d) => [d.id, d.family, d.forum])).toEqual([
      ['first_appeal', 'appeal', 'appellate_court'],
      ['second_appeal', 'appeal', 'high_court'],
      ['fafo', 'appeal', 'appellate_court'],
      ['special_appeal', 'appeal', 'high_court'],
    ])
  })

  it('tells the advocate the file does not print the order or decree under appeal, in English and Hindi', () => {
    const asked = [
      ['first_appeal', 'decree_under_appeal'], ['second_appeal', 'decree_under_appeal'],
      ['fafo', 'order_under_appeal'], ['special_appeal', 'order_under_appeal'],
    ]
    for (const [id, key] of asked) {
      const question = byId(id ?? '').questions.find((q) => q.key === key)
      expect(question?.guidance, `${id} ${key}`).toMatch(/does not print/i)
      const word = doctypeWords[`doctype.guidance.${id}.${key}`]
      expect(word?.en, `${id} ${key}`).toMatch(/does not print/i)
      expect(word?.hi, `${id} ${key}`).toBeTruthy()
    }
  })

  it('are well formed placeholders with appellant and respondent', () => {
    for (const d of APPEAL_DEFINITIONS) {
      assertWellFormed(d)
      expect(d.parties).toEqual([{ role: 'petitioner', label: 'Appellant' }, { role: 'respondent', label: 'Respondent' }])
    }
  })

  it('print index, cause title and memo of parties first and the advocate block last; grounds are required', () => {
    for (const d of APPEAL_DEFINITIONS) {
      expect(parts(d).slice(0, 3)).toEqual(['index', 'cause_title', 'memo_of_parties'])
      expect(parts(d)[parts(d).length - 1]).toBe('advocate_block')
      expect(d.sections.find((s) => s.key === 'grounds_of_appeal')?.required).toBe(true)
      expect(d.numbering.grounds_of_appeal).toEqual({ group: 'grounds_of_appeal', style: 'arabic' })
      expect(parts(d)).not.toContain('stay_title')
    }
  })

  it('a second appeal also needs its questions of law, before the grounds', () => {
    const d = byId('second_appeal')
    const order = d.layout.flatMap((s) => (s.kind === 'model' ? [s.section] : []))
    expect(order.indexOf('questions_of_law')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('questions_of_law')).toBeLessThan(order.indexOf('grounds_of_appeal'))
    expect(d.sections.find((s) => s.key === 'questions_of_law')?.required).toBe(true)
    for (const id of ['first_appeal', 'fafo', 'special_appeal']) {
      expect(byId(id).sections.map((s) => s.key)).not.toContain('questions_of_law')
    }
  })

  it('show the dates of the decision and of the certified copy, with the limitation notice, and compute nothing', () => {
    expect(byId('first_appeal').dateFields.map((f) => [f.key, f.required])).toEqual([
      ['decree_date', true], ['copy_applied_date', false], ['copy_ready_date', false]])
    expect(byId('second_appeal').dateFields.map((f) => f.key)).toEqual(['decree_date', 'copy_applied_date', 'copy_ready_date'])
    expect(byId('fafo').dateFields.map((f) => f.key)).toEqual(['order_date', 'copy_applied_date', 'copy_ready_date'])
    expect(byId('special_appeal').dateFields.map((f) => f.key)).toEqual(['order_date', 'copy_applied_date', 'copy_ready_date'])
    for (const d of APPEAL_DEFINITIONS) expect(d.limitationCheck).toBe(true)
  })

  it('hold no sworn section (an affidavit for delay is a separate application)', () => {
    for (const d of APPEAL_DEFINITIONS) expect(sworn(d)).toEqual([])
  })

  it('state the court fee as a required field with its own label', () => {
    for (const d of APPEAL_DEFINITIONS) {
      const fee = appealFieldsOf(d.id).find((f) => f.key === 'court_fee')
      expect(fee).toEqual({ key: 'court_fee', label: 'Court fee paid on the memo of appeal', required: true })
    }
  })

  it('keep valuation, other proceedings and maintainability optional, never required', () => {
    for (const d of APPEAL_DEFINITIONS) {
      const fields = appealFieldsOf(d.id)
      for (const key of ['valuation', 'other_proceedings', 'maintainability']) {
        const field = fields.find((f) => f.key === key)
        expect(field, `${d.id}.${key}`).toBeDefined()
        expect(field?.required, `${d.id}.${key}`).toBe(false)
      }
    }
  })

  it('shows a required court fee as missing until it is typed, and prints the field label with its value', () => {
    const view = appealParticularsView('first_appeal', undefined)
    expect(view.missingRequired).toEqual(['court_fee'])
    const filled = appealParticularsView('first_appeal', { court_fee: 'Rs 5,000', valuation: 'Rs 1,00,000' })
    expect(filled.missingRequired).toEqual([])
    expect(filled.lines.map((line) => line.text)).toEqual([
      'Court fee paid on the memo of appeal: Rs 5,000', 'Valuation of the appeal: Rs 1,00,000',
    ])
  })

  it('suggests only the impugned order or decree as an annexure for an appeal', () => {
    for (const id of ['first_appeal', 'second_appeal']) {
      expect(suggestedAnnexuresFor(id)).toEqual([{ description: 'Impugned decree' }])
    }
    for (const id of ['fafo', 'special_appeal']) {
      expect(suggestedAnnexuresFor(id)).toEqual([{ description: 'Impugned order' }])
    }
  })

  it('asks whether the appeal is late as a yes/no document question and suggests condonation only when it is late', () => {
    // Decision: the question is answered in the document questions panel, not the interview, so it renders there as
    // a yes/no question and its answer is stored in docAnswers.
    for (const d of APPEAL_DEFINITIONS) {
      expect(d.questions.find((q) => q.key === 'appeal_late')).toEqual({
        key: 'appeal_late', label: 'Is the appeal filed after the limitation period?', interviewKey: null,
        kind: 'yes_no',
      })
    }
    const base: MatterBodyV1 = {
      kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docTypeId: 'first_appeal', interview: [],
    }
    const matter = (answer: string | null): MatterBodyV1 => ({
      ...base,
      interview: answer === null ? [] : [{ key: 'appeal_late', answer, notApplicable: false,
        answeredAt: '2099-01-01T10:00:00.000Z' }],
    })
    expect(suggestedApplicationsFor('first_appeal', matter('Yes'))).toEqual(['condonation_application'])
    expect(suggestedApplicationsFor('first_appeal', matter('No'))).toEqual([])
    expect(suggestedApplicationsFor('first_appeal', matter(null))).toEqual([])
    expect(suggestedApplicationsFor('petition', matter('Yes'))).toEqual([])
  })

  it('reads the appeal_late answer from docAnswers after parseMatterBody and suggests condonation only for a late appeal', () => {
    const base = {
      kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docTypeId: 'first_appeal', interview: [],
    } as Record<string, unknown>
    const read = (value: boolean | string) => {
      const r = parseMatterBody({ ...base, docAnswers: { appeal_late: value } })
      expect(r.ok, String(value)).toBe(true)
      return r.ok ? suggestedApplicationsFor('first_appeal', r.matter) : []
    }
    expect(read(true)).toEqual(['condonation_application'])
    expect(read(false)).toEqual([])
    expect(read('Yes, 40 days late')).toEqual(['condonation_application'])
    expect(read('No, in time')).toEqual([])
    const noAnswers = parseMatterBody({ ...base, docAnswers: { appeal_late: false } })
    expect(noAnswers.ok).toBe(true)
    if (noAnswers.ok) expect(suggestedApplicationsFor('petition', noAnswers.matter)).toEqual([])
  })

  it('reads a typed answer that begins with yes, and stores and reads it through parseMatterBody', () => {
    const stored = {
      kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docTypeId: 'first_appeal',
      interview: [{ key: 'appeal_late', answer: 'Yes, 40 days late', notApplicable: false,
        answeredAt: '2099-01-01T10:00:00.000Z' }],
    } as Record<string, unknown>
    const r = parseMatterBody(stored)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.matter.interview[0]?.key).toBe('appeal_late')
    expect(suggestedApplicationsFor('first_appeal', r.matter)).toEqual(['condonation_application'])
    const no = parseMatterBody({ ...stored, interview: [{ key: 'appeal_late', answer: 'No, in time',
      notApplicable: false, answeredAt: '2099-01-01T10:00:00.000Z' }] })
    expect(no.ok).toBe(true)
    if (no.ok) expect(suggestedApplicationsFor('first_appeal', no.matter)).toEqual([])
    for (const answer of ['yes', 'Yes.', 'Y', 'true', 'हाँ', 'Yes, 40 days late']) {
      const late = parseMatterBody({ ...stored, interview: [{ key: 'appeal_late', answer,
        notApplicable: false, answeredAt: '2099-01-01T10:00:00.000Z' }] })
      expect(late.ok, answer).toBe(true)
      if (late.ok) expect(suggestedApplicationsFor('first_appeal', late.matter), answer).toEqual(['condonation_application'])
    }
    for (const answer of ['no', 'not late', 'yesterday', '']) {
      const late = parseMatterBody({ ...stored, interview: [{ key: 'appeal_late', answer,
        notApplicable: false, answeredAt: '2099-01-01T10:00:00.000Z' }] })
      expect(late.ok, answer).toBe(true)
      if (late.ok) expect(suggestedApplicationsFor('first_appeal', late.matter), answer).toEqual([])
    }
  })

  it('blocks the export when the required court fee is missing, and passes once it is stated', () => {
    const base: MatterBodyV1 = {
      kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, facts: [], chronology: [], annexures: [],
      interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docTypeId: 'first_appeal',
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'No. 1',
        advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Appellant',
        deponent: 'Invented Person', place: 'Invented Town', date: '1 January 2099' },
      parties: [
        { id: 'p-1', role: 'petitioner', order: 1, name: 'Invented Appellant', aliases: [], description: '' },
        { id: 'p-2', role: 'respondent', order: 2, name: 'Invented Respondent', aliases: [], description: '' },
      ],
    }
    const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    const report: AnnexureReport = { items: [], complete: true }
    const gate = (fieldValues?: Record<string, string>) => exportGate({
      matter: { ...base, ...(fieldValues === undefined ? {} : { fieldValues }) } as MatterBodyV1,
      template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: report, importPending: false, defects: [], documentId: 'first_appeal',
    })
    const missing = gate(undefined)
    expect(missing.canExport).toBe(false)
    expect(missing.blockedBy).toContain('appeal_particulars')
    expect(missing.items.find((i) => i.id === 'appeal_particulars')?.detail)
      .toEqual(['Court fee paid on the memo of appeal'])
    const blank = gate({ court_fee: '   ' })
    expect(blank.canExport).toBe(false)
    const filled = gate({ court_fee: 'Rs 5,000' })
    expect(filled.blockedBy).not.toContain('appeal_particulars')
  })

  it('prints the court fee where the appeal particulars print, and lists every annexure', () => {
    const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
      kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
      interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docTypeId: 'first_appeal', fieldValues: { court_fee: 'Rs 5,000' }, ...over,
    })
    const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
    let n = 0
    const doc: CaseDocument = buildCaseDocument({
      matter: matter(), document: 'first_appeal', template: template(), usedFallback: false, unconfirmed: [],
      paperSize: 'A4', title: 'Invented draft', labels: new Map(), values, now: '2099-01-01T10:00:00.000Z',
      newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
    const text = doc.sections.flatMap((section) => section.blocks.flatMap((block) => (block.kind === 'paragraph'
      ? [block.runs.map((run) => run.text).join('')] : []))).join('\n')
    expect(text).toContain('Court fee paid on the memo of appeal: Rs 5,000')

    const ann = (id: string, description: string) => ({ id, label: `Annexure ${id}`, description, date: null,
      attached: true, scanned: false })
    const list = [ann('a', 'Made-up receipt'), ann('b', 'Impugned decree dated 1 January 2099'), ann('c', 'Impugned order')]
    // Decision (n21 review, Opus #4 / Sol #4): every annexure is listed. The advocate's tick, not the description,
    // names the impugned one, and it comes first; with no tick the list stays as entered.
    expect(listedAnnexures('first_appeal', list).map((a) => a.id)).toEqual(['a', 'b', 'c'])
    expect(listedAnnexures('fafo', [list[0]!, list[1]!, { ...list[2]!, impugned: true }]).map((a) => a.id)).toEqual(['c', 'a', 'b'])
    expect(listedAnnexures('petition', list).map((a) => a.id)).toEqual(['a', 'b', 'c'])
    expect(doc.warnings.some((w) => w.code === 'section_not_printed')).toBe(false)
  })
})
