import { describe, expect, it } from 'vitest'
import { choosableDates, hearingSheet, hearingSheetText } from './hearingSheet'
import { HEARING_DATES_MAX } from './hearingSheetTypes'
import type { HearingSheetInput } from './hearingSheetTypes'
import { translate } from './i18n'
import { emptyMatter } from './matterOps'
import type { ChronologyEntry, MatterBodyV1, Party } from './matter'

const row = (id: string, date: string | null, over: Partial<ChronologyEntry> = {}): ChronologyEntry => ({ id, date, dateText: date ?? 'In March',
  event: `Event ${id}`, factIds: [], annexureId: null, quote: null, status: 'confirmed', ...over })
const party = (id: string, role: Party['role'], name: string, over: Partial<Party> = {}): Party => ({ id, role, order: Number(id.slice(1)), name, aliases: [], description: '', ...over })
const entry = (id: string, hearingDate: string | null, orderNote: string, over: object = {}) => ({ id, hearingDate, orderNote, nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: '2031-01-01T00:00:00.000Z', updatedAt: '2031-01-01T00:00:00.000Z', removedAt: null, ...over })
const input = (matter: Partial<MatterBodyV1> & Record<string, unknown> = {}, over: Partial<HearingSheetInput> = {}): HearingSheetInput => ({
  matter: { ...emptyMatter(), ...matter } as MatterBodyV1, title: 'Invented petition', nextDate: null, orderNote: '', courtName: '', labelOf: (n) => `Annexure ${n}`, chosen: null, ...over })

describe('hearingSheet', () => {
  it('names everything an empty draft lacks and invents nothing', () => {
    const sheet = hearingSheet(input())
    expect(sheet.missing).toEqual(['case_number', 'next_date', 'last_order', 'dates', 'relief'])
    expect(sheet).toMatchObject({ title: 'Invented petition', lastOrder: null, impugned: null, dates: [], annexures: [], authorities: [], relief: '', interim: '' })
  })
  it('shows the newest five dates in the order of time, and keeps a row without a date for the advocate to choose', () => {
    const chronology = [row('a', '2030-05-01'), row('b', '2030-01-01'), row('c', null), row('d', '2030-06-01'), row('e', '2030-02-01'), row('f', '2030-03-01'), row('g', '2030-04-01')]
    expect(hearingSheet(input({ chronology })).dates.map((one) => one.id)).toEqual(['e', 'f', 'g', 'a', 'd'])
    expect(choosableDates({ ...emptyMatter(), chronology }).map((one) => one.id)).toEqual(['b', 'e', 'f', 'g', 'a', 'd', 'c'])
    expect(hearingSheet(input({ chronology }, { chosen: ['c', 'b', 'gone'] })).dates.map((one) => one.id)).toEqual(['b', 'c'])
    expect(hearingSheet(input({ chronology }, { chosen: chronology.map((one) => one.id) })).dates).toHaveLength(HEARING_DATES_MAX)
    expect(hearingSheet(input({ chronology }, { chosen: [] }))).toMatchObject({ dates: [], missing: expect.not.arrayContaining(['dates']) })
  })
  it('leaves out a row that waits for the advocate and an empty row', () => {
    const chronology = [row('a', '2030-05-01', { status: 'proposed', proposedBy: 'model' }), row('b', '2030-01-01', { event: '  ' }), row('c', '2030-02-01')]
    expect(hearingSheet(input({ chronology })).dates.map((one) => one.id)).toEqual(['c'])
  })
  it('gives a date its annexure by the label the draft prints', () => {
    const annexures = [{ id: 'x1', label: '', description: 'Notice', date: null, attached: true, scanned: false }, { id: 'x2', label: 'P-7', description: 'Lease deed', date: null, attached: true, scanned: false }]
    const sheet = hearingSheet(input({ annexures, chronology: [row('a', '2030-05-01', { annexureId: 'x1' }), row('b', '2030-06-01', { annexureId: 'none' })] }))
    expect(sheet.annexures).toEqual([{ label: 'Annexure 1', description: 'Notice' }, { label: 'P-7', description: 'Lease deed' }])
    expect(sheet.dates.map((one) => one.annexure)).toEqual(['Annexure 1', null])
  })
  it('takes the last order from the newest diary entry that holds one, never from a removed one, else from the draft', () => {
    const diary = [entry('1', '2030-03-01', 'Time granted.', { courtOrJudge: 'Court 4' }), entry('2', '2030-04-01', ' '), entry('3', '2030-05-01', 'Removed.', { removedAt: '2031-01-02T00:00:00.000Z' }), entry('4', null, 'No date.')]
    expect(hearingSheet(input({ diary }, { orderNote: 'Old note.' })).lastOrder).toEqual({ date: '2030-03-01', text: 'Time granted.', court: 'Court 4' })
    expect(hearingSheet(input({ diary: 'damaged' as never }, { orderNote: 'Old note.' })).lastOrder).toEqual({ date: null, text: 'Old note.', court: '' })
    expect(hearingSheet(input({ diary: [entry('4', null, 'No date.')] })).lastOrder).toMatchObject({ date: null, text: 'No date.' })
  })
  it('shows words that hold a hidden word as they are: hiding is for requests, and this page goes to nobody', () => {
    const parties = [party('p1', 'other_person', 'Invented Lane', { hidden: true })]
    expect(hearingSheet(input({ parties, reliefSought: 'Open Invented Lane.', chronology: [row('a', '2030-05-01', { event: 'Invented Lane was shut.' })] }))).toMatchObject({ relief: 'Open Invented Lane.', dates: [{ event: 'Invented Lane was shut.' }] })
  })
  it('reads the day of a row that holds only the date as written, and keeps the written words', () => {
    const chronology = [row('a', null, { dateText: '12.03.2030' }), row('b', '2030-01-05'), row('c', null, { dateText: 'early January' })]
    expect(hearingSheet(input({ chronology })).dates.map((one) => [one.id, one.dateText])).toEqual([['b', expect.any(String)], ['a', '12.03.2030']])
    expect(hearingSheet(input({ chronology: [chronology[2]!] }))).toMatchObject({ dates: [], missing: expect.arrayContaining(['dates']) })
  })
  it('orders and chooses by the written words that print when they can be read as a date, the picker date only else', () => {
    const withWords = row('a', '2030-06-12', { dateText: '3 March 2030' })
    const noWords = row('b', '2030-04-01', { dateText: '' })
    const unreadable = row('c', '2030-05-01', { dateText: 'early January' })
    expect(hearingSheet(input({ chronology: [withWords, noWords] })).dates.map((one) => one.id)).toEqual(['a', 'b'])
    expect(hearingSheet(input({ chronology: [withWords, noWords, unreadable] })).dates.map((one) => one.id)).toEqual(['a', 'b', 'c'])
  })
  it('names the sides, without a hidden word or a party whose role is not chosen', () => {
    const parties = [party('p1', 'respondent', 'Invented Board'), party('p2', 'petitioner', 'Meena Verma'), party('p3', 'petitioner', 'Hidden', { hidden: true }), party('p4', 'petitioner', 'Undecided', { roleChosen: false }), party('p5', 'petitioner', ' ')]
    expect(hearingSheet(input({ parties })).sides).toEqual({ first: ['Meena Verma'], second: ['Invented Board'] })
  })
  it('repeats the relief, the interim relief only when it is sought, the case details and the impugned order', () => {
    const matter = { reliefSought: ' Quash the order. ', stay: { sought: true, interimRelief: 'Stay it.' }, caseDetails: { caseNumber: 'WP 12 of 2031', court: 'Invented High Court', counselFor: 'the petitioner' },
      impugnedOrder: { text: 'Long words.', date: '2030-02-02', authority: 'Invented Office', reference: 'R-9' } }
    expect(hearingSheet(input(matter, { nextDate: '2031-05-05', courtName: 'Printed name' }))).toMatchObject({ relief: 'Quash the order.', interim: 'Stay it.', caseNumber: 'WP 12 of 2031',
      court: 'Invented High Court', counselFor: 'the petitioner', nextDate: '2031-05-05', impugned: { date: '2030-02-02', authority: 'Invented Office', reference: 'R-9' }, missing: ['last_order', 'dates'] })
    expect(hearingSheet(input({ ...matter, caseDetails: {}, stay: { sought: false, interimRelief: 'Left over.' } }, { courtName: 'Printed name' }))).toMatchObject({ court: 'Printed name', interim: '' })
  })
  it('lists each authority once, with the paragraph the advocate confirmed by hand', () => {
    const authority = (id: string, citation: string) => ({ id, ikDocId: '', title: `A${id} v. B`, citation, court: '', date: null, fetchedAt: '' })
    const authorities = [{ authority: authority('1', 'Invented Reports 1'), source: 'search', addedAt: '', identity: 'pending', passages: [] },
      { authority: authority('2', ''), source: 'manual', addedAt: '', identity: 'pending', passages: [], manualConfirmation: { authorityId: '2', paragraphNumber: '14', sourceUrl: '', passageHash: '', affirmed: true, confirmedAt: '' } }]
    expect(hearingSheet(input({ authorities: authorities as never })).authorities).toEqual([{ title: 'A1 v. B', citation: 'Invented Reports 1', paragraph: '' }, { title: 'A2 v. B', citation: '', paragraph: '14' }])
  })
  it('never throws on a damaged body and does not change the one it reads', () => {
    const matter = { chronology: undefined, parties: null, annexures: undefined, authorities: undefined, stay: undefined, reliefSought: undefined, impugnedOrder: undefined }
    expect(() => hearingSheet(input(matter as never))).not.toThrow()
    const kept = input({ chronology: [row('b', '2030-06-01'), row('a', '2030-05-01')] })
    const before = JSON.stringify(kept.matter)
    hearingSheet(kept)
    expect(JSON.stringify(kept.matter)).toBe(before)
  })
})

it('hearingSheetText writes the sheet as plain lines with the words of the language, dates as day, month and year', () => {
  const sheet = hearingSheet(input({ reliefSought: 'Quash the order.', chronology: [row('a', '2030-05-01', { dateText: '1 May 2030' })], caseDetails: { caseNumber: 'WP 12 of 2031' } }, { nextDate: '2031-05-05' }))
  const en = hearingSheetText(sheet, (key, params) => translate('en', key, params))
  expect(en.split('\n')[0]).toBe('Invented petition')
  for (const words of ['Case number: WP 12 of 2031', 'Next date: 05.05.2031', '1 May 2030: Event a', 'Relief sought', 'Quash the order.']) expect(en).toContain(words)
  expect(en).toContain('Not in this draft: Last order')
  expect(en).not.toMatch(/undefined|null|hearing_sheet\./)
  expect(hearingSheetText(sheet, (key, params) => translate('hi', key, params))).toContain('WP 12 of 2031')
})

it('the Hindi copy-failed sentence asks the browser to allow the copy, in grammatical words', () => {
  const hi = translate('hi', 'hearing_sheet.copy_failed')
  expect(hi).toBe('ब्राउज़र ने कॉपी करने की अनुमति नहीं दी। पन्ने के शब्द चुनकर कॉपी करें।')
  expect(hi).not.toContain('करने नहीं दिया')
})

describe('hearingSheet repairs', () => {
  it('orders parties as the paper prints them: by order then id, side by side, stored in any order', () => {
    const stored = [
      party('p3', 'petitioner', 'Third', { order: 3 }),
      party('p1', 'petitioner', 'First', { order: 1 }),
      party('p2', 'petitioner', 'Second', { order: 2 }),
      party('r2', 'respondent', 'Respondent Two', { order: 5 }),
      party('r1', 'respondent', 'Respondent One', { order: 4 }),
      party('f1', 'proforma_respondent', 'Proforma One', { order: 1 }),
    ]
    expect(hearingSheet(input({ parties: stored })).sides).toEqual({
      first: ['First', 'Second', 'Third'],
      second: ['Respondent One', 'Respondent Two', 'Proforma One'],
    })
  })
  it('orders equal order numbers by id and handles a case with twelve parties', () => {
    const parties: Party[] = Array.from({ length: 12 }, (_, i) => {
      const n = i + 1
      const role: Party['role'] = n <= 6 ? 'petitioner' : n <= 10 ? 'respondent' : 'proforma_respondent'
      return party(`p${n}`, role, `Party ${n}`, { order: n <= 6 ? n : n - 6 })
    })
    const reversed = [...parties].reverse()
    const sheet = hearingSheet(input({ parties: reversed }))
    expect(sheet.sides.first).toEqual(['Party 1', 'Party 2', 'Party 3', 'Party 4', 'Party 5', 'Party 6'])
    expect(sheet.sides.second).toEqual(['Party 7', 'Party 8', 'Party 9', 'Party 10', 'Party 11', 'Party 12'])
    const tied = [party('b', 'petitioner', 'Tie B', { order: 2 }), party('a', 'petitioner', 'Tie A', { order: 2 })]
    expect(hearingSheet(input({ parties: tied })).sides.first).toEqual(['Tie A', 'Tie B'])
  })
  it('chooses the last order and next date across several diary rows', () => {
    const diary = [
      entry('1', '2030-03-01', 'Old order.'),
      entry('2', '2030-06-01', 'Newest order.', { courtOrJudge: 'Court 2' }),
      entry('3', '2030-05-01', 'Middle order.'),
    ]
    expect(hearingSheet(input({ diary }, { nextDate: '2030-06-01' }))).toMatchObject({
      lastOrder: { date: '2030-06-01', text: 'Newest order.', court: 'Court 2' },
      nextDate: '2030-06-01',
    })
    // A row without a date never beats a dated one, even when held after it.
    const undated = [...diary, entry('4', null, 'Undated order.')]
    expect(hearingSheet(input({ diary: undated })).lastOrder).toMatchObject({ date: '2030-06-01', text: 'Newest order.' })
    // A date in the future is still the newest: no clock is read.
    expect(hearingSheet(input({ diary: [...diary, entry('5', '2099-01-01', 'Future order.')] })).lastOrder)
      .toMatchObject({ date: '2099-01-01', text: 'Future order.' })
    // Equal dates keep the order held: the first one stands.
    expect(hearingSheet(input({ diary: [entry('a', '2030-04-04', 'First held.'), entry('b', '2030-04-04', 'Second held.')] })).lastOrder)
      .toMatchObject({ text: 'First held.' })
    // A damaged or missing next date reads as none.
    expect(hearingSheet(input({}, { nextDate: '2030-02-30' })).nextDate).toBeNull()
    expect(hearingSheet(input({}, { nextDate: null })).nextDate).toBeNull()
  })
  it('says in Hindi what the draft does not hold, for one item and for several', () => {
    expect(translate('hi', 'hearing_sheet.missing', { items: 'मुकदमा संख्या' })).toBe('इस मसौदे में नहीं: मुकदमा संख्या')
    const sheet = hearingSheet(input())
    const hi = hearingSheetText(sheet, (key, params) => translate('hi', key, params))
    expect(hi).toContain('इस मसौदे में नहीं: मुकदमा संख्या, अगली तारीख, पिछला आदेश, मुख्य तारीखें, माँगी गई राहत')
    expect(hi).not.toContain('नहीं है')
  })
})
