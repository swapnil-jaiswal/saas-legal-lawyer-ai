// Dictation lifecycle: when the draft view is no longer the one in front (another view chosen or Back), the
// recording stops as the Stop button does and the words already in the bar stay, and the first-use notice closes.
// The shortcut works only while the draft view is in front, and no recorder starts while it is not.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { App } from './App'
import { createApprovalStore } from './approval'
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes'
import { emitPiece, flush, ok, resetSpeech, speech } from '../features/dictation/barTestKit'

vi.mock('../features/dictation/browserRecorder', async () => (await import('../features/dictation/barTestState')).browserRecorderModule())
vi.mock('../features/dictation/dictationClient', async () => (await import('../features/dictation/barTestState')).dictationClientModule())

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch

const approvalStore = () =>
  createApprovalStore({
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  })

const renderApp = () => {
  const sync = fakeStartSync()
  const auth = fakeAuth(sessionA)
  return render(
    <App
      auth={auth.auth}
      relay={fakeRelay({ ok: true, data: { ...meOk, dictation: { enabled: true, secondsLeftToday: 600 } } })}
      openStore={async () => fakeStore([record({ id: 'd1', title: 'Invented first draft' }, {})]).store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  )
}

/** Opens the invented draft from the Drafts list and returns the navigation landmark. */
const openDraft = async (): Promise<HTMLElement> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' })
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
  await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
  return nav
}

/** Focuses the Bare facts box and starts dictation from the header button; one piece answers 'dictated words'. */
const startDictationWithWords = async (): Promise<void> => {
  const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
  await waitFor(() => {
    fireEvent.focus(facts)
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  await emitPiece()
  await act(async () => {
    speech.sends[0]?.resolve(ok('dictated words'))
    await flush()
  })
  await waitFor(() => expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words'))
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  cleanup()
  resetSpeech()
  window.localStorage.clear()
})

describe('dictation stops when the draft is not in front', () => {
  it('stops the recorder and keeps the bar text when Settings comes in front', async () => {
    window.history.replaceState(null, '', '/')
    renderApp()
    const nav = await openDraft()
    await startDictationWithWords()
    expect(speech.stopCount).toBe(0)
    expect(speech.sends).toHaveLength(1)

    await act(async () => {
      fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }))
      await flush()
    })

    await waitFor(() => expect(speech.stopCount).toBeGreaterThanOrEqual(1))
    // Every word already in the bar is kept and nothing is sent again.
    await waitFor(() =>
      expect(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Dictated text to check"]')?.value)
        .toBe('dictated words'),
    )
    expect(speech.sends).toHaveLength(1)
  })

  it('stops the recorder and keeps the bar text when Back puts the list in front', async () => {
    window.history.replaceState(null, '', '/')
    renderApp()
    await openDraft()
    await startDictationWithWords()
    expect(speech.stopCount).toBe(0)
    expect(speech.sends).toHaveLength(1)
    expect(window.location.hash).toBe('#/draft/d1/brief')

    await act(async () => {
      window.history.back()
    })
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'))

    await waitFor(() => expect(speech.stopCount).toBeGreaterThanOrEqual(1))
    await waitFor(() =>
      expect(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Dictated text to check"]')?.value)
        .toBe('dictated words'),
    )
    expect(speech.sends).toHaveLength(1)
  })

  it('does nothing on the shortcut while Settings is in front', async () => {
    window.history.replaceState(null, '', '/')
    renderApp()
    const nav = await openDraft()
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }))
      await flush()
    })

    await act(async () => {
      fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
      await flush()
    })

    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()
  })

  it('closes the first-use notice and starts nothing when Back folds the draft before Continue', async () => {
    window.history.replaceState(null, '', '/')
    // A device that has not seen the first-use notice yet.
    window.localStorage.removeItem('arzi.dictation.notice')
    renderApp()
    await openDraft()
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    expect(screen.getByRole('dialog', { name: 'Before you start' })).toBeTruthy()
    expect(speech.startCount).toBe(0)
    const continueButton = screen.getByRole('button', { name: 'Continue' })

    await act(async () => {
      window.history.back()
    })
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'))

    // The notice is gone once the draft is folded, and a press on the Continue that was there starts nothing
    // and does not remember the notice.
    await waitFor(() => expect(document.querySelector('.dictation-notice')).toBeNull())
    await act(async () => {
      fireEvent.click(continueButton)
      await flush()
    })
    expect(speech.startCount).toBe(0)
    expect(window.localStorage.getItem('arzi.dictation.notice')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()
  })

  it('stops the recorder once and starts or sends nothing more when the workspace unmounts', async () => {
    window.history.replaceState(null, '', '/')
    const view = renderApp()
    await openDraft()
    await startDictationWithWords()
    // Read before the unmount, while the bar is still on screen: the words heard, the recorders started and the sends made.
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words')
    expect(speech.stopCount).toBe(0)
    const startsBefore = speech.startCount
    const sendsBefore = speech.sends.length

    await act(async () => {
      view.unmount()
      await flush()
    })

    // After the unmount the recorder has stopped once, and nothing new is started or sent for the gone bar.
    expect(speech.stopCount).toBe(1)
    expect(speech.startCount).toBe(startsBefore)
    expect(speech.sends).toHaveLength(sendsBefore)
  })
})
