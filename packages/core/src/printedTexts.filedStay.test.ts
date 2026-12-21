// Review fix-sol item 2: the printed-text checks read the Filed under provision and the editable stay title.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { withStayTitleOverride } from './stayTitle'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { MatterBodyV1 } from './matter'

const AT = '2099-01-01T00:00:00Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})
const gate = (m: MatterBodyV1, documentId: string) => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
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
})
