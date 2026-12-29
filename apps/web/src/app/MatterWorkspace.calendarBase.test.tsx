// The calendar file joins three diaries, and the one they are compared with is what this tab last saved or took up,
// not the diary as the draft was opened. So an entry added in this session follows the same rule as any other.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DiaryEntry } from '@arzi/core/caseDiary'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'

const FIRST = '2027-01-05'
const SECOND = '2027-02-09'
const LATER = '2099-01-01T00:00:00.000Z'
const body = (diary: DiaryEntry[]): MatterBodyV1 => ({ ...emptyMatter(), diary })
const draftOf = (id: string, diary: DiaryEntry[] = []) =>
  record({ id, title: 'Invented title', docType: 'petition', dueDate: '2027-03-30' }, body(diary))

const nothing = (): undefined => undefined
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch
const view = (store: ReturnType<typeof fakeStore>['store'], id = 'd1') => (
  <MatterWorkspace key={id} draftId={id} store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={noRequest} now={() => NOW} newId={() => 'id-1'} onRelayCall={nothing} onClose={nothing} />
)

let blobs: Blob[] = []
const urlStatics = {
  create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
  revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
}

beforeEach(() => {
  blobs = []
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
    value: (blob: Blob) => { blobs.push(blob); return `blob:fake-${blobs.length}` } })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
    if (d === undefined) Reflect.deleteProperty(URL, key)
    else Object.defineProperty(URL, key, d)
  }
})

type Fake = ReturnType<typeof fakeStore>
const diaryOf = (fake: Fake, id = 'd1'): DiaryEntry[] =>
  (fake.rows.get(id)!.body as unknown as MatterBodyV1).diary ?? []

const nextBox = (): HTMLElement => screen.getByLabelText('Next date')
const setNext = (value: string): void => { fireEvent.change(nextBox(), { target: { value } }) }
/** Leaving a box writes at once; this waits for the stored entry to satisfy `check`. */
const save = async (fake: Fake, check: (entry: DiaryEntry | undefined) => boolean): Promise<void> => {
  fireEvent.blur(window)
  await waitFor(() => expect(check(diaryOf(fake)[0])).toBe(true))
}

const openDiary = async (diary: DiaryEntry[] = []): Promise<Fake> => {
  const fake = fakeStore([draftOf('d1', diary)])
  render(view(fake.store))
  await screen.findByRole('region', { name: 'Calendar file' })
  await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
  return fake
}

/** A draft opened with no entry, one added here with a next date, and saved. */
const addedAndSaved = async (): Promise<Fake> => {
  const fake = await openDiary()
  fireEvent.click(screen.getByRole('button', { name: 'Add an entry' }))
  setNext(FIRST)
  await save(fake, (entry) => entry?.nextDate === FIRST)
  return fake
}

/** Another tab saves its change to the entry. */
const otherTab = (fake: Fake, change: Partial<DiaryEntry>): void => {
  const row = fake.rows.get('d1')!
  fake.rows.set('d1', { ...row, meta: { ...row.meta, revision: row.meta.revision + 1,
    versions: { ...row.meta.versions, 'device-other': 1 } },
  body: { ...row.body, diary: diaryOf(fake).map((entry) => ({ ...entry, ...change, updatedAt: LATER })) } })
}

const file = async (): Promise<string> => {
  fireEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
  await waitFor(() => expect(blobs.length).toBe(1))
  return blobs[0]!.text()
}
const on = (date: string): string => `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`

describe('calendar file: the base is the diary last saved or taken up', () => {
  it('leaves out a next date cleared here before the next save', async () => {
    await addedAndSaved()
    setNext('')
    const out = await file()
    expect(out).not.toContain(on(FIRST))
  })

  it('leaves out a next date cleared in the other tab', async () => {
    const fake = await addedAndSaved()
    otherTab(fake, { nextDate: null })
    expect(await file()).not.toContain(on(FIRST))
  })

  it('takes the date changed in the other tab while a note is typed here', async () => {
    const fake = await addedAndSaved()
    fireEvent.change(screen.getByLabelText('Order in short'), { target: { value: 'Adjourned note' } })
    otherTab(fake, { nextDate: SECOND })
    const out = await file()
    expect(out).toContain(on(SECOND))
    expect(out).not.toContain(on(FIRST))
  })

  it('keeps the date changed here while a note is typed in the other tab', async () => {
    const fake = await addedAndSaved()
    setNext(SECOND)
    otherTab(fake, { orderNote: 'Note from the other tab' })
    const out = await file()
    expect(out).toContain(on(SECOND))
    expect(out).not.toContain(on(FIRST))
  })

  it('brings back a hearing on Undo of a saved removal', async () => {
    const fake = await addedAndSaved()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await save(fake, (entry) => entry?.removedAt !== null)
    fireEvent.click(screen.getByRole('button', { name: /^Undo delete/ }))
    expect(await file()).toContain(on(FIRST))
  })

  it('leaves out a hearing removed here while the stored copy is untouched', async () => {
    await addedAndSaved()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await file()).not.toContain(on(FIRST))
  })

  it('does not advance the base on a failed save', async () => {
    const fake = await addedAndSaved()
    fake.store.replaceIf.mockRejectedValue(new Error('invented failure'))
    setNext(SECOND)
    fireEvent.blur(window)
    await screen.findByText(/Your change was not saved/)
    const out = await file()
    expect(out).toContain(on(SECOND))
    expect(out).not.toContain(on(FIRST))
  })

  it('never carries the base of one draft into another', async () => {
    const other: DiaryEntry = { id: 'id-1', hearingDate: null, orderNote: '', nextDate: SECOND, courtOrJudge: '',
      toDo: '', createdAt: NOW, updatedAt: NOW, removedAt: null }
    const fake = fakeStore([draftOf('d1'), draftOf('d2', [other])])
    const { rerender } = render(view(fake.store))
    await screen.findByRole('region', { name: 'Calendar file' })
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add an entry' }))
    setNext(FIRST)
    await save(fake, (entry) => entry?.nextDate === FIRST)

    rerender(view(fake.store, 'd2'))
    await screen.findByRole('region', { name: 'Calendar file' })
    const out = await file()
    expect(out).toContain(on(SECOND))
    expect(out).not.toContain(on(FIRST))
  })
})
