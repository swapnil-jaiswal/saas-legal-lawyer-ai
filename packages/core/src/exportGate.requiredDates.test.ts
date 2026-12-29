// The dates a document type marks required are part of what the gate reads: an empty date that the paper cannot be
// filed without blocks the download, with a line naming the field; a date that is only useful warns instead.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import type { AnnexureReport, ExportGateInput, ExportGateItem, ExportGateItemId } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1
const para = (id: string): Paragraph => ({ id, text: `Invented text of ${id}.`, factIds: [], basis: 'records' })
const section = (sectionId: string, id: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [para(id)] }],
})

// Every question the definition marks required is answered, the typed particulars are filled, the impugned order is
// ticked and attached, and every section holds text: the only thing this file changes is a date.
const completeMatter = (definition: DocTypeDefinition, dateValues: Record<string, string>): MatterBodyV1 => {
  const sections: MatterBodyV1['sections'] = {}
  for (const one of definition.sections) sections[one.key as keyof MatterBodyV1['sections']] = section(one.key, `${one.key}-1`)
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = question.kind === 'yes_no' ? true : 'Invented answer'
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) docAnswers.filed_under = 'Invented provision'
  const fieldValues: Record<string, string> = {}
  for (const field of (definition as DocTypeDefinition & { fields?: readonly { key: string; required: boolean }[] }).fields ?? []) {
    if (field.required) fieldValues[field.key] = 'Invented particular'
  }
  const annexures: MatterBodyV1['annexures'] = [
    { id: 'an-1', label: 'Annexure A', description: 'Invented impugned order', date: null, attached: true, scanned: false, impugned: true },
  ]
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id,
    impugnedOrder: { text: 'Invented impugned order text.', date: '2026-01-01', authority: 'Invented Authority', reference: 'INV-1' },
    bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.', stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [{ id: 'f-1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [], annexures,
    interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'INV-1', advocateName: 'Invented Advocate',
      advocateEnrolment: 'ENR-1', counselFor: 'Invented side', deponent: 'Zorvan Quillfeather', place: 'Invented Place',
      date: 'Invented date line' },
    docAnswers, fieldValues, dateValues,
  }
}

const reportOf = (matter: MatterBodyV1): AnnexureReport => ({
  items: matter.annexures.map((annexure) => ({ annexureId: annexure.id, label: annexure.label, status: 'attached' as const,
    referencedIn: [], query: null })),
  complete: true,
})

const gateOf = (definition: DocTypeDefinition, dateValues: Record<string, string>) => {
  const matter = completeMatter(definition, dateValues)
  const input: ExportGateInput = {
    matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: reportOf(matter), importPending: false, defects: [], documentId: definition.id,
  }
  return exportGate(input)
}
const item = (gate: ReturnType<typeof exportGate>, id: ExportGateItemId): ExportGateItem | undefined =>
  gate.items.find((one) => one.id === id)

// The dates that are only useful: the paper is filed without them, so they warn rather than stop the download.
const USEFUL_ONLY: ReadonlySet<string> = new Set([
  'replication.reply_served_date', 'rejoinder.reply_served_date',
  'counter_affidavit.filing_date', 'writ_rejoinder_affidavit.filing_date',
])

const requiredDates = ALL_DEFINITIONS.flatMap((definition) => definition.dateFields
  .filter((field) => field.required)
  .map((field) => ({ definition, field })))

describe('exportGate: required dates', () => {
  it('passes every paper when all its required dates are filled', () => {
    for (const { definition } of requiredDates) {
      const values = Object.fromEntries(definition.dateFields.map((field) => [field.key, '2026-02-02']))
      expect(item(gateOf(definition, values), 'required_date_missing')?.status, definition.id).toBe('pass')
    }
  })

  it('blocks a paper that cannot be filed without its required date, naming that date', () => {
    for (const { definition, field } of requiredDates) {
      if (USEFUL_ONLY.has(`${definition.id}.${field.key}`)) continue
      const values = Object.fromEntries(definition.dateFields
        .filter((one) => one.key !== field.key).map((one) => [one.key, '2026-02-02']))
      const gate = gateOf(definition, values)
      expect(item(gate, 'required_date_missing'), `${definition.id}.${field.key}`).toEqual({
        id: 'required_date_missing', status: 'block', detail: [field.label],
      })
      expect(gate.canExport, `${definition.id}.${field.key}`).toBe(false)
      expect(gate.blockedBy, `${definition.id}.${field.key}`).toContain('required_date_missing')
    }
  })

  it('only warns for a date that is useful, and the paper still downloads', () => {
    for (const { definition, field } of requiredDates) {
      if (!USEFUL_ONLY.has(`${definition.id}.${field.key}`)) continue
      const values = Object.fromEntries(definition.dateFields
        .filter((one) => one.key !== field.key).map((one) => [one.key, '2026-02-02']))
      const gate = gateOf(definition, values)
      expect(item(gate, 'required_date_missing'), `${definition.id}.${field.key}`).toEqual({
        id: 'required_date_missing', status: 'warn', detail: [field.label],
      })
      expect(gate.canExport, `${definition.id}.${field.key}`).toBe(true)
      expect(gate.blockedBy, `${definition.id}.${field.key}`).not.toContain('required_date_missing')
    }
  })

  it('gives an old draft with no date values the same clear line, not a silent block', () => {
    const first = ALL_DEFINITIONS.find((one) => one.id === 'first_appeal')
    if (first === undefined) throw new Error('first_appeal is missing')
    const matter = completeMatter(first, {})
    delete (matter as { dateValues?: unknown }).dateValues
    const gate = exportGate({
      matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: reportOf(matter), importPending: false, defects: [], documentId: 'first_appeal',
    })
    expect(item(gate, 'required_date_missing')).toEqual({
      id: 'required_date_missing', status: 'block', detail: ['Date of the decree'],
    })
    expect(gate.canExport).toBe(false)
  })
})
