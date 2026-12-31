// A replication verifies its reply: the plaintiff who verifies is named above DEPONENT, the advocate's block is set
// apart from the signature, and the Court and counsel step asks for the Deponent detail the file has a place for.
// The inputs are the first-visit walk's: Zorvan Quillfeather (plaintiff), Mirel Tandakar (defendant), advocate
// Invented Mira, enrolment UP 0000/2020, counsel for Invented Plaintiff, place Invented Town, date 2026-12-02.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor, printsDeponentName } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument, DocBlock, DocParagraph } from './document'
import type { PartValues, ExportGateInput } from './export'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'

const NOW = '2026-12-29T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, paras: [string, string, Basis | null][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({ id, text, factIds: [], basis })) }],
})

const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null,
  paperLayout: 2,
  bareFacts: 'Zorvan Quillfeather agreed to sell a plot to Mirel Tandakar on 4 January 2026.',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { advocateName: 'Invented Mira', advocateEnrolment: 'UP 0000/2020', counselFor: 'Invented Plaintiff',
    place: 'Invented Town', date: '2026-12-02' },
  sections: {
    reply: sec('reply', [['rp1', 'Invented reply paragraph about the plot.', 'records']]),
    verification: sec('verification', [['vp1', 'Invented verification paragraph.', 'records']]),
  },
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'replication', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(Object.entries(paragraphLabels(m, 'replication', tpl().numbering))),
    values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const textsOf = (blocks: readonly DocBlock[]): string[] => blocks
  .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b as DocParagraph]))
  .map((p) => p.runs.map((r) => r.text).join(''))

describe('a replication’s verification and advocate block', () => {
  it('names the plaintiff who verifies above DEPONENT', () => {
    const doc = build(matter())
    const verification = doc.sections.find((s) => s.part === 'verification_block')
    expect(verification).toBeDefined()
    const texts = textsOf(verification!.blocks)
    expect(texts.slice(-2)).toEqual(['Zorvan Quillfeather', 'DEPONENT'])
  })

  it.each(['en', 'hi'] as const)('prints no empty line between DEPONENT and the advocate block (%s)', (language) => {
    const m = matter()
    m.draftLanguage = language
    const doc = build(m)
    const verification = doc.sections.find((s) => s.part === 'verification_block')
    const advocate = doc.sections.find((s) => s.part === 'advocate_block')
    expect(textsOf(verification!.blocks).slice(-1)).toEqual([language === 'en' ? 'DEPONENT' : 'शपथकर्ता'])
    expect(advocate).toBeDefined()
    const texts = textsOf(advocate!.blocks)
    expect(texts[0]?.replace(/[\u200B-\u200D\uFEFF]/g, '').trim()).not.toBe('')
    expect(texts).toContain('Invented Mira')
  })

  it('asks the Court and counsel step for the Deponent detail the file prints', () => {
    const definition = definitionFor('replication')
    expect(definition).not.toBeNull()
    expect(printsDeponentName(definition!)).toBe(true)
  })
})

describe('a replication whose plaintiff is printed above DEPONENT', () => {
  const gate = (m: MatterBodyV1) => exportGate({ matter: m,
    template: { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
      numbering: Object.fromEntries(ALL_DEFINITIONS.flatMap((definition) => definition.sections.map((section) =>
        [section.key, { group: `section:${section.key}`, style: 'arabic' }]))) } as CourtTemplateV1,
    unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: 'replication',
  } as ExportGateInput)

  it('does not name the deponent detail blank when the file prints the named plaintiff there', () => {
    const m = matter()
    m.caseDetails = { ...m.caseDetails, court: 'Invented Court', bench: 'Invented Bench',
      caseNumber: 'Invented 1 of 2026' }
    const details = gate(m).items.find((item) => item.id === 'details_missing')?.detail ?? []
    expect(details).not.toContain('deponent')
  })


  it('prints the named plaintiff above DEPONENT when a blank petitioner row comes first', () => {
    const m = matter()
    m.parties = [
      { id: 'p0', role: 'petitioner', order: 1, name: '', aliases: [], description: '' },
      { id: 'p1', role: 'petitioner', order: 2, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ]
    const doc = build(m)
    const verification = doc.sections.find((s) => s.part === 'verification_block')
    expect(textsOf(verification!.blocks).slice(-2)).toEqual(['Zorvan Quillfeather', 'DEPONENT'])
  })
})
