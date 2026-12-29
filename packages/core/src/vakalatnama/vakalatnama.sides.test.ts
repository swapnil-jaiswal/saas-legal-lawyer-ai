import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { MatterBodyV1, Party } from '../matter'
import type { VakalatnamaFields } from './contract'
import { readVakalatnamaFields } from './fields'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const R1 = party('r1', 'respondent', 1, 'State of Invented Pradesh')
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}) => buildVakalatnama({ matter: m, document: 'petition', template,
  usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
  values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const openingOf = (doc: ReturnType<typeof build>): string => lines(doc).find((line) => line.startsWith('I, ')
  || line.startsWith('We, ') || line.startsWith('मैं, ') || line.startsWith('मेरे, ') || line.startsWith('हम, ')) ?? ''

describe('who starts ticked from counsel for', () => {
  it('ticks nobody when counsel for names a side the paper does not read', () => {
    for (const docTypeId of ['criminal_application', 'petition'] as const) {
      for (const counselFor of ['State', 'Government', 'CBI', 'Complainant', 'Prosecution', 'Invented Unknown']) {
        const m: MatterBodyV1 = { ...emptyMatter(), docTypeId, parties: [P1, R1], caseDetails: { counselFor } }
        expect(readVakalatnamaFields(m).clients, `${docTypeId} ${counselFor}`).toEqual([])
      }
    }
  })
})

describe('a non-applicant on an interim order application', () => {
  it('starts the respondent side ticked', () => {
    for (const counselFor of ['Non-applicant', 'non applicant', 'अनावेदक', 'Counsel for the Non-applicant']) {
      const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_order_application', parties: [
        party('p1', 'petitioner', 1, 'Invented Rohan'),
        party('p2', 'petitioner', 2, 'Invented Vaidehi'),
        party('r1', 'respondent', 1, 'State of Invented Pradesh'),
        party('pr1', 'proforma_respondent', 1, 'Invented Board')], caseDetails: { counselFor } }
      expect(readVakalatnamaFields(m).clients, counselFor).toEqual(['r1', 'pr1'])
    }
  })
})

describe('a party whose role was never chosen', () => {
  it('is not printed in the cause title', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), parties: [
      party('p1', 'petitioner', 1, 'Invented Unsure', { roleChosen: false }), R1] }
    expect(lines(build(m)).join('\n')).not.toContain('Invented Unsure')
  })
})

describe('the side in the opening sentence', () => {
  it('names a proforma respondent ticked alone as the proforma respondent', () => {
    const r2 = party('r2', 'proforma_respondent', 1, 'Invented Board')
    const doc = build({ ...emptyMatter(), parties: [P1, r2] }, { clients: ['r2'] })
    expect(openingOf(doc)).toContain('the proforma respondent in the above case')
  })
})
