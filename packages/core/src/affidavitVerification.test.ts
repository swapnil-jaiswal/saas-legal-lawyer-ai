// Every affidavit of a stay application, an application and a rejoinder ends with its own full verification, built
// from the ranges of that affidavit's paragraphs and the basis the advocate chose for each. The clause never carries
// the "no part of it is false" sentence, and the writ petition's own verification stays as it was.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { affidavitVerificationClause } from './sections'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument, DocBlock, DocParagraph } from './document'
import type { PartValues } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string, Basis | null][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({ id, text, factIds: [], basis })) }],
})

const matter = (sections: Record<string, SectionDraft>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  sections,
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const build = (document: DocumentId, m: MatterBodyV1, labels: Record<string, string>): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(Object.entries(labels)), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const buildWithRealLabels = (document: DocumentId, m: MatterBodyV1): CaseDocument =>
  build(document, m, Object.fromEntries(paragraphLabels(m, document, tpl().numbering)))

const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((s) => [...s.blocks])
const textsOf = (blocks: readonly DocBlock[]): string[] => blocks
  .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b as DocParagraph]))
  .map((p) => p.runs.map((r) => r.text).join(''))
const verificationTexts = (doc: CaseDocument): string[] => {
  const found = doc.sections.find((s) => s.part === 'verification_block')
  return found === undefined ? [] : textsOf(found.blocks)
}

const FORBIDDEN = /no part of it is false|nothing material has been concealed/i

describe('affidavit verification clauses', () => {
  it('ends the stay affidavit with its own full verification, ranges by basis, place, date and deponent', () => {
    const doc = build('stay', matter({
      stay_application: sec('stay_application', [['s1', 'Invented stay paragraph.', null]]),
      stay_affidavit: sec('stay_affidavit', [
        ['sa1', 'Invented first stay affidavit paragraph.', 'personal_knowledge'],
        ['sa2', 'Invented second stay affidavit paragraph.', 'personal_knowledge'],
        ['sa3', 'Invented records paragraph.', 'records'],
        ['sa4', 'Invented advice paragraph.', 'legal_advice'],
      ]),
    }), { s1: '1', sa1: '1', sa2: '2', sa3: '3', sa4: '4' })
    const texts = verificationTexts(doc)
    expect(texts[0]).toBe('VERIFICATION')
    expect(texts).toContain('I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 2 '
      + 'are true to my personal knowledge, that the contents of paragraph 3 are true as per records and that the '
      + 'contents of paragraph 4 are based on legal advice, which I believe to be true.')
    expect(texts.some((t) => t.startsWith('Place:'))).toBe(true)
    expect(texts.some((t) => t.startsWith('Date:'))).toBe(true)
    expect(texts[texts.length - 1]).toBe('DEPONENT')
    expect(texts.join('\n')).not.toMatch(FORBIDDEN)
    const order = doc.sections.map((s) => s.sectionId ?? s.part)
    expect(order.indexOf('verification_block')).toBeGreaterThan(order.indexOf('stay_affidavit'))
    expect(order.indexOf('verification_block')).toBeLessThan(order.indexOf('advocate_block'))
  })

  it('gives one application affidavit its own verification from its own paragraphs', () => {
    const doc = build('misc_application', matter({
      application: sec('application', [['ap1', 'Invented application paragraph.', null]]),
      application_affidavit: sec('application_affidavit', [
        ['aa1', 'Invented records paragraph.', 'records'],
        ['aa2', 'Invented advice paragraph.', 'legal_advice'],
      ]),
    }), { ap1: '1', aa1: '1', aa2: '2' })
    const texts = verificationTexts(doc)
    expect(texts[0]).toBe('VERIFICATION')
    expect(texts).toContain('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true '
      + 'as per records and that the contents of paragraph 2 are based on legal advice, which I believe to be true.')
    expect(texts[texts.length - 1]).toBe('DEPONENT')
    expect(texts.join('\n')).not.toMatch(FORBIDDEN)
  })

  it('ends the rejoinder affidavit with its own verification after it and before the advocate block', () => {
    const doc = build('rejoinder', matter({
      reply: sec('reply', [['rp1', 'Invented rejoinder reply paragraph.', null]]),
      rejoinder_affidavit: sec('rejoinder_affidavit', [
        ['ra1', 'Invented first rejoinder affidavit paragraph.', 'personal_knowledge'],
        ['ra2', 'Invented second rejoinder affidavit paragraph.', 'personal_knowledge'],
        ['ra3', 'Invented rejoinder records paragraph.', 'records'],
      ]),
    }), { rp1: '1', ra1: '1', ra2: '2', ra3: '3' })
    const texts = verificationTexts(doc)
    expect(texts[0]).toBe('VERIFICATION')
    expect(texts).toContain('I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 2 '
      + 'are true to my personal knowledge and that the contents of paragraph 3 are true as per records.')
    expect(texts.some((t) => t.startsWith('Place:'))).toBe(true)
    expect(texts.some((t) => t.startsWith('Date:'))).toBe(true)
    expect(texts[texts.length - 1]).toBe('DEPONENT')
    expect(texts.join('\n')).not.toMatch(FORBIDDEN)
    const order = doc.sections.map((s) => s.sectionId ?? s.part)
    expect(order.indexOf('verification_block')).toBeGreaterThan(order.indexOf('rejoinder_affidavit'))
    expect(order.indexOf('verification_block')).toBeLessThan(order.indexOf('advocate_block'))
  })

  it('names a single paragraph in the singular and keeps the writ petition verification untouched', () => {
    const doc = build('stay', matter({
      stay_affidavit: sec('stay_affidavit', [['sa1', 'Invented lone paragraph.', 'personal_knowledge']]),
    }), { sa1: '1' })
    expect(verificationTexts(doc)).toContain(
      'I, the deponent above named, do hereby verify that the contents of paragraph 1 are true to my personal knowledge.')
    // The petition still prints its own drafted verification section between its heading and Place and Date.
    const petition = build('petition', matter({
      affidavit: sec('affidavit', [['a1', 'Invented affidavit paragraph.', 'personal_knowledge']]),
      verification: sec('verification', [['v1', 'Invented verification paragraph.', 'personal_knowledge']]),
    }), { a1: '1', v1: '1' })
    const texts = verificationTexts(petition)
    expect(texts).toContain('Invented verification paragraph.')
    expect(texts.join('\n')).not.toContain('the deponent above named')
    expect(blocksOf(petition).length).toBeGreaterThan(0)
  })

  it('verifies the whole sworn statement of the evidence affidavit, numbered continuously across sections', () => {
    const m = matter({
      deponent_particulars: sec('deponent_particulars', [['dp1', 'Invented particulars.', 'personal_knowledge']]),
      statement_of_facts: sec('statement_of_facts', [
        ['sf1', 'Invented first fact.', 'records'],
        ['sf2', 'Invented second fact.', 'records'],
      ]),
      documents_relied_on: sec('documents_relied_on', [['dr1', 'Invented document paragraph.', 'records']]),
      affidavit_closing: sec('affidavit_closing', [['ac1', 'Invented closing paragraph.', 'personal_knowledge']]),
    })
    const labels = paragraphLabels(m, 'evidence_affidavit', tpl().numbering)
    expect(['dp1', 'sf1', 'sf2', 'dr1', 'ac1'].map((id) => labels.get(id))).toEqual(['1', '2', '3', '4', '5'])
    const doc = buildWithRealLabels('evidence_affidavit', m)
    const texts = verificationTexts(doc)
    expect(texts[0]).toBe('VERIFICATION')
    expect(texts).toContain('I, the deponent above named, do hereby verify that the contents of paragraph 1 and '
      + 'paragraph 5 are true to my personal knowledge and that the contents of paragraphs 2 to 4 are true as per '
      + 'records.')
    expect(texts.some((t) => t.startsWith('Place:'))).toBe(true)
    expect(texts.some((t) => t.startsWith('Date:'))).toBe(true)
    expect(texts[texts.length - 1]).toBe('DEPONENT')
    expect(texts.join('\n')).not.toMatch(FORBIDDEN)
    const order = doc.sections.map((s) => s.sectionId ?? s.part)
    expect(order.indexOf('verification_block')).toBeGreaterThan(order.indexOf('affidavit_closing'))
    expect(order.indexOf('verification_block')).toBeLessThan(order.indexOf('advocate_block'))
  })

  it('prints the DEPONENT signature line after the sworn verification of a counter affidavit', () => {
    const doc = build('counter_affidavit', matter({
      preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Invented preliminary submission.', null]]),
      para_wise_reply: sec('para_wise_reply', [['pr1', 'Invented para-wise reply.', null]]),
      verification: sec('verification', [['v1', 'Invented verification paragraph.', 'personal_knowledge']]),
    }), { ps1: '1', pr1: '2', v1: '1' })
    const texts = verificationTexts(doc)
    expect(texts[0]).toContain('VERIFICATION')
    expect(texts).toContain('Invented verification paragraph.')
    expect(texts[texts.length - 1]).toBe('DEPONENT')
  })

  it('prints the deponent opening and signature for application and rejoinder affidavits', () => {
    const app = build('misc_application', matter({
      application: sec('application', [['ap1', 'Invented application paragraph.', null]]),
      application_affidavit: sec('application_affidavit', [['aa1', 'Invented application affidavit.', 'records']]),
    }), { ap1: '1', aa1: '1' })
    const appSection = app.sections.find((s) => s.sectionId === 'application_affidavit')
    expect(appSection).toBeDefined()
    const appTexts = textsOf(appSection!.blocks)
    expect(appTexts.join('\n')).toContain('do hereby solemnly affirm')
    expect(appTexts.indexOf(appTexts.find((t) => t.includes('do hereby solemnly affirm'))!))
      .toBeLessThan(appTexts.indexOf('Invented application affidavit.'))
    expect(appTexts[appTexts.length - 1]).toBe('DEPONENT')

    const rejoinder = build('rejoinder', matter({
      reply: sec('reply', [['rp1', 'Invented reply paragraph.', null]]),
      rejoinder_affidavit: sec('rejoinder_affidavit', [['ra1', 'Invented rejoinder affidavit.', 'records']]),
    }), { rp1: '1', ra1: '1' })
    const rejoinderSection = rejoinder.sections.find((s) => s.sectionId === 'rejoinder_affidavit')
    expect(rejoinderSection).toBeDefined()
    const rejoinderTexts = textsOf(rejoinderSection!.blocks)
    expect(rejoinderTexts.join('\n')).toContain('do hereby solemnly affirm')
    expect(rejoinderTexts[rejoinderTexts.length - 1]).toBe('DEPONENT')
  })

  it('keeps original paragraph positions, skips blank or unsworn paragraphs and never guesses a label', () => {
    const paragraphs: Paragraph[] = [
      { id: 'a', text: 'Invented one.', factIds: [], basis: 'personal_knowledge' },
      { id: 'b', text: '   ', factIds: [], basis: null },
      { id: 'c', text: 'Invented two.', factIds: [], basis: null },
      { id: 'd', text: 'Invented three.', factIds: [], basis: 'records' },
    ]
    const asked: number[] = []
    const labels: Record<string, string> = { a: '1', d: '4' }
    const clause = affidavitVerificationClause(paragraphs, (paragraph, at) => {
      asked.push(at)
      return labels[paragraph.id] ?? null
    })
    expect(clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true '
      + 'to my personal knowledge and that the contents of paragraph 4 are true as per records.')
    expect(asked).toEqual([0, 3])
    expect(affidavitVerificationClause(paragraphs, (paragraph) => (paragraph.id === 'a' ? '1' : null))).toBeNull()
  })

  it('reads the real paragraph labels of the document, with a blank paragraph taking no number', () => {
    // Decision (gate-refs): a paragraph that does not print takes no label or number, so the printed paragraphs are
    // numbered 1 and 2 and the verification clause names them exactly as the file prints them.
    const doc = buildWithRealLabels('stay', matter({
      stay_affidavit: sec('stay_affidavit', [
        ['sa1', 'Invented first paragraph.', 'personal_knowledge'],
        ['sa2', '   ', null],
        ['sa3', 'Invented third paragraph.', 'records'],
      ]),
    }))
    const texts = verificationTexts(doc)
    expect(texts).toContain('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true '
      + 'to my personal knowledge and that the contents of paragraph 2 are true as per records.')
  })

  it.each(['}}', '[[]]'])('skips a %j-only paragraph in the closing verification and numbers only printed paragraphs', (mark) => {
    const m = matter({
      stay_affidavit: sec('stay_affidavit', [
        ['a1', 'The deponent states the facts.', 'records'],
        ['a2', mark, 'records'],
      ]),
    })
    const labels = paragraphLabels(m, 'stay', tpl().numbering)
    expect(labels.get('a1')).toBe('1')
    expect(labels.get('a2')).toBeUndefined()
    const doc = buildWithRealLabels('stay', m)
    expect(verificationTexts(doc)).toContain(
      'I, the deponent above named, do hereby verify that the contents of paragraph 1 are true as per records.')
    expect(doc.warnings.filter((w) => w.code === 'verification_empty')).toEqual([])
  })

  it.each(['}}', '[[]]'])('skips a %j-only paragraph in an injunction application closing verification', (mark) => {
    const m = matter({
      application_affidavit: sec('application_affidavit', [
        ['a1', 'The deponent states the facts.', 'records'],
        ['a2', mark, 'records'],
      ]),
    })
    const labels = paragraphLabels(m, 'injunction_application', tpl().numbering)
    expect(labels.get('a1')).toBe('1')
    expect(labels.get('a2')).toBeUndefined()
    const doc = buildWithRealLabels('injunction_application', m)
    expect(verificationTexts(doc)).toContain(
      'I, the deponent above named, do hereby verify that the contents of paragraph 1 are true as per records.')
    expect(doc.warnings.filter((w) => w.code === 'verification_empty')).toEqual([])
  })

  it('prints no verification when the closing section basis is missing or no slot names it', () => {
    const doc = build('evidence_affidavit', matter({
      deponent_particulars: sec('deponent_particulars', [['dp1', 'Invented particulars.', null]]),
      affidavit_closing: sec('affidavit_closing', [['ac1', 'Invented closing.', null]]),
    }), { dp1: '1', ac1: '1' })
    expect(verificationTexts(doc)).toEqual([])
    expect(doc.warnings.filter((w) => w.code === 'verification_empty').length).toBeGreaterThanOrEqual(1)
  })
})
