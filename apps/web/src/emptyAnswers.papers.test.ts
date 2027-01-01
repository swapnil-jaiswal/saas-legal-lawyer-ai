// Every paper type with all optional answers left empty: the export gate passes on the needed fields, the Word file
// carries no placeholder word, doubled space, stray comma or bare heading, and the gate stops on needed blanks.
// Invented names, dates and sentences only.
import { withChequeDemandConfirmed } from '@arzi/core/chequeSum'
import { describe, expect, it } from 'vitest'
import { buildDocxParts } from './export/docxXml'
import { writeDocx } from './export/docxPackage'
import { writeZipStore } from './export/zip'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { emptyMatter } from '@arzi/core/matterOps'
import { buildPart } from '@arzi/core/parts'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { paragraphLabels } from '@arzi/core/paragraphLabels'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { languageSettingsFor } from '@arzi/core/draftLanguage'
import { exportGate } from '@arzi/core/exportGate'
import { demandParagraph } from '@arzi/core/noticeDemand'
import { filedUnderRequired } from '@arzi/core/filedUnder'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument, DocBlock } from '@arzi/core/document'
import type { MatterBodyV1, Annexure, Party, SectionDraft, SectionId } from '@arzi/core/matter'
import type { DocTypeDefinition } from '@arzi/core/doctype'

const NOW = '2031-04-05T09:00:00.000Z'
const LANGUAGES = ['en', 'hi'] as const
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const CHEQUE_DEMAND = {
  en: 'You are hereby called upon to pay Rs. 5,000 within 15 days of receipt of this notice.',
  hi: demandParagraph({ draftLanguage: 'hi', docAnswers: { cheque_amount: '5,000' } }),
} as const
const REQUIRES_APPEAL_FIELDS = new Set(['first_appeal', 'second_appeal', 'fafo', 'special_appeal'])

const draft = (key: SectionId, text: string): SectionDraft => ({
  sectionId: key, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${key}-p1`, text, factIds: [], basis: 'personal_knowledge' }] }],
})

// The least a paper needs to pass the gate: its required sections have words, both sides are named, every required
// question and date is filled, and an appeal carries its fee and impugned annexure. Every optional answer, date,
// question, field, party role, section and detail is left empty.
function neededOnlyMatter(definition: DocTypeDefinition, language: 'en' | 'hi', blankSectionText?: string): MatterBodyV1 {
  const sections: Partial<Record<SectionId, SectionDraft>> = {}
  for (const section of definition.sections) {
    const filled = section.required && section.source === 'model'
    const closesAffidavit = section.key === 'verification' && definition.id === 'petition'
    // A cheque notice with its demand; it waits for the advocate's comparison (the tests below).
    const words = definition.id === 'notice_ni_138' ? CHEQUE_DEMAND[language] : `Invented ${section.key} paragraph.`
    if (filled || closesAffidavit) sections[section.key] = draft(section.key, blankSectionText ?? words)
  }
  const parties: Party[] = definition.parties
    .filter((side) => side.role === 'petitioner' || side.role === 'respondent')
    .map((side, at) => ({
      id: `party-${String(at)}`, role: side.role, order: at + 1,
      name: side.role === 'petitioner' ? 'Zorvan Quillfeather' : 'Ondra Vellwick',
      aliases: [], description: '', age: '44', parentage: 'son of Invented Elder Tandakar',
      address: '12 Invented Lane, Lucknow',
    }))
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    const needed = question.required === true || (question.key === 'filed_under' && filedUnderRequired(definition))
    if (needed) {
      docAnswers[question.key] = question.kind === 'yes_no' ? true
        : question.key === 'filed_under' ? 'Section 151 of the Invented Code'
          : question.key === 'cheque_amount' ? '5,000' : 'Invented answer'
    }
  }
  const dateValues: Record<string, string> = {}
  for (const field of definition.dateFields) if (field.required) dateValues[field.key] = '2099-02-01'
  const annexures: Annexure[] = REQUIRES_APPEAL_FIELDS.has(definition.id)
    ? [{ id: 'ann-1', label: 'Annexure A', description: 'Invented paper', date: null, attached: true, scanned: false, impugned: true }]
    : []
  const caseDetails = {
    court: 'Invented High Court of Qorvath', bench: 'Invented Bench at Qorvath',
    caseNumber: 'Writ Petition No. 7 of 2031', advocateName: 'Adv. L. Wrenfield', advocateEnrolment: 'INV/1234',
    counselFor: 'the petitioner', deponent: 'Zorvan Quillfeather', place: 'Invented Qorvath', date: '5 April 2031',
    applicationNumber: 'IA No. 7 of 2031',
    // A new petition that says nothing about an earlier petition stops (1.60.0): the needed answer is chosen.
    ...(definition.id === 'petition' ? { earlierPetition: 'none_filed' } : {}),
  }
  return {
    ...emptyMatter(), paperLayout: 2, docTypeId: definition.id, sections, parties, caseDetails, docAnswers, dateValues,
    draftLanguage: language, draftNumerals: 'latin',
    fieldValues: REQUIRES_APPEAL_FIELDS.has(definition.id) ? { court_fee: 'Rs 500' } : undefined,
    annexures,
  } as unknown as MatterBodyV1
}

const reportFor = (definition: DocTypeDefinition) => ({
  items: REQUIRES_APPEAL_FIELDS.has(definition.id)
    ? [{ annexureId: 'ann-1', label: 'Annexure A', status: 'attached' as const, referencedIn: [], query: null }]
    : [],
  complete: true,
})

function gateFor(matter: MatterBodyV1, definition: DocTypeDefinition) {
  return exportGate({ matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: reportFor(definition), importPending: false, defects: [], documentId: definition.id })
}

function buildDocument(matter: MatterBodyV1, definition: DocTypeDefinition): CaseDocument {
  const t = template()
  let n = 0
  return buildCaseDocument({
    matter, document: definition.id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: definition.title, labels: paragraphLabels(matter, definition.id, t.numbering),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: NOW, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const paragraphTexts = (xml: string): string[] => {
  const out: string[] = []
  for (const match of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const text = [...match[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((one) => one[1] ?? '').join('')
    out.push(text.replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))
  }
  return out
}

const KEPT_COMMAS = /^(To|Sir\/Madam|प्रति|महोदय\/महोदया),$/

function textProblem(line: string): string | null {
  if (/(^|[^\w])(undefined|null)([^\w]|$)/.test(line)) return 'placeholder word'
  if (/[ \u00A0]{2,}/.test(line)) return 'doubled space'
  if (/(^|\s),|,\s*,|\s,/.test(line)) return 'stray comma'
  if (/,\s*$/.test(line) && !KEPT_COMMAS.test(line.trim())) return 'stray comma'
  return null
}

const blockText = (block: DocBlock): string =>
  block.kind === 'table'
    ? block.rows.flatMap((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '1'))).join(' ')
    : block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')

const hasWords = (block: DocBlock): boolean => {
  if (block.kind === 'heading') return false
  if (block.kind === 'paragraph') return blockText(block).trim() !== ''
  if (block.kind === 'table') {
    return block.rows.some((row) => row.cells.some((cell) => ('text' in cell.value ? cell.value.text.trim() !== '' : true)))
  }
  return false
}

const isPaperTitle = (block: DocBlock): boolean =>
  block.kind === 'heading' && (block.bookmark?.startsWith('document_title_heading') === true || block.bookmark === 'counter_affidavit_title')

function bareHeadings(doc: CaseDocument): string[] {
  const out: string[] = []
  for (const section of doc.sections) {
    const heads = section.blocks.filter((block) => block.kind === 'heading' && !isPaperTitle(block))
    if (heads.length === 0) continue
    if (section.blocks.some(hasWords)) continue
    for (const head of heads) out.push(blockText(head))
  }
  return out
}

describe('every paper type with empty optional answers', () => {
  it('stops a cheque notice that demands nothing, and names that reason alone', () => {
    const definition = ALL_DEFINITIONS.find((one) => one.id === 'notice_ni_138')!
    for (const language of LANGUAGES) {
      const gate = gateFor(neededOnlyMatter(definition, language, 'Invented notice_body paragraph.'), definition)
      expect(gate.canExport, language).toBe(false)
      expect(gate.blockedBy, language).toEqual(['cheque_demand_amount'])
    }
  })
  it.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))(
    '%s stops on needed blanks and builds a clean Word file when they are filled',
    (id, definition) => {
      const stopped = gateFor({ ...emptyMatter(), paperLayout: 2, docTypeId: definition.id } as MatterBodyV1, definition)
      expect(stopped.canExport, `${id}: an empty paper must stop at the gate`).toBe(false)
      expect(stopped.blockedBy.length, `${id}: a reason must be named`).toBeGreaterThan(0)
      for (const language of LANGUAGES) {
        const waiting = neededOnlyMatter(definition, language)
        // Every cheque notice waits once for the advocate's own comparison, and for nothing else.
        if (id === 'notice_ni_138') expect(gateFor(waiting, definition).blockedBy, language).toEqual(['cheque_demand_amount'])
        const matter = withChequeDemandConfirmed(waiting, true)
        const gate = gateFor(matter, definition)
        expect(gate.canExport, `${id} ${language}: only needed fields filled must pass`).toBe(true)
        const t = template()
        const doc = buildDocument(matter, definition)
        const parts = buildDocxParts(doc, t, languageSettingsFor(matter))
        const bytes = writeDocx(parts, { zip: writeZipStore })
        expect(bytes.length, `${id} ${language}: Word file bytes`).toBeGreaterThan(100)
        const places: string[] = []
        for (const [name, xml] of parts) {
          if (!name.endsWith('.xml')) continue
          const parsed = new DOMParser().parseFromString(xml, 'application/xml')
          expect(parsed.getElementsByTagName('parsererror').length, `${id} ${language} ${name}: XML`).toBe(0)
          if (/(^|[^\w])(undefined|null)([^\w]|$)/.test(xml)) places.push(`${name}: placeholder word`)
          for (const line of paragraphTexts(xml)) {
            const problem = textProblem(line)
            if (problem !== null) places.push(`${name}: ${problem}: ${JSON.stringify(line)}`)
          }
        }
        expect(places, `${id} ${language}`).toEqual([])
        expect(bareHeadings(doc), `${id} ${language}: headings with no words under them`).toEqual([])
      }
    },
  )

  it.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))(
    '%s prints no heading over a required section that holds only empty words',
    (id, definition) => {
      for (const language of LANGUAGES) {
        const matter = neededOnlyMatter(definition, language, '   ')
        const doc = buildDocument(matter, definition)
        expect(bareHeadings(doc), `${id} ${language}`).toEqual([])
      }
    },
  )

  // A condonation application is the agreed exception: its own text and its supporting affidavit only warn when
  // empty (gf449) and the download still goes through, so the stop is checked on every other type.
  it.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))(
    '%s stops at the gate when a required section holds only empty words or is absent, except a condonation application which only warns',
    (id, definition) => {
      const warnOnly = definition.id === 'condonation_application'
      for (const language of LANGUAGES) {
        for (const blank of ['', '   ', '\u200B']) {
          const matter = neededOnlyMatter(definition, language, blank)
          const gate = gateFor(matter, definition)
          expect(gate.canExport, `${id} ${language} required section ${JSON.stringify(blank)}`).toBe(warnOnly)
          const sections = gate.items.find((one) => one.id === 'sections_missing')
          expect(sections?.status, `${id} ${language} required section ${JSON.stringify(blank)}`)
            .toBe(warnOnly ? 'warn' : 'block')
          if (warnOnly) expect(gate.blockedBy).not.toContain('sections_missing')
          else expect(gate.blockedBy).toContain('sections_missing')
        }
        const absent = neededOnlyMatter(definition, language)
        for (const section of definition.sections) {
          if (section.required && section.source === 'model') delete absent.sections[section.key]
        }
        const gate = gateFor(absent, definition)
        expect(gate.canExport, `${id} ${language} required section absent`).toBe(warnOnly)
        expect(gate.items.find((one) => one.id === 'sections_missing')?.status, `${id} ${language} absent`)
          .toBe(warnOnly ? 'warn' : 'block')
        if (warnOnly) expect(gate.blockedBy).not.toContain('sections_missing')
        else expect(gate.blockedBy).toContain('sections_missing')
      }
    },
  )
})
