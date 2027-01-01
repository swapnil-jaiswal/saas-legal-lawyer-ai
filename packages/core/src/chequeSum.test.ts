// The demand of a new section 138 notice against the cheque amount: what passes, what waits for the advocate and the
// one confirmation. The rule that must never break: no Pass for a demand that is not exactly the cheque amount.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { CHEQUE_SUM_KEY, chequeDemandCheck, chequeDemandConfirmed, rupeesInWords, withChequeDemandConfirmed } from './chequeSum'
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
const item = (matter: MatterBodyV1) => exportGate({
  matter, template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId: 'notice_ni_138',
}).items.find((one) => one.id === 'cheque_demand_amount')
const pay = (sum: string): string => `You are hereby called upon to pay ${sum} within 15 days of receipt of this notice.`
const payHi = (sum: string): string => `आपसे अपेक्षा की जाती है कि आप चेक की राशि ${sum} इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।`
const own = (sum: string, draftLanguage: 'en' | 'hi', advocate: boolean): string => demandParagraph({ draftLanguage,
  docAnswers: { cheque_amount: '9,99,999' }, ...(advocate ? { caseDetails: { advocateName: 'Invented Advocate' } as never } : {}) })
  .replace(/(?:Rs|रु)\. 9,99,999\/-/u, sum)
type Wrap = readonly [string, (sum: string) => string]
const WRAPS: readonly Wrap[] = [['called upon', pay], ['Hindi', payHi],
  ['own English, client', (sum) => own(sum, 'en', true)], ['own English, self', (sum) => own(sum, 'en', false)],
  ['own Hindi, client', (sum) => own(sum, 'hi', true)], ['own Hindi, self', (sum) => own(sum, 'hi', false)]]

describe('a demand that is certainly the cheque amount passes', () => {
  const SURE: readonly (readonly [string, string])[] = [['5,000', 'Rs. 5,000'], ['5,000', 'Rs. 5000'], ['5000', 'Rs. 5,000/-'],
    ['5,000/-', 'Rs. 5,000'], ['Rs. 5,000', '₹5,000'], ['5,000', 'रु. ५,०००/-'], ['५,०००', 'रु. ५,०००'], ['5,000', '5,000 rupees'],
    ['5,000', 'Rs. 5,000/- (Rupees five thousand only)'], ['5,000', 'Rs. 5,000 (five thousand rupees)'],
    ['1,25,000', 'Rs. 1,25,000/- (Rupees One Lakh Twenty-Five Thousand only)'], ['5 lakh', 'Rs. 5 lakh'], ['500000', 'Rs. 5 lakh'],
    ['5,000.50', 'Rs. 5,000.50']]
  for (const [name, wrap] of WRAPS) {
    it.each(SURE)(`${name}: cheque %s, demand %s`, (cheque, sum) => {
      expect(item(notice(cheque, wrap(sum)))).toEqual({ id: 'cheque_demand_amount', status: 'pass', detail: [] })
    })
  }
  it('beside the story of an ordinary notice', () => {
    const story = ['My client lent you a loan of Rs. 5,000 on 3 January 2031.',
      'You issued cheque No. 123456 dated 01.02.2031 drawn on Invented Bank for Rs. 5,000/- towards the loan. The cheque was returned unpaid on 5 February 2031 with the reason "funds insufficient".']
    expect(item(notice('5,000', [...story, pay('Rs. 5,000')]))?.status).toBe('pass')
    expect(item(notice('5,000', [...story, pay('Rs. 5,000')].join(' ')))?.status).toBe('pass')
    for (const loan of ['The loan was Rs. 9,000.', 'The loan of Rs. 9,000 remains outstanding.', 'ऋण रु. ९,००० था।']) {
      expect(item(notice('5,000', [loan, pay('Rs. 5,000')]))?.status, loan).toBe('pass')
    }
  })
  it('names the payee by a registered name only', () => {
    const text = (name: string): string => `You are hereby called upon to pay Rs. 5,000 to ${name} within 15 days of receipt of this notice.`
    const m = { ...notice('5,000', text('Mirel Tandakar')), parties: [{ id: 'p', role: 'sender', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }] } as unknown as MatterBodyV1
    expect(item(m)?.status).toBe('pass')
    expect(item(notice('5,000', text('my client and five hundred more')))?.status).toBe('block')
  })
})

describe('everything else waits for the advocate', () => {
  // The sums of every earlier check of this rule and their neighbours, in both languages.
  const SUMS: readonly string[] = ['Rs. 4,000', 'रु. ४,०००', 'Rs. 6,000', 'Rs. 50,000', 'Rs. 500', 'Rs. 5,500',
    'Rs. 4,000 (Rupees four thousand only)', 'रु. ४,००० (रुपये चार हज़ार मात्र)', 'Rs. 4,000 (four thousand rupees)', 'रु. ४,००० (चार हज़ार रुपये)',
    'Rs. 4,000 (Rupees five thousand only)', 'Rs. 5,000 (Rupees four thousand only)', 'Rs. 5,000 (Rupees five hundred only)', 'Rs. 5,000 (and five hundred more)',
    'Rs. 3,000 and Rs. 3,000', 'रु. ३,००० और रु. ३,०००', 'Rs. 2,000 and Rs. 3,000', 'रु. २,००० और रु. ३,०००', 'Rs. 4,000 and Rs. 1,500',
    'Rs. 5,000 and an additional Rs. 500 in principal', 'रु. ५,००० और मूलधन के अतिरिक्त रु. ५००', 'Rs. 5,000 and Rs. 500 as interest', 'रु. ५,००० और ब्याज के रु. ५००',
    'Rs. 5,000 with costs of Rs. 500', 'Rs. 5,000, that is Rs. 5,000,', 'रु. ५,०००, यानी रु. ५,०००,', 'Rs. 5,000 and Rs. 500 plus 500/-', 'रु. ५,००० और रु. ५०० तथा ५००/-',
    'Rs. 5,000 plus 500/-', 'Rs. 5,000 and 3,000', 'Rs. 4000 plus INR 1500', 'रु. 4000 तथा INR 1500', 'Rs. 5,000 with interest at 12%', 'half of Rs. 5,000', 'twice Rs. 5,000',
    'Rs. 5,000 less Rs. 1,000', 'up to Rs. 5,000', 'five thousand rupees', 'पाँच हज़ार रुपये', '5,000', '5,000/-', 'Rs. 5 lakh', 'Rs. 5 thousand more', 'Rs. 05,000', 'Rs. 5,00', 'Rs. 50,00',
    'Rs. 5,000,000', 'Rs. 5,000.50', 'Rs. 5,000-6,000', '-Rs. 5,000', 'Rs. -5,000', 'USD 5,000', 'the said amount', 'उक्त राशि']
  for (const [name, wrap] of WRAPS) {
    it.each(SUMS)(`${name}: %s`, (sum) => {
      const m = notice('5,000', wrap(sum))
      expect(item(m)).toEqual({ id: 'cheque_demand_amount', status: 'block', detail: ['5,000', wrap(sum)] })
      expect(item(withChequeDemandConfirmed(m, true))).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: [] })
    })
  }
  const FURTHER: readonly string[] = ['You shall also pay Rs. 5,000 more.', 'Pay me Rs. 500 as well.', 'You must pay double the said amount.', 'A further 50000 is to be handed over.',
    'Another five thousand is to be handed over.', 'Two cheques of Rs. 5,000 and Rs. 5,000 were returned.', 'Your cheque of Rs. 9,000 was returned.', 'आपका रु. ९,००० का चेक वापस हुआ।', 'Rs. 9,000 is outstanding.', 'The loan of Rs. 9,000 is payable.', 'A further loan of Rs. 9,000 was given.', 'The loan was Rs. 9,000 and Rs. 500.', 'Hand over Rs. 5,000.', 'The balance amount is to be cleared too.',
    'आप रु. ५०० और दें।', 'आप ब्याज भी दें।', 'आप शेष राशि भी चुकाएँ।', 'पाँच हज़ार और देने हैं।', 'You will be liable to pay costs.', 'Fifty more are due.', 'पचास और देने हैं।', 'Interest at 18% is payable as well.', 'खर्च भी देना होगा।', pay('Rs. 5,000')]
  it.each(FURTHER)('another sentence can change the demand: %s', (more) => {
    expect(item(notice('5,000', [pay('Rs. 5,000'), more]))?.status).toBe('block')
    expect(item(notice('5,000', `${pay('Rs. 5,000')} ${more}`))?.status).toBe('block')
    expect(item(notice('5,000', `${more} ${pay('Rs. 5,000')}`))?.status).toBe('block')
  })
  it('another wording, another period, no demand at all and a cheque amount that cannot be read', () => {
    for (const text of ['You are requested to pay Rs. 5,000 within 15 days of receipt of this notice.', 'You are called upon to pay Rs. 5,000 within 7 days of receipt of this notice.',
      'You are not called upon to pay Rs. 5,000 within 15 days of receipt of this notice.', 'Your cheque for Rs. 5,000 was returned.', 'कृपया रु. ५,००० दें।']) {
      expect(item(notice('5,000', text))?.status, text).toBe('block')
    }
    for (const cheque of ['about 5,000', '2,500 + 2,500', '5,000 and 3,000', 'five thousand', '5,00']) {
      expect(item(notice(cheque, pay('Rs. 5,000')))?.status, cheque).toBe('block')
    }
  })
})

describe('the confirmation', () => {
  const m = notice('5,000', ['Your cheque was returned.', pay('Rs. 4,000')])
  const yes = withChequeDemandConfirmed(m, true)
  it('counts only for exactly this text and this cheque amount, and can be taken back', () => {
    expect(chequeDemandConfirmed(m, chequeDemandCheck(m))).toBe(false)
    expect(chequeDemandConfirmed(yes, chequeDemandCheck(yes))).toBe(true)
    const again = (cheque: string, demand: string): string | undefined => {
      const next = notice(cheque, ['Your cheque was returned.', demand], 2, { [CHEQUE_SUM_KEY]: String(yes.docAnswers?.[CHEQUE_SUM_KEY]) })
      return item(next)?.status
    }
    expect(again('5,000', pay('Rs. 4,000'))).toBe('warn')
    expect(again('5,000', pay('Rs. 4,001'))).toBe('block')
    expect(again('5,000', `${pay('Rs. 4,000')} `)).toBe('block')
    expect(again('6,000', pay('Rs. 4,000'))).toBe('block')
    expect(withChequeDemandConfirmed(yes, false).docAnswers).toEqual(m.docAnswers)
  })
  it('ends when a further sum is written anywhere', () => {
    const more = structuredClone(yes)
    more.sections.notice_body?.revisions[0]?.paragraphs.push({ id: 'x', text: 'Also pay Rs. 700.', factIds: [], basis: null })
    expect(item(more)).toEqual({ id: 'cheque_demand_amount', status: 'block', detail: ['5,000', `${pay('Rs. 4,000')}\nAlso pay Rs. 700.`] })
  })
  it('shows the cheque amount in Indian grouping, so the two are easy to compare', () => {
    expect(item(notice('125000', pay('Rs. 1,00,000')))?.detail[0]).toBe('1,25,000')
    expect(item(notice('५०००.५०', pay('Rs. 1,00,000')))?.detail[0]).toBe('5,000.50')
    expect(item(notice('about 5,000', pay('Rs. 5,000')))?.detail[0]).toBe('about 5,000')
  })
  it('is stored without a word of the notice, and never where nothing waits', () => {
    expect(String(yes.docAnswers?.[CHEQUE_SUM_KEY])).toMatch(/^[a-z0-9]+\.[a-z0-9]+\.\d+$/)
    const sure = notice('5,000', pay('Rs. 5,000'))
    expect(withChequeDemandConfirmed(sure, true).docAnswers).toEqual(sure.docAnswers)
  })
  it.each([null, 1])('an old draft (layout %s) keeps its warning and knows no confirmation', (layout) => {
    const old = notice('5,000', pay('Rs. 4,000'), layout)
    expect(item(old)).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['5,000', '4,000'] })
    expect(chequeDemandCheck(old)).toBeNull()
    expect(withChequeDemandConfirmed(old, true).docAnswers).toEqual(old.docAnswers)
  })
  it('says nothing was entered without a cheque amount, stops a visible blank and warns for another amount in its box', () => {
    expect(item(notice('', pay('Rs. 4,000')))?.status).toBe('empty')
    expect(item(notice('5,000', pay('Rs. ____')))?.detail).toEqual(['demand_amount_blank'])
    expect(item(notice('5,000', pay('Rs. 5,000'), 2, { demand_amount: '4,000' }))).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['5,000', '4,000'] })
  })
})

// Demands put together from parts, so the right answer is known before the app reads them: exact only when the one
// sum is the cheque amount and nothing stands beside it.
describe('generated demands with a known answer', () => {
  let seed = 20310101
  const pick = <T,>(list: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
    return list[(seed >>> 8) % list.length] as T
  }
  const grouped = (n: number): string => n.toLocaleString('en-IN')
  const hindi = (text: string): string => text.replace(/[0-9]/g, (d) => String.fromCharCode(0x0966 + Number(d)))
  const written = (n: number): string => {
    const figure = pick([grouped(n), String(n), hindi(grouped(n))])
    return pick([`Rs. ${figure}`, `Rs. ${figure}/-`, `₹${figure}`, `रु. ${figure}`, `INR ${figure}`, `${figure} rupees`, `Rs. ${figure} (Rupees ${rupeesInWords(n) ?? ''} only)`])
  }
  const AMOUNTS = [500, 4000, 5000, 12500, 50000, 99999, 125000, 500000, 1000000, 12345678]
  // Ten tests of 150, each with its own start, so that none of them is slow on a busy machine.
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])('never passes one that is not exact, and passes every exact one, part %i', (part) => {
    seed = 20310101 + part * 7919
    const wrong: string[] = []
    let exactOnes = 0
    for (let round = 0; round < 150; round += 1) {
      const cheque = pick(AMOUNTS)
      const sum = pick([cheque, cheque, cheque, cheque, cheque + pick([1, -1, 10, 100, 1000]), cheque * 10, Math.floor(cheque / 10) + 1, pick(AMOUNTS)])
      const extra = pick(['', '', '', '', '', '', ` and ${written(pick(AMOUNTS))}`, ` plus ${grouped(pick(AMOUNTS))}/-`, ` with interest of ${written(300)}`, ` तथा ${written(700)}`, ' and costs', ` (Rupees ${rupeesInWords(pick(AMOUNTS) + 7) ?? ''} only)`])
      const after = pick(['', '', '', '', '', `You shall also pay ${written(pick(AMOUNTS))}.`, `Hand over ${written(cheque)} too.`, `आप ${written(900)} भी दें।`])
      const text = pick(WRAPS)[1](`${written(sum)}${extra}`)
      const exact = sum === cheque && extra === '' && after === ''
      if (exact) exactOnes += 1
      const passed = item(notice(pick([grouped(cheque), String(cheque), `${grouped(cheque)}/-`]), after === '' ? text : pick([[text, after], [after, text], [`${text} ${after}`]])))?.status === 'pass'
      if (passed !== exact) wrong.push(`${String(cheque)} | ${text} | ${after} | ${passed ? 'passed' : 'waited'}`)
    }
    expect(wrong).toEqual([])
    expect(exactOnes).toBeGreaterThan(8)
  })
})
