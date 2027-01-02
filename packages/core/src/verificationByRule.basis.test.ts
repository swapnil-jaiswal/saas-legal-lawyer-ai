// C1 petition verification by rule: the clause the rule writes states no fact of its own, so it asks no basis and the
// download does not wait for one. A clause the advocate changed by hand asks its basis as today. Invented data only.
import { describe, expect, it } from 'vitest'
import { sectionAsksBasis, sectionAsksBasisIn } from './buildDocument'
import { editParagraph, undoEdit } from './paragraphEdit'
import { exportGate } from './exportGate'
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

const report: AnnexureReport = { items: [], complete: true }
const swornItem = (m: MatterBodyV1) => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [], documentId: 'petition',
} as ExportGateInput).items.find((i) => i.id === 'sworn_basis')

import { setOneBasis } from './oneBasis'

const RULE_EN = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and paragraph 1 '
  + 'of the affidavit are true to my personal knowledge.'
const RULE_HI = 'मैं, ऊपर नामित अभिसाक्षी, सत्यापित करता हूँ कि तथ्यों के प्रस्तर 1 के कथन मेरी निजी जानकारी के अनुसार सत्य हैं।'

const verification = (text: string, by: 'rule' | 'ai'): SectionDraft => ({
  sectionId: 'verification', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: by === 'ai' ? 'invented-model' : null,
    promptVersion: by === 'rule' ? 'rule-verification:v1:invented' : 'v3',
    paragraphs: [{ id: 'v1', text, factIds: [], basis: null }] }],
})
const withVerification = (v: SectionDraft, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const m = matter(over)
  return { ...m, sections: { ...m.sections, verification: v } }
}
const handEdit = (m: MatterBodyV1, text: string) => {
  const out = editParagraph(m, { sectionId: 'verification', paragraphId: 'v1', text, at: AT })
  if (!out.ok) throw new Error(out.refused)
  return out
}
const asks = (m: MatterBodyV1): boolean => sectionAsksBasisIn(m.sections, 'petition', 'verification')

interface Row { label: string; m: () => MatterBodyV1; asks: boolean; gate: 'pass' | 'block'; detail: string[] }
const rows: Row[] = [
  { label: 'a clause written by rule, no basis of its own', m: () => withVerification(verification(RULE_EN, 'rule')),
    asks: false, gate: 'pass', detail: [] },
  { label: 'a clause the AI wrote, no basis of its own (as today)', m: () => withVerification(verification(RULE_EN, 'ai')),
    asks: true, gate: 'block', detail: ['Verification'] },
  { label: 'a rule clause the advocate changed by hand', m: () =>
    handEdit(withVerification(verification(RULE_EN, 'rule')), `${RULE_EN} Changed by hand.`).matter,
  asks: true, gate: 'block', detail: ['Verification'] },
  { label: 'a rule clause changed by hand, then undone', m: () => {
    const out = handEdit(withVerification(verification(RULE_EN, 'rule')), `${RULE_EN} Changed by hand.`)
    return undoEdit(out.matter, 'verification', 'v1', out.before)
  }, asks: false, gate: 'pass', detail: [] },
  { label: 'a rule clause changed by hand, undone and changed again', m: () => {
    const out = handEdit(withVerification(verification(RULE_EN, 'rule')), `${RULE_EN} Changed by hand.`)
    return handEdit(undoEdit(out.matter, 'verification', 'v1', out.before), `${RULE_EN} Changed by hand.`).matter
  }, asks: true, gate: 'block', detail: ['Verification'] },
  { label: 'a rule clause, the draft saved and reopened', m: () =>
    JSON.parse(JSON.stringify(withVerification(verification(RULE_EN, 'rule')))) as MatterBodyV1,
  asks: false, gate: 'pass', detail: [] },
  { label: 'a Hindi clause written by rule', m: () => withVerification(verification(RULE_HI, 'rule'), { draftLanguage: 'hi' }),
    asks: false, gate: 'pass', detail: [] },
  { label: 'a rule clause while a facts paragraph has no basis: only the facts are named', m: () => {
    const m = withVerification(verification(RULE_EN, 'rule'))
    const facts = m.sections.facts!
    const rev = facts.revisions[0]!
    return { ...m, sections: { ...m.sections, facts: { ...facts, revisions: [{ ...rev,
      paragraphs: rev.paragraphs.map((p) => (p.id === 'f1' ? { ...p, basis: null } : p)) }] } } }
  }, asks: false, gate: 'block', detail: ['Facts'] },
  { label: 'an AI clause with one basis for the whole draft (as today)', m: () =>
    setOneBasis(withVerification(verification(RULE_EN, 'ai')), 'records'), asks: true, gate: 'pass', detail: [] },
  { label: 'no verification drafted yet (as today)', m: () => matter(), asks: true, gate: 'pass', detail: [] },
]

describe('petition verification by rule: the clause asks no basis of its own', () => {
  for (const row of rows) {
    it(row.label, () => {
      const m = row.m()
      expect(asks(m), 'the card asks a basis').toBe(row.asks)
      const item = swornItem(m)
      expect(item?.status).toBe(row.gate)
      expect(item?.detail ?? []).toEqual(row.detail)
    })
  }

  it('every other section and paper asks exactly as the definition says', () => {
    const m = withVerification(verification(RULE_EN, 'rule'))
    for (const [document, section] of [['petition', 'facts'], ['petition', 'affidavit'], ['petition', 'grounds'],
      ['counter_affidavit', 'verification'], ['replication', 'verification']] as const) {
      expect(sectionAsksBasisIn(m.sections, document, section), `${document} ${section}`)
        .toBe(sectionAsksBasis(document, section))
    }
  })
})
