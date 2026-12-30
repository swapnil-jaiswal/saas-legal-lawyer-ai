// The calendar of the open draft joins the stored record with this editor entry by entry and field by field, so a
// note changed here never drops a hearing date saved in another tab, and a hand-set next date follows the same rule.
import { describe, expect, it } from 'vitest'
import type { DiaryEntry } from '@arzi/core/caseDiary'
import type { DraftMeta } from '@arzi/core/types'
import { emptyMatter } from '@arzi/core/matterOps'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { calendarCasesOfOpenDraft, calendarItemsOfOpenDraft, mergeCalendarDiary, mergeCalendarMeta } from './openDraftCalendar'
import { buildCalendar } from '@arzi/core/calendarFile'
import { translate } from '@arzi/core/i18n'

const hiT = (key: string): string => translate('hi', key)

const T1 = '2026-12-01T10:00:00.000Z'
const T2 = '2026-12-02T10:00:00.000Z'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-12-24', orderNote: 'old note', nextDate: '2026-12-24', courtOrJudge: '',
  toDo: '', createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1', title: 'Invented title', status: 'in_progress', dueDate: '2026-12-20', urgent: false,
  nextDate: '2026-12-24', nextDateFrom: 'advocate', orderNote: '', paperSize: 'A4', docType: 'petition',
  court: 'Delhi High Court', createdAt: T1, updatedAt: T1, versions: { d: 1 }, revision: 1, deleted: false, ...over,
})

describe('mergeCalendarDiary', () => {
  it('keeps a note changed here and the next date saved in another tab', () => {
    const base = [entry()]
    const local = [entry({ orderNote: 'new note', updatedAt: T2 })]
    const stored = [entry({ nextDate: '2027-01-05', updatedAt: T2 })]
    const merged = mergeCalendarDiary(base, local, stored)
    expect(merged).toHaveLength(1)
    expect(merged[0]?.orderNote).toBe('new note')
    expect(merged[0]?.nextDate).toBe('2027-01-05')
  })

  it('keeps a date changed here and a note changed in another tab', () => {
    const merged = mergeCalendarDiary(
      [entry()],
      [entry({ hearingDate: '2026-12-27', updatedAt: T2 })],
      [entry({ orderNote: 'stored note', updatedAt: T2 })],
    )
    expect(merged[0]?.hearingDate).toBe('2026-12-27')
    expect(merged[0]?.orderNote).toBe('stored note')
  })

  it('lets the value changed here win when both tabs change the same field', () => {
    const merged = mergeCalendarDiary(
      [entry()],
      [entry({ nextDate: '2027-02-01', updatedAt: T2 })],
      [entry({ nextDate: '2027-01-05', updatedAt: T2 })],
    )
    expect(merged[0]?.nextDate).toBe('2027-02-01')
  })

  it('lets the later real stamp decide when both changed the same field', () => {
    const later = (localAt: string, storedAt: string) => mergeCalendarDiary(
      [entry()],
      [entry({ nextDate: '2027-02-01', updatedAt: localAt })],
      [entry({ nextDate: null, updatedAt: storedAt })],
    )[0]?.nextDate
    const T3 = '2026-12-03T10:00:00.000Z'
    expect(later(T2, T3)).toBeNull()
    expect(later(T3, T2)).toBe('2027-02-01')
    // A stamp that names no real day is never the later one.
    expect(later(T2, '2027-02-30T10:00:00.000Z')).toBe('2027-02-01')
  })

  it('takes a removal here over a field stored elsewhere', () => {
    const merged = mergeCalendarDiary(
      [entry()],
      [entry({ removedAt: T2, updatedAt: T2 })],
      [entry({ nextDate: '2027-01-05', updatedAt: T2 })],
    )
    expect(merged[0]?.removedAt).toBe(T2)
  })

  it('takes a removal stored elsewhere over a note changed here', () => {
    const merged = mergeCalendarDiary(
      [entry()],
      [entry({ orderNote: 'new note', updatedAt: T2 })],
      [entry({ removedAt: T2, updatedAt: T2 })],
    )
    expect(merged[0]?.orderNote).toBe('new note')
    expect(merged[0]?.removedAt).toBe(T2)
  })

  it('keeps an entry added here and an entry added in another tab', () => {
    const merged = mergeCalendarDiary(
      [entry()],
      [entry(), entry({ id: 'e2', nextDate: '2027-01-05' })],
      [entry(), entry({ id: 'e3', nextDate: '2027-02-05' })],
    )
    expect(merged.map((item) => item.id).sort()).toEqual(['e1', 'e2', 'e3'])
  })

  it('keeps a stored list as it is when nothing changed here', () => {
    const base = [entry()]
    const stored = [entry({ nextDate: '2027-01-05', orderNote: 'stored note', updatedAt: T2 })]
    expect(mergeCalendarDiary(base, base, stored)).toEqual(stored)
  })
})

describe('mergeCalendarMeta', () => {
  it('takes the stored hand-set next date when this editor did not change it', () => {
    const base = meta()
    const merged = mergeCalendarMeta(base, base, meta({ nextDate: '2027-01-05', dueDate: '2026-12-29' }))
    expect(merged.nextDate).toBe('2027-01-05')
    expect(merged.dueDate).toBe('2026-12-29')
  })

  it('keeps the hand-set next date changed here', () => {
    const base = meta()
    const merged = mergeCalendarMeta(base, meta({ nextDate: '2027-02-01' }), meta({ nextDate: '2027-01-05' }))
    expect(merged.nextDate).toBe('2027-02-01')
  })
})

describe('calendarCasesOfOpenDraft case number', () => {
  const matterOf = (over: Partial<MatterBodyV1>): MatterBodyV1 => ({ ...emptyMatter(), ...over })
  const TITLE = 'Invented draft title'

  it('keeps the calendar as before for a paper not filed in a pending case: the typed Case details number wins over the suit number', () => {
    const matter = matterOf({ docTypeId: 'injunction_application', caseDetails: { caseNumber: '12 of 2030' },
      docAnswers: { court: 'Invented Civil Court', suit_number: 'Suit No. 45 of 2030' } })
    const [item] = calendarCasesOfOpenDraft(meta({ docType: 'injunction_application', title: TITLE }), matter)
    expect(item?.namedReference).toBe('12 of 2030')
  })

  it('keeps the calendar as before for a paper not filed in a pending case: an empty Case details leaves the title, not the suit number', () => {
    const matter = matterOf({ docTypeId: 'injunction_application',
      docAnswers: { court: 'Invented Civil Court', suit_number: 'Suit No. 45 of 2030' } })
    const [item] = calendarCasesOfOpenDraft(meta({ docType: 'injunction_application', title: TITLE }), matter)
    expect(item?.namedReference).toBe(TITLE)
  })

  it('names the readable number of the pending case answer for an application filed in a pending case', () => {
    const matter = matterOf({ docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'W.P. 123 of 2031 pending before the High Court' } })
    const [item] = calendarCasesOfOpenDraft(meta({ docType: 'interim_relief_application', title: TITLE }), matter)
    expect(item?.namedReference).toBe('W.P. 123 of 2031')
  })

  it.each(['Pending before the High Court', 'W.P. 52/2026 and SLP 3/2027'])(
    'keeps the draft title when the pending case answer holds no readable number: %s', (answer) => {
      const matter = matterOf({ docTypeId: 'other_party_application', docAnswers: { main_case: answer } })
      const [item] = calendarCasesOfOpenDraft(meta({ docType: 'other_party_application', title: TITLE }), matter)
      expect(item?.namedReference).toBe(TITLE)
    })
})

describe('calendarCasesOfOpenDraft paper name', () => {
  const matterOf = (over: Partial<MatterBodyV1>): MatterBodyV1 => ({ ...emptyMatter(), ...over })

  it('names a paper whose answer selects its title variant by that title, in the screen language and in English in the file', () => {
    const bail = matterOf({ docTypeId: 'criminal_application', docAnswers: { before_arrest: true } })
    const [bailCase] = calendarCasesOfOpenDraft(meta({ docType: 'criminal_application', title: ' ', court: '' }), bail, hiT)
    expect(bailCase?.reference).toBe(`${translate('hi', 'doctype.title_variant.criminal_application.before_arrest.yes')}, case number not entered`)
    expect(bailCase?.fileReference).toBe('Application for anticipatory bail, case number not entered')
    expect(bailCase?.namedReference).toBe('Application for anticipatory bail, case number not entered')

    const subst = matterOf({ docTypeId: 'substitution_application', docAnswers: { setting_aside_abatement: true } })
    const [substCase] = calendarCasesOfOpenDraft(meta({ docType: 'substitution_application', title: ' ', court: '' }), subst)
    expect(substCase?.reference).toBe('Application for substitution and for setting aside abatement, case number not entered')
    const [substHindi] = calendarCasesOfOpenDraft(meta({ docType: 'substitution_application', title: ' ', court: '' }), subst, hiT)
    expect(substHindi?.reference).toBe(`${translate('hi', 'doctype.title_variant.substitution_application.setting_aside_abatement.yes')}, case number not entered`)
    expect(substHindi?.fileReference).toBe('Application for substitution and for setting aside abatement, case number not entered')
  })

  it('keeps the plain paper name when the variant answer is no or absent', () => {
    const bail = matterOf({ docTypeId: 'criminal_application', docAnswers: { before_arrest: false } })
    const [item] = calendarCasesOfOpenDraft(meta({ docType: 'criminal_application', title: ' ', court: '' }), bail)
    expect(item?.reference).toBe('Bail application, case number not entered')
  })

  it('treats a damaged null docAnswers as no answers', () => {
    const bail = { ...matterOf({ docTypeId: 'criminal_application' }), docAnswers: null } as unknown as MatterBodyV1
    const [item] = calendarCasesOfOpenDraft(meta({ docType: 'criminal_application', title: ' ', court: '' }), bail)
    expect(item?.reference).toBe('Bail application, case number not entered')
  })
})

describe('calendarCasesOfOpenDraft signing name', () => {
  it('keeps the signing name out of the calendar court and reference, as it does a party name', () => {
    const party = { id: 'd1', role: 'deponent' as const, order: 1, name: 'Invented Deponent', aliases: [], description: '',
      signingAs: 'guardian' as const, signingFor: 'Zorvan West' }
    const matter = { ...emptyMatter(), parties: [party], caseDetails: { court: 'Delhi High Court — West' } } as never as MatterBodyV1
    const [item] = calendarCasesOfOpenDraft(meta({ title: 'Invented signing title' }), matter)
    expect(item?.court).toBe('Delhi High Court')
    expect(item?.reference ?? '').not.toContain('West')
  })
})

describe('calendarCasesOfOpenDraft hidden names', () => {
  const partiesOf = (name: string) => [{ id: 'p1', role: 'respondent' as const, order: 1, name, aliases: [], description: '' }]

  it('never writes a hidden-name mark or token from a party name into the calendar file', () => {
    const matter = { ...emptyMatter(), docTypeId: 'petition', parties: partiesOf('[[RESPONDENT_2]]') } as MatterBodyV1
    const [item] = calendarCasesOfOpenDraft(meta({ docType: 'petition', title: '', court: '' }), matter)
    expect(item?.reference).toBe('Writ petition, case number not entered')
    expect(item?.parties).toEqual([])
    const ics = buildCalendar(
      [{ id: 'd1', reference: item?.namedReference ?? '', court: item?.court ?? null, parties: item?.parties ?? [] }],
      [{ caseId: 'd1', date: '2026-12-24', kind: 'hearing' }], 'parties', '2026-12-01T10:00:00.000Z')
    expect(ics).toContain('Writ petition')
    expect(ics).not.toContain('[[')
    expect(ics).not.toContain('RESPONDENT_')
  })

  it('puts back a hidden name in the draft title and leaves a title out that cannot be put back', () => {
    const matter = { ...emptyMatter(), docTypeId: 'petition', parties: partiesOf('Asha Verma') } as MatterBodyV1
    const [restored] = calendarCasesOfOpenDraft(meta({ docType: 'petition', title: 'Petition of [[PARTY_1]]', court: '' }), matter)
    expect(restored?.namedReference).toBe('Petition of Asha Verma')
    const [leftOut] = calendarCasesOfOpenDraft(meta({ docType: 'petition', title: 'Petition of [[PARTY_9]]', court: '' }), matter)
    expect(leftOut?.namedReference ?? '').not.toContain('[[')
    expect(leftOut?.namedReference ?? '').not.toContain('PARTY_')
  })
})

describe('calendarItemsOfOpenDraft', () => {
  it('leaves an impossible diary date out of calendar items', () => {
    const items = calendarItemsOfOpenDraft(
      meta({ dueDate: null, nextDate: null, nextDateFrom: undefined }),
      [entry({ hearingDate: '2026-02-30', nextDate: null })],
    )
    expect(items).toEqual([])
  })

  it('leaves an impossible meta date out of calendar items', () => {
    const items = calendarItemsOfOpenDraft(
      meta({ dueDate: '2026-02-30', nextDate: '2026-02-29', nextDateFrom: 'advocate' }),
      [],
    )
    expect(items).toEqual([])
  })

  it('gives no calendar items for a paper made from the sample, even when its meta has no mark', () => {
    const sampleMatter = { ...emptyMatter(), sample: true } as unknown as MatterBodyV1
    expect(calendarItemsOfOpenDraft(meta({ nextDate: '2031-03-05', dueDate: null }), [], sampleMatter)).toEqual([])
    expect(calendarCasesOfOpenDraft(meta(), sampleMatter)).toEqual([])
  })

  it('keeps a real date from the diary and the meta', () => {
    const items = calendarItemsOfOpenDraft(
      meta({ dueDate: '2026-03-02', nextDate: null, nextDateFrom: undefined }),
      [entry({ hearingDate: '2026-03-01', nextDate: null })],
    )
    expect(items).toEqual([
      { caseId: 'd1', date: '2026-03-01', kind: 'hearing' },
      { caseId: 'd1', date: '2026-03-02', kind: 'due_date' },
    ])
  })
})
