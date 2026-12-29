// Review fix-sol item 2: the printed-text checks read the Filed under provision and the editable stay title.
import { describe, expect, it } from 'vitest'
import { exportGate, PLACEHOLDER_TEXT } from './exportGate'
import { printedTexts } from './printedTexts'
import { withStayTitleOverride } from './stayTitle'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { MatterBodyV1, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})
const delhi = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1
const draft = (sectionId: string, text: string, basis: 'records' | 'personal_knowledge' | null): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p`, text, factIds: [], basis }] }],
})
const gate = (m: MatterBodyV1, documentId: string, template: CourtTemplateV1 = tpl()) => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId,
} as ExportGateInput)
const item = (g: ReturnType<typeof gate>, id: string) => g.items.find((one) => one.id === id)

describe('the Filed under provision is a printed text', () => {
  it('reads it on a notice and blocks a party token or a leftover placeholder in it', () => {
    const notice = matter({ docTypeId: 'notice_tpa_106',
      interview: [{ key: 'filed_under', answer: 'Section [[PARTY_1]]', notApplicable: false, answeredAt: AT }] })
    expect(printedTexts(notice, 'notice_tpa_106', tpl()).map((one) => one.text)).toContain('Section [[PARTY_1]]')
    const g = gate(notice, 'notice_tpa_106')
    expect(item(g, 'token_unknown')).toEqual({ id: 'token_unknown', status: 'block', detail: ['Filed under, provision'] })
    expect(g.canExport).toBe(false)

    const marker = matter({ docTypeId: 'notice_tpa_106',
      interview: [{ key: 'filed_under', answer: 'Section {{made_up}}', notApplicable: false, answeredAt: AT }] })
    expect(item(gate(marker, 'notice_tpa_106'), 'placeholder_left')?.status).toBe('block')
  })

  it('keeps the default stay title and the filed provision readable when the override is blank', () => {
    for (const stored of [[''], []]) {
      const m = withStayTitleOverride(matter({ docTypeId: 'stay',
        docAnswers: { filed_under: 'Section 22 of the Invented Act' } }), stored)
      const texts = printedTexts(m, 'stay', tpl())
      expect(texts.map((one) => one.text)).toContain('Section 22 of the Invented Act')
      expect(texts.some((one) => one.section === 'Stay title' && one.text.trim() !== ''), JSON.stringify(stored)).toBe(true)
    }
  })

  it('reads a filled stay provision and never an empty one or one in a petition', () => {
    const filled = matter({ docTypeId: 'stay', docAnswers: { filed_under: 'Section 22 of the Invented Act' } })
    expect(printedTexts(filled, 'stay', tpl()).map((one) => one.text)).toContain('Section 22 of the Invented Act')
    expect(printedTexts(filled, 'petition', tpl()).map((one) => one.text)).not.toContain('Section 22 of the Invented Act')
    const empty = matter({ docTypeId: 'stay' })
    expect(printedTexts(empty, 'stay', tpl()).some((one) => one.section === 'Filed under')).toBe(false)
  })
})

describe('the editable stay title is a printed text', () => {
  it('blocks a party token written in its literals', () => {
    const m = withStayTitleOverride(matter({ docTypeId: 'stay' }), ['Section [[PARTY_1]]'])
    expect(printedTexts(m, 'stay', tpl()).map((one) => one.text)).toContain('Section [[PARTY_1]]')
    const g = gate(m, 'stay')
    expect(item(g, 'token_unknown')).toEqual({ id: 'token_unknown', status: 'block', detail: ['Stay title, line 1'] })
    expect(g.canExport).toBe(false)
  })

  it('blocks an unknown placeholder but not a known template placeholder', () => {
    const unknown = withStayTitleOverride(matter({ docTypeId: 'stay' }), ['In re {{made_up}}'])
    const blocked = gate(unknown, 'stay')
    expect(item(blocked, 'placeholder_left')?.status).toBe('block')
    expect(item(blocked, 'placeholder_left')?.detail[0]).toMatch(/^Stay title, line 1: /)

    const known = withStayTitleOverride(matter({ docTypeId: 'stay' }), ['{{court}}', '{{parties}}'])
    expect(item(gate(known, 'stay'), 'placeholder_left')?.status).toBe('pass')
  })

  it('prints a malformed stay title token as a blank and blocks once with a fresh reason', () => {
    for (const input of ['x {{Court}} y', 'x {{ court name }} y', 'x {{court1}} y', 'x {{ COURT }} y',
      '{{}}', '{{ }}']) {
      const m = withStayTitleOverride(matter({ docTypeId: 'stay' }), [input])
      const line = printedTexts(m, 'stay', tpl()).find((one) => one.section === 'Stay title')
      expect(line?.text, input).toBe(input.replace(/\{\{[^{}]*\}\}/, '__________'))
      const g = gate(m, 'stay')
      const blocked = item(g, 'placeholder_left')
      expect(blocked?.status, input).toBe('block')
      expect(blocked?.detail, input).toEqual([`Stay title, line 1: ${PLACEHOLDER_TEXT.unknown_placeholder}`])
      expect(g.canExport, input).toBe(false)
    }
  })
})

describe('a blank stay title override keeps the default title case-detail checks', () => {
  const stayMatter = (caseDetails: MatterBodyV1['caseDetails']): MatterBodyV1 => matter({
    docTypeId: 'stay', caseDetails,
    docAnswers: { filed_under: 'Section 22 of the Invented Act' },
    sections: {
      stay_application: draft('stay_application', 'Invented stay application paragraph.', null),
      stay_affidavit: draft('stay_affidavit', 'Invented stay affidavit paragraph.', 'personal_knowledge'),
    },
  })

  it('still names court, bench and case number for an all-blank override', () => {
    for (const stored of [[''], []]) {
      const m = withStayTitleOverride(stayMatter({}), stored)
      const detail = item(gate(m, 'stay'), 'details_missing')?.detail ?? []
      expect(detail, JSON.stringify(stored)).toContain('court')
      expect(detail, JSON.stringify(stored)).toContain('bench')
      expect(detail, JSON.stringify(stored)).toContain('case number')
    }
  })
})

describe('the Delhi stay title never prints the court or bench detail', () => {
  const stayMatter = (caseDetails: MatterBodyV1['caseDetails']): MatterBodyV1 => matter({
    docTypeId: 'stay', caseDetails,
    sections: {
      stay_application: draft('stay_application', 'Invented stay application paragraph.', null),
      stay_affidavit: draft('stay_affidavit', 'Invented stay affidavit paragraph.', 'personal_knowledge'),
    },
  })

  it('does not read a citation typed into the court or bench detail it never places', () => {
    const m = stayMatter({ court: 'See (2031) 4 ZQX 912 on this.', bench: 'See (2031) 4 QZX 913 on this.' })
    expect(printedTexts(m, 'stay', delhi()).some((one) => one.text.includes('ZQX') || one.text.includes('QZX'))).toBe(false)
    const g = gate(m, 'stay', delhi())
    expect(item(g, 'citations')?.detail).not.toContain('Case details, court')
    expect(item(g, 'citations')?.detail).not.toContain('Case details, bench')
    expect(item(g, 'citations')?.status).not.toBe('block')
  })

  it('names no court or bench blank when the Delhi stay template has no line for either', () => {
    const detail = item(gate(stayMatter({}), 'stay', delhi()), 'details_missing')?.detail ?? []
    expect(detail).not.toContain('court')
    expect(detail).not.toContain('bench')
    expect(detail).toContain('case number')
  })
})
