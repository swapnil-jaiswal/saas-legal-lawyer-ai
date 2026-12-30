// Suit papers name their sides Plaintiff/Defendant in English and the Hindi words in a Hindi draft; the injunction
// cause title prints a court heading built from the court answer, and its Hindi title prints in Hindi; a
// whitespace-only reply is empty and blocks the download. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { paragraphLabels } from './paragraphLabels'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, Paragraph, SectionDraft, SectionId, Basis } from './matter'
import type { PartValues, ExportGateInput } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const VALUES: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: '2031-04-05', caseNumber: 'Invented Suit No. 1 of 2031', deponent: 'Zorvan Quillfeather' }
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({ sectionId, status: 'approved',
  currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] })
const CASE = { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
  advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
  deponent: 'Zorvan Quillfeather', place: 'Lucknow', date: '05-04-2031' }
const PARTIES = [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')]
const INJ_KEYS = ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
  'urgency_and_ex_parte_relief', 'injunction_prayer', 'application_affidavit'] as const
const sectionsFor = (keys: readonly string[]): Record<string, SectionDraft> => {
  const out: Record<string, SectionDraft> = {}
  for (const key of keys) out[key] = sec(key as SectionId, [para(`${key}-1`, 'Invented paragraph.')])
  return out
}
const build = (m: MatterBodyV1, document: string): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented', labels: paragraphLabels(m, document, tpl().numbering), values: VALUES, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const causeTexts = (doc: CaseDocument): string[] => doc.sections
  .filter((s) => s.part === 'cause_title' || s.sectionId === 'cause_title')
  .flatMap((s) => texts(s.blocks))
const headings = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks)
  .filter((b) => b.kind === 'heading').map((b) => (b.kind === 'heading' ? b.runs.map((r) => r.text).join('') : ''))
const allTexts = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => texts(s.blocks))
const gate = (m: MatterBodyV1, document: string) => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document,
} as ExportGateInput)

const replication = (draftLanguage: 'en' | 'hi', sections?: Record<string, SectionDraft>): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'replication', draftLanguage, paperLayout: 2, parties: PARTIES, caseDetails: CASE,
  sections: sections ?? { reply: sec('reply', [para('reply-1', 'Invented reply paragraph.')]),
    verification: sec('verification', [para('verification-1', 'Invented verification paragraph.')]) },
} as MatterBodyV1)
const injunction = (draftLanguage: 'en' | 'hi'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'injunction_application', draftLanguage, paperLayout: 2, parties: PARTIES, caseDetails: CASE,
  docAnswers: { court: 'Civil Judge (Senior Division), Lucknow', suit_number: 'Original Suit No. 17 of 2031' },
  sections: sectionsFor(INJ_KEYS),
} as MatterBodyV1)

describe('suit papers', () => {
  it('names a suit paper\'s proforma side Proforma defendant in English and Hindi, as the screen does', () => {
    const withProforma = (lang: 'en' | 'hi'): MatterBodyV1 => ({
      ...replication(lang), parties: [...PARTIES, party('pr1', 'proforma_respondent', 2, 'Invented Proforma')],
    } as MatterBodyV1);
    const en = causeTexts(build(withProforma('en'), 'replication'));
    expect(en).toContain('…Proforma defendant(s)');
    expect(en).not.toContain('…Proforma Respondent(s)');
    const hi = causeTexts(build(withProforma('hi'), 'replication'));
    expect(hi).toContain('…प्रपत्र प्रतिवादी(गण)');
  })

  it('prints Plaintiff and Defendant in an English replication cause title', () => {
    const cause = causeTexts(build(replication('en'), 'replication'))
    expect(cause).toContain('…Plaintiff(s)')
    expect(cause).toContain('…Defendant(s)')
    expect(cause).not.toContain('…Petitioner(s)')
    expect(cause).not.toContain('…Respondent(s)')
  })

  it('prints a built English and Hindi court heading for the injunction application', () => {
    const en = causeTexts(build(injunction('en'), 'injunction_application'))
    expect(en).toContain('BEFORE THE COURT OF Civil Judge (Senior Division), Lucknow')
    expect(en).not.toContain('Civil Judge (Senior Division), Lucknow')
    const hi = causeTexts(build(injunction('hi'), 'injunction_application'))
    expect(hi.some((line) => line.includes('सिविल जज (सीनियर डिवीजन)') && line.includes('के न्यायालय के समक्ष'))).toBe(true)
    expect(hi).not.toContain('Civil Judge (Senior Division), Lucknow')
  })

  it('prints the Hindi side words for the suit papers in a Hindi draft', () => {
    const SUIT: readonly (readonly [string, MatterBodyV1, string, string])[] = [
      ['replication', replication('hi'), '…वादी(गण)', '…प्रतिवादी(गण)'],
      ['injunction_application', injunction('hi'), 'वादी', 'प्रतिवादी'],
    ];
    for (const [id, m, plaintiff, defendant] of SUIT) {
      const all = allTexts(build(m, id))
      expect(all, id).toContain(plaintiff)
      expect(all, id).toContain(defendant)
      expect(all, id).not.toContain('Plaintiff')
      expect(all, id).not.toContain('Defendant')
    }
  })

  it('prints the Hindi title heading of the injunction application without its screen bracket', () => {
    const doc = build(injunction('hi'), 'injunction_application')
    expect(headings(doc)[0]).toBe('अस्थायी निषेधाज्ञा आवेदन')
    expect(allTexts(doc).join('\n')).not.toContain('(Application for temporary injunction)')
  })

  it('does not print bare headings for a whitespace-only evidence affidavit and blocks the download', () => {
    const ws: MatterBodyV1 = {
      ...emptyMatter(), docTypeId: 'evidence_affidavit', draftLanguage: 'en', paperLayout: 2, parties: PARTIES, caseDetails: CASE,
      sections: {
        deponent_particulars: sec('deponent_particulars', [para('deponent_particulars-1', '   ')]),
        statement_of_facts: sec('statement_of_facts', [para('statement_of_facts-1', '   ')]),
        affidavit_closing: sec('affidavit_closing', [para('affidavit_closing-1', '   ')]),
      },
    } as MatterBodyV1
    const printed = headings(build(ws, 'evidence_affidavit'))
    expect(printed).not.toContain('The deponent and their particulars')
    expect(printed).not.toContain('Statement of the deponent')
    expect(printed).not.toContain('Closing of the affidavit')
    const g = gate(ws, 'evidence_affidavit')
    expect(g.canExport).toBe(false)
    const item = g.items.find((one) => one.id === 'sections_missing')
    expect(item?.status).toBe('block')
    expect(item?.detail).toContain('The deponent and their particulars')
    expect(item?.detail).toContain('Statement of the deponent')
    expect(item?.detail).toContain('Closing of the affidavit')
  })

  it('does not print a bare reply heading for a whitespace-only rejoinder reply and blocks the download', () => {
    const ws: MatterBodyV1 = {
      ...emptyMatter(), docTypeId: 'rejoinder', draftLanguage: 'en', paperLayout: 2, parties: PARTIES, caseDetails: CASE,
      sections: {
        reply: sec('reply', [para('reply-1', '   ')]),
        rejoinder_affidavit: sec('rejoinder_affidavit', [para('rejoinder_affidavit-1', '   ')]),
      },
    } as MatterBodyV1
    expect(headings(build(ws, 'rejoinder'))).not.toContain('Reply to the replication')
    const g = gate(ws, 'rejoinder')
    expect(g.canExport).toBe(false)
    const item = g.items.find((one) => one.id === 'sections_missing')
    expect(item?.status).toBe('block')
    expect(item?.detail).toContain('Reply to the replication')
    expect(item?.detail).toContain('Affidavit in support of the rejoinder')
  })

  it('does not print a bare Brief facts heading for a whitespace-only brief and blocks the download', () => {
    const ws: MatterBodyV1 = {
      ...emptyMatter(), docTypeId: 'injunction_application', draftLanguage: 'en', paperLayout: 2, parties: PARTIES, caseDetails: CASE,
      docAnswers: { court: 'District Judge', suit_number: 'Original Suit No. 17 of 2031' },
      sections: { ...sectionsFor(INJ_KEYS), brief_facts: sec('brief_facts', [para('brief_facts-1', '   ')]) },
    } as MatterBodyV1
    expect(headings(build(ws, 'injunction_application'))).not.toContain('Brief facts')
    const g = gate(ws, 'injunction_application')
    expect(g.canExport).toBe(false)
    const item = g.items.find((one) => one.id === 'sections_missing')
    expect(item?.status).toBe('block')
    expect(item?.detail).toEqual(['Brief facts'])
    expect(item?.detail).not.toContain('brief_facts')
  })

  it('does not print a bare reply heading for a whitespace-only reply and blocks the download', () => {
    const ws = replication('en', { reply: sec('reply', [para('reply-1', '   ')]),
      verification: sec('verification', [para('verification-1', '   ')]) })
    expect(headings(build(ws, 'replication'))).not.toContain('Reply to the written statement')
    const g = gate(ws, 'replication')
    expect(g.canExport).toBe(false)
    const item = g.items.find((one) => one.id === 'sections_missing')
    expect(item?.status).toBe('block')
    expect(item?.detail).toContain('Reply to the written statement')
  })
})
