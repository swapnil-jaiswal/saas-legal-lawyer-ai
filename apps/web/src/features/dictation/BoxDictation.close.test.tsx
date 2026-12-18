// Closing the draft while Dictate is recording or while dictated text is not yet inserted: the recording stops,
// and an in-page notice (never a browser dialog) offers "Go back" and "Close anyway", in English and Hindi.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from '../../app/appFakes'
import { MatterWorkspace } from '../../app/MatterWorkspace'
import { DICTATION_NOTICE_KEY } from './DictateButton'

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

vi.mock('../../app/useMatterAutosave', () => ({
  useMatterAutosave: () => ({
    matter: hook.matter,
    saving: false,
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

vi.mock('./DictateButton', async () => {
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
    const [text, setText] = React.useState('')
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
    React.useEffect(() => {
      props.onPendingChange?.(text.trim() !== '')
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text])
    if (!props.status.enabled) return null
    const name = props.label === undefined ? 'Dictate' : `Dictate: ${props.label}`
    const toggle = (): void => {
      if (recording) {
        setRecording(false)
        props.onRecordingChange?.(false)
        return
      }
      if (props.canStart !== undefined && !props.canStart()) return
      props.onRecordingChange?.(true)
      setRecording(true)
    }
    return React.createElement(
      'div',
      { className: 'dictate' },
      React.createElement('button', { type: 'button', className: 'dictate__button', onClick: toggle }, recording ? 'Stop' : name),
      recording
        ? React.createElement('button', { type: 'button', onClick: () => setText('dictated words') }, 'Receive text')
        : null,
      text === ''
        ? null
        : React.createElement(
            'div',
            { className: 'dictate-preview' },
            React.createElement('textarea', {
              'aria-label': 'Text to check',
              value: text,
              onChange: (event: { currentTarget: { value: string } }) => setText(event.currentTarget.value),
            }),
            React.createElement(
              'div',
              { className: 'dictate-preview__actions' },
              React.createElement(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    const sent = text
                    setText('')
                    props.onInsert(sent)
                  },
                },
                'Insert',
              ),
              React.createElement('button', { type: 'button', onClick: () => setText('') }, 'Discard'),
            ),
          ),
    )
  }
  return { DictateButton: Fake, FAILED_PART_MARKER: '[not transcribed]', DICTATION_NOTICE_KEY: 'arzi.dictation.notice' }
})

const mount = (o: { onClose: () => void; uiLang?: 'en' | 'hi' }) =>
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
      onClose={o.onClose}
      uiLang={o.uiLang ?? 'en'}
    />,
  )

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
  hook.flush.mockReset()
  hook.flush.mockImplementation(async () => true)
})

afterEach(() => {
  cleanup()
})

describe('MatterWorkspace Close while dictation is pending', () => {
  it('stops a running recording on Close and asks in the page; Go back keeps everything', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    const dictate = await screen.findByRole('button', { name: 'Dictate: Bare facts' })
    fireEvent.click(dictate)
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
    // Still recording when Close is pressed: the recording must stop.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))

    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(screen.getByLabelText('Text to check')).toHaveValue('dictated words')

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Text to check')).toHaveValue('dictated words')
  })

  it('shows the notice for text not yet inserted and Close anyway closes the draft', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    fireEvent.click(await screen.findByRole('button', { name: 'Dictate: Bare facts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))

    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('closes straight away when nothing is recording or waiting', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    await screen.findByRole('button', { name: 'Dictate: Bare facts' })
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  it('shows the same in-page notice in Hindi', async () => {
    const onClose = vi.fn()
    mount({ onClose, uiLang: 'hi' })
    await screen.findByRole('button', { name: 'Dictate: मूल तथ्य' })
    fireEvent.click(screen.getByRole('button', { name: 'Dictate: मूल तथ्य' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))

    fireEvent.click(screen.getByRole('button', { name: 'मसौदों पर वापस' }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('बोलकर लिखा पाठ मसौदे में नहीं डाला गया है।')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'वापस जाएँ' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'फिर भी बंद करें' })).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })
})
