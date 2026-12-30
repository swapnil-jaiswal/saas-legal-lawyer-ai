// party_side_missing, a missing sender/addressee detail and the injunction brief_facts section block only in a new
// draft; an old draft (no paperLayout mark) only warns for them, as 50aecd18 let it through. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { AnnexureReport, ExportGateInput, ExportGateItemId } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const definitionOf = (id: string) => ALL_DEFINITIONS.find((one) => one.id === id)!
const section = (sectionId: string) => ({ sectionId, status: 'approved' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text: `Invented text of ${sectionId}.`, factIds: [], basis: 'records' as const }] }] })

const complete = (id: string, layout: number | undefined): MatterBodyV1 => {
  const definition = definitionOf(id)
  const sections: MatterBodyV1['sections'] = {}
  for (const one of definition.sections) sections[one.key as keyof MatterBodyV1['sections']] = section(one.key)
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = question.kind === 'yes_no' ? true : 'Invented answer'
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) docAnswers.filed_under = 'Invented provision'
  return {
    ...emptyMatter(), entryMode: 'full_form', docTypeId: definition.id, ...(layout === undefined ? {} : { paperLayout: layout }),
    impugnedOrder: { text: 'Invented text.', date: '2026-01-01', authority: 'Invented Authority', reference: 'INV-1' },
    bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.',
    parties: [{ id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
    facts: [{ id: 'f-1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
    annexures: [{ id: 'an-1', label: 'Annexure A', description: 'Invented impugned order', date: null, attached: true, scanned: false, impugned: true }],
    sections, docAnswers, fieldValues: {}, dateValues: {},
  } as unknown as MatterBodyV1
}
const reportOf = (m: MatterBodyV1): AnnexureReport => ({ items: m.annexures.map((a) => ({ annexureId: a.id, label: a.label,
  status: 'attached' as const, referencedIn: [], query: null })), complete: true })
const gateOf = (matter: MatterBodyV1) => {
  const input: ExportGateInput = { matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: reportOf(matter), importPending: false, defects: [], documentId: matter.docTypeId ?? 'petition' }
  return exportGate(input)
}
const statusOf = (gate: ReturnType<typeof exportGate>, id: ExportGateItemId) => gate.items.find((one) => one.id === id)?.status

describe('checks added for new drafts block only there', () => {
  it('party_side_missing blocks a new draft and only warns an old one', () => {
    const matter = { ...complete('injunction_application', 2), parties: [] }
    expect(statusOf(gateOf(matter), 'party_side_missing')).toBe('block')
    const old = { ...complete('injunction_application', undefined), parties: [] }
    expect(statusOf(gateOf(old), 'party_side_missing')).toBe('warn')
  })

  it('the injunction brief_facts section blocks a new draft and only warns an old one', () => {
    const drop = (matter: MatterBodyV1): MatterBodyV1 => {
      const sections = { ...matter.sections }
      delete sections.brief_facts
      return { ...matter, sections }
    }
    expect(statusOf(gateOf(drop(complete('injunction_application', 2))), 'sections_missing')).toBe('block')
    expect(statusOf(gateOf(drop(complete('injunction_application', undefined))), 'sections_missing')).toBe('warn')
  })

  it('an old cheque notice does not warn the new demand-missing item, as 50aecd18 did not', () => {
    const matter = complete('notice_ni_138', undefined)
    ;(matter.docAnswers as Record<string, string | boolean>).cheque_amount = '50,000'
    const gate = gateOf(matter)
    expect(statusOf(gate, 'cheque_demand_missing')).toBeUndefined()
    expect(statusOf(gate, 'cheque_demand_unclear')).toBeUndefined()
    expect(statusOf(gate, 'cheque_demand_amount')).toBeDefined()
  })

  it('an old cheque notice still warns for a scale-word amount, as 50aecd18 did', () => {
    const matter = complete('notice_ni_138', undefined)
    ;(matter.docAnswers as Record<string, string | boolean>).cheque_amount = '5 lakh'
    const body = matter.sections.notice_body
    if (body !== undefined) body.revisions[0]!.paragraphs[0]!.text = 'Pay Rs. 5,00,000 within fifteen days.'
    const item = gateOf(matter).items.find((one) => one.id === 'cheque_demand_amount')
    expect(item?.status).toBe('warn')
    expect(item?.detail).toEqual(['Check the amount in the demand yourself'])
  })

  it('a section that blocked on 50aecd18 still blocks an old draft', () => {
    const drop = (matter: MatterBodyV1): MatterBodyV1 => {
      const sections = { ...matter.sections }
      delete sections.prima_facie_case
      return { ...matter, sections }
    }
    expect(statusOf(gateOf(drop(complete('injunction_application', undefined))), 'sections_missing')).toBe('block')
  })
})
