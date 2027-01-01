// The sum of a section 138 cheque notice: the advocate's own box decides, the text raises a note.
// New drafts (paperLayout 2) only; an old draft keeps the live check. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { demandParagraph } from './noticeDemand'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const SOFT = 'Check the amount in the demand yourself'
const FILED = { key: 'filed_under' as const, answer: 'Section 138 of the Negotiable Instruments Act',
  notApplicable: false, answeredAt: '2031-01-01T00:00:00.000Z' }
const notice = (answers: Record<string, string | boolean>, texts: readonly string[],
  opts: { lang?: 'en' | 'hi'; layout?: number } = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  ...(opts.layout === undefined ? {} : { paperLayout: opts.layout }),
  docTypeId: 'notice_ni_138',
  ...(opts.lang === undefined ? {} : { draftLanguage: opts.lang }),
  docAnswers: answers,
  interview: [FILED],
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'ns-1', text: 'Invented subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: texts.map((text, at) => ({ id: `nb-${String(at + 1)}`, text, factIds: [], basis: null })) }] },
  } as never,
})
const gate = (m: MatterBodyV1, documentId: 'notice_ni_138' | 'notice_tpa_106' = 'notice_ni_138') => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId,
})
const item = (m: MatterBodyV1) => gate(m).items.find((one) => one.id === 'cheque_demand_amount')
const app = (amount: string, lang: 'en' | 'hi' = 'en'): string =>
  demandParagraph({ ...(lang === 'hi' ? { draftLanguage: 'hi' } : {}), docAnswers: { cheque_amount: amount } })

describe('the cheque notice sum, new drafts (paperLayout 2)', () => {
  const rowsEn: readonly (readonly [string, Record<string, string | boolean>, readonly string[],
    { status: string; detail?: readonly string[] }])[] = [
    ['cheque 5,00,000, box empty, app demand with Rs. 5,00,000',
      { cheque_amount: '5,00,000' }, [app('5,00,000')], { status: 'pass' }],
    ['the same, demand says Rs. 4,00,000',
      { cheque_amount: '5,00,000' }, [app('4,00,000')], { status: 'warn', detail: ['5,00,000', '4,00,000'] }],
    ['box 4,50,000, cheque 5,00,000, demand 4,50,000',
      { cheque_amount: '5,00,000', demand_amount: '4,50,000' }, [app('4,50,000')], { status: 'warn', detail: ['5,00,000', '4,50,000'] }],
    ['box 4,50,000, cheque 5,00,000, demand 5,00,000',
      { cheque_amount: '5,00,000', demand_amount: '4,50,000' }, [app('5,00,000')], { status: 'warn', detail: ['5,00,000', '4,50,000'] }],
    ['box 5,00,000, cheque 5,00,000, demand 5,00,000',
      { cheque_amount: '5,00,000', demand_amount: '5,00,000' }, [app('5,00,000')], { status: 'pass' }],
    ['body tells the cheque of Rs. 5,00,000 was returned and the demand names no sum',
      { cheque_amount: '5,00,000' },
      ['Your cheque of Rs. 5,00,000 was returned unpaid.',
        'You are hereby called upon to pay within 15 days of receipt of this notice.'],
      { status: 'warn', detail: [SOFT] }],
    ['the same and the demand says the said amount',
      { cheque_amount: '5,00,000' },
      ['Your cheque of Rs. 5,00,000 was returned unpaid.',
        'You are hereby called upon to pay the said amount within 15 days of receipt of this notice.'],
      { status: 'warn', detail: [SOFT] }],
    ['body tells the cheque of Rs. 5,00,000 and a strict demand sentence with Rs. 5,00,000',
      { cheque_amount: '5,00,000' },
      ['Your cheque of Rs. 5,00,000 was returned unpaid.',
        'You are hereby called upon to pay Rs. 5,00,000 within 15 days of receipt of this notice.'],
      { status: 'pass' }],
    ['I demand that you pay Rs. ____ within 15 days',
      { cheque_amount: '5,00,000' }, ['I demand that you pay Rs. ____ within 15 days of receipt of this notice.'],
      { status: 'warn', detail: [SOFT] }],
    ['a strict demand sentence with the blank stops, as live',
      { cheque_amount: '5,00,000' }, ['You are hereby called upon to pay Rs. ____ within 15 days of receipt of this notice.'],
      { status: 'block', detail: ['demand_amount_blank'] }],
    ['app own demand paragraph with the blank',
      { cheque_amount: '5,00,000' }, [demandParagraph({})], { status: 'block', detail: ['demand_amount_blank'] }],
    ['both boxes empty, app demand paragraph with the blank',
      {}, [demandParagraph({})], { status: 'block', detail: ['demand_amount_blank'] }],
    // gf541: an empty cheque amount is stopped once by the required answer, not by the amount check, which
    // then says nothing was entered (empty).
    ['both boxes empty, strict demand with a figure',
      {}, ['You are hereby called upon to pay Rs. 5,00,000 within 15 days of receipt of this notice.'],
      { status: 'empty' }],
  ]

  it.each(rowsEn)('English: %s', (_name, answers, texts, expected) => {
    const found = item(notice(answers, texts, { layout: 2 }))
    expect(found?.status).toBe(expected.status)
    if (expected.detail !== undefined) expect(found?.detail).toEqual(expected.detail)
    if (expected.status === 'block') expect(found?.detail).toHaveLength(1)
    expect(gate(notice(answers, texts, { layout: 2 })).blockedBy.includes('cheque_demand_amount'))
      .toBe(expected.status === 'block')
  })

  // The same rows in Hindi, with the Hindi demand paragraph and with Devanagari digits in the demand.
  const rowsHi: readonly (readonly [string, Record<string, string | boolean>, readonly string[],
    { status: string; detail?: readonly string[] }])[] = [
    ['Hindi app demand equals the cheque, box empty',
      { cheque_amount: '5,00,000' }, [app('5,00,000', 'hi')], { status: 'pass' }],
    ['Hindi app demand names another sum',
      { cheque_amount: '5,00,000' }, [app('4,00,000', 'hi')], { status: 'warn', detail: ['5,00,000', '4,00,000'] }],
    ['Hindi box 4,50,000, cheque 5,00,000, demand 4,50,000',
      { cheque_amount: '5,00,000', demand_amount: '4,50,000' }, [app('4,50,000', 'hi')], { status: 'warn', detail: ['5,00,000', '4,50,000'] }],
    ['Hindi returned cheque figure, no sum in the demand',
      { cheque_amount: '5,00,000' },
      ['आपका ₹ 5,00,000 का चेक अपर्याप्त धनराशि के कारण वापस हुआ।',
        'आपसे अपेक्षा की जाती है कि आप यह राशि इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।'],
      { status: 'warn', detail: [SOFT] }],
    ['Hindi strict demand with a Devanagari figure',
      { cheque_amount: '5,00,000' },
      ['आपसे अपेक्षा की जाती है कि आप चेक की राशि रु. ५,००,००० इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।'],
      { status: 'pass' }],
    ['Hindi strict demand with a differing Devanagari figure',
      { cheque_amount: '5,00,000' },
      ['आपसे अपेक्षा की जाती है कि आप चेक की राशि रु. ४,००,००० इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।'],
      { status: 'warn', detail: ['5,00,000', '4,00,000'] }],
    ['Hindi Devanagari cheque box with a Devanagari demand figure',
      { cheque_amount: '५,००,०००' },
      ['आपसे अपेक्षा की जाती है कि आप चेक की राशि रु. ५,००,००० इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।'],
      { status: 'pass' }],
    ['Hindi blank demand in other wording stops',
      { cheque_amount: '5,00,000' },
      ['आपसे अपेक्षा की जाती है कि आप रु. ____ इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।'],
      { status: 'block', detail: ['demand_amount_blank'] }],
    ['Hindi app own demand paragraph with the blank',
      { cheque_amount: '5,00,000' }, [demandParagraph({ draftLanguage: 'hi' })],
      { status: 'block', detail: ['demand_amount_blank'] }],
  ]

  it.each(rowsHi)('%s', (_name, answers, texts, expected) => {
    const found = item(notice(answers, texts, { lang: 'hi', layout: 2 }))
    expect(found?.status).toBe(expected.status)
    if (expected.detail !== undefined) expect(found?.detail).toEqual(expected.detail)
    if (expected.status === 'block') expect(found?.detail).toHaveLength(1)
  })

  it('every row, old draft, keeps the live check', () => {
    // Live: one marked figure anywhere in the body that equals the cheque amount passes.
    const oldReturned = item(notice({ cheque_amount: '5,00,000' },
      ['Your cheque of Rs. 5,00,000 was returned unpaid.',
        'You are hereby called upon to pay the said amount within 15 days of receipt of this notice.'], {}))
    expect(oldReturned?.status).toBe('pass')
    // Live: the app blank paragraph only warns in an old draft.
    const oldBlank = gate(notice({ cheque_amount: '5,00,000' }, [demandParagraph({})], {}))
    expect(oldBlank.items.find((one) => one.id === 'cheque_demand_amount'))
      .toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['demand_amount_blank'] })
    expect(oldBlank.blockedBy).not.toContain('cheque_demand_amount')
    // Live: a strict blank demand gives the soft note in an old draft.
    const oldStrict = item(notice({ cheque_amount: '5,00,000' },
      ['You are hereby called upon to pay Rs. ____ within 15 days of receipt of this notice.'], {}))
    expect(oldStrict).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: [SOFT] })
    // Live: nothing entered stays empty, never a block.
    const oldEmpty = item(notice({}, ['You are called upon to pay the cheque amount within 15 days of receipt of this notice.'], {}))
    expect(oldEmpty?.status).toBe('empty')
  })

  it('the other notices are unchanged: no cheque amount check at all', () => {
    const tpa = notice({ cheque_amount: '5,00,000' }, ['Invented body.'], { layout: 2 })
    const other = { ...tpa, docTypeId: 'notice_tpa_106' as const }
    expect(gate(other, 'notice_tpa_106').items.find((one) => one.id === 'cheque_demand_amount')).toBeUndefined()
  })
})
