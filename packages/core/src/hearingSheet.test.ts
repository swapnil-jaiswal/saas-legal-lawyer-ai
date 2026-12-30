import { describe, expect, it } from 'vitest'
import { NAME_NOT_RESTORED, choosableDates, hearingSheet, hearingSheetText, rowDay } from './hearingSheet'
import type { HearingSheetCitationNote } from './hearingSheet'
import type { AuthorityEntry } from './citations'
import { resolveExportRefs } from './exportRefs'
import { diaryNextDate } from './caseDiaryTracker'
import { HEARING_DATES_MAX } from './hearingSheetTypes'
import type { HearingSheetInput } from './hearingSheetTypes'
import { translate } from './i18n'
import { formatSuitCourtAnswer } from './civilCourts'
import { emptyMatter } from './matterOps'
import { ALL_DEFINITIONS } from './doctypes'
import type { Annexure, ChronologyEntry, MatterBodyV1, Party, SectionDraft, SectionId } from './matter'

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
  it('reads the one full date inside the written words, and keeps the old rule for two dates or a range', () => {
    expect(rowDay(row('a', '2030-05-01', { dateText: 'दिनांक ०५.०५.२०३० को आदेश' }))).toBe('2030-05-05')
    expect(rowDay(row('x', null, { dateText: '12.03.2030 ई.' }))).toBe('2030-03-12')
    expect(rowDay(row('y', null, { dateText: 'order dated 1st March 2030' }))).toBe('2030-03-01')
    expect(rowDay(row('z', null, { dateText: '12 अप्रैल ईसवी 2021' }))).toBe('2021-04-12')
    // The printed words decide the order even where the picker date differs.
    const words = row('a', '2030-05-01', { dateText: 'दिनांक ०५.०५.२०३० को आदेश' })
    const later = row('b', '2030-04-01', { dateText: '2 April 2030' })
    expect(hearingSheet(input({ chronology: [words, later] })).dates.map((one) => one.id)).toEqual(['b', 'a'])
    // A row whose words hold one date stands and is not reported as Key dates missing.
    const alone = hearingSheet(input({ chronology: [row('x', null, { dateText: '12.03.2030 ई.' })] }))
    expect(alone.dates.map((one) => one.id)).toEqual(['x'])
    expect(alone.missing).not.toContain('dates')
    // Two different dates or a range keep the old rule: the whole field only, else the picker date.
    expect(rowDay(row('r', '2030-04-01', { dateText: '01.03.2030 to 05.03.2030' }))).toBe('2030-04-01')
    expect(rowDay(row('r', null, { dateText: '01.03.2030 to 05.03.2030' }))).toBeNull()
    expect(hearingSheet(input({ chronology: [row('r', null, { dateText: '01.03.2030 to 05.03.2030' })] })).missing).toContain('dates')
    // Words with no full date and no picker date stay undated.
    expect(rowDay(row('u', null, { dateText: 'early January' }))).toBeNull()
  })
  it('reads a two-digit year in the typed date and shows the typed words when the picker names another day', () => {
    const typed = row('s', null, { dateText: '5/6/26' })
    expect(rowDay(typed)).toBe('2026-06-05')
    const sheet = hearingSheet(input({ chronology: [typed] }))
    expect(sheet.dates.map((one) => [one.id, one.dateText])).toEqual([['s', '5/6/26']])
    expect(sheet.missing).not.toContain('dates')
    const old = row('o', null, { dateText: '5/6/98' })
    expect(rowDay(old)).toBe('1998-06-05')
    const otherDay = row('d', '2030-06-02', { dateText: '5/6/26' })
    expect(rowDay(otherDay)).toBe('2026-06-05')
    expect(hearingSheet(input({ chronology: [otherDay] })).dates.map((one) => [one.id, one.dateText]))
      .toEqual([['d', '5/6/26']])
  })
  it('names plainly how many more dates the draft holds than the sheet shows', () => {
    const six = [0, 1, 2, 3, 4, 5].map((n) => row(`c${n}`, '2030-01-01', { dateText: '01.01.2030' }))
    const sheet = hearingSheet(input({ chronology: six }))
    expect(sheet.dates.map((one) => one.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
    expect(sheet.moreDates).toBe(1)
    expect(hearingSheetText(sheet, en)).toContain('More dates in this draft: 1')
    expect(hearingSheetText(sheet, hiT)).toContain('इस मसौदे में और तारीखें: 1')
    expect(hearingSheet(input({ chronology: six.slice(0, 5) })).moreDates).toBeUndefined()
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
      { authority: authority('2', ''), source: 'manual', addedAt: '', identity: 'pending', passages: [], manualConfirmation: { authorityId: '2', paragraphNumber: '14', sourceUrl: 'https://example.com/judgment/2', passageHash: 'b'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' } }]
    expect(hearingSheet(input({ authorities: authorities as never })).authorities).toEqual([
      { title: 'A1 v. B', citation: 'Invented Reports 1', paragraph: '', citationNote: 'not_checked' },
      { title: 'A2 v. B', citation: '', paragraph: '14', citationNote: '' },
    ])
  })
  it('notes a judgment whose citation check is not done or did not come out as found, and leaves a found or confirmed one plain', () => {
    const authority = (id: string, title: string, citation: string) => ({ id, ikDocId: '', title, citation, court: '', date: null, fetchedAt: '' })
    const manual = { authorityId: 'm1', paragraphNumber: '7', sourceUrl: 'https://example.com/judgment/7', passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' }
    const authorities = [
      { authority: authority('n1', 'One v. Two', 'Invented Reports 1'), source: 'search', addedAt: '', identity: 'not_checked', passages: [] },
      { authority: authority('n2', 'Three v. Four', 'Invented Reports 2'), source: 'search', addedAt: '', identity: 'pending', passages: [] },
      { authority: authority('n3', 'Five v. Six', 'Invented Reports 3'), source: 'search', addedAt: '', identity: 'not_found', passages: [] },
      { authority: authority('n4', 'Seven v. Eight', 'Invented Reports 4'), source: 'search', addedAt: '', identity: 'details_differ', passages: [] },
      { authority: authority('n5', 'Nine v. Ten', 'Invented Reports 5'), source: 'link', addedAt: '', identity: 'lookup_failed', passages: [] },
      { authority: authority('f1', 'Eleven v. Twelve', 'Invented Reports 6'), source: 'search', addedAt: '', identity: 'found', passages: [] },
      { authority: authority('m1', 'Thirteen v. Fourteen', 'Invented Reports 7'), source: 'manual', addedAt: '', identity: 'not_checked', passages: [], manualConfirmation: manual },
      { authority: authority('l1', 'Fifteen v. Sixteen', 'Invented Reports 8'), source: 'search', addedAt: '', identity: 'pending', passages: [], manualConfirmation: { ...manual, authorityId: 'l1' } },
    ]
    const sheet = hearingSheet(input({ authorities: authorities as never }))
    expect(sheet.authorities.map((one) => one.citationNote)).toEqual([
      'not_checked', 'not_checked', 'not_found', 'details_differ', 'not_checked', '', '', 'not_checked',
    ])
    const enText = hearingSheetText(sheet, en)
    expect(enText).toContain('Five v. Six, Invented Reports 3, Citation not found in the check')
    expect(enText).toContain('Seven v. Eight, Invented Reports 4, Details differ from the judgment found')
    expect(enText).toContain('Nine v. Ten, Invented Reports 5, Citation not yet checked')
    expect(enText).toContain('One v. Two, Invented Reports 1, Citation not yet checked')
    expect(enText).toContain('Thirteen v. Fourteen, Invented Reports 7, paragraph 7')
    expect(enText).not.toMatch(/Thirteen v\. Fourteen[^\n]*Citation/)
    expect(enText).not.toMatch(/Eleven v\. Twelve[^\n]*Citation/)
    const hiText = hearingSheetText(sheet, hiT)
    expect(hiText).toContain('One v. Two, Invented Reports 1, उद्धरण की जाँच अभी नहीं हुई')
    expect(hiText).toContain('Five v. Six, Invented Reports 3, जाँच में उद्धरण नहीं मिला')
    expect(hiText).toContain('Seven v. Eight, Invented Reports 4, मिले निर्णय से विवरण अलग हैं')
    expect(hiText).not.toMatch(/Eleven v\. Twelve[^\n]*उद्धरण/)
  })
  it('gives the citation note for every identity the type holds, and none for a valid manual confirmation', () => {
    const expectedNotes: Record<NonNullable<AuthorityEntry['identity']>, HearingSheetCitationNote> = {
      found: '',
      details_differ: 'details_differ',
      not_found: 'not_found',
      lookup_failed: 'not_checked',
      not_checked: 'not_checked',
      pending: 'not_checked',
    }
    const manual = { authorityId: 'm1', paragraphNumber: '7', sourceUrl: 'https://example.com/judgment/7', passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' }
    for (const identity of Object.keys(expectedNotes) as AuthorityEntry['identity'][]) {
      const one = { authority: { id: `a-${identity}`, ikDocId: '', title: 'One v. Two', citation: 'Invented Reports 1', court: '', date: null, fetchedAt: '' },
        source: 'search', addedAt: '', identity, passages: [] }
      expect(hearingSheet(input({ authorities: [one] as never })).authorities[0]?.citationNote).toBe(expectedNotes[identity])
      const confirmed = { ...one, source: 'manual', manualConfirmation: { ...manual, authorityId: `a-${identity}` } }
      expect(hearingSheet(input({ authorities: [confirmed] as never })).authorities[0]?.citationNote).toBe('')
    }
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
  it('prints the next date the tracker shows even when a later diary entry was adjourned', () => {
    const diary = [entry('1', '2031-03-04', 'Adjourned.', { nextDate: '2031-04-10' })]
    expect(hearingSheet(input({ diary }, { nextDate: '2031-03-03' })).nextDate).toBe('2031-03-03')
  })
  it('prints the next date it is given, never a diary date in its place', () => {
    const held = [entry('1', '2030-03-10', 'Adjourned.', { nextDate: '2030-04-20' })]
    expect(hearingSheet(input({ diary: held }, { nextDate: '2030-04-20' })).nextDate).toBe('2030-04-20')
    expect(hearingSheet(input({ diary: held }, { nextDate: '2030-03-10' })).nextDate).toBe('2030-03-10')
    // A removed entry records nothing.
    const removed = [entry('1', '2030-03-10', 'Adjourned.', { nextDate: '2030-04-20', removedAt: '2030-03-11T00:00:00.000Z' })]
    expect(hearingSheet(input({ diary: removed }, { nextDate: '2030-03-10' })).nextDate).toBe('2030-03-10')
  })
  it('names a missing next date and keeps whatever date it is given', () => {
    const diary = [
      entry('d1', '2030-03-10', 'Adjourned.', { nextDate: '2030-04-01', updatedAt: '2031-01-01T00:00:00.000Z' }),
      entry('d2', '2030-04-01', 'heard and disposed', { nextDate: null, updatedAt: '2031-01-02T00:00:00.000Z' }),
    ]
    const sheet = hearingSheet(input({ diary }, { nextDate: null }))
    expect(sheet.nextDate).toBeNull()
    expect(sheet.missing).toContain('next_date')
    expect(hearingSheetText(sheet, en)).toMatch(/Not in this draft: .*Next date/)
    expect(hearingSheet(input({ diary }, { nextDate: '2030-05-01' })).nextDate).toBe('2030-05-01')
  })
  it('keeps the next date when the diary already holds an entry without a note for that coming hearing', () => {
    const diary = [entry('d1', '2030-03-10', 'Adjourned.', { nextDate: '2030-04-01' }), entry('d2', '2030-04-01', '', { nextDate: null })]
    const sheet = hearingSheet(input({ diary }, { nextDate: '2030-04-01' }))
    expect(sheet.nextDate).toBe('2030-04-01')
    expect(sheet.missing).not.toContain('next_date')
  })
  it('chooses the last order and next date across several diary rows', () => {
    const diary = [
      entry('1', '2030-03-01', 'Old order.'),
      entry('2', '2030-06-01', 'Newest order.', { courtOrJudge: 'Court 2' }),
      entry('3', '2030-05-01', 'Middle order.'),
    ]
    expect(hearingSheet(input({ diary }, { nextDate: '2030-06-01' }))).toMatchObject({
      lastOrder: { date: '2030-06-01', text: 'Newest order.', court: 'Court 2' },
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

const sec = (sectionId: SectionId, texts: string[], rev = 1): SectionDraft => ({
  sectionId, status: 'approved', currentRev: rev, staleBecause: null,
  revisions: [{ rev, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at) => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: null })) }],
})
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params)
const hiT = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params)

describe('hearingSheet round two', () => {
  it('shows the prayer in force as the paper prints it, long or short, and names relief missing only when none exists', () => {
    const long = [
      `Quash the invented order ${'with every consequential direction '.repeat(12)}`.trim(),
      'A second prayer paragraph asking for costs.',
      'A third paragraph asking for any other relief.',
    ]
    const sheet = hearingSheet(input({ reliefSought: 'Old typed relief.', sections: { prayer: sec('prayer', long) } }))
    expect(sheet.relief).toBe(long.join('\n'))
    expect(sheet.missing).not.toContain('relief')
    // Only the revision in force is printed; an older stored revision never stands in for a missing pointer.
    const stored: SectionDraft = { ...sec('prayer', ['Old revision.']), currentRev: 2,
      revisions: [...sec('prayer', ['Old revision.']).revisions,
        { ...sec('prayer', ['Approved revision.']).revisions[0]!, rev: 2 }] }
    expect(hearingSheet(input({ sections: { prayer: stored } })).relief).toBe('Approved revision.')
    // The interim prayer is the interim relief in force.
    const both = { prayer: sec('prayer', ['Main prayer.']), interim_prayer: sec('interim_prayer', ['Stay the sale until the next date.']) }
    expect(hearingSheet(input({ sections: both }))).toMatchObject({ relief: 'Main prayer.', interim: 'Stay the sale until the next date.' })
    // An approved empty prayer is no prayer, and with nothing typed relief is missing.
    expect(hearingSheet(input({ sections: { prayer: sec('prayer', ['   ']) } })).missing).toContain('relief')
  })
  it('names a named party without a role as missing that role, and prints the person to be added only where the type has that side', () => {
    const parties = [
      party('p1', 'petitioner', 'Asha Verma'),
      party('p2', 'petitioner', 'Bina Undecided', { roleChosen: false }),
      party('p3', 'other_person', 'Rohan To Add', { order: 3 }),
      party('p4', 'other_person', 'Hidden Add', { hidden: true, order: 4 }),
    ]
    const sheet = hearingSheet(input({ parties }))
    // A petition has no such side: the person to be added is never printed as a respondent who is none.
    expect(sheet.sides).toEqual({ first: ['Asha Verma'], second: [] })
    expect(sheet.missing).toContain('party_role' as never)
    expect(hearingSheetText(sheet, en)).toContain('Party role')
    // The impleadment application has that side, and prints him after the respondents.
    const withSide = hearingSheet(input({ parties, docTypeId: 'other_party_application' }))
    expect(withSide.sides).toEqual({ first: ['Asha Verma'], second: ['Rohan To Add'] })
  })
  it('ranks two diary entries of one day by updatedAt then id, as the diary does, whatever order they are stored in', () => {
    const later = entry('b', '2030-04-04', 'Evening: stay granted.', { updatedAt: '2031-01-02T00:00:00.000Z' })
    const earlier = entry('a', '2030-04-04', 'Morning: adjourned.', { updatedAt: '2031-01-01T00:00:00.000Z' })
    expect(hearingSheet(input({ diary: [earlier, later] })).lastOrder).toMatchObject({ date: '2030-04-04', text: 'Evening: stay granted.' })
    expect(hearingSheet(input({ diary: [later, earlier] })).lastOrder).toMatchObject({ date: '2030-04-04', text: 'Evening: stay granted.' })
    // Equal stamps are settled by the smaller id, as the diary settles them.
    const tieA = entry('a', '2030-04-04', 'Tie: smaller id.', { updatedAt: '2031-01-02T00:00:00.000Z' })
    const tieB = entry('b', '2030-04-04', 'Tie: larger id.', { updatedAt: '2031-01-02T00:00:00.000Z' })
    expect(hearingSheet(input({ diary: [tieB, tieA] })).lastOrder).toMatchObject({ date: '2030-04-04', text: 'Tie: smaller id.' })
    expect(hearingSheet(input({ diary: [tieA, tieB] })).lastOrder).toMatchObject({ date: '2030-04-04', text: 'Tie: smaller id.' })
    // The last order and the next date both come from the one entry the diary ranks first, even when createdAt differs.
    const first = entry('1', '2030-03-01', 'Earlier created, later changed.', { createdAt: '2031-01-01T00:00:00.000Z',
      updatedAt: '2031-02-01T00:00:00.000Z', nextDate: '2030-04-09' })
    const second = entry('2', '2030-03-01', 'Later created, earlier changed.', { createdAt: '2031-02-01T00:00:00.000Z',
      updatedAt: '2031-01-01T00:00:00.000Z', nextDate: '2030-04-10' })
    const diary = [second, first]
    expect(diaryNextDate(diary)).toBe('2030-04-09')
    expect(hearingSheet(input({ diary }, { nextDate: diaryNextDate(diary) })).lastOrder)
      .toMatchObject({ date: '2030-03-01', text: 'Earlier created, later changed.' })
  })
  it('never lets an undated diary note beat the draft’s own order note', () => {
    const diary = [entry('4', null, 'Undated diary note.', { createdAt: '2031-05-01T00:00:00.000Z' })]
    expect(hearingSheet(input({ diary }, { orderNote: 'The draft note.' })).lastOrder).toEqual({ date: null, text: 'The draft note.', court: '' })
    // With no draft note the undated entry is all there is, so it still stands.
    expect(hearingSheet(input({ diary })).lastOrder).toMatchObject({ date: null, text: 'Undated diary note.' })
  })
  it('puts a hidden name back in a relief or order, or says plainly that it could not', () => {
    const parties = [party('p1', 'petitioner', 'Asha Verma'), party('p2', 'respondent', 'Bhanu Rao'), party('p3', 'respondent', 'Chand Iqbal')]
    expect(hearingSheet(input({ parties, reliefSought: 'Quash the order against [[PARTY_3]].' })).relief).toBe('Quash the order against Chand Iqbal.')
    expect(hearingSheet(input({ parties, stay: { sought: true, interimRelief: 'Stay against [[PARTY_2]].' } })).interim).toBe('Stay against Bhanu Rao.')
    expect(hearingSheet(input({ parties, diary: [entry('1', '2030-03-01', '[[PARTY_2]] shall file a reply.')] })).lastOrder?.text)
      .toBe('Bhanu Rao shall file a reply.')
    const lost = hearingSheet(input({ parties, reliefSought: 'Quash the order against [[PARTY_9]].',
      diary: [entry('1', '2030-03-01', '[[PARTY_9]] shall file a reply.')] }))
    expect(lost.relief).not.toContain('[[PARTY_9]]')
    expect(lost.lastOrder?.text).not.toContain('[[PARTY_9]]')
    expect(hearingSheetText(lost, en)).toContain('A hidden name could not be put back')
    expect(hearingSheetText(lost, hiT)).toContain('छिपाया गया नाम वापस नहीं रखा जा सका')
  })
  it('builds an invented full petition in English and Hindi and checks every line of the sheet', () => {
    const parties: Party[] = [
      party('p1', 'petitioner', 'Asha Verma', { order: 1 }),
      party('p2', 'petitioner', 'Dev Verma', { order: 2 }),
      party('p3', 'respondent', 'Bhanu Rao', { order: 3 }),
      party('p4', 'respondent', 'Chand Iqbal', { order: 4 }),
      party('p5', 'proforma_respondent', 'Ela Sen', { order: 5 }),
      party('p6', 'other_person', 'Farid Add', { order: 6 }),
    ]
    const annexures: Annexure[] = [
      { id: 'x1', label: 'P-1', description: 'Notice dated 1 March 2030', date: null, attached: true, scanned: false },
      { id: 'x2', label: '', description: 'Order dated 2 April 2030', date: null, attached: true, scanned: false },
    ]
    const chronology: ChronologyEntry[] = [
      row('c1', '2030-03-01', { dateText: '1 March 2030', event: 'Notice served on Asha Verma.', annexureId: 'x1' }),
      row('c2', '2030-04-02', { dateText: '2 April 2030', event: 'Impugned order passed.', annexureId: 'x2' }),
    ]
    const authorities = [
      { authority: { id: 'a1', ikDocId: '', title: 'Asha v. Bhanu', citation: 'Invented Reports 1', court: '', date: null, fetchedAt: '' },
        source: 'manual', addedAt: '', identity: 'pending', passages: [],
        manualConfirmation: { authorityId: 'a1', paragraphNumber: '7', sourceUrl: 'https://example.com/judgment/a1', passageHash: 'c'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' } },
    ] as never[]
    const diary = [entry('d1', '2030-05-05', 'Time granted to file a reply.', { courtOrJudge: 'Court 4', createdAt: '2030-05-05T10:00:00.000Z' })]
    const matter = {
      parties, annexures, chronology, authorities, diary,
      reliefSought: '',
      stay: { sought: true, interimRelief: '' },
      caseDetails: { caseNumber: 'WP 12 of 2031', court: 'Invented High Court', counselFor: 'the petitioner' },
      impugnedOrder: { text: 'Long order words.', date: '2030-04-02', authority: 'Invented Office', reference: 'R-9' },
      sections: {
        prayer: sec('prayer', ['Quash the impugned order.', 'Direct the respondent to restore the service.']),
        interim_prayer: sec('interim_prayer', ['Stay the operation of the impugned order until the next date.']),
      },
    }
    const sheet = hearingSheet(input(matter as never, { title: 'Writ Petition No. 12 of 2031', nextDate: '2031-05-05' }))
    expect(sheet.missing).toEqual([])
    const enText = hearingSheetText(sheet, en)
    for (const line of [
      'Writ Petition No. 12 of 2031',
      'Asha Verma, Dev Verma versus Bhanu Rao, Chand Iqbal, Ela Sen',
      'Court: Invented High Court',
      'Case number: WP 12 of 2031',
      'Counsel for: the petitioner',
      'Next date: 05.05.2031',
      'Last order: 05.05.2030, Court 4, Time granted to file a reply.',
      'Impugned order: 02.04.2030, Invented Office, R-9',
      'Quash the impugned order.\nDirect the respondent to restore the service.',
      'Stay the operation of the impugned order until the next date.',
      '1 March 2030: Notice served on Asha Verma. (P-1)',
      '2 April 2030: Impugned order passed. (Annexure 2)',
      'P-1: Notice dated 1 March 2030',
      'Annexure 2: Order dated 2 April 2030',
      'Asha v. Bhanu, Invented Reports 1, paragraph 7',
    ]) expect(enText).toContain(line)
    expect(enText).not.toContain('Not in this draft')
    const hiText = hearingSheetText(sheet, hiT)
    for (const line of [
      'न्यायालय: Invented High Court',
      'मुकदमा संख्या: WP 12 of 2031',
      'किसकी ओर से अधिवक्ता: the petitioner',
      'अगली तारीख: 05.05.2031',
      'पिछला आदेश: 05.05.2030, Court 4, Time granted to file a reply.',
      'आक्षेपित आदेश: 02.04.2030, Invented Office, R-9',
      'माँगी गई राहत',
      'Quash the impugned order.\nDirect the respondent to restore the service.',
      'अंतरिम राहत',
      'Stay the operation of the impugned order until the next date.',
      'मुख्य तारीखें',
      'संलग्नक',
      'निर्णय',
      'Asha v. Bhanu, Invented Reports 1, पैराग्राफ 7',
      'बनाम',
    ]) expect(hiText).toContain(line)
    expect(hiText).not.toContain('इस मसौदे में नहीं')
  })
})

describe('hearingSheet round three', () => {
  it('prints the person to be added only where the document type has that side, never as a respondent who is none', () => {
    const parties = [party('p1', 'petitioner', 'Asha Verma'), party('p2', 'respondent', 'Bhanu Rao', { order: 2 }),
      party('p3', 'other_person', 'Rohan To Add', { order: 3 })]
    expect(hearingSheet(input({ parties })).sides).toEqual({ first: ['Asha Verma'], second: ['Bhanu Rao'] })
    expect(hearingSheet(input({ parties, docTypeId: 'petition', sections: { prayer: sec('prayer', ['Quash it.']) } })).sides)
      .toEqual({ first: ['Asha Verma'], second: ['Bhanu Rao'] })
    expect(hearingSheet(input({ parties, docTypeId: 'other_party_application' })).sides)
      .toEqual({ first: ['Asha Verma'], second: ['Bhanu Rao', 'Rohan To Add'] })
  })

  it('puts hidden names back in the title, the case details, the dates, the annexures and the authorities, or says so plainly', () => {
    const parties = [party('p1', 'petitioner', 'Asha Verma'), party('p2', 'respondent', 'Bhanu Rao')]
    const annexure = (description: string) => ({ id: 'x1', label: 'P-1', description, date: null, attached: true, scanned: false })
    const authority = (title: string, citation: string) => ({ authority: { id: 'a1', ikDocId: '', title, citation, court: '', date: null, fetchedAt: '' },
      source: 'search', addedAt: '', identity: 'pending', passages: [] })
    const matter = {
      parties,
      annexures: [annexure('Letter of [[PARTY_1]]')],
      chronology: [row('c1', '2030-05-01', { dateText: '1 May 2030', event: '[[PARTY_1]] met [[PARTY_2]].', annexureId: 'x1' })],
      caseDetails: { caseNumber: 'WP [[PARTY_1]]', court: 'Court [[PARTY_1]]', counselFor: '[[PARTY_1]]' },
      authorities: [authority('[[PARTY_1]] v. [[PARTY_2]]', 'Reports [[PARTY_1]]')],
    }
    const sheet = hearingSheet(input(matter as never, { title: 'Petition of [[PARTY_1]]' }))
    expect(sheet.title).toBe('Petition of Asha Verma')
    expect(sheet.caseNumber).toBe('WP Asha Verma')
    expect(sheet.court).toBe('Court Asha Verma')
    expect(sheet.counselFor).toBe('Asha Verma')
    expect(sheet.dates[0]).toMatchObject({ event: 'Asha Verma met Bhanu Rao.', annexure: 'P-1' })
    expect(sheet.annexures[0]).toEqual({ label: 'P-1', description: 'Letter of Asha Verma' })
    expect(sheet.authorities[0]).toEqual({ title: 'Asha Verma v. Bhanu Rao', citation: 'Reports Asha Verma', paragraph: '', citationNote: 'not_checked' })
    for (const text of [hearingSheetText(sheet, en), hearingSheetText(sheet, hiT)]) expect(text).not.toContain('[[')

    // A stand-in that cannot be put back reads as the line of the sheet's own language, never as the stand-in.
    const lostMatter = { ...matter,
      annexures: [annexure('Letter of [[PARTY_9]]')],
      chronology: [row('c1', '2030-05-01', { dateText: '1 May 2030', event: '[[PARTY_9]] came.', annexureId: 'x1' })],
      caseDetails: { caseNumber: 'WP [[PARTY_9]]', court: 'Court [[PARTY_9]]', counselFor: '[[PARTY_9]]' },
      authorities: [authority('[[PARTY_9]] v. Other', 'Reports [[PARTY_9]]')],
    }
    const lost = hearingSheet(input(lostMatter as never, { title: 'Petition of [[PARTY_9]]' }))
    for (const one of [lost.title, lost.court, lost.caseNumber, lost.counselFor, lost.dates[0]?.event ?? '', lost.annexures[0]?.description ?? '',
      lost.authorities[0]?.title ?? '', lost.authorities[0]?.citation ?? '']) expect(one).toBe('A hidden name could not be put back')
    expect(hearingSheetText(lost, en)).toContain('A hidden name could not be put back')
    expect(hearingSheetText(lost, hiT)).toContain('छिपाया गया नाम वापस नहीं रखा जा सका')
    expect(hearingSheetText(lost, en)).not.toContain('[[')
  })

  it('takes the next date the draft holds and leaves a date cleared by hand cleared, even when the diary names one', () => {
    const diary = [entry('1', '2030-03-01', 'Order one.', { nextDate: '2030-04-09' }),
      entry('2', '2030-05-01', 'Newer order.', { nextDate: '2030-05-15' })]
    const cleared = hearingSheet(input({ diary }, { nextDate: null }))
    expect(cleared.nextDate).toBeNull()
    expect(cleared.missing).toContain('next_date')
    expect(hearingSheet(input({ diary }, { nextDate: '2031-01-01' })).nextDate).toBe('2031-01-01')
    expect(hearingSheet(input({ diary: [entry('1', '2030-03-01', 'Order one.', { nextDate: '2030-02-01' })] }, { orderNote: '' })).nextDate).toBeNull()
  })

  it('never prints the same prayer under both relief and interim relief', () => {
    const only = hearingSheet(input({ sections: { interim_prayer: sec('interim_prayer', ['Stay the sale.']) } }))
    expect(only.relief).toBe('Stay the sale.')
    expect(only.interim).toBe('')
    const typed = hearingSheet(input({ reliefSought: 'Stay the sale.', stay: { sought: true, interimRelief: 'Stay the sale.' } }))
    expect(typed.relief).toBe('Stay the sale.')
    expect(typed.interim).toBe('')
  })

  it('shows the prayer of the paper that is open when the draft holds both, and notes a prayer not approved yet', () => {
    const both = { prayer: sec('prayer', ['Main prayer.']), application_prayer: sec('application_prayer', ['Application prayer.']) }
    expect(hearingSheet(input({ docTypeId: 'criminal_application', sections: both }, { document: 'criminal_application' })).relief)
      .toBe('Application prayer.')
    expect(hearingSheet(input({ docTypeId: 'criminal_application', sections: both })).relief).toBe('Application prayer.')
    expect(hearingSheet(input({ sections: both }, { document: 'petition' })).relief).toBe('Main prayer.')
    // A drafted or stale prayer prints with a short note in both languages, never silently.
    const drafted: SectionDraft = { ...sec('prayer', ['Draft prayer.']), status: 'drafted' }
    const stale: SectionDraft = { ...sec('prayer', ['Old prayer.']), status: 'stale', staleBecause: 'facts changed' }
    const one = hearingSheet(input({ sections: { prayer: drafted } }))
    expect(one.relief).toBe('Draft prayer.')
    expect(one.reliefNote).toBe('not_approved')
    expect(hearingSheetText(one, en)).toContain('Not approved yet')
    expect(hearingSheetText(one, hiT)).toContain('अभी स्वीकृत नहीं')
    expect(hearingSheetText(one, hiT)).not.toContain('Not approved yet')
    expect(hearingSheet(input({ sections: { prayer: stale } })).reliefNote).toBe('not_approved')
    expect(hearingSheet(input({ sections: { prayer: sec('prayer', ['Approved prayer.']) } })).reliefNote).toBe('')
  })
})

describe('hearingSheet round four: raw marks, cleared dates and prayers lost in silence', () => {
  const authorities = [
    { authority: { id: 'au1', ikDocId: '', title: 'Asha v. Bhanu', citation: 'Invented Reports 1', court: '', date: null, fetchedAt: '' },
      source: 'search', addedAt: '', identity: 'pending', passages: [] },
  ] as never[]
  const labels = new Map([['f1', '12']])
  const renderText = (text: string): string => resolveExportRefs(text, labels, authorities).text
  it('prints the prayer exactly as resolveExportRefs prints it: blanks and missing citations, not stand-ins', () => {
    const withEmpty = [
      ...authorities,
      { authority: { id: 'au2', ikDocId: '', title: 'Only Title', citation: '', court: '', date: null, fetchedAt: '' },
        source: 'search', addedAt: '', identity: 'pending', passages: [] },
    ] as never[]
    const sections = {
      prayer: sec('prayer', ['Quash it, see {{para:f1}}, {{para:gone}}, {{cite:au1#p1}}, {{cite:au2#p1}}, {{cite:zz#p1}}']),
    }
    const sheet = hearingSheet(input({ authorities: withEmpty, sections },
      { renderText: (text) => resolveExportRefs(text, labels, withEmpty).text }))
    // A judgment with no law report citation prints its title, as the paper does.
    expect(sheet.relief).toBe('Quash it, see 12, __________, Invented Reports 1, Only Title, __________')
    // A cited authority with no title and a citation, inside brackets the advocate typed, prints the paper's brackets once.
    const untitled = [{ authority: { id: 'au3', ikDocId: '', title: '', citation: '2020 SCC 5', court: '', date: null, fetchedAt: '' },
      source: 'search', addedAt: '', identity: 'pending', passages: [] }] as never[]
    const bracketed = hearingSheet(input({ authorities: untitled, sections: { prayer: sec('prayer', ['[{{cite:au3#p1}}]']) } },
      { renderText: (text) => resolveExportRefs(text, labels, untitled).text }))
    expect(bracketed.relief).toBe('[2020 SCC 5]')
    expect(bracketed.relief).not.toBe(NAME_NOT_RESTORED)
  })
  it('prints the paragraph number and the citation in the prayer as the paper does, and no raw mark in either language', () => {
    const sections = {
      prayer: sec('prayer', ['Quash it, see {{para:f1}} and {{cite:au1#p1}}.']),
      interim_prayer: { ...sec('interim_prayer', ['Stay until {{para:f1}}.']), status: 'drafted' as const },
    }
    const sheet = hearingSheet(input({ authorities, sections }, { renderText }))
    expect(sheet.relief).toBe('Quash it, see 12 and Invented Reports 1.')
    expect(sheet.interim).toBe('Stay until 12.')
    for (const text of [hearingSheetText(sheet, en), hearingSheetText(sheet, hiT)]) {
      expect(text).not.toContain('{{')
      expect(text).not.toContain('[[')
      expect(text).not.toContain(']]')
      expect(text).not.toContain('}}')
    }
    // A mark the app cannot settle prints as the paper's blank, never as the mark itself.
    const damaged = hearingSheet(input({ authorities, sections: { prayer: sec('prayer', ['See {{cte:au1#p1}} and {{para:none}}.']) } }, { renderText }))
    for (const text of [hearingSheetText(damaged, en), hearingSheetText(damaged, hiT)]) expect(text).not.toContain('{{')
    expect(damaged.relief).not.toContain('{{')
  })
  it('prints both relief and interim relief when two different prayers each lose a name, and keeps the note', () => {
    const sections = {
      prayer: { ...sec('prayer', ['[[PARTY_8]] a']), status: 'drafted' as const },
      interim_prayer: { ...sec('interim_prayer', ['[[PARTY_9]] b']), status: 'drafted' as const },
    }
    const sheet = hearingSheet(input({ parties: [party('p1', 'petitioner', 'Asha Verma')], sections }))
    expect(sheet.relief).toBe(NAME_NOT_RESTORED)
    expect(sheet.interim).toBe(NAME_NOT_RESTORED)
    expect(sheet.reliefNote).toBe('not_approved')
    expect(sheet.interimNote).toBe('not_approved')
    const text = hearingSheetText(sheet, en)
    expect(text).toContain('Interim relief')
    expect(text.match(/Not approved yet/g)).toHaveLength(2)
  })
  it('never prints a stand-in standing as a party name or a confirmed paragraph', () => {
    const parties = [party('p1', 'petitioner', 'Asha Verma'), party('p2', 'respondent', '[[PARTY_2]]', { order: 2 })]
    const confirmed = [{ authority: { id: 'au1', ikDocId: '', title: 'Asha v. Bhanu', citation: 'Invented Reports 1', court: '', date: null, fetchedAt: '' },
    source: 'manual', addedAt: '', identity: 'pending', passages: [],
    manualConfirmation: { authorityId: 'au1', paragraphNumber: '[[PARTY_9]]', sourceUrl: 'https://example.com/judgment/au1', passageHash: 'd'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' } }] as never[]
    const sheet = hearingSheet(input({ parties, authorities: confirmed }))
    expect(sheet.sides.second).toEqual([NAME_NOT_RESTORED])
    // The export gate refuses a paragraph that is not a number, so no paragraph is printed and no stand-in either.
    expect(sheet.authorities[0]?.paragraph).toBe('')
    const english = hearingSheetText(sheet, en)
    expect(english).toContain('A hidden name could not be put back')
    expect(english).not.toContain('[[')
    expect(hearingSheetText(sheet, hiT)).not.toContain('[[')
  })
})

describe('hearingSheet over 200 invented drafts of every live document type in both languages', () => {
  const names = ['Asha Verma', 'Bhanu Rao', 'Chand Iqbal', 'Dev Sen', 'Ela Nair', 'Farid Add', 'Gita Das', 'Hari Menon']
  const withToken = (text: string, known: boolean): string => known ? `${text} [[PARTY_1]]` : `${text} [[PARTY_9]]`
  const withMark = (text: string, at: number): string =>
    at % 2 === 0 ? `${text} {{para:f1}} {{cite:au1#p1}}` : at % 3 === 0 ? `${text} {{cte:au1#p1}}` : text
  it('never prints a stand-in, names no one who is not on the paper, and leaves no line empty', () => {
    for (let i = 0; i < 200; i += 1) {
      const def = ALL_DEFINITIONS[i % ALL_DEFINITIONS.length]!
      const parties: Party[] = def.parties.slice(0, 2).map((side, at) => party(`p${at + 1}`, side.role, names[(i + at) % names.length]!, { order: at + 1 }))
      const sections: Record<string, SectionDraft> = {}
      for (const s of def.sections) {
        if (s.source === 'model') sections[s.key] = sec(s.key as SectionId, [withMark(withToken(`Prayer ${i}.`, i % 3 !== 0), i)])
      }
      const annexures: Annexure[] = [{ id: 'x1', label: 'P-1', description: withToken(`Notice ${i}`, i % 4 !== 0), date: null, attached: true, scanned: false }]
      const chronology: ChronologyEntry[] = [row('c1', '2030-05-01', { dateText: '1 May 2030', event: withToken(`Event ${i}.`, i % 5 !== 0), annexureId: 'x1' })]
      const authorities = [{ authority: { id: 'au1', ikDocId: '', title: withToken('A v. B', i % 2 === 0), citation: 'Invented Reports 1', court: '', date: null, fetchedAt: '' },
        source: 'search', addedAt: '', identity: 'pending', passages: [] }]
      const renderText = (text: string): string => resolveExportRefs(text, new Map([['f1', '7']]), authorities as never).text
      const matter = {
        docTypeId: def.id, parties, annexures, chronology, sections,
        caseDetails: { caseNumber: `WP ${i}`, court: withToken('Invented Court', i % 2 === 0), counselFor: withToken('the petitioner', i % 6 !== 0) },
        reliefSought: withMark(withToken('Typed relief.', i % 2 === 0), i),
        stay: { sought: i % 2 === 1, interimRelief: withMark(withToken('Typed interim.', i % 3 === 0), i) },
        diary: [entry('d1', '2030-06-01', withToken('Time granted.', i % 2 === 0), { nextDate: '2030-06-20' })],
        authorities,
        impugnedOrder: { text: 'Order.', date: '2030-04-02', authority: withToken('Invented Office', i % 2 === 0), reference: withToken('R-1', i % 3 === 0) },
      }
      const sheet = hearingSheet(input(matter as never, { title: withToken(`Paper ${i}`, i % 2 === 0), document: def.id as never, renderText }))
      const shown = new Set(matter.parties.map((p) => p.name))
      for (const name of [...sheet.sides.first, ...sheet.sides.second]) expect(shown.has(name)).toBe(true)
      const outputs = [JSON.stringify(sheet), hearingSheetText(sheet, en), hearingSheetText(sheet, hiT)]
      for (const output of outputs) {
        expect(output).not.toMatch(/\[\[\w+\]\]/)
        expect(output).not.toContain('[[')
        expect(output).not.toContain('{{')
        expect(output).not.toContain('}}')
      }
      for (const sheetText of [hearingSheetText(sheet, en), hearingSheetText(sheet, hiT)]) {
        for (const line of sheetText.split('\n')) expect(line.trim()).not.toBe('')
        expect(sheetText).not.toMatch(/undefined|null|hearing_sheet\./)
      }
    }
  })
})

describe('the court and number a paper asks for as its own questions', () => {
  const sheetFor = (docTypeId: string, extra: Record<string, unknown> = {}) => hearingSheet({
    matter: { ...emptyMatter(), docTypeId, docAnswers: { court: 'Court of the Civil Judge, Sampurnagar',
      suit_number: 'Suit No. 45 of 2030', main_case: 'Writ Petition No. 77 of 2030' }, ...extra } as MatterBodyV1,
    title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court', labelOf: (n) => `Annexure ${n}`, chosen: null,
  })

  it('takes an injunction application court and suit number from the answers its cause title prints', () => {
    const sheet = sheetFor('injunction_application')
    expect(sheet.court).toBe('Court of the Civil Judge, Sampurnagar')
    expect(sheet.caseNumber).toBe('Suit No. 45 of 2030')
    expect(sheet.missing).not.toContain('case_number')
  })

  it('shows a chosen civil court on the hearing sheet as its court name and number, not its stored mark', () => {
    const sheet = hearingSheet({
      matter: { ...emptyMatter(), docTypeId: 'injunction_application',
        docAnswers: { court: formatSuitCourtAnswer('district_judge', '3'), suit_number: 'Suit No. 45 of 2030' } } as MatterBodyV1,
      title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court', labelOf: (n) => `Annexure ${n}`, chosen: null,
    })
    expect(sheet.court).toBe('District Judge, Court No. 3')
  })

  it('names the pending case of an application filed in one, unless the case details hold a number', () => {
    for (const id of ['other_party_application', 'interim_order_application', 'interim_relief_application']) {
      expect(sheetFor(id).caseNumber).toBe('Writ Petition No. 77 of 2030')
      expect(sheetFor(id, { caseDetails: { caseNumber: '12 of 2030' } }).caseNumber).toBe('12 of 2030')
      expect(sheetFor(id).court).toBe('High Court')
    }
  })

  it('leaves a paper that asks neither as it was', () => {
    const sheet = sheetFor('petition')
    expect([sheet.court, sheet.caseNumber]).toEqual(['High Court', ''])
  })
})

describe('hearingSheet: the two sides of every paper type', () => {
  it('names the paper sides of every type: the respondent side and its proforma name on every type, and the other person where the type has one', () => {
    for (const definition of ALL_DEFINITIONS) {
      const parties = [
        party('p1', 'petitioner', 'Asha Verma', { order: 1 }),
        party('p2', 'respondent', 'Bhanu Rao', { order: 2 }),
        party('p3', 'proforma_respondent', 'Chand Iqbal', { order: 3 }),
        party('p4', 'other_person', 'Dev Sen', { order: 4 }),
        party('p5', 'deponent', 'Ela Nair', { order: 5 }),
      ]
      const roles = new Set(definition.parties.map((one) => one.role))
      const sheet = hearingSheet(input({ parties, docTypeId: definition.id } as never))
      expect(sheet.sides.first, definition.id).toEqual(['Asha Verma'])
      expect(sheet.sides.second, definition.id).toEqual([
        'Bhanu Rao',
        'Chand Iqbal',
        ...(roles.has('other_person') ? ['Dev Sen'] : []),
      ])
    }
  })
})

describe('the hearing sheet for an ordinary matter', () => {
  const authorityOf = (id: string, title: string, citation: string, paragraph?: string) => ({
    authority: { id, ikDocId: '', title, citation, court: '', date: null, fetchedAt: '' },
    source: paragraph === undefined ? 'search' : 'manual', addedAt: '', identity: 'pending', passages: [],
    ...(paragraph === undefined ? {} : { manualConfirmation: { authorityId: id, paragraphNumber: paragraph, sourceUrl: `https://example.com/judgment/${id}`, passageHash: 'e'.repeat(64), affirmed: true, confirmedAt: '2031-01-01T00:00:00.000Z' } }),
  })
  const matter = {
    docTypeId: 'petition',
    parties: [
      party('p1', 'petitioner', 'Asha Verma', { order: 1 }),
      party('p2', 'petitioner', 'Dev Verma', { order: 2 }),
      party('p3', 'respondent', 'Bhanu Rao', { order: 3 }),
      party('p4', 'respondent', 'Chand Iqbal', { order: 4 }),
    ],
    caseDetails: { court: 'Invented High Court', caseNumber: 'WP 44 of 2030', counselFor: 'the petitioners' },
    impugnedOrder: { text: 'Long words.', date: '2030-02-02', authority: 'Invented Board', reference: 'R-4' },
    annexures: [
      { id: 'x1', label: 'P-1', description: 'Impugned order dated 2 February 2030', date: null, attached: true, scanned: false },
    ] as Annexure[],
    chronology: [
      row('c1', '2030-02-02', { dateText: '2 February 2030', event: 'Impugned order passed.', annexureId: 'x1' }),
      row('c2', '2030-03-10', { dateText: '10 March 2030', event: 'Stay application moved.' }),
    ],
    sections: {
      prayer: sec('prayer', ['Quash the impugned order.', 'Direct the respondent to restore the service.']),
    },
    authorities: [
      authorityOf('au1', 'Asha v. Bhanu', 'Invented Reports 1', '7'),
      authorityOf('au2', 'Chand v. Dev', 'Invented Reports 2'),
      authorityOf('au3', 'Ela v. Farid', 'Invented Reports 3'),
    ],
    stay: { sought: true, interimRelief: 'Stay the operation of the impugned order until the next hearing.' },
    diary: [
      entry('h1', '2030-03-10', 'Time granted to file a reply.', { courtOrJudge: 'Court 4', nextDate: '2030-05-05',
        createdAt: '2030-03-10T10:00:00.000Z', updatedAt: '2030-03-10T10:00:00.000Z' }),
      entry('h2', '2030-05-05', 'Stay granted until the next hearing.', { courtOrJudge: 'Court 4', nextDate: '2030-06-20',
        createdAt: '2030-05-05T10:00:00.000Z', updatedAt: '2030-05-05T10:00:00.000Z' }),
    ],
  }
  const sheet = hearingSheet(input(matter as never, { title: 'Writ Petition No. 44 of 2030', nextDate: '2030-06-20' }))

  it('keeps every field the sheet returns for the ordinary matter', () => {
    expect(sheet).toEqual({
      title: 'Writ Petition No. 44 of 2030',
      sides: { first: ['Asha Verma', 'Dev Verma'], second: ['Bhanu Rao', 'Chand Iqbal'] },
      court: 'Invented High Court',
      caseNumber: 'WP 44 of 2030',
      counselFor: 'the petitioners',
      nextDate: '2030-06-20',
      lastOrder: { date: '2030-05-05', text: 'Stay granted until the next hearing.', court: 'Court 4' },
      impugned: { date: '2030-02-02', authority: 'Invented Board', reference: 'R-4' },
      dates: [
        { id: 'c1', dateText: '2 February 2030', event: 'Impugned order passed.', annexure: 'P-1' },
        { id: 'c2', dateText: '10 March 2030', event: 'Stay application moved.', annexure: null },
      ],
      relief: 'Quash the impugned order.\nDirect the respondent to restore the service.',
      reliefNote: '',
      interim: 'Stay the operation of the impugned order until the next hearing.',
      interimNote: '',
      annexures: [{ label: 'P-1', description: 'Impugned order dated 2 February 2030' }],
      authorities: [
        { title: 'Asha v. Bhanu', citation: 'Invented Reports 1', paragraph: '7', citationNote: '' },
        { title: 'Chand v. Dev', citation: 'Invented Reports 2', paragraph: '', citationNote: 'not_checked' },
        { title: 'Ela v. Farid', citation: 'Invented Reports 3', paragraph: '', citationNote: 'not_checked' },
      ],
      missing: [],
    })
  })

  it('keeps the plain lines of the ordinary sheet in English and in Hindi', () => {
    const english = [
      'Writ Petition No. 44 of 2030',
      'Asha Verma, Dev Verma versus Bhanu Rao, Chand Iqbal',
      'Court: Invented High Court',
      'Case number: WP 44 of 2030',
      'Counsel for: the petitioners',
      'Next date: 20.06.2030',
      'Last order: 05.05.2030, Court 4, Stay granted until the next hearing.',
      'Impugned order: 02.02.2030, Invented Board, R-4',
      'Relief sought',
      'Quash the impugned order.',
      'Direct the respondent to restore the service.',
      'Interim relief',
      'Stay the operation of the impugned order until the next hearing.',
      'Key dates',
      '2 February 2030: Impugned order passed. (P-1)',
      '10 March 2030: Stay application moved.',
      'Annexures',
      'P-1: Impugned order dated 2 February 2030',
      'Judgments',
      'Asha v. Bhanu, Invented Reports 1, paragraph 7',
      'Chand v. Dev, Invented Reports 2, Citation not yet checked',
      'Ela v. Farid, Invented Reports 3, Citation not yet checked',
    ].join('\n')
    expect(hearingSheetText(sheet, en)).toBe(english)
    const hindi = [
      'Writ Petition No. 44 of 2030',
      'Asha Verma, Dev Verma बनाम Bhanu Rao, Chand Iqbal',
      'न्यायालय: Invented High Court',
      'मुकदमा संख्या: WP 44 of 2030',
      'किसकी ओर से अधिवक्ता: the petitioners',
      'अगली तारीख: 20.06.2030',
      'पिछला आदेश: 05.05.2030, Court 4, Stay granted until the next hearing.',
      'आक्षेपित आदेश: 02.02.2030, Invented Board, R-4',
      'माँगी गई राहत',
      'Quash the impugned order.',
      'Direct the respondent to restore the service.',
      'अंतरिम राहत',
      'Stay the operation of the impugned order until the next hearing.',
      'मुख्य तारीखें',
      '2 February 2030: Impugned order passed. (P-1)',
      '10 March 2030: Stay application moved.',
      'संलग्नक',
      'P-1: Impugned order dated 2 February 2030',
      'निर्णय',
      'Asha v. Bhanu, Invented Reports 1, पैराग्राफ 7',
      'Chand v. Dev, Invented Reports 2, उद्धरण की जाँच अभी नहीं हुई',
      'Ela v. Farid, Invented Reports 3, उद्धरण की जाँच अभी नहीं हुई',
    ].join('\n')
    expect(hearingSheetText(sheet, hiT)).toBe(hindi)
  })
})
