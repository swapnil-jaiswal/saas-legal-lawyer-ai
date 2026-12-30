// The calendar file of the open draft: the neutral reference by default, the live diary dates and the hand-set dates.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DiaryEntry } from '@arzi/core/caseDiary'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import type { DraftRecord } from '@arzi/core/types'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'

const TITLE = ['Zorvan Quillfeather', 'v.', 'Mirel Tandakar'].join(' ')
const PARTIES: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'the employer' },
]
const T1 = '2026-12-01T10:00:00.000Z'
const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: null, orderNote: '', nextDate: '2026-12-24', courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})
const body = (diary: DiaryEntry[]): MatterBodyV1 => ({
  ...emptyMatter(), parties: PARTIES, caseDetails: { court: 'Invented High Court' }, diary,
})

const now = (): string => NOW
const nextId = (): string => 'id-1'
const oneToken = (): string => 'fake-id-token'
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch
const nothing = (): undefined => undefined

const view = (store: ReturnType<typeof fakeStore>['store'], storedVersions?: string) => (
  <MatterWorkspace draftId="d1" store={store} storedVersions={storedVersions} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
    fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />
)

const urlStatics = {
  create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
  revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
}
let blobs: Blob[] = []

const openCalendar = async (draft: DraftRecord) => {
  const fake = fakeStore([draft])
  render(view(fake.store))
  await screen.findByRole('region', { name: 'Calendar file' })
  return fake
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
    if (d === undefined) Reflect.deleteProperty(URL, key)
    else Object.defineProperty(URL, key, d)
  }
})

describe('MatterWorkspace calendar file', () => {
  it('writes the neutral reference by default and the title and names only when chosen', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2026-12-20' }, body([]))
    await openCalendar(draft)
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('SUMMARY:Writ petition\\, case number not entered')
    expect(plain).not.toContain('Zorvan')
    expect(plain).not.toContain('Mirel')

    blobs = []
    await userEvent.click(screen.getByLabelText('The case reference and the party names'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const named = (await blobs[0]!.text()).replace(/\r\n /g, '')
    expect(named).toContain(`SUMMARY:${TITLE} (Zorvan Quillfeather\\, Mirel Tandakar)`)
  })

  it('drops a next date that came from a deleted diary entry and keeps the due date', async () => {
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2026-12-30',
      nextDate: '2026-12-24', nextDateFrom: 'diary' }, body([entry()]))
    await openCalendar(draft)

    expect(screen.getByLabelText('24 Dec 2026 (next date)')).toBeTruthy()
    expect(screen.getByLabelText('30 Dec 2026 (due date)')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByLabelText('24 Dec 2026 (next date)')).toBeNull())
    expect(screen.getByLabelText('30 Dec 2026 (due date)')).toBeTruthy()
  })

  it('reads the next date and due date another tab saved when the file is made', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2026-12-20',
      nextDate: '2026-12-24', nextDateFrom: 'diary' }, body([entry()]))
    const fake = await openCalendar(draft)
    const row = fake.rows.get('d1')!
    fake.rows.set('d1', { ...row, meta: { ...row.meta, dueDate: '2026-12-29', nextDate: '2027-01-05',
      versions: { ...row.meta.versions, 'device-other': 1 }, revision: row.meta.revision + 1 },
    body: body([entry({ nextDate: '2027-01-05' })]) })

    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('DTSTART;VALUE=DATE:20270105')
    expect(plain).toContain('DTSTART;VALUE=DATE:20261229')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20261224')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20261220')
  })

  // Finding 2.1: a stored snapshot this tab heard of must not beat a newer stored record it has not heard of yet.
  it('uses the newest stored date when this tab heard of an older change from another tab', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2027-01-03' }, body([]))
    const fake = fakeStore([draft])
    const { rerender } = render(view(fake.store))
    await screen.findByRole('region', { name: 'Calendar file' })
    const first = fake.rows.get('d1')!
    fake.rows.set('d1', { ...first, meta: { ...first.meta, dueDate: '2027-01-10',
      versions: { ...first.meta.versions, 'device-other': 1 }, revision: first.meta.revision + 1 } })
    rerender(view(fake.store, 'heard-of-2027-01-10'))
    await waitFor(() => expect(screen.getByLabelText('10 Jan 2027 (due date)')).toBeTruthy())

    const second = fake.rows.get('d1')!
    fake.rows.set('d1', { ...second, meta: { ...second.meta, dueDate: '2027-01-17',
      versions: { ...second.meta.versions, 'device-other': 2 }, revision: second.meta.revision + 1 } })

    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('DTSTART;VALUE=DATE:20270117')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20270110')
  })

  it('reads a due date and a hand-set next date saved elsewhere with no diary change', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2026-12-20',
      nextDate: '2026-12-24', nextDateFrom: 'advocate' }, body([]))
    const fake = await openCalendar(draft)
    const row = fake.rows.get('d1')!
    fake.rows.set('d1', { ...row, meta: { ...row.meta, dueDate: '2026-12-29', nextDate: '2027-01-05' } })

    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('DTSTART;VALUE=DATE:20270105')
    expect(plain).toContain('DTSTART;VALUE=DATE:20261229')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20261224')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20261220')
  })

  it('takes only a safe case number part in the default file', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const withCase = (caseNumber: string, court: string) => ({
      ...body([]), caseDetails: { court, caseNumber },
    })
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2026-12-20' },
      withCase('W.P. 52/2026 — Zorvan Quillfeather v. Mirel Tandakar', 'Invented High Court'))
    await openCalendar(draft)
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('SUMMARY:W.P. 52/2026')
    expect(plain).not.toContain('Zorvan')
    expect(plain).not.toContain('Mirel')
  })

  it('falls back to the neutral text when Case number has no safe part and keeps a dirty court out', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const withCase = (caseNumber: string, court: string) => ({
      ...body([]), caseDetails: { court, caseNumber },
    })
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: '2026-12-20' },
      withCase('Zorvan Quillfeather v. Mirel Tandakar', 'Invented High Court, Zorvan Quillfeather v. Mirel Tandakar'))
    await openCalendar(draft)
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('SUMMARY:Writ petition\\, case number not entered')
    expect(plain).not.toContain('Zorvan')
    expect(plain).not.toContain('Mirel')
  })

  it('keeps a next date the advocate set by hand when the diary entry is deleted', async () => {
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: null,
      nextDate: '2026-12-25', nextDateFrom: 'advocate' }, body([entry()]))
    await openCalendar(draft)

    expect(screen.getByLabelText('24 Dec 2026 (next date)')).toBeTruthy()
    expect(screen.getByLabelText('25 Dec 2026 (next date)')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByLabelText('24 Dec 2026 (next date)')).toBeNull())
    expect(screen.getByLabelText('25 Dec 2026 (next date)')).toBeTruthy()
  })

  it('shows the next date and note an old draft saved with it, updated from another tab', async () => {
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: null,
      nextDate: '2026-03-01', orderNote: 'Order saved with the draft.' }, body([]));
    const fake = fakeStore([draft]);
    const { rerender } = render(view(fake.store));
    await screen.findByRole('region', { name: 'Calendar file' });
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
    expect(screen.getByText('1 Mar 2026')).toBeTruthy();
    expect(screen.getByText('Order saved with the draft.')).toBeTruthy();

    const row = fake.rows.get('d1')!;
    fake.rows.set('d1', { ...row, meta: { ...row.meta, nextDate: '2026-03-05', orderNote: 'Order saved elsewhere.',
      versions: { ...row.meta.versions, 'device-other': 1 }, revision: row.meta.revision + 1 } });
    rerender(view(fake.store, 'heard-of-old-draft'));

    await waitFor(() => expect(screen.getByText('5 Mar 2026')).toBeTruthy());
    expect(screen.getByText('Order saved elsewhere.')).toBeTruthy();
    expect(screen.queryByText('1 Mar 2026')).toBeNull();
    expect(screen.queryByText('Order saved with the draft.')).toBeNull();
  });

  it('keeps a note changed here and the next date another tab saved', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: null,
      nextDate: '2026-12-24', nextDateFrom: 'diary' }, body([entry()]))
    const fake = await openCalendar(draft)
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    fireEvent.change(screen.getByLabelText('Order in short'), { target: { value: 'Adjourned note' } })
    const row = fake.rows.get('d1')!
    fake.rows.set('d1', { ...row, meta: { ...row.meta, nextDate: '2027-01-05',
      versions: { ...row.meta.versions, 'device-other': 1 }, revision: row.meta.revision + 1 },
    body: body([entry({ nextDate: '2027-01-05' })]) })

    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('DTSTART;VALUE=DATE:20270105')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20261224')
  })

  it('keeps a note changed here and a hand-set next date another tab saved', async () => {
    blobs = []
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
      value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', dueDate: null,
      nextDate: '2026-12-24', nextDateFrom: 'advocate' }, body([entry({ nextDate: null })]))
    const fake = await openCalendar(draft)
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    fireEvent.change(screen.getByLabelText('Order in short'), { target: { value: 'Adjourned note' } })
    const row = fake.rows.get('d1')!
    fake.rows.set('d1', { ...row, meta: { ...row.meta, nextDate: '2027-01-05',
      versions: { ...row.meta.versions, 'device-other': 1 }, revision: row.meta.revision + 1 },
    body: body([entry({ nextDate: null })]) })

    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const plain = await blobs[0]!.text()
    expect(plain).toContain('DTSTART;VALUE=DATE:20270105')
    expect(plain).not.toContain('DTSTART;VALUE=DATE:20261224')
  })
})
