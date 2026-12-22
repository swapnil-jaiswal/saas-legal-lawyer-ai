// SOLC PR 47 finding 2, the workspace Close path: a Close pressed with no dictation pending waits on a slow save.
// Speech started in the still visible workspace during that save is asked about before the draft leaves.
// The bar is on: dictation starts from the one Dictate button in the draft header, with a fake microphone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'
import { resetSpeech } from '../features/dictation/barTestKit'

vi.mock('../features/dictation/browserRecorder', async () =>
  (await import('../features/dictation/barTestState')).browserRecorderModule())
vi.mock('../features/dictation/dictationClient', async () =>
  (await import('../features/dictation/barTestState')).dictationClientModule())

const hook = vi.hoisted(() => ({
  matter: {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'stored text',
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [],
    annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
    confirmations: [],
  },
  flush: vi.fn(async (): Promise<unknown> => true),
  dropPending: vi.fn(),
  edit: vi.fn(),
  editWith: vi.fn(),
  reload: vi.fn(async () => undefined),
  dismissNotice: vi.fn(),
}))

vi.mock('./useMatterAutosave', () => ({
  useMatterAutosave: () => ({
    matter: hook.matter,
    saving: false,
    pending: false,
    notice: null,
    conflictCopyId: null,
    unreadable: false,
    edit: hook.edit,
    editWith: hook.editWith,
    flush: hook.flush,
    dropPending: hook.dropPending,
    reload: hook.reload,
    dismissNotice: hook.dismissNotice,
  }),
}))

const mount = (onClose: () => void) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1' }, {})]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.test"
      getIdToken={() => 'made-up-token'}
      accountKey="sub-0001"
      dictation={{ enabled: true, secondsLeftToday: 600 }}
      fetchImpl={(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={onClose}
    />,
  )

/** Focus the facts box so the one Dictate button in the draft header names it. */
const focusFacts = async (): Promise<HTMLTextAreaElement> => {
  const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement
  // A box's focus listener is attached in an effect after it first renders; under load the focus can land before
  // that, so focus again until the header names the box.
  await waitFor(() => {
    fireEvent.focus(facts)
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
  })
  return facts
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
  hook.flush.mockReset()
  hook.flush.mockImplementation(async () => true)
  hook.dropPending.mockReset()
})

afterEach(() => {
  cleanup()
  resetSpeech()
})

describe('MatterWorkspace Close while a slow save is pending', () => {
  it('asks instead of closing when dictation starts while the save is pending', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await focusFacts()
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    hook.flush.mockImplementationOnce(() => held)

    // Close with no dictation pending starts the held save and waits.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()

    // The workspace is still on screen and the advocate starts dictating from the header during the save.
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()

    await act(async () => {
      release(true)
      await held
    })
    // The recording stops and the question is asked instead of closing and dropping the speech.
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull())

    // Close anyway is consent for this close and leaves after the save; a plain Close never drops the change.
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(hook.dropPending).not.toHaveBeenCalled()
  })

  it('closes as before when the slow save finishes with nothing dictated', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await focusFacts()
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    hook.flush.mockImplementationOnce(() => held)
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => {
      release(true)
      await held
    })
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  it('Close without saving drops the change when no dictation is waiting', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await focusFacts()
    hook.flush.mockImplementationOnce(async () => false)
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Close without saving the last change' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(hook.dropPending).toHaveBeenCalledTimes(1)
  })
})
