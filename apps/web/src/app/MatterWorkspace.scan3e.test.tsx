// The overview's next court date follows the live case diary while the draft stays open: a hearing added or removed
// here changes the date shown at once, and a date the advocate set by hand keeps winning.
import { afterEach, describe, expect, it } from 'vitest'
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

const view = (store: ReturnType<typeof fakeStore>['store']) => (
  <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
    fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />
)

const openDraft = async (draft: DraftRecord) => {
  const fake = fakeStore([draft])
  render(view(fake.store))
  await screen.findByRole('region', { name: 'Calendar file' })
  return fake
}

afterEach(() => {
  cleanup()
})

describe('MatterWorkspace overview next date', () => {
  it('shows a next date added in the case diary while the draft is open, without reopening', async () => {
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition' }, body([]))
    await openDraft(draft)
    expect(screen.queryByText(/Next court date/)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add an entry' }))
    fireEvent.change(screen.getByLabelText('Next date'), { target: { value: '2026-12-24' } })

    await waitFor(() => expect(screen.getByText('Next court date: 24 December 2026')).toBeTruthy())
  })

  it('drops the shown next date when the diary entry that named it is removed', async () => {
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', nextDate: '2026-12-24',
      nextDateFrom: 'diary' }, body([entry()]))
    await openDraft(draft)
    expect(screen.getByText('Next court date: 24 December 2026')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByText(/Next court date/)).toBeNull())
  })

  it('keeps a next date the advocate set by hand over the diary', async () => {
    const draft = record({ id: 'd1', title: TITLE, docType: 'petition', nextDate: '2027-03-05',
      nextDateFrom: 'advocate' }, body([entry({ nextDate: '2026-12-24' })]))
    await openDraft(draft)
    expect(screen.getByText('Next court date: 5 March 2027')).toBeTruthy()
    expect(screen.queryByText(/24 December 2026/)).toBeNull()
  })
})
