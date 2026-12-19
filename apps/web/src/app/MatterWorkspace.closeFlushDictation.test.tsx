// SOLC PR 47 finding 2, the workspace Close path: a Close pressed with no dictation pending waits on a slow save.
// Speech started in the still visible workspace during that save is asked about before the draft leaves.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'

const hook = vi.hoisted(() => ({
  matter: {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'stored text',
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [],
    annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
    confirmations: [],
  },
  flush: vi.fn(async (): Promise<unknown> => true),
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
    reload: hook.reload,
    dismissNotice: hook.dismissNotice,
  }),
}))

vi.mock('../features/dictation/DictateButton', async () => {
  const React = await import('react')
  type Props = {
    status: { enabled: boolean; secondsLeftToday: number }
    label?: string
    canStart?(): boolean
    onRecordingChange?(recording: boolean): void
    onPendingChange?(hasText: boolean, lateText?: string): void
    stopSignal?: number
    onInsert(text: string): void
  }
  const Fake = (props: Props) => {
    const [recording, setRecording] = React.useState(false)
    const stopRef = React.useRef(props.stopSignal ?? 0)
    React.useEffect(() => {
      const next = props.stopSignal ?? 0
      if (next === stopRef.current) return
      stopRef.current = next
      if (recording) {
        setRecording(false)
        props.onRecordingChange?.(false)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.stopSignal, recording])
    if (!props.status.enabled) return null
    const name = props.label === undefined ? 'Dictate' : `Dictate: ${props.label}`
    return React.createElement(
      'button',
      {
        type: 'button',
        onClick: () => {
          if (recording) {
            setRecording(false)
            props.onRecordingChange?.(false)
            return
          }
          if (props.canStart !== undefined && !props.canStart()) return
          props.onRecordingChange?.(true)
          setRecording(true)
        },
      },
      recording ? 'Stop' : name,
    )
  }
  return { DictateButton: Fake, FAILED_PART_MARKER: '[not transcribed]', DICTATION_NOTICE_KEY: 'arzi.dictation.notice' }
})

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

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
  hook.flush.mockReset()
  hook.flush.mockImplementation(async () => true)
})

afterEach(() => {
  cleanup()
})

describe('MatterWorkspace Close while a slow save is pending', () => {
  it('asks instead of closing when dictation starts while the save is pending', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await screen.findByRole('button', { name: 'Dictate: Bare facts' })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    hook.flush.mockImplementationOnce(() => held)

    // Close with no dictation pending starts the held save and waits.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()

    // The workspace is still on screen and the advocate starts dictating during the save.
    fireEvent.click(screen.getByRole('button', { name: 'Dictate: Bare facts' }))
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()

    await act(async () => {
      release(true)
      await held
    })
    // The recording stops and the question is asked instead of closing and dropping the speech.
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()

    // Close anyway is consent for this close and leaves after the save.
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('closes as before when the slow save finishes with nothing dictated', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await screen.findByRole('button', { name: 'Dictate: Bare facts' })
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
})
