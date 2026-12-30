// One rule for an old draft (no paperLayout 2): an item whose check did not exist or could not block on 50aecd18 only
// warns. For every definition, in English and in Hindi, three old drafts block nothing that 50aecd18 did not block.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { AnnexureReport, ExportGateInput, ExportGateItemId } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

// The items that could block a download on 50aecd18 (git show 50aecd18:packages/core/src/exportGate.ts).
const BLOCKING_ON_50AECD18: ReadonlySet<string> = new Set([
  'citations', 'sworn_basis', 'revision_missing', 'impugned_order_missing', 'appeal_particulars',
  'filed_under_missing', 'required_answer_missing', 'party_role_missing', 'sections_missing',
  'verification_missing', 'import_pending', 'doctype_unknown', 'template_invalid', 'refs_missing',
  'token_unknown', 'placeholder_left', 'register_undecided', 'register_redraft', 'register_unread',
])
// The blocking ids each old draft leaves, written as expected for this rule: none of the later checks stops it.
const EXPECTED_BLOCKING: Readonly<Record<string, readonly ExportGateItemId[]>> = {
  'complete': [],
  'without a second party': [],
  'with empty date fields': [],
}

const AT = '2099-01-01T00:00:00Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string): Paragraph => ({ id, text: `Invented text of ${id}.`, factIds: [], basis: 'records' })
const section = (sectionId: string, id: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [para(id)] }],
})
const oldDraftOf = (definition: DocTypeDefinition, lang: 'en' | 'hi', dateValues: Record<string, string>): MatterBodyV1 => {
  const sections: MatterBodyV1['sections'] = {}
  for (const one of definition.sections) sections[one.key as keyof MatterBodyV1['sections']] = section(one.key, `${one.key}-1`)
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = question.kind === 'yes_no' ? true : 'Invented answer'
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) docAnswers.filed_under = 'Invented provision'
  if (definition.id === 'notice_ni_138') docAnswers.cheque_amount = '50,000'
  const fieldValues: Record<string, string> = {}
  for (const field of (definition as DocTypeDefinition & { fields?: readonly { key: string; required: boolean }[] }).fields ?? []) {
    if (field.required) fieldValues[field.key] = 'Invented particular'
  }
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, draftLanguage: lang,
    impugnedOrder: { text: 'Invented impugned order text.', date: '2026-01-01', authority: 'Invented Authority', reference: 'INV-1' },
    bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.', stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [{ id: 'f-1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [], annexures: [
      { id: 'an-1', label: 'Annexure A', description: 'Invented impugned order', date: null, attached: true, scanned: false, impugned: true },
    ],
    interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'INV-1', advocateName: 'Invented Advocate',
      advocateEnrolment: 'ENR-1', counselFor: 'Invented side', deponent: 'Zorvan Quillfeather', place: 'Invented Place',
      date: 'Invented date line' },
    docAnswers, fieldValues, dateValues,
  } as unknown as MatterBodyV1
}
const reportOf = (matter: MatterBodyV1): AnnexureReport => ({
  items: matter.annexures.map((annexure) => ({ annexureId: annexure.id, label: annexure.label, status: 'attached' as const,
    referencedIn: [], query: null })),
  complete: true,
})
const gateOf = (matter: MatterBodyV1) => {
  const input: ExportGateInput = {
    matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: reportOf(matter), importPending: false, defects: [], documentId: matter.docTypeId ?? 'petition',
  }
  return exportGate(input)
}

describe('an old draft blocks no check added after 50aecd18', () => {
  it('leaves every definition, in English and in Hindi, a subset of the blocking ids of 50aecd18', () => {
    for (const expected of Object.values(EXPECTED_BLOCKING)) {
      for (const id of expected) expect(BLOCKING_ON_50AECD18.has(id), `${id} is not a blocking id of 50aecd18`).toBe(true)
    }
    for (const definition of ALL_DEFINITIONS) {
      for (const lang of ['en', 'hi'] as const) {
        const filled = Object.fromEntries(definition.dateFields.map((field) => [field.key, '2026-02-02']))
        const complete = oldDraftOf(definition, lang, filled)
        const noSecond = oldDraftOf(definition, lang, filled)
        noSecond.parties = noSecond.parties.filter((party) => party.role !== 'respondent')
        const drafts: [string, MatterBodyV1][] = [
          ['complete', complete],
          ['without a second party', noSecond],
          ['with empty date fields', oldDraftOf(definition, lang, {})],
        ]
        for (const [kind, matter] of drafts) {
          const blocked = gateOf(matter).blockedBy
          expect(blocked, `${definition.id} ${lang} ${kind}`).toEqual([...(EXPECTED_BLOCKING[kind] ?? [])])
          expect(blocked.filter((id) => !BLOCKING_ON_50AECD18.has(id)), `${definition.id} ${lang} ${kind}`).toEqual([])
        }
      }
    }
  })
})
