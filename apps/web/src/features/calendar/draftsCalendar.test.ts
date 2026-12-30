// The calendar file of the drafts list never holds the free title or a party name unless the advocate chooses it.
import { describe, expect, it } from 'vitest'
import type { DraftMeta } from '@arzi/core/types'
import { calendarCaseOfMeta, calendarCasesOf, calendarItemsOf } from './draftsCalendar'
import { translate } from '@arzi/core/i18n'

const TITLE = ['Zorvan Quillfeather', 'v.', 'Mirel Tandakar'].join(' ')

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1', title: TITLE, status: 'in_progress', dueDate: '2026-12-20', urgent: false, nextDate: '2026-12-24',
  orderNote: '', paperSize: 'A4', docType: 'petition', court: 'Invented High Court',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false, ...over,
})

describe('calendarCaseOfMeta', () => {
  it('leaves a free-text court out of the neutral text and never uses the free title', () => {
    const item = calendarCaseOfMeta(meta())
    expect(item.reference).toBe('Writ petition, case number not entered')
    expect(item.reference).not.toContain('Zorvan')
    expect(item.reference).not.toContain('Mirel')
    expect(item.parties).toEqual([])
    expect(item.namedReference).toBe(TITLE)
  })

  it('names appeals and notices by their menu names in the neutral text', () => {
    expect(calendarCaseOfMeta(meta({ docType: 'second_appeal' })).reference)
      .toBe('Second appeal, case number not entered')
    expect(calendarCaseOfMeta(meta({ docType: 'notice_tpa_106' })).reference)
      .toBe('Notice under section 106 of the Transfer of Property Act, case number not entered')
  })

  it('keeps a court built from known words in the neutral text', () => {
    const item = calendarCaseOfMeta(meta({ court: 'Delhi High Court — Quillfeather' }))
    expect(item.reference).toBe('Writ petition, Delhi High Court, case number not entered')
    expect(item.court).toBe('Delhi High Court')
  })

  it('leaves the court out of the neutral text when the draft names none', () => {
    const item = calendarCaseOfMeta(meta({ court: '   ' }))
    expect(item.reference).toBe('Writ petition, case number not entered')
  })

  it('reads a draft with no stored type as the version 1 petition', () => {
    const item = calendarCaseOfMeta(meta({ docType: undefined, court: undefined }))
    expect(item.reference).toBe('Writ petition, case number not entered')
  })

  it('never carries a party name from a court that holds a cause title', () => {
    const item = calendarCaseOfMeta(meta({ court: 'Invented High Court, Zorvan Quillfeather v. Mirel Tandakar' }))
    expect(item.reference).toBe('Writ petition, case number not entered')
    expect(item.court).toBeNull()
    expect(item.reference).not.toContain('Zorvan')
    expect(item.reference).not.toContain('Mirel')
  })

  it('never carries a party name from a court that repeats one from the title', () => {
    const item = calendarCaseOfMeta(meta({ court: 'Invented High Court, Quillfeather' }))
    expect(item.reference).not.toContain('Quillfeather')
    expect(item.court).toBeNull()
  })

  it('leaves out words after the court that are not a known bench or district', () => {
    const item = calendarCaseOfMeta(meta({ title: 'Invented petition', court: 'Delhi High Court, West' }))
    expect(item.reference).toBe('Writ petition, Delhi High Court, case number not entered')
    expect(item.court).toBe('Delhi High Court')
    expect(item.reference).not.toContain('West')
    expect(item.namedReference).not.toContain('West')
  })

  it('keeps only open drafts in the list and offers their own dates once', () => {
    const list = calendarCasesOf([
      meta({ id: 'd1' }),
      meta({ id: 'd2', title: 'Archived title', status: 'archived' }),
      meta({ id: 'd3', title: 'Deleted title', deleted: true }),
    ])
    expect(list.map((item) => item.id)).toEqual(['d1'])
    expect(calendarItemsOf([meta({ id: 'd1', nextDate: '2026-12-24', dueDate: '2026-12-24' })])).toEqual([
      { caseId: 'd1', date: '2026-12-24', kind: 'next_date' },
    ])
  })

  it('leaves a hidden-name mark out of the draft title of the calendar file', () => {
    const item = calendarCaseOfMeta(meta({ title: 'Petition of [[PARTY_1]]' }))
    expect(item.namedReference).not.toContain('[[')
    expect(item.namedReference).not.toContain('PARTY_')
    expect(item.namedReference).toBe(item.reference)
  })

  it('names a title-variant paper by its own title from the drafts list, in Hindi and English', () => {
    const hiT = (key: string): string => translate('hi', key)
    const variant = { ...meta({ id: 'd1', title: '', docType: 'criminal_application', court: '' }),
      titleVariant: { question: 'before_arrest', answer: true } } as unknown as DraftMeta
    const hi = calendarCaseOfMeta(variant, hiT)
    expect(hi.reference).toBe('अग्रिम ज़मानत हेतु आवेदन (Application for anticipatory bail), case number not entered')
    expect(hi.fileReference).toBe('Application for anticipatory bail, case number not entered')
    const en = calendarCasesOf([variant])[0]
    expect(en?.reference).toBe('Application for anticipatory bail, case number not entered')
    const plain = { ...variant, titleVariant: { question: 'before_arrest', answer: false } } as unknown as DraftMeta
    expect(calendarCaseOfMeta(plain).reference).toBe('Bail application, case number not entered')
  })

  it('leaves an impossible stored date out of the calendar items', () => {
    const items = calendarItemsOf([
      meta({ id: 'd1', nextDate: '2026-02-30', dueDate: '2026-02-29' }),
      meta({ id: 'd2', nextDate: '2026-03-01', dueDate: '2026-03-02' }),
    ])
    expect(items).toEqual([
      { caseId: 'd2', date: '2026-03-01', kind: 'next_date' },
      { caseId: 'd2', date: '2026-03-02', kind: 'due_date' },
    ])
  })
})
