// An affidavit's closing verification is a printed paragraph of its own run: the clause may name its own paragraph
// number, and never has to. A clause that leaves out a printed body paragraph, or names one that does not print,
// still warns.
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { paragraphLabels } from './paragraphLabels'
import { affidavitVerificationClause } from './sections'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, paras: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: paras }],
})
const para = (id: string, text: string, basis: Basis | null): Paragraph =>
  ({ id, text, factIds: [], basis })
const BODY_KEYS = ['deponent_particulars', 'statement_of_facts', 'documents_relied_on'] as const
const HI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']
const hi = (n: number): string => String(n).split('').map((c) => HI_DIGITS[Number(c)] ?? c).join('')

// The three body sections hold bodyCount printed paragraphs between them; affidavit_closing holds the clause alone.
const evidence = (bodyCount: number, clause: string, extra = 0): MatterBodyV1 => {
  const counts = { deponent_particulars: 1, statement_of_facts: bodyCount - 2 + extra, documents_relied_on: 1 }
  const sections: Record<string, SectionDraft> = {}
  for (const key of BODY_KEYS) {
    sections[key] = sec(key, Array.from({ length: counts[key] }, (_, i) =>
      para(`${key}-${String(i + 1)}`, `Invented ${key} ${String(i + 1)}.`, 'records')))
  }
  sections.affidavit_closing = sec('affidavit_closing', [para('clause', clause, null)])
  return {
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
    docTypeId: 'evidence_affidavit',
  }
}

const appClause = (bodyCount: number): { clause: string; matter: MatterBodyV1; clauseLabel: string | undefined } => {
  const draft = evidence(bodyCount, 'Invented clause.')
  const labels = paragraphLabels(draft, 'evidence_affidavit', tpl().numbering)
  const bodyParas: Paragraph[] = BODY_KEYS.flatMap((key) =>
    draft.sections[key]!.revisions[0]!.paragraphs.filter((p) => p.text.trim() !== ''))
  const clause = affidavitVerificationClause(bodyParas, (p) => labels.get(p.id) ?? null)!
  const matter = evidence(bodyCount, clause)
  return { clause, matter, clauseLabel: paragraphLabels(matter, 'evidence_affidavit', tpl().numbering).get('clause') }
}

const typedEn = (n: number): string =>
  `That the contents of paragraphs 1 to ${String(n)} of this affidavit are true to my knowledge`
const typedHi = (n: number): string =>
  `यह कि इस शपथपत्र के अनुच्छेद १ से ${hi(n)} मेरे ज्ञान के अनुसार सही हैं।`
const warns = (m: MatterBodyV1): string[] => counterAffidavitVerificationWarnings(m, 'evidence_affidavit', tpl())

describe('an affidavit clause that carries a paragraph number of its own', () => {
  it('raises no warning for the app clause naming the body, with the clause paragraph numbered', () => {
    for (const n of [3, 9, 12]) {
      const { clause, matter, clauseLabel } = appClause(n)
      expect(clause).toContain(`paragraphs 1 to ${String(n)}`)
      expect(clauseLabel).toBe(String(n + 1))
      expect(warns(matter), `${String(n)}: ${clause}`).toEqual([])
    }
  })

  it('raises no warning for a hand-typed clause in English and Hindi naming the body', () => {
    for (const n of [3, 9, 12]) {
      expect(warns(evidence(n, typedEn(n))), `en ${String(n)}`).toEqual([])
      expect(warns(evidence(n, typedHi(n))), `hi ${String(n)}`).toEqual([])
    }
  })

  it('warns once a body paragraph is added while the clause still names only the old ones', () => {
    for (const n of [3, 9, 12]) {
      const { clause, matter } = appClause(n)
      const added = evidence(n, clause, 1)
      expect(added.sections.statement_of_facts!.revisions[0]!.paragraphs.length)
        .toBe(matter.sections.statement_of_facts!.revisions[0]!.paragraphs.length + 1)
      expect(warns(added).length, `app ${String(n)}`).toBeGreaterThan(0)
      expect(warns(evidence(n, typedEn(n), 1)).length, `en ${String(n)}`).toBeGreaterThan(0)
      expect(warns(evidence(n, typedHi(n), 1)).length, `hi ${String(n)}`).toBeGreaterThan(0)
    }
  })

  it('allows the clause to name its own paragraph number and still warns on an unprinted number', () => {
    expect(warns(evidence(9, 'That the contents of paragraphs 1 to 10 of this affidavit are true to my knowledge')))
      .toEqual([])
    expect(warns(evidence(9, 'That the contents of paragraph 10 of this affidavit is true to my knowledge')))
      .toEqual([])
    expect(warns(evidence(9, 'That the contents of paragraphs 1 to 9 and paragraph 12 of this affidavit are true')).length)
      .toBeGreaterThan(0)
  })

  it('warns when the clause leaves out a printed body paragraph', () => {
    expect(warns(evidence(10, 'That the contents of paragraphs 1 to 9 of this affidavit are true to my knowledge'))
      .length).toBeGreaterThan(0)
    expect(warns(evidence(9, 'That the contents of paragraphs 1 to 8 of this affidavit are true to my knowledge'))
      .length).toBeGreaterThan(0)
  })
})
