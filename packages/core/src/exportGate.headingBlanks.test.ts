// A court paper whose cause-title heading would print a blank court line stops the download; a blank case number only
// warns because a new case has none. Notices print no cause title and are left as they were.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { ExportGateInput, ExportGateItem } from './export'
import type { MatterBodyV1, Party, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const section = (sectionId: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text: `Invented ${sectionId} text.`, factIds: [], basis: 'records' }] }],
})
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, address: 'Invented Address', ...(role === 'deponent'
    ? { age: '40', parentage: 'son of Invented Father' } : {}), aliases: [], description: '' })
const DETAILS = { court: 'Invented District Court', bench: 'Invented Bench', caseNumber: 'Invented No. 7 of 2031',
  advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
  deponent: 'Kavren Solwick', place: 'Invented Town', date: 'Invented date line' }

const matterFor = (id: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const definition = ALL_DEFINITIONS.find((one) => one.id === id) as DocTypeDefinition
  const sections: MatterBodyV1['sections'] = {}
  for (const one of definition.sections) sections[one.key as keyof MatterBodyV1['sections']] = section(one.key)
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = question.kind === 'yes_no' ? true : 'Invented answer'
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) docAnswers.filed_under = 'Section 1 of the Invented Act'
  const dateValues = Object.fromEntries(definition.dateFields.filter((field) => field.required)
    .map((field) => [field.key, '2026-11-20']))
  return {
    ...emptyMatter(), paperLayout: 2, docTypeId: id, draftLanguage: 'en',
    parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ],
    caseDetails: { ...DETAILS },
    sections, docAnswers, dateValues,
    ...over,
  } as MatterBodyV1
}

const gate = (id: string, m: MatterBodyV1, tpl: CourtTemplateV1 = template()) => {
  const input: ExportGateInput = {
    matter: { ...m, docTypeId: id }, template: tpl, unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: id,
  }
  return exportGate(input)
}
const detailsItem = (g: ReturnType<typeof exportGate>): ExportGateItem | undefined =>
  g.items.find((item) => item.id === 'details_missing')

describe('exportGate: a blank court line in the cause-title heading stops the download', () => {
  it('blocks a replication with empty Case details and names the court', () => {
    const g = gate('replication', matterFor('replication', { caseDetails: {} }))
    const details = detailsItem(g)
    expect(details?.status).toBe('block')
    expect(details?.detail).toContain('court')
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('details_missing')
  })

  it('only warns a replication whose court and bench are filled and whose case number is empty', () => {
    const g = gate('replication', matterFor('replication',
      { caseDetails: { court: DETAILS.court, bench: DETAILS.bench } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('case number')
    expect(details?.detail).not.toContain('court')
    expect(g.canExport).toBe(true)
  })

  it('leaves a section 138 notice as it was when Case details are empty', () => {
    const g = gate('notice_ni_138', matterFor('notice_ni_138', { caseDetails: {} }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail ?? []).not.toContain('court')
  })

  it('warns a writ petition whose court is filled and whose bench is empty, when the template drops the empty bench line', () => {
    const g = gate('petition', matterFor('petition', { caseDetails: { ...DETAILS, bench: '', earlierPetition: 'none_filed' } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('bench')
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('details_missing')
  })

  it('blocks a writ petition when the template line prints a blank bench beside words', () => {
    const tpl = template()
    tpl.causeTitle.courtLines = ['{{court}}', 'Bench: {{bench}}']
    const g = gate('petition', matterFor('petition', { caseDetails: { ...DETAILS, bench: '' } }), tpl)
    const details = detailsItem(g)
    expect(details?.status).toBe('block')
    expect(details?.detail).toContain('bench')
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('details_missing')
  })

  it('warns an interim order application whose court is filled and whose bench is empty', () => {
    const g = gate('interim_order_application',
      matterFor('interim_order_application', { caseDetails: { ...DETAILS, bench: '' } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('bench')
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('details_missing')
  })

  it('warns a Hindi writ petition whose court is filled and whose bench holds only an invisible mark', () => {
    const g = gate('petition', matterFor('petition',
      { draftLanguage: 'hi', caseDetails: { ...DETAILS, bench: '\u200B', earlierPetition: 'none_filed' } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('bench')
    expect(g.canExport).toBe(true)
  })

  it('warns a replication whose court is filled and whose bench is empty, when the template drops the empty bench line', () => {
    const g = gate('replication', matterFor('replication', { caseDetails: { ...DETAILS, bench: '' } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('bench')
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('details_missing')
  })

  it('warns a Hindi replication whose court is filled and whose bench holds only an invisible mark', () => {
    const g = gate('replication', matterFor('replication',
      { draftLanguage: 'hi', caseDetails: { ...DETAILS, bench: '\u200B' } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('bench')
    expect(g.canExport).toBe(true)
  })

  it('does not block a replication on the Delhi template whose bench is empty', () => {
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1
    const g = gate('replication', matterFor('replication', { caseDetails: { ...DETAILS, court: '', bench: '' } }), delhi)
    const details = detailsItem(g)
    expect(details?.status).not.toBe('block')
    expect(details?.detail ?? []).not.toContain('court')
    expect(details?.detail ?? []).not.toContain('bench')
    expect(g.blockedBy).not.toContain('details_missing')
  })

  it('only warns an old draft whose court is empty, though it names the court', () => {
    const old = gate('replication', matterFor('replication', { caseDetails: {}, paperLayout: undefined }))
    const details = detailsItem(old)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('court')
    expect(old.blockedBy).not.toContain('details_missing')
    expect(old.canExport).toBe(true)
  })

  it('passes a writ petition whose court is filled and whose case number is empty', () => {
    const { caseNumber: _unused, ...withoutNumber } = DETAILS
    const g = gate('petition', matterFor('petition', { caseDetails: { ...withoutNumber, earlierPetition: 'none_filed' } }))
    const details = detailsItem(g)
    expect(details?.status).toBe('warn')
    expect(details?.detail).toContain('case number')
    expect(details?.detail).not.toContain('court')
    expect(g.canExport).toBe(true)
  })
})
