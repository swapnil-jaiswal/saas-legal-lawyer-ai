// Measure the final Word diff end to end on real built Word files: for every paper type the .docx is built by the
// app's own builder and read back from its XML (paragraph text from word/document.xml only, body paragraphs). The 60
// invented faults of finalWordDiff.cases.ts are placed in those files: all 60 are listed, and their shown line is the
// raw read-back paragraph that contains the case's expected line. The same files with ordinary Word edits (same text,
// renumber, smart quotes, a paragraph split) name nothing.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { languageSettingsFor } from './draftLanguage'
import { COURT_TEMPLATE_DATA } from './templateData'
import { buildDocxParts } from '../../../apps/web/src/export/docxXml'
import { writeDocx } from '../../../apps/web/src/export/docxPackage'
import { writeZipStore } from '../../../apps/web/src/export/zip'
import { compareFinalWord } from './finalWordDiff'
import { FAULT_CASES, PAPER_TYPES } from './finalWordDiff.cases'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { DocumentId, MatterBodyV1, Party, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

// Paper types in the invented set that have no definition of their own reuse the nearest definition.
const FALLBACK_DEFINITION: Readonly<Record<string, string>> = {
  plaint: 'petition', reply: 'rejoinder', affidavit: 'evidence_affidavit',
}

const definitionOf = (type: string): DocTypeDefinition => {
  const wanted = FALLBACK_DEFINITION[type] ?? type
  const found = ALL_DEFINITIONS.find((one) => one.id === wanted)
  if (!found) throw new Error(`no definition for ${type}`)
  return found
}

const makeMatter = (definition: DocTypeDefinition, lang: 'en' | 'hi', lines: readonly string[]): MatterBodyV1 => {
  const sections: MatterBodyV1['sections'] = {}
  let placed = false
  for (const one of definition.sections) {
    let paragraphs: { id: string; text: string; factIds: string[]; basis: string }[]
    if (!placed && one.source === 'model') {
      placed = true
      paragraphs = lines.map((text, at) => ({ id: `${one.key}-${at + 1}`, text, factIds: [], basis: 'records' }))
    } else {
      paragraphs = [{ id: `${one.key}-1`, text: lang === 'hi' ? 'काल्पनिक पैरा।' : 'Invented paragraph.', factIds: [], basis: 'records' }]
    }
    sections[one.key as keyof MatterBodyV1['sections']] = {
      sectionId: one.key as never, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
    } as SectionDraft
  }
  const docAnswers: Record<string, string | boolean> = {}
  for (const question of definition.questions) {
    docAnswers[question.key] = question.kind === 'yes_no'
      ? true
      : question.key === 'filed_under' ? 'Section 151 of the Invented Code' : 'Invented answer'
  }
  const typedFields = (definition as DocTypeDefinition & { fields?: readonly { key: string }[] }).fields ?? []
  const fieldValues: Record<string, string> = {}
  for (const field of typedFields) fieldValues[field.key] = 'Invented particular'
  const dateValues: Record<string, string> = {}
  for (const field of definition.dateFields) dateValues[field.key] = '2030-01-10'
  const parties: Party[] = definition.parties
    .filter((side) => side.role === 'petitioner' || side.role === 'respondent')
    .map((side, at) => ({
      id: `party-${at}`, role: side.role, order: at + 1,
      name: side.role === 'petitioner' ? 'Zorvan Quillfeather' : 'Ondra Vellwick',
      aliases: [], description: 'Invented party', age: '44', parentage: 'son of Invented Elder Tandakar',
      address: '12 Invented Lane, Lucknow',
    }))
  if (definition.parties.some((side) => side.role === 'proforma_respondent')) {
    parties.push({ id: 'party-2', role: 'proforma_respondent', order: 3, name: 'Mirel Tandakar',
      aliases: [], description: 'Invented party', age: '44', parentage: 'daughter of Invented Elder Tandakar',
      address: '14 Invented Lane, Lucknow' })
  }
  if (definition.parties.some((side) => side.role === 'deponent')) {
    parties.push({ id: 'party-3', role: 'deponent', order: 4, name: 'Zorvan Quillfeather',
      aliases: [], description: 'Invented party', age: '44', parentage: 'son of Invented Elder Tandakar',
      address: '12 Invented Lane, Lucknow' })
  }
  const detailKeys = new Set<string>(definition.causeTitleQuestions === undefined ? [] : Object.values(definition.causeTitleQuestions))
  const details: Record<string, string | undefined> = {
    court: lang === 'hi' ? 'काल्पनिक न्यायालय' : 'Invented Court',
    bench: lang === 'hi' ? 'काल्पनिक पीठ' : 'Invented Bench',
    caseNumber: 'INV-1',
    advocateName: undefined,
    advocateEnrolment: undefined,
    counselFor: 'Invented side',
    deponent: 'Zorvan Quillfeather',
    place: lang === 'hi' ? 'काल्पनिक नगर' : 'Invented Place',
    date: '2030-01-10',
  }
  for (const key of detailKeys) if (details[key] === undefined) details[key] = 'Invented detail'
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, paperLayout: 2,
    draftLanguage: lang, draftNumerals: lang === 'hi' ? 'devanagari' : 'latin', applicationSides: 'applicant',
    impugnedOrder: { text: lang === 'hi' ? 'काल्पनिक आदेश पाठ।' : 'Invented impugned order text.',
      date: '2026-01-01', authority: lang === 'hi' ? 'काल्पनिक प्राधिकारी' : 'Invented Authority', reference: 'INV-1' },
    bareFacts: lang === 'hi' ? 'काल्पनिक सार तथ्य।' : 'Invented bare facts.',
    reliefSought: lang === 'hi' ? 'काल्पनिक राहत।' : 'Invented relief.',
    stay: { sought: false, interimRelief: '' },
    parties,
    facts: [{ id: 'f-1', text: lang === 'hi' ? 'काल्पनिक तथ्य।' : 'Invented fact.', source: 'bare_facts',
      status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [],
    annexures: [{ id: 'an-1', label: lang === 'hi' ? 'अनुलग्नक १' : 'Annexure No. 1',
      description: lang === 'hi' ? 'काल्पनिक दस्तावेज़' : 'Invented document', date: null, attached: true,
      scanned: false, impugned: true }],
    interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: details, docAnswers, fieldValues, dateValues,
  } as unknown as MatterBodyV1
}

const buildParts = (definition: DocTypeDefinition, lang: 'en' | 'hi', lines: readonly string[]) => {
  const matter = makeMatter(definition, lang, lines)
  const t = template()
  const values = {
    advocateName: null, advocateEnrolment: null,
    place: lang === 'hi' ? 'काल्पनिक नगर' : 'Invented Place', date: '2030-01-10', caseNumber: 'INV-1',
    deponent: 'Zorvan Quillfeather',
  }
  let n = 0
  const doc = buildCaseDocument({
    matter, document: definition.id as DocumentId, template: t, usedFallback: false, unconfirmed: [],
    paperSize: 'legal', title: lang === 'hi' ? 'काल्पनिक आवेदन' : 'Invented application',
    labels: paragraphLabels(matter, definition.id as DocumentId, t.numbering), values, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return buildDocxParts(doc, t, languageSettingsFor(matter))
}

const decodeXml = (text: string): string => text
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

const paragraphLines = (xml: string): string[] => {
  const out: string[] = []
  for (const match of xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    let text = ''
    for (const part of match[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:br(?:\s[^>]*)?\/?>/g)) {
      if (part[1] !== undefined) text += decodeXml(part[1])
      else text += '\n'
    }
    for (const line of text.split('\n')) if (line.trim() !== '') out.push(line)
  }
  return out
}

/** The body of the Word file as the app reads it: only the paragraphs of word/document.xml. */
const readBack = (parts: ReadonlyMap<string, string>): string => {
  const bytes = writeDocx(parts, { zip: writeZipStore })
  expect(bytes.length).toBeGreaterThan(0)
  return paragraphLines(parts.get('word/document.xml') ?? '').join('\n')
}

const readBackOf = (definition: DocTypeDefinition, lang: 'en' | 'hi', lines: readonly string[]): string =>
  readBack(buildParts(definition, lang, lines))

const renumber = (text: string): string => text.split('\n').map((line) => {
  const match = /^(\s*)(\d{1,4})([.)])(\s+)/.exec(line)
  if (!match) return line
  return `${match[1]}${String(Number(match[2]) + 11)}${match[3]}${match[4]}${line.slice(match[0].length)}`
}).join('\n')

const smartQuotes = (text: string): string => text
  .replace(/"([^"]*)"/g, '\u201C$1\u201D')
  .replace(/'([^']*)'/g, '\u2018$1\u2019')

const paragraphSplit = (text: string): string => {
  const lines = text.split('\n')
  const at = lines.findIndex((line) => /^\s*\d{1,4}[.)]\s+\S/.test(line))
  if (at < 0) return text
  const words = lines[at]!.split(' ')
  const cut = Math.max(2, Math.floor(words.length / 2))
  return [...lines.slice(0, at), words.slice(0, cut).join(' '), words.slice(cut).join(' '), ...lines.slice(at + 1)].join('\n')
}

describe('finalWordDiff measured on real built Word files', () => {
  it('lists all 60 invented faults placed in built files of their paper type', () => {
    let listed = 0
    let check = 0
    for (const one of FAULT_CASES) {
      const definition = definitionOf(one.paperType)
      const producedParts = buildParts(definition, one.lang, one.produced.split('\n'))
      const wordParts = buildParts(definition, one.lang, one.word.split('\n'))
      const producedParagraphs = paragraphLines(producedParts.get('word/document.xml') ?? '')
      const wordParagraphs = paragraphLines(wordParts.get('word/document.xml') ?? '')
      const produced = producedParagraphs.join('\n')
      const word = wordParagraphs.join('\n')
      const report = compareFinalWord(produced, word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      expect(report.differences.length, `${one.id} (${one.paperType}, ${one.lang})`).toBeGreaterThanOrEqual(1)
      const difference = report.differences[0]!
      const matching = [...producedParagraphs, ...wordParagraphs]
        .filter((paragraph) => paragraph.includes(one.expectedLine))
      expect(matching, `${one.id}: read-back paragraphs holding the expected line`).toHaveLength(1)
      expect(difference.line, one.id).toBe(matching[0])
      expect(difference.group, one.id).toBe(one.expectedGroup)
      expect(difference.reason, one.id).toBe(one.expectedReason)
      if (difference.group === 'check') check += 1
      listed += 1
    }
    expect(listed).toBe(60)
    expect(check).toBeGreaterThanOrEqual(55)
  }, 120000)

  it('names nothing on the same built files with ordinary Word edits', () => {
    for (const type of PAPER_TYPES) {
      const definition = definitionOf(type)
      for (const lang of ['en', 'hi'] as const) {
        const lines = lang === 'hi'
          ? ['1. अदालत में सुनवाई गया।', '2. शुल्क खजाने में रखा गया।', "3. क्लर्क ने \"सील\" प्रति पर 'प्राप्त' लिखा।", '4. आवेदन खारिज कर दिया गया।']
          : ['1. The order was passed.', '2. The fee was kept.', "3. The clerk wrote 'received' on the \"sealed premises\" copy.", '4. The application stands dismissed as withdrawn.']
        const produced = readBackOf(definition, lang, lines)
        const edits: readonly [string, string][] = [
          ['same', produced],
          ['renumber', renumber(produced)],
          ['smart_quotes', smartQuotes(produced)],
          ['paragraph_split', paragraphSplit(produced)],
        ]
        for (const [name, edited] of edits) {
          const report = compareFinalWord(produced, edited, { facts: [] })
          if ('noDraft' in report) throw new Error(`${type}-${lang}-${name}: unexpected noDraft`)
          expect(report.differences, `${type}-${lang}-${name}`).toEqual([])
        }
      }
    }
  }, 120000)
})
