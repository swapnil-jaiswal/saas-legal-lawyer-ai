// A new draft with only its required fields filled: the detail labels of the blocked checks read in Hindi on the
// Check screen, never as bare English words, and the English screen keeps each label exactly as the gate reports it.
import { describe, expect, it } from 'vitest'
import { exportGate } from '@arzi/core/exportGate'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { AnnexureReport, ExportGateInput } from '@arzi/core/export'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { shownLabel } from './ExportChecks'

const hi = (key: string): string => translate('hi', key)
const en = (key: string): string => translate('en', key)
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
type WithFields = DocTypeDefinition & { readonly fields?: readonly { key: string; label: string; required: boolean }[] }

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
  const report: AnnexureReport = { items: [], complete: true }
  const input: ExportGateInput = {
    matter: requiredOnlyMatter(definition), template: template(), unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: report, importPending: false,
    defects: [], documentId: definition.id,
  }
  return exportGate(input)
}

const DEVANAGARI = /[\u0900-\u097F]/

describe('the detail labels of every required-fields-only draft', () => {
  it('names a side word, the filed-under provision and the impugned order in plain Hindi words', () => {
    expect(shownLabel('hi', hi, 'plaintiff')).toBe(hi('parties.side.plaintiff'))
    expect(shownLabel('hi', hi, 'defendant')).toBe(hi('parties.side.defendant'))
    expect(shownLabel('hi', hi, 'sender')).toBe(hi('parties.shown.sender'))
    expect(shownLabel('hi', hi, 'addressee')).toBe(hi('parties.shown.addressee'))
    expect(shownLabel('hi', hi, 'Filed under')).toBe('किसके अंतर्गत दायर')
    expect(shownLabel('hi', hi, 'Impugned order or decree')).toBe('आक्षेपित आदेश या डिक्री')
    // The English screen keeps every label exactly as the check reports it.
    for (const label of ['plaintiff', 'defendant', 'sender', 'addressee', 'Filed under', 'Impugned order or decree']) {
      expect(shownLabel('en', en, label), label).toBe(label)
    }
  })

  it('leaves no English detail label on the Hindi Check screen for any paper type', () => {
    for (const definition of ALL_DEFINITIONS) {
      const gate = gateOf(definition as WithFields)
      for (const entry of gate.items.filter((one) => one.status !== 'pass')) {
        if (entry.id !== 'details_missing' && entry.id !== 'filed_under_missing'
          && entry.id !== 'impugned_order_missing') continue
        for (const detail of entry.detail) {
          const shown = shownLabel('hi', hi, detail)
          expect(shown, `${definition.id} ${entry.id}: ${detail}`).toMatch(DEVANAGARI)
          expect(shown, `${definition.id} ${entry.id}: ${detail}`).not.toMatch(/[A-Za-z]/)
        }
      }
    }
  })
})
