// The dates a document type marks required are part of what the gate reads: a fact date that the paper cannot be
// filed without blocks the download, with a line naming the field; a date the paper makes itself only warns and the
// Word file prints a line to fill in by hand. Every type with dateFields is read in English and in Hindi.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS, REQUIRED_DATE_KINDS, requiredDateKind } from './doctypes'
import { UI_CATALOGUE } from './i18n'
import { buildCaseDocument } from './buildDocument'
import { emptyMatter } from './matterOps'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { languageSettingsFor } from './draftLanguage'
import { COURT_TEMPLATE_DATA } from './templateData'
import { buildDocxParts } from '../../../apps/web/src/export/docxXml'
import type { AnnexureReport, ExportGateInput, ExportGateItem, ExportGateItemId, PartValues } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string): Paragraph => ({ id, text: `Invented text of ${id}.`, factIds: [], basis: 'records' })
const section = (sectionId: string, id: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [para(id)] }],
})

// Every question the definition marks required is answered, the typed particulars are filled, the impugned order is
// ticked and attached, and every section holds text: the only thing this file changes is a date.
const DEMAND_TEXT = ' You are hereby called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.'
const completeMatter = (definition: DocTypeDefinition, dateValues: Record<string, string>,
  lang: 'en' | 'hi' = 'en'): MatterBodyV1 => {
  const sections: MatterBodyV1['sections'] = {}
  for (const one of definition.sections) {
    const base = section(one.key, `${one.key}-1`)
    sections[one.key as keyof MatterBodyV1['sections']] = definition.id === 'notice_ni_138' && one.key === 'notice_body'
      ? { ...base, revisions: base.revisions.map((rev) => ({ ...rev, paragraphs: rev.paragraphs.map((p) => ({
        ...p, text: p.text + DEMAND_TEXT })) })) }
      : base
  }
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = question.kind === 'yes_no' ? true : 'Invented answer'
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) docAnswers.filed_under = 'Invented provision'
  if (definition.id === 'notice_ni_138') {
    docAnswers.cheque_amount = '50,000'
    sections.notice_body = { ...section('notice_body', 'notice_body-1'),
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'notice_body-1', basis: 'records', factIds: [],
          text: 'Invented text of notice_body-1. You are hereby called upon to pay Rs. 50,000 within 15 days of receipt of this notice.' }] }] }
  }
  const fieldValues: Record<string, string> = {}
  for (const field of (definition as DocTypeDefinition & { fields?: readonly { key: string; required: boolean }[] }).fields ?? []) {
    if (field.required) fieldValues[field.key] = 'Invented particular'
  }
  const annexures: MatterBodyV1['annexures'] = [
    { id: 'an-1', label: 'Annexure A', description: 'Invented impugned order', date: null, attached: true, scanned: false, impugned: true },
  ]
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, paperLayout: 2,
    draftLanguage: lang,
    impugnedOrder: { text: 'Invented impugned order text.', date: '2026-01-01', authority: 'Invented Authority', reference: 'INV-1' },
    bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.', stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two', aliases: [], description: '' },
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

const gateOfMatter = (matter: MatterBodyV1, document: string) => {
  const input: ExportGateInput = {
    matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: reportOf(matter), importPending: false, defects: [], documentId: document,
  }
  return exportGate(input)
}
const gateOf = (definition: DocTypeDefinition, dateValues: Record<string, string>) =>
  gateOfMatter(completeMatter(definition, dateValues), definition.id)
const item = (gate: ReturnType<typeof exportGate>, id: ExportGateItemId): ExportGateItem | undefined =>
  gate.items.find((one) => one.id === id)

const VALUES: PartValues = {
  advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow',
  date: '2030-01-10', caseNumber: 'Writ Petition No. 7 of 2031', deponent: 'Mirel Tandakar',
}
const buildWordText = (definition: DocTypeDefinition, matter: MatterBodyV1): string => {
  const t = template()
  let n = 0
  const doc = buildCaseDocument({
    matter, document: definition.id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(matter, definition.id, t.numbering), values: VALUES,
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const parts = buildDocxParts(doc, t, languageSettingsFor(matter))
  const xml = parts.get('word/document.xml') ?? ''
  return [...xml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((match) => match[1] ?? '').join('')
}
const builtLines = (definition: DocTypeDefinition, matter: MatterBodyV1): string[] => {
  const t = template()
  let n = 0
  const doc: CaseDocument = buildCaseDocument({
    matter, document: definition.id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(matter, definition.id, t.numbering), values: VALUES,
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const textOf = (block: DocBlock): string[] => block.kind === 'pageBreak' ? []
    : block.kind === 'table' ? []
    : [block.runs.map((run) => run.text).join('')]
  return doc.sections.flatMap((one) => one.blocks.flatMap(textOf))
}

const noticeLines = (docTypeId: string, dateValues: Record<string, string>, lang: 'en' | 'hi',
  caseDate = ''): string[] => {
  const t = template()
  let n = 0
  const matter: MatterBodyV1 = {
    ...emptyMatter(), docTypeId, dateValues, draftLanguage: lang, paperLayout: 2,
    ...(caseDate === '' ? {} : { caseDetails: { date: caseDate } }),
  }
  const doc: CaseDocument = buildCaseDocument({
    matter, document: docTypeId, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented notice', labels: paragraphLabels(matter, docTypeId, t.numbering),
    values: { advocateName: 'Adv. Zorvan', advocateEnrolment: 'ENR-1', place: 'Lucknow', date: null, caseNumber: null,
      deponent: null },
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const textOf = (block: DocBlock): string[] => block.kind === 'pageBreak' ? []
    : block.kind === 'table' ? []
    : [block.runs.map((run) => run.text).join('')]
  return doc.sections.flatMap((one) => one.blocks.flatMap(textOf))
}
const dateLines = (lines: readonly string[]): string[] =>
  lines.filter((line) => /^(?:Date|Dated|दिनांक)\s*:/.test(line.trim()))

const requiredDates = ALL_DEFINITIONS.flatMap((definition) => definition.dateFields
  .filter((field) => field.required)
  .map((field) => ({ definition, field })))
const withDateFields = ALL_DEFINITIONS.filter((definition) => definition.dateFields.length > 0)
const paperField = (definition: DocTypeDefinition) => definition.dateFields
  .find((field) => field.required && requiredDateKind(definition.id, field.key) === 'paper')

describe('exportGate: required dates', () => {
  it('names every required date field in the one kind table next to the definitions', () => {
    const withRequired = ALL_DEFINITIONS.filter((definition) => definition.dateFields.some((field) => field.required))
    expect([...Object.keys(REQUIRED_DATE_KINDS)].sort()).toEqual(withRequired.map((definition) => definition.id).sort())
    for (const definition of withRequired) {
      const table = REQUIRED_DATE_KINDS[definition.id] ?? {}
      const keys = definition.dateFields.filter((field) => field.required).map((field) => field.key).sort()
      expect(Object.keys(table).sort(), definition.id).toEqual(keys)
      for (const key of keys) {
        expect(['fact', 'paper'], `${definition.id}.${key}`).toContain(table[key])
      }
    }
    expect(requiredDateKind('notice_tpa_106', 'notice_date')).toBe('paper')
    expect(requiredDateKind('notice_ni_138', 'notice_date')).toBe('paper')
    expect(requiredDateKind('notice_ni_138', 'cheque_date')).toBe('fact')
    expect(requiredDateKind('notice_ni_138', 'return_memo_date')).toBe('fact')
    expect(requiredDateKind('writ_rejoinder_affidavit', 'filing_date')).toBe('fact')
    expect(requiredDateKind('interim_order_application', 'interim_order_date')).toBe('fact')
  })

  it('names every required date field in the advocate words, in English and in Hindi', () => {
    for (const { definition, field } of requiredDates) {
      const words = UI_CATALOGUE[`doctype.date.${field.key}`]
      expect(words?.en, `${definition.id}.${field.key}`).toBe(field.label)
      expect(words?.hi, `${definition.id}.${field.key}`).toBeTruthy()
    }
  })

  it('passes every paper when all its required dates are filled', () => {
    for (const { definition } of requiredDates) {
      const values = Object.fromEntries(definition.dateFields.map((field) => [field.key, '2026-02-02']))
      expect(item(gateOf(definition, values), 'required_date_missing')?.status, definition.id).toBe('pass')
    }
  })

  it('blocks every fact date left empty and names it', () => {
    for (const { definition, field } of requiredDates) {
      if (requiredDateKind(definition.id, field.key) !== 'fact') continue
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

  it('blocks a notice left empty and only warns for every other paper date left empty', () => {
    for (const { definition, field } of requiredDates) {
      if (requiredDateKind(definition.id, field.key) !== 'paper') continue
      const values = Object.fromEntries(definition.dateFields
        .filter((one) => one.key !== field.key).map((one) => [one.key, '2026-02-02']))
      const gate = gateOf(definition, values)
      if (definition.family === 'notice') {
        expect(item(gate, 'required_date_missing'), `${definition.id}.${field.key}`).toEqual({
          id: 'required_date_missing', status: 'block', detail: [field.label],
        })
        expect(gate.canExport, `${definition.id}.${field.key}`).toBe(false)
        expect(gate.blockedBy, `${definition.id}.${field.key}`).toContain('required_date_missing')
        continue
      }
      expect(item(gate, 'required_date_missing'), `${definition.id}.${field.key}`).toEqual({
        id: 'required_date_missing', status: 'warn', detail: [field.label],
      })
      expect(gate.canExport, `${definition.id}.${field.key}`).toBe(true)
      expect(gate.blockedBy, `${definition.id}.${field.key}`).not.toContain('required_date_missing')
    }
  })

  it('reads every type with dateFields in the gate and the Word text, in English and in Hindi', () => {
    for (const definition of withDateFields) {
      const filled = Object.fromEntries(definition.dateFields.map((field) => [field.key, '2026-02-02']))
      for (const lang of ['en', 'hi'] as const) {
        const complete = completeMatter(definition, filled, lang)
        expect(item(gateOfMatter(complete, definition.id), 'required_date_missing')?.status,
          `${definition.id} ${lang} filled`).toBe('pass')
        const completeText = buildWordText(definition, complete)
        expect(completeText, `${definition.id} ${lang} text kept`).toContain('Invented text of')

        const paper = paperField(definition)
        if (paper !== undefined) {
          const missing = { ...filled }
          delete missing[paper.key]
          const matter = completeMatter(definition, missing, lang)
          const gate = gateOfMatter(matter, definition.id)
          if (definition.family === 'notice') {
            expect(item(gate, 'required_date_missing'), `${definition.id} ${lang} paper`).toEqual({
              id: 'required_date_missing', status: 'block', detail: [paper.label],
            })
            expect(gate.canExport, `${definition.id} ${lang} paper`).toBe(false)
          } else {
            expect(item(gate, 'required_date_missing'), `${definition.id} ${lang} paper`).toEqual({
              id: 'required_date_missing', status: 'warn', detail: [paper.label],
            })
            expect(gate.canExport, `${definition.id} ${lang} paper`).toBe(true)
          }
          const word = buildWordText(definition, matter)
          expect(word, `${definition.id} ${lang} date line`).toContain(lang === 'hi' ? 'दिनांक: ________' : 'Dated: ________')
          expect(word, `${definition.id} ${lang} text kept`).toContain('Invented text of')
        } else {
          const fact = definition.dateFields.find((field) => field.required)
          if (fact === undefined) continue
          const missing = { ...filled }
          delete missing[fact.key]
          const matter = completeMatter(definition, missing, lang)
          const gate = gateOfMatter(matter, definition.id)
          expect(item(gate, 'required_date_missing')?.status, `${definition.id} ${lang} fact`).toBe('block')
          expect(gate.canExport, `${definition.id} ${lang} fact`).toBe(false)
          const lines = builtLines(definition, matter)
          expect(lines.some((line) => line.includes('Invented text of')), `${definition.id} ${lang} text kept`).toBe(true)
          expect(lines.some((line) => line.includes('Dated: ________') || line.includes('दिनांक: ________')),
            `${definition.id} ${lang} no blank date line for a fact date`).toBe(false)
        }
      }
    }
  })

  it('gives an old draft at most a warning for a required date, never a block', () => {
    const first = ALL_DEFINITIONS.find((one) => one.id === 'first_appeal')
    const tpa = ALL_DEFINITIONS.find((one) => one.id === 'notice_tpa_106')
    const ni = ALL_DEFINITIONS.find((one) => one.id === 'notice_ni_138')
    if (first === undefined || tpa === undefined || ni === undefined) throw new Error('a required type is missing')
    const oldMatter = (definition: DocTypeDefinition): MatterBodyV1 => {
      const matter = completeMatter(definition, {})
      delete (matter as { paperLayout?: unknown }).paperLayout
      delete (matter as { dateValues?: unknown }).dateValues
      return matter
    }
    const firstMatter = oldMatter(first)
    const firstGate = gateOfMatter(firstMatter, 'first_appeal')
    expect(item(firstGate, 'required_date_missing')).toEqual({
      id: 'required_date_missing', status: 'warn', detail: ['Date of the decree'],
    })
    expect(firstGate.blockedBy).not.toContain('required_date_missing')
    expect(builtLines(first, firstMatter).some((line) => line.includes('Invented text of'))).toBe(true)

    const tpaMatter = oldMatter(tpa)
    const tpaGate = gateOfMatter(tpaMatter, 'notice_tpa_106')
    expect(item(tpaGate, 'required_date_missing')).toEqual({
      id: 'required_date_missing', status: 'warn', detail: ['Date of the notice'],
    })
    expect(tpaGate.canExport).toBe(true)
    // An old draft prints no app opening: the dated line is the signature block's own, as the old build printed it.
    expect(builtLines(tpa, tpaMatter).some((line) => line.includes('Dated: ________'))).toBe(false)
    expect(buildWordText(tpa, tpaMatter)).toContain('Invented text of')

    const niMatter = oldMatter(ni)
    const niGate = gateOfMatter(niMatter, 'notice_ni_138')
    const niItem = item(niGate, 'required_date_missing')
    expect(niItem?.status).toBe('warn')
    expect(niItem?.detail).toEqual(expect.arrayContaining(['Date on the cheque', "Date of the bank's return memo"]))
    expect(niGate.blockedBy).not.toContain('required_date_missing')
  })

  it.each([['en', 'Dated: ________', 'Dated: 10 January 2030'], ['hi', 'दिनांक: ________', 'दिनांक: 10 जनवरी 2030']] as const)(
    'prints one hand-fill date line for a notice with no notice date, in %s', (lang, expected, dated) => {
      const lines = noticeLines('notice_tpa_106', {}, lang)
      expect(dateLines(lines)).toEqual([expected])
      // A signature date in caseDetails is not the notice date: the line stays the blank.
      const withSignature = noticeLines('notice_tpa_106', {}, lang, '2030-01-10')
      expect(dateLines(withSignature)).toEqual([expected])
      const typed = noticeLines('notice_tpa_106', { notice_date: '2030-01-10' }, lang)
      expect(dateLines(typed)).toEqual([dated])
    });

  it.each([['en', 'Dated: 1 December 2026'], ['hi', 'दिनांक: 1 दिसंबर 2026']] as const)(
    'prints the typed notice date in the date line, in %s', (lang, expected) => {
      const lines = noticeLines('notice_tpa_106', { notice_date: '2026-12-01' }, lang)
      expect(dateLines(lines)).toEqual([expected])
      const matter = completeMatter(
        ALL_DEFINITIONS.find((one) => one.id === 'notice_tpa_106') as DocTypeDefinition,
        { notice_date: '2026-12-01' }, lang)
      const gate = gateOfMatter(matter, 'notice_tpa_106')
      expect(item(gate, 'required_date_missing')?.status).toBe('pass')
      expect(item(gate, 'dates_not_printed')?.detail).not.toContain('Date of the notice')
    })
})
