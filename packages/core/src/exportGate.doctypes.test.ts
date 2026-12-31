// The gate reads what each document type really prints: every type, its own layout, its own labels.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import { listsAnnexures } from './indexPlan'
import { suggestedAnnexuresFor } from './doctypes/appeals'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const PLAIN = 'See (2031) 4 ZQX 912 on this.'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: Object.fromEntries(ALL_DEFINITIONS.flatMap((definition) =>
    definition.sections.map((section) => [section.key, { group: `section:${section.key}`, style: 'arabic' }]))) } as CourtTemplateV1
const draft = (sectionId: string, text: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p`, text, factIds: [], basis: 'records' }] }] }) as SectionDraft
const matter = (over: Partial<MatterBodyV1>): MatterBodyV1 => ({ kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2,
  impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...over })
const gate = (documentId: string, over: Partial<MatterBodyV1>) => exportGate({ matter: matter(over), template,
  unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId } as ExportGateInput)
const status = (g: ReturnType<typeof gate>, id: string) => g.items.find((item) => item.id === id)

describe.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))('the gate for %s', (id, definition) => {
  const drafted = definition.layout.flatMap((slot) => (slot.kind === 'model' ? [slot.section] : []))

  it('blocks a citation that is on no list in every drafted section, and names the section', () => {
    expect(drafted.length).toBeGreaterThan(0)
    for (const key of drafted) {
      const title = definition.sections.find((section) => section.key === key)?.title
      expect(status(gate(id, { sections: { [key]: draft(key, PLAIN) } }), 'citations'))
        .toMatchObject({ status: 'block', detail: [`${title}, paragraph 1`] })
    }
  })

  it('reads the list of dates and the annexure rows exactly when the layout prints them', () => {
    const dates = definition.layout.some((slot) => slot.kind === 'list_of_dates')
    const index = definition.layout.some((slot) => slot.kind === 'part' && slot.part === 'index')
    const chronology: MatterBodyV1['chronology'] = [{ id: 'c1', date: null, dateText: 'made-up date', event: PLAIN,
      factIds: [], annexureId: null, quote: null, status: 'confirmed' }]
    // Decision (review r21): an appeal's index lists only its impugned order or decree, so its annexure is
    // described as one to be printed; a document of any other kind keeps the citation as the whole description.
    const suggested = suggestedAnnexuresFor(id)[0]?.description
    const description = suggested === undefined ? PLAIN : `${suggested}, ${PLAIN}`
    const annexures: MatterBodyV1['annexures'] = [{ id: 'x1', label: 'Made-up 1', description, date: null,
      attached: true, scanned: false }]
    expect(status(gate(id, { chronology }), 'citations')?.status).toBe(dates ? 'block' : 'pass')
    expect(status(gate(id, { annexures }), 'citations')?.status).toBe(index && listsAnnexures(id) ? 'block' : 'pass')
  })

  it('blocks a party token nobody explains and blocks a reference that prints as a blank', () => {
    const key = drafted[0] ?? ''
    const g = gate(id, { sections: { [key]: draft(key, '[[PARTY_987]] wrote, see paragraph {{para:gone}}.') } })
    expect(status(g, 'token_unknown')?.status).toBe('block')
    // Decision (gate-refs): a broken paragraph reference prints a blank line, so refs_missing blocks the file.
    expect(status(g, 'refs_missing')?.status).toBe('block')
  })
})

describe('the impugned order of an appeal', () => {
  it('blocks when a ticked impugned order has no copy attached in the report', () => {
    const annexures: MatterBodyV1['annexures'] = [{ id: 'an-1', label: 'Made-up 1', description: 'Made-up order',
      date: null, attached: true, scanned: false, impugned: true }]
    const report: AnnexureReport = { items: [{ annexureId: 'an-1', label: 'Made-up 1', status: 'not_attached',
      referencedIn: [], query: null }], complete: false }
    const g = exportGate({ matter: matter({ annexures }), template, unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: report,
      importPending: false, defects: [], documentId: 'first_appeal' } as ExportGateInput)
    expect(status(g, 'impugned_order_missing')).toEqual(
      { id: 'impugned_order_missing', status: 'block', detail: ['Impugned order or decree'] })
  })
})

describe('the blanks the gate names are blanks the file has', () => {
  const missing = (id: string) => status(gate(id, {}), 'details_missing')?.detail ?? []

  // A notice lays out no cause title and no affidavit: its file holds no line for a court or a party's name.
  it.each(['notice_tpa_106', 'notice_ni_138'])('names no cause title or deponent blank for %s', (id) => {
    expect(missing(id)).toEqual(['advocate name', 'advocate enrolment', 'counsel for', 'place', 'sender', 'addressee'])
  })

  // The filing side is named as the paper's own cause title names it.
  it.each([['first_appeal', 'appellant', 'respondent'], ['second_appeal', 'appellant', 'respondent'],
    ['fafo', 'appellant', 'respondent'], ['special_appeal', 'appellant', 'respondent']])('names no deponent for %s, whose file never prints the typed name', (id, filing, other) => {
    expect(missing(id)).not.toContain('deponent')
    expect(missing(id)).toEqual(expect.arrayContaining(['court', 'case number', filing, other]))
  })

  it('names the replication’s plaintiff and defendant blanks, not petitioner and respondent', () => {
    const blanks = missing('replication')
    expect(blanks).toEqual(expect.arrayContaining(['court', 'case number', 'plaintiff', 'defendant', 'deponent']))
    expect(blanks).not.toContain('petitioner')
    expect(blanks).not.toContain('respondent')
  })

  it.each(['petition', 'stay', 'misc_application', 'rejoinder', 'evidence_affidavit', 'criminal_application',
    'injunction_application', 'writ_rejoinder_affidavit', 'counter_affidavit', 'replication'])('still names the deponent for %s, which prints the deponent name', (id) => {
    expect(missing(id)).toContain('deponent')
  })
})
