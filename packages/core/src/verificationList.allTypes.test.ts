// The paragraph-number check of a sworn verification or affidavit now reads every document type that numbers its
// paragraphs. A paragraph added or taken out after the list was typed warns, names the numbers the parts now print,
// and never changes the sworn text. A type with no number in its verification is left alone.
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
    else if (definition.numbering[section.key] !== undefined) sections[section.key] = sec(section.key, ['Invented one.', 'Invented two.'])
    else sections[section.key] = sec(section.key, ['Invented text.'])
  }
  return matter(definition.id, sections)
}
const petition = (facts: number, verification: string): MatterBodyV1 => matter('petition', {
  facts: sec('facts', Array.from({ length: facts }, (_, i) => `Invented fact ${String(i + 1)}.`)),
  affidavit: sec('affidavit', ['I, Mirel Tandakar, depose that I am the petitioner in the invented petition.']),
  verification: sec('verification', [verification]),
})

describe('verification paragraph numbers across every numbered document type', () => {
  it('warns on a stale number in the verification of every type that has one', () => {
    const types = numberedTypes()
    expect(types.length).toBeGreaterThan(10)
    for (const definition of types) {
      const g = gate(build(definition, 'The contents of paragraph 99 are true to my knowledge.'), definition.id)
      expect(item(g)?.status, definition.id).toBe('warn')
    }
  })

  it('raises no false alarm on a verification without numbers or one naming a paragraph that exists', () => {
    const falseAlarms: string[] = []
    for (const definition of numberedTypes()) {
      for (const text of ['The contents of all paragraphs are true to my knowledge.',
        'I verify all the paragraphs and sub-paragraphs of this document.',
        'The contents of paragraph 1 are true to my knowledge.',
        'The contents of paragraph 1(a) are true to my knowledge.'])
        if (item(gate(build(definition, text), definition.id))?.status !== 'pass') falseAlarms.push(`${definition.id}: ${text}`)
    }
    expect(falseAlarms).toEqual([])
  })

  it('warns on a petition when a paragraph is added after the list was typed, naming the numbers now printed', () => {
    const g = gate(petition(3, 'The contents of paragraphs 1 to 2 are true to my personal knowledge.'), 'petition')
    expect(item(g)?.status).toBe('warn')
    expect(item(g)?.detail).toContain('Facts: 1-3')
    expect(g.blockedBy).not.toContain('verification_numbers')
  })

  it('warns on a petition when a paragraph named in the old list no longer exists', () => {
    const g = gate(petition(2, 'The contents of paragraphs 1 to 3 are true to my personal knowledge.'), 'petition')
    expect(item(g)?.status).toBe('warn')
    expect(item(g)?.detail).toContain('Facts: 1-2')
  })

  it('raises no false alarm on sub-paragraphs, Hindi numerals or an approved text that covers all', () => {
    for (const text of ['The contents of paragraph 2(a) are true.', 'The contents of sub-paragraph (b) of paragraph 2 are true.',
      'The contents of paragraphs 1 and 2 are true.', 'अनुच्छेद २ का खंड (क) सही है।',
      'अनुच्छेद १ और २ सही हैं।', 'The contents of paragraphs 1 to 3 are true to my personal knowledge.'])
      expect(item(gate(petition(3, text), 'petition'))?.status, text).toBe('pass')
  })

  it('warns on the evidence affidavit whose closing names a paragraph that no longer exists, and leaves a notice alone', () => {
    const evidenceDefinition = ALL_DEFINITIONS.find((definition) => definition.id === 'evidence_affidavit')!
    const evidence = build(evidenceDefinition, 'The contents of paragraph 9 are true.')
    const warnings = counterAffidavitVerificationWarnings(evidence, 'evidence_affidavit', tpl())
    expect(warnings.length).toBeGreaterThan(0)
    expect(warnings[0]).toMatch(/^The deponent and their particulars: /)
    const notice = matter('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Invented subject.']),
      notice_body: sec('notice_body', ['I verify paragraph 9 and paras 1 to 5.']),
    })
    expect(counterAffidavitVerificationWarnings(notice, 'notice_tpa_106', tpl())).toEqual([])
  })
})
