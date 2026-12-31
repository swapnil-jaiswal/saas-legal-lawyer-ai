// The download gate blocks a document whose affidavit holds text while the verification it needs prints nothing. The
// gate asks the builder's own verification rule (buildDocument.verificationPrints), so Word and the gate cannot disagree.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { definitionFor, verificationRulePromptVersion } from './buildDocument'
import { setParagraphBasis } from './paragraphEdit'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1
const draft = (sectionId: string, text: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p`, text, factIds: [], basis: 'records' }] }] }) as SectionDraft
const multiDraft = (sectionId: string, paragraphs: readonly { id: string; text: string }[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text, factIds: [], basis: 'records' })) }] }) as SectionDraft
const courtTemplate = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const matter = (sections: Record<string, SectionDraft>): MatterBodyV1 => ({ kind: 'matter', version: 1, entryMode: 'full_form',
  impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [],
  chronology: [], annexures: [], interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [] }) as MatterBodyV1
const gate = (documentId: string, sections: Record<string, SectionDraft>, tmpl: CourtTemplateV1 = template) => exportGate({
  matter: matter(sections), template: tmpl,
  unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId } as ExportGateInput)
const item = (g: ReturnType<typeof gate>) => g.items.find((one) => one.id === 'verification_missing')

const title = (id: string): string => ALL_DEFINITIONS.find((one) => one.id === id)?.title ?? ''

// Each case: the document, the section that holds the affidavit text, and the verification section (or closing) that
// must hold text for the verification to print.
const cases = [
  { id: 'petition', text: 'affidavit', verify: 'verification' },
  { id: 'evidence_affidavit', text: 'statement_of_facts', verify: 'affidavit_closing' },
  { id: 'counter_affidavit', text: 'para_wise_reply', verify: 'verification' },
  { id: 'replication', text: 'reply', verify: 'verification' },
  { id: 'interim_relief_application', text: 'application_affidavit', verify: 'verification_block' },
] as const

describe('an affidavit with text and an empty verification blocks the download', () => {
  it.each(cases.slice(0, 4))('$id: blocks, names the document and says Verification is empty', ({ id, text, verify }) => {
    const g = gate(id, { [text]: draft(text, 'The deponent states the facts.') })
    // An old draft keeps the evidence affidavit's title in sentence case, as live main had it.
    const named = id === 'evidence_affidavit' ? 'Evidence affidavit' : title(id)
    expect(item(g)).toMatchObject({ status: 'block', detail: [`${named}: Verification is empty`] })
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('verification_missing')
    expect(verify).toBeTruthy()
  })

  it('names an old evidence affidavit as live main did', () => {
    const g = gate('evidence_affidavit', { statement_of_facts: draft('statement_of_facts', 'The deponent states the facts.') })
    expect(item(g)).toMatchObject({ status: 'block', detail: ['Evidence affidavit: Verification is empty'] })
  })

  it.each(cases.slice(0, 4))('$id: passes once the verification holds text', ({ id, text, verify }) => {
    const sections: Record<string, SectionDraft> = { [text]: draft(text, 'The deponent states the facts.') }
    if (verify !== 'verification_block') sections[verify] = draft(verify, 'I verify the contents of this affidavit.')
    expect(item(gate(id, sections))?.status).toBe('pass')
  })

  it.each(cases.slice(0, 4))('$id: an empty document is not blocked by this check', ({ id }) => {
    expect(item(gate(id, {}))?.status).toBe('pass')
  })

  it('blocks the evidence affidavit when its sections restart numbering and the clause cannot name them', () => {
    // A template that numbers each sworn section in its own group labels every section's first paragraph 1. The
    // verification then says "paragraph 1" for distinct paragraphs, so the gate must stop the file.
    const split = { ...template, numbering: {
      deponent_particulars: { group: 'dp', style: 'arabic', prefix: '', suffix: '' },
      statement_of_facts: { group: 'sf', style: 'arabic', prefix: '', suffix: '' },
      affidavit_closing: { group: 'ac', style: 'arabic', prefix: '', suffix: '' },
    } } as CourtTemplateV1
    const sections: Record<string, SectionDraft> = {
      deponent_particulars: draft('deponent_particulars', 'The deponent states who he is.'),
      statement_of_facts: draft('statement_of_facts', 'The deponent states the facts.'),
      affidavit_closing: draft('affidavit_closing', 'The deponent closes his affidavit.'),
    }
    const g = gate('evidence_affidavit', sections, split)
    expect(item(g)).toMatchObject({ status: 'block',
      detail: ['Evidence affidavit: Verification is empty'] })
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('verification_missing')
  })
})

describe('a sworn paragraph with no basis is reported once, not as an empty verification too', () => {
  const withoutBasis = (sectionId: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
    staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `${sectionId}-p`, text: 'Zorvan Quillfeather states the facts.', factIds: [], basis: null }] }] }) as SectionDraft

  it('misc application: reports sworn_basis for Application and Affidavit in support and passes verification_missing', () => {
    const g = gate('misc_application', {
      application: withoutBasis('application'),
      application_affidavit: withoutBasis('application_affidavit'),
    }, courtTemplate())
    expect(g.items.find((one) => one.id === 'sworn_basis')).toMatchObject({
      status: 'block', detail: ['Application', 'Affidavit in support'] })
    expect(item(g)).toMatchObject({ status: 'pass', detail: [] })
    expect(g.blockedBy).not.toContain('verification_missing')
  })
})

describe('a paragraph holding only leftover placeholder marks is skipped like an empty one', () => {
  it.each(['}}', '[[]]'])('stay: a closing verification over a %j-only paragraph passes', (mark) => {
    const g = gate('stay', {
      stay_affidavit: multiDraft('stay_affidavit', [
        { id: 'a1', text: 'The deponent states the facts.' },
        { id: 'a2', text: mark },
      ]),
    }, courtTemplate())
    expect(item(g)?.status).toBe('pass')
    expect(g.blockedBy).not.toContain('verification_missing')
  })

  it.each(['}}', '[[]]'])('injunction_application: a closing verification over a %j-only paragraph passes', (mark) => {
    const g = gate('injunction_application', {
      application_affidavit: multiDraft('application_affidavit', [
        { id: 'a1', text: 'The deponent states the facts.' },
        { id: 'a2', text: mark },
      ]),
    }, courtTemplate())
    expect(item(g)?.status).toBe('pass')
    expect(g.blockedBy).not.toContain('verification_missing')
  })

  it.each(['}}', '[[]]'])('a reference to a %j-only paragraph is a missing reference that blocks', (mark) => {
    const g = gate('stay', {
      stay_application: multiDraft('stay_application', [
        { id: 's1', text: 'See {{para:a2}}.' },
        { id: 's2', text: 'More.' },
      ]),
      stay_affidavit: multiDraft('stay_affidavit', [
        { id: 'a1', text: 'The deponent states the facts.' },
        { id: 'a2', text: mark },
      ]),
    }, courtTemplate())
    const refs = g.items.find((one) => one.id === 'refs_missing')
    expect(refs?.status).toBe('block')
    expect(g.blockedBy).toContain('refs_missing')
  })
})

describe('interim relief keeps passing when its affidavit and verification both hold text', () => {
  it('passes when the affidavit holds text, since its closing verification prints', () => {
    const interim = 'interim_relief_application'
    expect(item(gate(interim, { application_affidavit: draft('application_affidavit', 'The applicant states the facts.') }))?.status)
      .toBe('pass')
  })

  it('passes when only the application is drafted: an empty affidavit swears to nothing', () => {
    const interim = 'interim_relief_application'
    expect(item(gate(interim, { application: draft('application', 'The application is made.') }))?.status).toBe('pass')
  })
})

describe('a rule-written petition verification whose source basis changed is flagged for review', () => {
  it('blocks the download until the verification is checked, leaving the stored words as they were', () => {
    const definition = definitionFor('petition')!
    const clause = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
      + 'paragraph 1 of the affidavit are true as per records.'
    const facts = draft('facts', 'Invented fact one.')
    const affidavit = draft('affidavit', 'Invented paragraph one.')
    const base = matter({ facts, affidavit })
    const verification = draft('verification', clause)
    const stamped: Record<string, SectionDraft> = {
      facts, affidavit,
      verification: { ...verification,
        revisions: [{ ...verification.revisions[0]!, promptVersion: verificationRulePromptVersion(base, definition) }] },
    }
    const before = gate('petition', stamped)
    expect(item(before)?.detail.includes('Verification is empty')).toBe(false)
    expect(item(before)?.detail.some((line) => line.includes('written by rule'))).toBe(false)
    const changed = setParagraphBasis({ ...base, sections: stamped }, 'affidavit', 'affidavit-p', 'personal_knowledge')
    const after = gate('petition', changed.sections as Record<string, SectionDraft>)
    expect(item(after)?.status).toBe('block')
    expect(item(after)?.detail.some((line) => line.includes('written by rule'))).toBe(true)
    expect(after.canExport).toBe(false)
  })
})
