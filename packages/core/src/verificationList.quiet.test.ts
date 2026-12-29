// The paragraph-number notice of a verification stays quiet when the words name another paper, the affidavit's own
// numbers or the application's own numbers, when a range repeats its paragraph word, and when a list is written in
// several parts. A stale list on an ordinary verification is still noticed across every document type.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes/index'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { ExportGateInput } from './export'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, texts: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: 'records' })) }],
})
const matter = (document: DocumentId, sections: Record<string, SectionDraft>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Mirel Tandakar', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'petitioner', place: 'Invented Town', date: '2030-01-10' },
  sections: sections as unknown as MatterBodyV1['sections'],
  docTypeId: document,
})
const gate = (m: MatterBodyV1, document: DocumentId) => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document,
} as ExportGateInput)
const item = (g: ReturnType<typeof gate>) => g.items.find((one) => one.id === 'verification_numbers')
const SCAN = /verification|affidavit/i
const numberedTypes = (): DocTypeDefinition[] => ALL_DEFINITIONS.filter((definition) =>
  definition.sections.some((section) => SCAN.test(section.key))
  && definition.sections.some((section) => !SCAN.test(section.key) && definition.numbering[section.key] !== undefined))
const build = (definition: DocTypeDefinition, verification: string): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of definition.sections) {
    if (SCAN.test(section.key)) sections[section.key] = sec(section.key, [verification])
    else if (definition.numbering[section.key] !== undefined) {
      sections[section.key] = sec(section.key, Array.from({ length: 9 }, (_, i) => `Invented ${String(i + 1)}.`))
    }
    else sections[section.key] = sec(section.key, ['Invented text.'])
  }
  return matter(definition.id, sections)
}
const petition = (facts: number, verification: string): MatterBodyV1 => matter('petition', {
  facts: sec('facts', Array.from({ length: facts }, (_, i) => `Invented fact ${String(i + 1)}.`)),
  affidavit: sec('affidavit', ['I, Mirel Tandakar, depose that I am the petitioner in the invented petition.']),
  verification: sec('verification', [verification]),
})
const application = (verification: string): MatterBodyV1 => matter('misc_application', {
  application: sec('application', ['Invented one.', 'Invented two.']),
  application_affidavit: sec('application_affidavit',
    ['Invented a.', 'Invented b.', 'Invented c.', verification]),
})
const warnings = (m: MatterBodyV1, document: DocumentId): string[] =>
  counterAffidavitVerificationWarnings(m, document, tpl())

const SOUND_EN = [
  'The contents of all paragraphs are true to my knowledge.',
  'I verify all the paragraphs and sub-paragraphs of this document.',
  'The contents of paragraph 1 are true to my knowledge.',
  'The contents of paragraph 2 are true to my records.',
  'The contents of paragraphs 1 and 2 are true to my knowledge.',
  'The contents of paragraphs 1, 2 are true to my knowledge.',
  'The contents of paragraph 2(a) are true to my knowledge.',
  'I verify paragraph 1 of this document.',
  'The contents of paragraph 1 are true and paragraph 2 is true to my records.',
  'Paragraph 1 is true. Paragraph 2 is true to my knowledge.',
  'The contents of paragraphs 1, 2 and 3 are true to my knowledge.',
  'I verify paragraph 1 of this affidavit.',
]
const SOUND_HI = [
  'सभी अनुच्छेद सत्य हैं।',
  'मैं इस दस्तावेज़ के सभी पैरा और उप-पैरा सत्यापित करता हूँ।',
  'अनुच्छेद 1 सही है।',
  'पैरा 2 मेरे रिकॉर्ड के अनुसार सही है।',
  'अनुच्छेद 1 और 2 सही हैं।',
  'पैरा 1, 2 सही हैं।',
  'पैरा 2(क) सही है।',
  'इस दस्तावेज़ के पैरा 1 सही है।',
  'पैरा 1 और 2 सही हैं।',
  'अनुच्छेद 1 सत्य है।',
  'पैरा 1, 2 और 3 सही हैं।',
  'इस शपथपत्र के पैरा 1 सही हैं।',
]

describe('sound verifications are quiet on every document type and stale ones are noticed', () => {
  it('has 23 document types and 17 that number their paragraphs beside a verification or affidavit', () => {
    expect(ALL_DEFINITIONS.length).toBe(23)
    expect(numberedTypes().length).toBe(17)
  })

  it('gives no notice for 12 ordinary sound verifications in English and Hindi on every type', () => {
    const falseAlarms: string[] = []
    for (const definition of ALL_DEFINITIONS) {
      for (const text of [...SOUND_EN, ...SOUND_HI]) {
        const m = build(definition, text)
        if (warnings(m, definition.id).length !== 0) falseAlarms.push(`${definition.id}: ${text}`)
        if (item(gate(m, definition.id))?.status === 'warn') falseAlarms.push(`gate ${definition.id}: ${text}`)
      }
    }
    expect(falseAlarms).toEqual([])
  })

  it('notices one stale number in every type that checks its numbered paragraphs, in English and Hindi', () => {
    const missed: string[] = []
    for (const definition of numberedTypes()) {
      for (const text of ['The contents of paragraph 99 are true to my knowledge.',
        'पैरा 99 सत्य है।']) {
        if (warnings(build(definition, text), definition.id).length === 0) missed.push(`${definition.id}: ${text}`)
      }
    }
    expect(missed).toEqual([])
  })
})

describe('the quiet cases', () => {
  it('reads a verification in three lists as covering all the paragraphs together', () => {
    expect(warnings(petition(9,
      'The contents of paragraphs 1 to 3 are true to my knowledge, 4 to 6 to my records, 7 to 9 on legal advice.'),
    'petition')).toEqual([])
    expect(warnings(petition(9,
      'पैरा 1 से 3 मेरे ज्ञान के अनुसार सत्य हैं, 4 से 6 मेरे अभिलेखों के अनुसार सत्य हैं, 7 से 9 कानूनी परामर्श पर सत्य हैं।'),
    'petition')).toEqual([])
  })

  it('judges the affidavit and the application against their own numbers', () => {
    for (const text of ['The contents of paragraphs 1 to 2 of the application are true to my knowledge.',
      'The contents of paragraphs 1 to 4 of the affidavit are true to my knowledge.',
      'The contents of paragraph 4 of the affidavit are true to my knowledge.',
      'आवेदन के पैरा 1 और 2 सत्य हैं।',
      'शपथपत्र के पैरा 4 सत्य हैं।']) {
      expect(warnings(application(text), 'misc_application'), text).toEqual([])
    }
    for (const text of ['The contents of paragraph 4 of the application are true to my knowledge.',
      'आवेदन के पैरा 4 सत्य हैं।']) {
      expect(warnings(application(text), 'misc_application').length, text).toBeGreaterThan(0)
    }
    // A petition has no application part: the words name an uncertain part and stay quiet.
    expect(warnings(petition(2, 'The contents of paragraph 5 of the application are true.'), 'petition')).toEqual([])
  })

  it('is quiet about a paragraph of another paper named, unless "this" or "इस" stands before it', () => {
    for (const text of ['The contents of paragraph 5 of the counter affidavit are denied.',
      'The contents of paragraph 5 of the rejoinder affidavit are denied.',
      'The contents of paragraph 5 of the petition are denied.',
      'The contents of paragraph 5 of the plaint are denied.',
      'The contents of paragraph 5 of the order are denied.',
      'प्रति शपथपत्र के पैरा 5 का खंडन किया गया है।',
      'जवाबी शपथपत्र के पैरा 5 का खंडन किया गया है।',
      'प्रतिपत्र के पैरा 5 का खंडन किया गया है।',
      'प्रत्युत्तर शपथपत्र के पैरा 5 का खंडन किया गया है।',
      'याचिका के पैरा 5 का खंडन किया गया है।']) {
      expect(warnings(petition(2, text), 'petition'), text).toEqual([])
    }
    for (const text of ['The contents of paragraph 5 of this petition are denied.',
      'इस याचिका के पैरा 5 का खंडन किया गया है।',
      'इस शपथपत्र के पैरा 5 का खंडन किया गया है।']) {
      expect(warnings(petition(2, text), 'petition').length, text).toBeGreaterThan(0)
    }
  })

  it('reads a range that repeats the paragraph word', () => {
    expect(warnings(petition(3, 'The contents of paragraphs 1 to paragraph 3 are true to my knowledge.'), 'petition'))
      .toEqual([])
    expect(warnings(petition(3, 'पैरा 1 से पैरा 3 तक की अंतर्वस्तु सत्य है।'), 'petition')).toEqual([])
    for (const text of ['The contents of paragraphs 1 to paragraph 5 are true to my knowledge.',
      'पैरा 1 से पैरा 5 तक की अंतर्वस्तु सत्य है।']) {
      expect(warnings(petition(3, text), 'petition').length, text).toBeGreaterThan(0)
    }
    // A short range on an ordinary verification is still noticed.
    expect(warnings(petition(3, 'The contents of paragraphs 1 to 2 are true to my knowledge.'), 'petition').length)
      .toBeGreaterThan(0)
  })
})
