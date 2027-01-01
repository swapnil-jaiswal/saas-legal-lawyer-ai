// C1 petition verification by rule: only the petition gets a clause by rule; a changed paragraph opens its basis
// again so no stale clause can be downloaded; a Hindi petition gets the Hindi clause when the Hindi lines are on.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, verificationClauseByRule, verificationRuleScope } from './buildDocument'
import { editParagraph } from './paragraphEdit'
import { basisOf, setOneBasis } from './oneBasis'
import { revisionInForce } from './sections'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as unknown as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string, Basis | null][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({ id, text, factIds: [], basis })) }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge'], ['f2', 'Invented fact two.', 'records']]),
    affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
  },
  ...over,
})

const labels = (_key: string, _p: Paragraph, position: number): string => String(position + 1)
const report: AnnexureReport = { items: [], complete: true }
const swornItem = (m: MatterBodyV1) => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [], documentId: 'petition',
} as ExportGateInput).items.find((i) => i.id === 'sworn_basis')

describe('petition verification by rule: scope', () => {
  it('only the petition has a scope; every other paper has none', () => {
    expect(verificationRuleScope(definitionFor('petition')!)).toEqual(['facts', 'affidavit'])
    const others = ALL_DEFINITIONS.filter((d) => d.id !== 'petition')
      .filter((d) => verificationRuleScope(d).length > 0).map((d) => d.id)
    expect(others).toEqual([])
  })

  it('the reply paper gets no clause by rule', () => {
    const replication = definitionFor('replication')!
    const m = matter({ sections: { reply: sec('reply', [['r1', 'Invented reply paragraph.', 'personal_knowledge']]) } })
    expect(verificationClauseByRule(m, replication, labels)).toEqual({ clause: null, missing: [] })
  })
})

describe('petition verification by rule: changed words open the basis (not a fault: the clause names only numbers and bases)', () => {
  it('an edited paragraph loses its own basis; the rule names it as missing and the download stops', () => {
    const m = matter()
    const edited = editParagraph(m, { sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(edited.ok).toBe(true)
    if (!edited.ok) return
    const paragraph = revisionInForce(edited.matter.sections.facts)!.paragraphs.find((p) => p.id === 'f1')!
    expect(basisOf(edited.matter, paragraph)).toBeNull()
    const built = verificationClauseByRule(edited.matter, definitionFor('petition')!, labels)
    expect(built.clause).toBeNull()
    expect(built.missing).toEqual(['Facts paragraph 1'])
    expect(swornItem(edited.matter)?.status).toBe('block')
  })

  it('with one basis for the whole draft, the edited paragraph takes that stated basis again', () => {
    const m = setOneBasis(matter(), 'records')
    const edited = editParagraph(m, { sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(edited.ok).toBe(true)
    if (!edited.ok) return
    const paragraph = revisionInForce(edited.matter.sections.facts)!.paragraphs.find((p) => p.id === 'f1')!
    expect(basisOf(edited.matter, paragraph)).toBe('records')
  })
})

describe('petition verification by rule: Hindi', () => {
  const hindi = matter({ draftLanguage: 'hi' })
  it('English draft: English clause', () => {
    const built = verificationClauseByRule(matter(), definitionFor('petition')!, labels)
    expect(built.clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 of the '
      + 'facts and paragraph 1 of the affidavit are true to my personal knowledge and that the contents of paragraph 2 '
      + 'of the facts are true as per records.')
  })
  it('Hindi draft with the Hindi lines on: the clause is Hindi throughout', () => {
    const built = verificationClauseByRule(hindi, definitionFor('petition')!, labels, { language: 'hi', hindiLines: true })
    expect(built.clause).not.toBeNull()
    expect(built.clause!).not.toMatch(/[A-Za-z]/)
    expect(built.clause!.endsWith('।')).toBe(true)
  })
  it('Hindi draft with the Hindi lines off: English, exactly as every other Hindi paper prints it', () => {
    const built = verificationClauseByRule(hindi, definitionFor('petition')!, labels, { language: 'hi', hindiLines: false })
    expect(built.clause).toBe(verificationClauseByRule(matter(), definitionFor('petition')!, labels).clause)
  })
})
