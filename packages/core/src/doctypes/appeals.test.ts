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
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { PartValues } from '../export'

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

  it('asks whether the appeal is late and suggests condonation only when the answer is yes', () => {
    for (const d of APPEAL_DEFINITIONS) {
      expect(d.questions.find((q) => q.key === 'appeal_late')).toEqual({
        key: 'appeal_late', label: 'Is the appeal filed after the limitation period?', interviewKey: null,
      })
    }
    const matter = (answer: string | null): MatterBodyV1 => ({
      kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
      interview: answer === null ? [] : [{ key: 'appeal_late' as never, answer, notApplicable: false,
        answeredAt: '2099-01-01T10:00:00.000Z' }],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    })
    expect(suggestedApplicationsFor('first_appeal', matter('Yes'))).toEqual(['condonation_application'])
    expect(suggestedApplicationsFor('first_appeal', matter('No'))).toEqual([])
    expect(suggestedApplicationsFor('first_appeal', matter(null))).toEqual([])
    expect(suggestedApplicationsFor('petition', matter('Yes'))).toEqual([])
  })

  it('prints the court fee where the appeal particulars print, and lists only one annexure for an appeal', () => {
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

    const ann = (id: string) => ({ id, label: `Annexure ${id}`, description: `Made-up ${id}`, date: null,
      attached: true, scanned: false })
    expect(listedAnnexures('first_appeal', [ann('a'), ann('b')]).map((a) => a.id)).toEqual(['a'])
    expect(listedAnnexures('petition', [ann('a'), ann('b')]).map((a) => a.id)).toEqual(['a', 'b'])
    expect(doc.warnings.some((w) => w.code === 'section_not_printed')).toBe(false)
  })
})
