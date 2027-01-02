// Every new section 138 notice waits once for the advocate, who compares the demand with the cheque amount. The rule
// that must never break: in a new draft the app never says by itself that the demand is right. Invented data only.
import { describe, expect, it } from 'vitest'
import { CHEQUE_COMPARE, CHEQUE_COMPARED, CHEQUE_SUM_KEY, chequeAmountShown, chequeDemandCheck, chequeDemandConfirmed,
  rupeesInHindi, rupeesInWords, settleChequeTick, withChequeDemandConfirmed } from './chequeSum'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { demandParagraph } from './noticeDemand'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const notice = (cheque: string, texts: string | readonly string[], layout: number | null = 2, extra: Record<string, string> = {}): MatterBodyV1 => ({
  ...emptyMatter(), ...(layout === null ? {} : { paperLayout: layout }), docTypeId: 'notice_ni_138',
  docAnswers: { ...(cheque === '' ? {} : { cheque_amount: cheque }), ...extra },
  sections: { notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
    rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: (typeof texts === 'string' ? [texts] : texts).map((text, at) => ({ id: `nb-${String(at)}`, text, factIds: [], basis: null })) }] } } as never,
})
const gate = (matter: MatterBodyV1) => exportGate({
  matter, template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId: (matter.docTypeId ?? 'notice_ni_138') as never,
})
const item = (matter: MatterBodyV1) => gate(matter).items.find((one) => one.id === 'cheque_demand_amount')
const pay = (sum: string): string => `You are hereby called upon to pay ${sum} within 15 days of receipt of this notice.`
const own = (sum: string, draftLanguage: 'en' | 'hi'): string => demandParagraph({ draftLanguage, docAnswers: { cheque_amount: '9,99,999' } })
  .replace(/(?:Rs|रु)\. 9,99,999\/-/u, sum)

// Notice text (cheque Rs. 5,000) and the clearly different sum that the row names, if any.
const TEXTS: readonly (readonly [string, readonly string[], string | null])[] = [
  ['exactly the cheque amount', [pay('Rs. 5,000')], null],
  ['the same in the app’s own paragraph', [own('Rs. 5,000/-', 'en')], null],
  ['the same in Hindi', [own('रु. 5,000/-', 'hi')], null],
  ['another sum', [pay('Rs. 4,000')], '4,000'],
  ['another sum in Hindi', [own('रु. 4,000/-', 'hi')], '4,000'],
  ['a further sum with a sign', [pay('Rs. 5,000'), 'Also pay Rs. 700.'], null],
  ['a further small sum without a sign', [pay('Rs. 5,000'), 'Pay 50 more.'], null],
  ['a further request without a sum', [pay('Rs. 5,000'), 'Return the money.'], null],
  ['a second cheque', [pay('Rs. 5,000'), 'The second cheque is to be honoured too.'], null],
  ['a demand taken back', [pay('Rs. 5,000'), 'The demand above is withdrawn.'], null],
  ['a sum in parts', [pay('Rs. 4,000 with Rs. 1,500')], null],
  ['a sum in words only', [pay('rupees five thousand')], null],
  ['an unusual wording', ['Kindly settle the cheque.'], null],
  ['no demand', ['The cheque was returned unpaid.'], null],
]

describe('every new cheque notice waits for the advocate', () => {
  it.each(TEXTS)('%s', (_name, texts, other) => {
    const m = notice('5,000', texts)
    const sums = other === null ? ['5,000'] : ['5,000', other]
    expect(item(m)).toEqual({ id: 'cheque_demand_amount', status: 'block', detail: [CHEQUE_COMPARE, ...sums] })
    const yes = withChequeDemandConfirmed(m, true)
    // A different sum stays named after the confirmation, and the row is never a Pass.
    expect(item(yes)).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: [CHEQUE_COMPARED, ...sums] })
    expect(item(withChequeDemandConfirmed(yes, false))).toEqual(item(m))
  })
  it('names another sum typed in the demand box', () => {
    expect(item(notice('5,000', pay('Rs. 5,000'), 2, { demand_amount: '4,000' }))?.detail).toEqual([CHEQUE_COMPARE, '5,000', '4,000'])
    expect(item(notice('5,000', pay('Rs. 5,000'), 2, { demand_amount: '5000' }))?.detail).toEqual([CHEQUE_COMPARE, '5,000'])
  })
  it('names every different sum that the released warning names, and no other from the text', () => {
    for (const sum of ['Rs. 4,000', 'Rs. 4,000/-', 'Rupees 4,000', '4,000 rupees', '₹4,000', '₹४,०००', 'रु. 4,000', 'रु. ४,०००', '-₹5,000', 'Rs. 5,000.50', 'Rs. 5 lakh',
      'INR 4,000', 'Rs 5000', 'Rs. 5, 000', '4,000', 'Rs. 4,000 (Rupees five thousand only)', 'Rs. 5,000 and Rs. 4,000', 'Rs. 4,000-6,000', 'Rs. 4k']) {
      for (const text of [pay(sum), `The cheque of ${sum} was returned unpaid.`, `माँग ${sum} की है।`]) {
        const live = item(notice('5,000', text, null))
        const named = live?.status === 'warn' && live.detail.length === 2 ? live.detail[1] : undefined
        expect(item(notice('5,000', text))?.detail.slice(1), text).toEqual(named === undefined ? ['5,000'] : ['5,000', named])
      }
    }
  })
  it('names a different sum beside a cheque amount typed in Hindi digits too', () => {
    expect(item(notice('५,०००', pay('Rs. 4,000')))?.detail).toEqual([CHEQUE_COMPARE, '5,000', '4,000'])
    expect(item(notice('५,०००', pay('रु. ५,०००')))?.detail).toEqual([CHEQUE_COMPARE, '5,000'])
  })
  it('asks nothing of its own without a cheque amount, and a visible blank stops as before', () => {
    for (const m of [notice('', pay('Rs. 4,000')), notice('  ', pay('Rs. 4,000')), notice('5,000', '\u200B'), notice('5,000', '   ')]) {
      expect(item(m)).toEqual({ id: 'cheque_demand_amount', status: 'empty', detail: [CHEQUE_COMPARE] })
    }
    for (const blank of [pay('Rs. ____'), own('रु. ____', 'hi')]) {
      const m = notice('5,000', blank)
      expect(item(m)?.detail, blank).toEqual(['demand_amount_blank'])
      expect(item(withChequeDemandConfirmed(m, true))?.status, `${blank}: confirmed`).toBe('block')
    }
  })
  it('leaves the tenancy notice alone', () => {
    const m = { ...notice('5,000', pay('Rs. 4,000')), docTypeId: 'notice_tpa_106' } as unknown as MatterBodyV1
    expect(item(m)).toBeUndefined()
    expect(chequeDemandCheck(m)).toBeNull()
    expect(withChequeDemandConfirmed(m, true).docAnswers).toEqual(m.docAnswers)
  })
})

describe('the confirmation', () => {
  const texts = ['Your cheque was returned.', pay('Rs. 5,000')]
  const yes = withChequeDemandConfirmed(notice('5,000', texts), true)
  const held = (cheque: string, next: readonly string[]): string | undefined =>
    item(notice(cheque, next, 2, { [CHEQUE_SUM_KEY]: String(yes.docAnswers?.[CHEQUE_SUM_KEY]) }))?.status
  it('holds after the draft is opened again, and when the same text is drafted again', () => {
    expect(item(JSON.parse(JSON.stringify(yes)) as MatterBodyV1)?.status).toBe('warn')
    expect(held('5,000', texts)).toBe('warn')
    const again = structuredClone(yes)
    const body = again.sections.notice_body
    const last = body?.revisions[0]
    if (body === undefined || last === undefined) throw new Error('no body')
    body.revisions.push({ ...structuredClone(last), rev: 2 }); body.currentRev = 2
    expect(item(again)?.status).toBe('warn')
    body.revisions[1]!.paragraphs[0]!.text = 'Your cheque came back.'
    expect(item(again)?.status).toBe('block')
  })
  it('ends with any change of the text or of the cheque amount', () => {
    const [first, second] = texts as [string, string]
    for (const [cheque, next] of [['5,000', [first, pay('Rs. 5,001')]], ['5,000', [`${first} `, second]], ['5,000', [`${first}\u200B`, second]],
      ['5,000', [...texts, 'Pay 50 more.']], ['5,000', [second, first]], ['5,000', [`${first}${second}`]], ['5,000', [second]],
      ['5000', texts], ['6,000', texts], ['5,000.00', texts]] as const) {
      expect(held(cheque, next), `${cheque} | ${next.join(' | ')}`).toBe('block')
    }
  })
  it('a second tab with the older text keeps its own state, and a stale mark never counts', () => {
    const tab = { ...notice('5,000', [texts[0] ?? '', pay('Rs. 9,000')]), docAnswers: { ...yes.docAnswers } } as MatterBodyV1
    expect(chequeDemandConfirmed(tab, chequeDemandCheck(tab))).toBe(false)
    for (const mark of ['true', 'yes', '', 'x.y.1']) expect(item(notice('5,000', texts, 2, { [CHEQUE_SUM_KEY]: mark }))?.status, mark).toBe('block')
  })
  it('is stored without a word of the notice', () => {
    expect(String(yes.docAnswers?.[CHEQUE_SUM_KEY])).toMatch(/^[a-z0-9]+\.[a-z0-9]+\.\d+$/)
    expect(withChequeDemandConfirmed(yes, false).docAnswers).toEqual({ cheque_amount: '5,000' })
  })
  it.each([null, 1])('an old draft (layout %s) keeps its warning, its Pass and knows no confirmation', (layout) => {
    const old = notice('5,000', pay('Rs. 4,000'), layout)
    expect(item(old)).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['5,000', '4,000'] })
    expect(item(notice('5,000', pay('Rs. 5,000'), layout))).toEqual({ id: 'cheque_demand_amount', status: 'pass', detail: [] })
    expect(chequeDemandCheck(old)).toBeNull()
    expect(withChequeDemandConfirmed(old, true).docAnswers).toEqual(old.docAnswers)
  })
})

describe('any change ends the confirmation for good', () => {
  const text = pay('Rs. 4,000')
  const ticked = withChequeDemandConfirmed(notice('5000', text), true)
  const withText = (m: MatterBodyV1, next: string): MatterBodyV1 => ({ ...notice('', next), docAnswers: { ...m.docAnswers } })
  const withAmount = (m: MatterBodyV1, next: string): MatterBodyV1 => ({ ...m, docAnswers: { ...m.docAnswers, cheque_amount: next } })
  const status = (m: MatterBodyV1) => item(m)?.status
  it.each([
    ['another text', (m: MatterBodyV1) => withText(m, text.replace('15', '16')), (m: MatterBodyV1) => withText(m, text)],
    ['a space in the text', (m: MatterBodyV1) => withText(m, `${text} `), (m: MatterBodyV1) => withText(m, text)],
    ['another amount', (m: MatterBodyV1) => withAmount(m, '5001'), (m: MatterBodyV1) => withAmount(m, '5000')],
    ['an emptied amount', (m: MatterBodyV1) => withAmount(m, ''), (m: MatterBodyV1) => withAmount(m, '5000')],
    ['the same amount in another form', (m: MatterBodyV1) => withAmount(m, '5,000'), (m: MatterBodyV1) => withAmount(m, '5000')],
    ['a space after the amount', (m: MatterBodyV1) => withAmount(m, '5000 '), (m: MatterBodyV1) => withAmount(m, '5000')],
  ])('%s, then back again', (_name, away, back) => {
    expect(status(ticked)).toBe('warn')
    const changed = settleChequeTick(ticked, away(ticked))
    expect(status(changed)).not.toBe('warn')
    const restored = settleChequeTick(changed, back(changed))
    expect(status(restored)).toBe('block')
    expect(Object.keys(restored.docAnswers ?? {})).not.toContain('cheque_sum_confirmed')
    expect(status(settleChequeTick(restored, withChequeDemandConfirmed(restored, true)))).toBe('warn')
  })
  it('a record from elsewhere whose text moved under the tick does not get it back by an edit', () => {
    const moved = withText(ticked, text.replace('15', '16'))
    expect(status(settleChequeTick(moved, withText(moved, text)))).toBe('block')
  })
  it('a change of anything else keeps the tick and the very same body', () => {
    const other = { ...ticked, bareFacts: 'Invented facts.' }
    expect(settleChequeTick(ticked, other)).toBe(other)
    expect(status(other)).toBe('warn')
  })
  it('the tick given and taken back in one step stays as the advocate set it; a draft without one is left alone', () => {
    const plain = notice('5000', text)
    const given = withChequeDemandConfirmed(plain, true)
    expect(settleChequeTick(plain, given)).toBe(given)
    const taken = withChequeDemandConfirmed(given, false)
    expect(settleChequeTick(given, taken)).toBe(taken)
    const old = notice('5000', text, null)
    expect(settleChequeTick(old, old)).toBe(old)
  })
})

describe('the cheque amount on the screen', () => {
  const shown = (cheque: string, lang: 'en' | 'hi'): string => {
    const check = chequeDemandCheck(notice(cheque, pay('Rs. 5,000')))
    return check === null ? 'nothing' : chequeAmountShown(check, lang)
  }
  it.each([
    ['125000', '1,25,000 (Rupees one lakh twenty five thousand only)', '1,25,000 (एक लाख पच्चीस हज़ार रुपये मात्र)'],
    ['Rs. 5,000/-', '5,000 (Rupees five thousand only)', '5,000 (पाँच हज़ार रुपये मात्र)'],
    ['५,०००', '5,000 (Rupees five thousand only)', '5,000 (पाँच हज़ार रुपये मात्र)'],
    ['5,000.50', '5,000.50 (Rupees five thousand and fifty paise only)', '5,000.50 (पाँच हज़ार रुपये पचास पैसे मात्र)'],
    ['99,99,999', '99,99,999 (Rupees ninety nine lakh ninety nine thousand nine hundred ninety nine only)', '99,99,999 (निन्यानवे लाख निन्यानवे हज़ार नौ सौ निन्यानवे रुपये मात्र)'],
    ['about 5,000', 'about 5,000', 'about 5,000'],
    ['1.01', '1.01 (Rupees one and one paisa only)', '1.01 (एक रुपया एक पैसा मात्र)'],
    ['21.02', '21.02 (Rupees twenty one and two paise only)', '21.02 (इक्कीस रुपये दो पैसे मात्र)'],
    ['0.99', '0.99 (Ninety nine paise only)', '0.99 (निन्यानवे पैसे मात्र)'],
    ['०.०१', '0.01 (One paisa only)', '0.01 (एक पैसा मात्र)'],
    ['90071992547409.85', '90071992547409.85', '90071992547409.85'],
    ['९००७१९९२५४७४०९.८५', '९००७१९९२५४७४०९.८५', '९००७१९९२५४७४०९.८५'],
    ['99999999999.99', '99,99,99,99,999.99', '99,99,99,99,999.99'],
    ['100000000000.01', '100000000000.01', '100000000000.01'],
    ['999999999.999', '999999999.999', '999999999.999'],
    ['5,000.999', '5,000.999', '5,000.999'],
    ['5,000.500', '5,000.500', '5,000.500'],
    ['2.125 lakh', '2,12,500 (Rupees two lakh twelve thousand five hundred only)', '2,12,500 (दो लाख बारह हज़ार पाँच सौ रुपये मात्र)'],
  ])('%s', (typed, en, hi) => {
    expect(shown(typed, 'en')).toBe(en)
    expect(shown(typed, 'hi')).toBe(hi)
  })
  it('has one Hindi and one English word for every number below a hundred', () => {
    const all = Array.from({ length: 99 }, (_, at) => at + 1)
    expect(new Set(all.map(rupeesInHindi)).size).toBe(99)
    expect(new Set(all.map(rupeesInWords)).size).toBe(99)
    expect([10, 19, 20, 29, 39, 49, 59, 69, 79, 89, 90, 99].map(rupeesInHindi)).toEqual(['दस', 'उन्नीस', 'बीस', 'उनतीस', 'उनतालीस', 'उनचास', 'उनसठ', 'उनहत्तर', 'उनासी', 'नवासी', 'नब्बे', 'निन्यानवे'])
    expect(rupeesInHindi(0)).toBeNull()
  })
})

describe('the sign of an amount shown as typed', () => {
  // Every line on the screen writes "Rs." before the amount, so the sign that was typed never stands twice.
  it.each([['₹ 5,000.001', '5,000.001'], ['₹ 10000000000000', '10000000000000'], ['Rs. 10000000000000', '10000000000000'], ['10000000000000', '10000000000000']])(
    '%s', (typed, expected) => {
      expect(chequeDemandCheck(notice(typed, pay('Rs. 7,000')))?.cheque).toBe(expected)
    })
})
