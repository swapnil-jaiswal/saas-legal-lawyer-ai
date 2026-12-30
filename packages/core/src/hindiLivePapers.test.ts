// Hindi drafting across every live document type: the printed text keeps mixed Hindi and English as typed,
// prints the draft's dates with Hindi month names, and uses the numerals the draft itself asked for.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { formatPaperDate, PAPER_CHOICES_KEY } from './paperChoices'
import { convertHindiSound } from './hindiSoundText'
import { shushaToUnicode } from './hindiShusha'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const LIVE = ALL_DEFINITIONS.filter((definition) => definition.trial !== true)
const BODY = 'काल्पनिक कथन: श्रीमती सुनीता देवी, कुमारी मीरा, पुत्री रमेश; धारा 42, Section 9, १३/१०/२०२६, 1 February 2026, रुपये 1,23,456।'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const section = (sectionId: string): SectionDraft => {
  const paragraphs: Paragraph[] = [
    { id: `${sectionId}-p1`, text: BODY, factIds: [], basis: 'records' },
    { id: `${sectionId}-p2`, text: `दूसरा काल्पनिक पैरा (${sectionId})।`, factIds: [], basis: 'records' },
  ]
  return { sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] }
}

const matter = (definition: (typeof LIVE)[number], numerals: 'latin' | 'devanagari'): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const sectionDef of definition.sections) sections[sectionDef.key] = section(sectionDef.key)
  const docAnswers: Record<string, string> = {}
  for (const question of definition.questions) {
    if (question.required === true) docAnswers[question.key] = 'काल्पनिक उत्तर'
  }
  return {
    ...emptyMatter(),
    docTypeId: definition.id,
    draftLanguage: 'hi',
    draftNumerals: numerals,
    paperLayout: 2,
    sections,
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'श्रीमती सुनीता देवी', aliases: [], description: 'निवासी लखनऊ' },
      { id: 'r1', role: 'respondent', order: 1, name: 'श्री रमेश कुमार', aliases: [], description: 'निवासी लखनऊ' },
    ],
    annexures: [{ id: 'a1', label: 'अनुलग्नक क', description: 'काल्पनिक दस्तावेज़', date: null, attached: true, scanned: false }],
    caseDetails: {
      court: 'काल्पनिक उच्च न्यायालय', bench: 'काल्पनिक पीठ', caseNumber: 'रिट संख्या 7/2031',
      advocateName: 'श्री अधिवक्ता', advocateEnrolment: 'UP/0000/2099', counselFor: 'याचिकाकर्ता',
      deponent: 'श्री रमेश कुमार', place: 'लखनऊ', date: '2026-10-13', earlierPetition: 'none_filed',
    },
    docAnswers: { ...docAnswers, filed_under: 'काल्पनिक अधिनियम की धारा 9' },
    dateValues: { notice_date: '2026-10-13' },
    [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_words' },
  } as unknown as MatterBodyV1
}

const linesOf = (definition: (typeof LIVE)[number], numerals: 'latin' | 'devanagari'): {
  readonly labels: readonly string[]; readonly lines: readonly string[]
} => {
  const m = matter(definition, numerals)
  const t = template()
  const labels = paragraphLabels(m, definition.id, t.numbering)
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: definition.id, template: t, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'काल्पनिक फ़ाइल', labels,
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: NOW, newId: () => `id-${++n}`, hindiLines: true,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const outLabels: string[] = []
  const lines: string[] = []
  for (const sectionDoc of doc.sections) {
    for (const block of sectionDoc.blocks) {
      if (block.kind === 'paragraph' || block.kind === 'heading') {
        if (block.kind === 'paragraph' && block.label !== null) outLabels.push(block.label)
        lines.push(block.runs.map((run) => run.text).join(''))
      } else if (block.kind === 'table') {
        for (const row of block.rows) for (const cell of row.cells) if ('text' in cell.value) lines.push(cell.value.text)
      }
    }
  }
  return { labels: outLabels, lines }
}

describe('the nineteen live papers in Hindi', () => {
  it('builds every live type with its drafted text, honourifics and mixed English exactly as typed', () => {
    expect(LIVE).toHaveLength(19)
    for (const definition of LIVE) {
      const { lines } = linesOf(definition, 'devanagari')
      expect(lines.filter((line) => line === BODY).length, definition.id).toBeGreaterThan(0)
      const body = lines.join('\n')
      for (const kept of ['श्रीमती सुनीता देवी', 'कुमारी मीरा', 'पुत्री रमेश', 'धारा 42', 'Section 9',
        '१३/१०/२०२६', '1 February 2026', 'रुपये 1,23,456']) {
        expect(body, `${definition.id}: ${kept}`).toContain(kept)
      }
    }
  })

  it('prints the app dates in Hindi words with the numerals the draft chose, and paragraph labels in step', () => {
    for (const definition of LIVE) {
      const dev = linesOf(definition, 'devanagari')
      expect(dev.labels.length, definition.id).toBeGreaterThan(0)
      for (const label of dev.labels) expect(label, `${definition.id}: ${label}`).not.toMatch(/[0-9]/)
      // A notice prints one date line, the Dated line at the head of its opening block; the signature Date line of
      // the advocate's block at the foot is not printed, so a notice shows the head line in the draft's language.
      if (definition.family === 'notice') {
        expect(dev.lines.join('\n'), definition.id).toContain('दिनांक: १३ अक्टूबर २०२६')
        expect(dev.lines.some((line) => line.startsWith('Date:')), definition.id).toBe(false)
      } else {
        expect(dev.lines.join('\n'), definition.id).toContain('दिनांक: १३ अक्टूबर २०२६')
      }
      const lat = linesOf(definition, 'latin')
      for (const label of lat.labels) expect(label, `${definition.id}: ${label}`).toMatch(/^[^०-९]*$/)
      if (definition.family === 'notice') {
        expect(lat.lines.join('\n'), definition.id).toContain('दिनांक: 13 अक्टूबर 2026')
        expect(lat.lines.some((line) => line.startsWith('Date:')), definition.id).toBe(false)
      } else {
        expect(lat.lines.join('\n'), definition.id).toContain('दिनांक: 13 अक्टूबर 2026')
      }
    }
  })

  it('names the Hindi month the same way for every year, including years under 1000', () => {
    expect(formatPaperDate('2026-02-01', 'dmy_words', 'hi', 'devanagari')).toBe('१ फरवरी २०२६')
    expect(formatPaperDate('0999-02-01', 'dmy_words', 'hi', 'devanagari')).toBe('१ फरवरी ०९९९')
  })
})

describe('both typing schemes with digits, dates, honourifics and mixed English', () => {
  it('types a Hindi sentence by sound and keeps digits, dates and law shorthands', () => {
    expect(convertHindiSound('shreematee kumaaree putree 13/10/2026 | dhaaraa 42 r/w 34', { digits: 'devanagari' }))
      .toBe('श्रीमती कुमारी पुत्री १३/१०/२०२६ । धारा ४२ r/w ३४')
    expect(convertHindiSound('kal | IPC Section 9', { digits: 'latin' })).toBe('कल । IPC Section 9')
  })

  it('reads Shusha keys for honourifics and endings, and keeps dates and existing Devanagari', () => {
    expect(shushaToUnicode('SrImatI kumaarI')).toBe('श्रीमती कुमारी')
    expect(shushaToUnicode('01-04-2031')).toBe('01-04-2031')
    expect(shushaToUnicode('१३/१०/२०२६')).toBe('१३/१०/२०२६')
    expect(shushaToUnicode('राम iktaba')).toBe('राम किताब')
  })
})
