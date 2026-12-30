// A new draft holding only its required fields: every paper type says in plain words what is still missing, in
// English and in Hindi, and every named piece is a label of that paper's own form (so the repair opens it).
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import { DETAIL_LABELS } from './printedTexts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { UI_CATALOGUE } from './i18n'
import { messageFor, messageIn } from './messages'
import type { AnnexureReport, ExportGateInput, ExportGateItem } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
type WithFields = DocTypeDefinition & { readonly fields?: readonly { key: string; label: string; required: boolean }[] }

// The sections every paper type must say, in its own words, when a new draft has no drafted text yet.
const EXPECTED_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  petition: ['Synopsis', 'Facts', 'Grounds', 'Prayer', 'Affidavit'],
  stay: ['Application for stay', 'Affidavit in support of the stay application'],
  misc_application: ['Application', 'Affidavit in support'],
  condonation_application: ['Application', 'Affidavit in support'],
  early_hearing_application: ['Application', 'Affidavit in support'],
  amendment_application: ['Application', 'Affidavit in support'],
  substitution_application: ['Application', 'Affidavit in support'],
  interim_relief_application: ['Application', 'Prayer', 'Affidavit in support'],
  injunction_application: ['Brief facts', 'Prima facie case', 'Balance of convenience', 'Irreparable injury',
    'Prayer', 'Affidavit in support'],
  notice_tpa_106: ['Subject of the notice', 'Body of the notice'],
  notice_ni_138: ['Subject of the notice', 'Body of the notice'],
  replication: ['Reply to the written statement'],
  rejoinder: ['Reply to the replication', 'Affidavit in support of the rejoinder'],
  evidence_affidavit: ['The deponent and their particulars', 'Statement of the deponent', 'Closing of the affidavit'],
  first_appeal: ['Facts', 'Grounds of appeal', 'Prayer'],
  second_appeal: ['Facts', 'Questions of law', 'Grounds of appeal', 'Prayer'],
  fafo: ['Facts', 'Grounds of appeal', 'Prayer'],
  special_appeal: ['Facts', 'Grounds of appeal', 'Prayer'],
  counter_affidavit: ['Preliminary submissions', 'Para-wise reply to the writ petition'],
  other_party_application: ['Application', 'Prayer', 'Affidavit in support'],
  interim_order_application: ['Application', 'Prayer', 'Affidavit in support'],
  criminal_application: ['Application', 'Prayer', 'Affidavit in support'],
  writ_rejoinder_affidavit: ['Para-wise reply to the counter affidavit'],
}

// Only the fields the definition marks required are filled; sections, parties, details, filed-under and annexures
// are left empty, as a new draft is before the advocate works on it.
const requiredOnlyMatter = (definition: WithFields): MatterBodyV1 => {
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = question.kind === 'yes_no' ? true : 'Invented answer'
  }
  const dateValues: Record<string, string> = {}
  for (const field of definition.dateFields) if (field.required) dateValues[field.key] = '2026-02-02'
  const fieldValues: Record<string, string> = {}
  for (const field of definition.fields ?? []) if (field.required) fieldValues[field.key] = 'Invented particular'
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, paperLayout: 2,
    impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' },
    parties: [], facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [],
    earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers, fieldValues, dateValues,
  }
}

const gateOf = (definition: WithFields): ReturnType<typeof exportGate> => {
  const matter = requiredOnlyMatter(definition)
  const report: AnnexureReport = { items: [], complete: true }
  const input: ExportGateInput = {
    matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: report, importPending: false, defects: [], documentId: definition.id,
  }
  return exportGate(input)
}
const item = (gate: ReturnType<typeof exportGate>, id: string): ExportGateItem | undefined =>
  gate.items.find((one) => one.id === id)
const slug = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const DEVANAGARI = /[\u0900-\u097F]/

describe('every paper type with only its required fields filled', () => {
  it('has a table row for every definition', () => {
    expect(Object.keys(EXPECTED_SECTIONS).sort()).toEqual(ALL_DEFINITIONS.map((one) => one.id).sort())
  })

  it('names every required section of every paper type in plain words, in English and in Hindi', () => {
    for (const definition of ALL_DEFINITIONS) {
      const expected = EXPECTED_SECTIONS[definition.id]
      const gate = gateOf(definition as WithFields)
      const sections = item(gate, 'sections_missing')
      expect(sections, definition.id).toBeDefined()
      expect(sections?.detail, definition.id).toEqual(expected)
      for (const title of expected ?? []) {
        expect(title, `${definition.id} ${title}`).not.toContain('_')
        const words = UI_CATALOGUE[`sections.title.${slug(title)}`]
        expect(words?.en, `${definition.id} ${title}`).toBe(title)
        expect(words?.hi, `${definition.id} ${title}`).toMatch(DEVANAGARI)
      }
      // The internal key is never the name the verdict gives the advocate.
      for (const section of definition.sections) {
        expect(sections?.detail, `${definition.id} ${section.key}`).not.toContain(section.key)
      }
    }
  })

  it('names every missing answer, date, particular and case detail of every paper type by its own form label', () => {
    for (const definition of ALL_DEFINITIONS) {
      const typed = definition as WithFields
      const gate = gateOf(typed)
      expect(gate.canExport, definition.id).toBe(false)
      expect(gate.blockedBy.length, definition.id).toBeGreaterThan(0)
      const detailLabels = new Set(DETAIL_LABELS.map((one) => one.label))
      const sides = new Set(typed.parties.map((one) => one.label.toLowerCase()))
      for (const entry of gate.items.filter((one) => one.status !== 'pass')) {
        expect(entry.detail.length > 0 || entry.id === 'cheque_demand_missing', `${definition.id} ${entry.id}`).toBe(true)
        for (const detail of entry.detail) {
          expect(detail.trim(), `${definition.id} ${entry.id}`).not.toBe('')
          expect(detail, `${definition.id} ${entry.id}`).not.toContain('_')
          if (entry.id === 'sections_missing') {
            expect(entry.detail, `${definition.id} ${entry.id}`).toEqual(EXPECTED_SECTIONS[definition.id])
          } else if (entry.id === 'required_answer_missing') {
            expect(definition.questions.map((q) => q.label), `${definition.id} ${detail}`).toContain(detail)
            const key = `doctype.question.${definition.id}.${definition.questions.find((q) => q.label === detail)?.key ?? ''}`
            const plain = `doctype.question.${definition.questions.find((q) => q.label === detail)?.key ?? ''}`
            const words = UI_CATALOGUE[key] ?? UI_CATALOGUE[plain]
            expect(words?.en, `${definition.id} ${detail}`).toBe(detail)
            expect(words?.hi, `${definition.id} ${detail}`).toMatch(DEVANAGARI)
          } else if (entry.id === 'required_date_missing' || entry.id === 'dates_not_printed') {
            expect(definition.dateFields.map((f) => f.label), `${definition.id} ${detail}`).toContain(detail)
            const field = definition.dateFields.find((f) => f.label === detail)
            const words = UI_CATALOGUE[`doctype.date.${field?.key ?? ''}`]
            expect(words?.en, `${definition.id} ${detail}`).toBe(detail)
            expect(words?.hi, `${definition.id} ${detail}`).toMatch(DEVANAGARI)
          } else if (entry.id === 'appeal_particulars') {
            expect((typed.fields ?? []).map((f) => f.label), `${definition.id} ${detail}`).toContain(detail)
          } else if (entry.id === 'details_missing') {
            const allowed = detailLabels.has(detail) || sides.has(detail)
              || ['petitioner', 'respondent', 'appellant', 'applicant', 'opposite party', 'plaintiff', 'defendant',
                'sender', 'addressee', 'revisionist'].includes(detail)
              || detail === 'sender address'
              || detail === 'addressee address' || detail === 'stay application number'
              || detail === 'deponent age' || detail === 'deponent parentage' || detail === 'deponent address'
              || /^\d+ part(?:y|ies) whose role is not printed$/.test(detail)
            expect(allowed, `${definition.id} details_missing: ${detail}`).toBe(true)
          } else if (entry.id === 'party_side_missing') {
            expect(detail, definition.id).toMatch(/^No .+ is named yet$/)
          } else if (entry.id === 'filed_under_missing') {
            expect(detail, definition.id).toBe('Filed under')
          } else if (entry.id === 'impugned_order_missing') {
            expect(detail, definition.id).toBe('Impugned order or decree')
          }
        }
      }
    }
  })

  it('gives every item it reports a plain message in English and in Hindi', () => {
    for (const definition of ALL_DEFINITIONS) {
      const gate = gateOf(definition as WithFields)
      for (const entry of gate.items.filter((one) => one.status !== 'pass')) {
        const english = messageFor(entry.id)
        const hindi = messageIn('hi', entry.id)
        expect(english, `${definition.id} ${entry.id}`).not.toMatch(/Something went wrong/)
        expect(hindi, `${definition.id} ${entry.id}`).not.toMatch(/कुछ गड़बड़ हुई/)
        expect(hindi, `${definition.id} ${entry.id}`).toMatch(DEVANAGARI)
        expect(hindi, `${definition.id} ${entry.id}`).not.toBe(english)
        expect(english, `${definition.id} ${entry.id}`).not.toBe(messageFor('gate_blocked'))
      }
    }
  })

  it('keeps the old draft wording as it was', () => {
    const petition = ALL_DEFINITIONS.find((one) => one.id === 'petition')
    const stay = ALL_DEFINITIONS.find((one) => one.id === 'stay')
    if (petition === undefined || stay === undefined) throw new Error('a v1 type is missing')
    for (const [definition, detail] of [[petition, ['synopsis', 'facts', 'grounds', 'prayer', 'affidavit']],
      [stay, ['stay_application', 'stay_affidavit']]] as const) {
      const old = requiredOnlyMatter(definition as WithFields)
      delete (old as { paperLayout?: unknown }).paperLayout
      const gate = exportGate({ matter: old, template: template(), unconfirmed: [],
        citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
        importPending: false, defects: [], documentId: definition.id } as ExportGateInput)
      expect(item(gate, 'sections_missing')?.detail, definition.id).toEqual(detail)
    }
  })
})
