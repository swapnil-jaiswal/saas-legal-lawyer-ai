// R11: a new draft (paperLayout 2) with no stored date style prints the date the app writes itself in the default
// words form (dmy_words), in the draft's language and numerals: the Date line of the advocate's block and of the
// verification follow the list of dates and the running text. An old draft (no paperLayout) prints the typed date
// exactly as before. Every name, court, date and word here is invented for the test.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { AnnexureReport, ExportGateInput, PartValues } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const ISO_DATE = '2026-10-13'
const HI_DATE = '१३ अक्टूबर २०२६'
const EN_DATE = '13 October 2026'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
})
const VALUES: PartValues = {
  advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow',
  date: null, caseNumber: 'Writ Petition No. 7 of 2031', deponent: 'Mirel Tandakar',
}

const matterFor = (id: 'petition' | 'stay', lang: 'hi' | 'en', paperLayout: number | undefined,
  date: string): MatterBodyV1 => {
  const hindi = lang === 'hi'
  const sections: Record<string, SectionDraft> = {
    synopsis: section('synopsis', [para('sy1', hindi ? 'काल्पनिक सारांश।' : 'An invented synopsis.')]),
    facts: section('facts', [para('f1', hindi
      ? `काल्पनिक तथ्य, दिनांक ${HI_DATE} को आदेश पारित हुआ।`
      : `An invented fact: the order dated ${EN_DATE} was passed.`)]),
    grounds: section('grounds', [para('g1', hindi ? 'काल्पनिक आधार।' : 'An invented ground.')]),
    prayer: section('prayer', [para('p1', hindi ? 'काल्पनिक प्रार्थना।' : 'An invented prayer.')]),
    affidavit: section('affidavit', [para('a1', hindi ? 'काल्पनिक शपथपत्र।' : 'An invented affidavit.')]),
    verification: section('verification', [para('v1', hindi ? 'काल्पनिक सत्यापन।' : 'An invented verification.')]),
    stay_application: section('stay_application', [para('sa1', hindi ? 'काल्पनिक स्थगन आवेदन।' : 'An invented stay application.')]),
    stay_affidavit: section('stay_affidavit', [para('saf1', hindi ? 'काल्पनिक स्थगन शपथपत्र।' : 'An invented stay affidavit.')]),
  }
  return {
    ...emptyMatter(), docTypeId: id, draftLanguage: lang, draftNumerals: hindi ? 'devanagari' : 'latin',
    ...(paperLayout === undefined ? {} : { paperLayout }),
    sections: sections as MatterBodyV1['sections'],
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Lane One',
        aliases: [], description: hindi ? 'याचिकाकर्ता' : 'the moving party', age: '33', parentage: 'son of Invented Father' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Lane Two',
        aliases: [], description: hindi ? 'प्रतिवादी' : 'the answering party', age: '45', parentage: 'son of Invented Mother' },
    ],
    facts: [{ id: 'f1', text: hindi ? `काल्पनिक तथ्य दिनांक ${HI_DATE}।` : `An invented fact dated ${EN_DATE}.`,
      source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [{ id: 'c1', date: ISO_DATE, dateText: hindi ? HI_DATE : EN_DATE,
      event: hindi ? 'काल्पनिक आदेश पारित हुआ।' : 'An invented order was passed.', factIds: [], annexureId: null,
      quote: null, status: 'confirmed' }],
    annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: {
      court: hindi ? 'काल्पनिक उच्च न्यायालय' : 'Made-up High Court', bench: hindi ? 'काल्पनिक पीठ' : 'Made-up Bench',
      caseNumber: 'Writ Petition No. 7 of 2031', applicationNumber: 'M.A. No. 9 of 2031',
      advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
      counselFor: hindi ? 'याचिकाकर्ता' : 'Petitioner', deponent: 'Mirel Tandakar', place: 'Lucknow',
      date, earlierPetition: 'none_filed',
    },
    docAnswers: { filed_under: hindi ? 'काल्पनिक अधिनियम की धारा 9' : 'Section 9 of the Made-up Act' },
  } as MatterBodyV1
}

const build = (id: 'petition' | 'stay', m: MatterBodyV1): CaseDocument => {
  const t = template()
  let n = 0
  return buildCaseDocument({
    matter: m, document: id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, id, t.numbering), values: VALUES, now: AT,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim()
const linesOf = (doc: CaseDocument): string[] => doc.sections.flatMap((sectionDoc) => sectionDoc.blocks.flatMap((block: DocBlock) => {
  if (block.kind === 'pageBreak') return []
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => clean('text' in cell.value ? cell.value.text : '')))
  return [clean(`${block.label === null ? '' : `${block.label} `}${block.runs.map((run) => run.text).join('')}`)]
}))

const gateOf = (id: 'petition' | 'stay', m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true } as AnnexureReport, importPending: false, defects: [], documentId: id,
} as ExportGateInput)

describe('R11: a new draft with no stored date style uses the words form for its own dates', () => {
  it.each(['petition', 'stay'] as const)('prints a new Hindi %s date line and verification in words and keeps the list of dates in the same form', (id) => {
    const m = matterFor(id, 'hi', 2, ISO_DATE)
    const lines = linesOf(build(id, m))
    const dateLines = lines.filter((line) => line.startsWith('Date:'))
    // Two date lines print: the advocate's block and the verification. Both carry the default words form.
    expect(dateLines).toEqual([`Date: ${HI_DATE}`, `Date: ${HI_DATE}`])
    expect(lines.join('\n')).not.toContain(ISO_DATE)
    // The list of dates row (the petition's own part; the stay prints none) prints the same date text the date lines do.
    if (id === 'petition') expect(lines).toContain(HI_DATE)
    // The download is not held back.
    expect(gateOf(id, m).canExport).toBe(true)
  })

  it.each(['petition', 'stay'] as const)('prints an English new %s date line in words with Latin digits', (id) => {
    const m = matterFor(id, 'en', 2, ISO_DATE)
    const lines = linesOf(build(id, m))
    expect(lines.filter((line) => line.startsWith('Date:'))).toEqual([`Date: ${EN_DATE}`, `Date: ${EN_DATE}`])
    expect(lines.join('\n')).not.toContain(ISO_DATE)
  })

  it.each(['petition', 'stay'] as const)('leaves an old %s printing the typed date exactly as before', (id) => {
    const m = matterFor(id, 'hi', undefined, ISO_DATE)
    const lines = linesOf(build(id, m))
    expect(lines.filter((line) => line.startsWith('Date:'))).toEqual([`Date: ${ISO_DATE}`, `Date: ${ISO_DATE}`])
  })
})
