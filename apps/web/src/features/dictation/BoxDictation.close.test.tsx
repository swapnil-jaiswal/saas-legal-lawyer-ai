// Closing the draft while the single Dictate bar is recording or holds text not yet inserted: the recording
// stops, and an in-page notice (never a browser dialog) offers "Go back" and "Close anyway", in English and Hindi.
// The microphone and the relay client are fakes; the bar runs through the real MatterWorkspace header and foot.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from '../../app/appFakes'
import { MatterWorkspace } from '../../app/MatterWorkspace'
import { DICTATION_NOTICE_KEY } from './dictationText'
import { emitPiece, flush, resetSpeech, speech } from './barTestKit'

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

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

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

/** Focus the Bare facts box, press the header's Dictate and let one made-up piece answer 'dictated words'. */
const dictateOnce = async (label: string, trigger: string): Promise<void> => {
  speech.autoText = 'dictated words'
  const facts = screen.getByLabelText(label) as HTMLTextAreaElement
  // A box's focus listener is attached in an effect after it first renders; focus again until the header names it.
  await waitFor(() => {
    fireEvent.focus(facts)
    expect(document.querySelector('.dictation-toolbar__target')?.textContent ?? '').toContain(label)
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: trigger }))
    await flush()
  })
  await emitPiece()
}

// The first render of the real workspace also compiles and warms up all of its code, which on a busy computer took most
// of the first test's time. It is done once here, so each test spends its time on what it proves.
beforeAll(async () => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
  mount({ onClose: () => undefined })
  await screen.findByRole('heading', { level: 1 })
  cleanup()
})

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
  hook.flush.mockReset()
  hook.flush.mockImplementation(async () => true)
})

afterEach(() => {
  cleanup()
  resetSpeech()
})

describe('MatterWorkspace Close while dictation is pending', () => {
  it('stops a running recording on Close and asks in the page', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    await screen.findByRole('heading', { level: 1 })
    await dictateOnce('Bare facts', 'Dictate')
    expect(speech.startCount).toBe(1)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()

    // Still recording when Close is pressed: the recording must stop.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await act(async () => {
      await flush()
    })

    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy())
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(speech.stopCount).toBeGreaterThanOrEqual(1)
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words')
  })

  // Its own mount, so the Go back path is checked without the Stop path in the same run.
  it('Go back after Close keeps the dictated text and the draft open', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    await screen.findByRole('heading', { level: 1 })
    await dictateOnce('Bare facts', 'Dictate')
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await act(async () => {
      await flush()
    })
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words')
  })

  it('shows the notice for text not yet inserted and Close anyway closes the draft', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    await screen.findByRole('heading', { level: 1 })
    await dictateOnce('Bare facts', 'Dictate')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words')

    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('closes straight away when nothing is recording or waiting', async () => {
    const onClose = vi.fn()
    mount({ onClose })
    await screen.findByRole('button', { name: 'Dictate' })
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  it('shows the same in-page notice in Hindi', async () => {
    const onClose = vi.fn()
    mount({ onClose, uiLang: 'hi' })
    await screen.findByRole('heading', { level: 1 })
    await dictateOnce('मूल तथ्य', 'बोलकर लिखें')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'रोकें' }))
      await flush()
    })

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
