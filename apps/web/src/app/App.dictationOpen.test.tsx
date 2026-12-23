// Opening another draft from a list while the open draft holds dictated text not yet put in the draft: the
// recording stops and an in-page choice asks first, as the draft's Close does. "Go back" keeps the open draft
// and its text; "Close anyway" opens the other draft.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { App } from './App'
import { createApprovalStore } from './approval'
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes'
import { emitPiece, flush, resetSpeech, speech } from '../features/dictation/barTestKit'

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

const renderApp = (fake = fakeStore([
  record({ id: 'd1', title: 'Invented first draft' }, {}),
  record({ id: 'd2', title: 'Invented second draft' }, {}),
])) => {
  const sync = fakeStartSync()
  const auth = fakeAuth(sessionA)
  const view = render(
    <App
      auth={auth.auth}
      relay={fakeRelay({ ok: true, data: { ...meOk, dictation: { enabled: true, secondsLeftToday: 600 } } })}
      openStore={async () => fake.store}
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
  return { fake, ...view, emit: auth.emit }
}

/** Dictates into the focused Bare facts box through the one header button and the review bar: 'dictated words'
 * waits in the review bar, not yet inserted. The microphone and relay client are fakes. */
const startPendingDictation = async (): Promise<void> => {
  speech.autoText = 'dictated words'
  const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement
  // A box's focus listener is attached in an effect after it first renders; under load the focus can land before
  // that, so focus again until the header names the box.
  await waitFor(() => {
    fireEvent.focus(facts)
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  await emitPiece()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await flush()
  })
  expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words')
}

/** The dictated text still waits in the review bar. */
const expectPendingText = async (): Promise<void> => {
  await waitFor(() => expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words'))
}

/** Opens the first invented draft, dictates into it and keeps the words in the review bar, then lists drafts. */
const dictateThenList = async (): Promise<HTMLElement> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' })
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
  await startPendingDictation()
  fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }))
  await expectPendingText()
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
  return nav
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

describe('opening another draft while dictation is pending', () => {
  it('asks first: Go back keeps draft A and its kept text, Close anyway opens draft B', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))

    // Open draft A and dictate into its Bare facts field.
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await startPendingDictation()
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words')

    // Leaving the Brief step's facts field closes it and keeps the dictated text in the provider (kept text).
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }))
    await expectPendingText()

    // Back to the list, with draft A still open behind it, and choose draft B.
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))

    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Close anyway' })).toBeTruthy()
    // Still on draft A: draft B has not opened.
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    await expectPendingText()

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    await expectPendingText()
    // Draft A is still the open draft: the bar to bring it back is still there.
    expect(screen.getByRole('button', { name: 'Back to the draft' })).toBeTruthy()

    // A second press of draft B, this time answered with Close anyway: draft B opens.
    const rowB = screen.getByRole('button', { name: 'Invented second draft' })
    rowB.focus()
    fireEvent.click(rowB)
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeTruthy(),
    )
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()

    // Closing draft B returns the keyboard to the row that opened it, even though it was opened past the notice.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await waitFor(() => expect(rowB).toHaveFocus())
  })

  it('Go back on the leave notice puts the keyboard back on the row that was pressed', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await startPendingDictation()
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }))
    await expectPendingText()

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    const rowB = await screen.findByRole('button', { name: 'Invented second draft' })
    await userEvent.click(rowB)
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(rowB).toHaveFocus()
  })

  it('keeps the clicked row as the opener when the click did not move focus', async () => {
    renderApp()
    const navBar = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(navBar).getByRole('button', { name: 'Drafts' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await startPendingDictation()
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }))
    await expectPendingText()

    fireEvent.click(within(navBar).getByRole('button', { name: 'Drafts' }))
    const rowB = await screen.findByRole('button', { name: 'Invented second draft' })
    // The keyboard stays on the navigation button: the click on the row did not move it.
    within(navBar).getByRole('button', { name: 'Drafts' }).focus()
    fireEvent.click(rowB)
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(rowB).not.toHaveFocus()

    // Go back returns to the clicked row, not to the control the keyboard was on.
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(rowB).toHaveFocus()

    // A confirmed switch records the same clicked row for closing.
    within(navBar).getByRole('button', { name: 'Drafts' }).focus()
    fireEvent.click(rowB)
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeTruthy(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await waitFor(() => expect(rowB).toHaveFocus())
  })

  it('opens another draft straight away when the open draft holds no dictation', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeTruthy(),
    )
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  it('moves the keyboard to Go back when the notice appears and starts at the Drafts heading once the row is gone', async () => {
    // The search the advocate narrows with is offered only from 8 drafts, so six spare drafts stand beside the two.
    renderApp(fakeStore([
      record({ id: 'd1', title: 'Invented first draft' }, {}),
      record({ id: 'd2', title: 'Invented second draft' }, {}),
      ...[3, 4, 5, 6, 7, 8].map((n) => record({ id: `d${n}`, title: `Spare matter ${n}` }, {})),
    ]))
    await dictateThenList()
    const rowB = await screen.findByRole('button', { name: 'Invented second draft' })
    rowB.focus()
    fireEvent.click(rowB)

    // The question takes the focus on the answer that keeps the draft and its speech, not on the row that asked.
    const goBack = screen.getByRole('button', { name: 'Go back' })
    expect(goBack).toHaveFocus()

    // The row that asked leaves the list before the answer is given: here the search narrows the list to draft A.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'first' } })
    expect(screen.queryByRole('button', { name: 'Invented second draft' })).toBeNull()
    fireEvent.click(goBack)

    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    // Draft A is folded behind the list, so its workspace heading is hidden: reading starts at the Drafts heading.
    expect(document.getElementById('workspace-heading')).not.toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: 'Drafts' })).toHaveFocus()
    // Go back leaves the list in front, as it was before the question; the open draft is still open behind it.
    expect(screen.getByRole('button', { name: 'Back to the draft' })).toBeTruthy()
  })

  it('drops the notice when the advocate returns to the open draft', async () => {
    renderApp()
    await dictateThenList()
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()

    // The bar brings the open draft to the front: the question about the other draft goes with the list.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Invented first draft' })).toBeVisible()
    await waitFor(() => expect(document.getElementById('workspace-heading')).toHaveFocus())
  })

  it('drops the notice on sign-out, so the same account signing in again is not asked about the last session', async () => {
    const { emit } = renderApp()
    await dictateThenList()
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    // Scan finding C: sign-out with dictated words waiting asks first, with its own "Sign out anyway" choice.
    fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }))
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible()
    act(() => {
      emit(sessionA)
    })
    expect(await screen.findByRole('button', { name: 'Invented first draft' })).toBeTruthy()
    // Nothing of the finished session is still asked, and no draft of it was opened by a leftover answer.
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
  })

  it('drops the notice when another account takes over the screen', async () => {
    const { emit } = renderApp()
    await dictateThenList()
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()

    act(() => {
      emit(sessionB)
    })
    expect(await screen.findByRole('button', { name: 'Invented first draft' })).toBeTruthy()
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    // No stale choice from the account before: draft B opens at once, with no question asked.
    fireEvent.click(screen.getByRole('button', { name: 'Invented second draft' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeVisible(),
    )
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  // Finding M1: the flush "Close anyway" waits on can answer after the account changed; its answer must not open
  // the previous account's draft.
  it('opens no draft of the previous account when the flush answers after another account takes over', async () => {
    const { fake, emit } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    await startPendingDictation()
    // An unsaved edit makes the open draft's flush write through the store, which this test holds open.
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    // The other draft is asked for, the question is answered with Close anyway, and before the flush answers the
    // session changes over the screen.
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    act(() => {
      emit(sessionB)
    })
    expect(await screen.findByRole('button', { name: 'Invented first draft' })).toBeTruthy()

    // The write had landed: the flush answers true under the new account.
    await act(async () => {
      release(true)
      await held
    })
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Drafts' })).toBeVisible())
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented first draft' })).toBeNull()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  // Review M1: a recording started while a switch save waits is kept while the save waits, and pressing another draft
  // then asks before leaving and keeps the words. This second press is caught by the guard before the save answers;
  // the late guard that runs when the save answers with the recording still running has its own tests below.
  it('asks instead of leaving when a recording is running and another draft is pressed during a slow switch save', async () => {
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    // An unsaved edit makes the switch wait on the store write, which this test holds open.
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    // Nothing was pending when the switch was asked: the save is still on its way.
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()

    // The draft is brought back in front while the save waits, and the advocate records in it.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Invented first draft' })).toBeVisible())
    speech.autoText = 'dictated words'
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await emitPiece()
    // Back to the list, with the save still waiting: the running recording is not cut.
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    expect(speech.stopCount).toBe(0)

    // Pressing another draft during the save asks before leaving, with the words kept.
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    await expectPendingText()

    await act(async () => {
      release(true)
      await held
    })
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
  })

  // Review DS M2 / Fable L1 / Opus L2: the late guard after the save answers. A recording running behind the Drafts
  // list is kept while the save waits; when the held save answers stored, with no second press, the question asks,
  // the microphone stops once, the words are kept and the second draft does not open.
  it('asks when a slow switch save stores while a recording runs behind the list', async () => {
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Invented first draft' })).toBeVisible())
    speech.autoText = 'dictated words'
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await emitPiece()
    // Back to the list, with the save still waiting: the running recording is kept.
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    expect(speech.stopCount).toBe(0)

    // The save answers stored with no second press: the late guard asks and stops the microphone.
    await act(async () => {
      release(true)
      await held
      await flush()
    })
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    await waitFor(() => expect(speech.stopCount).toBe(1))
    await expectPendingText()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
  })

  // Review DS M2 / Fable L1 / Opus L2: the late guard's refused save. The recording kept behind the list stops when
  // the save is refused, with the list still in front, no Stop button left on screen and every word in the bar.
  it('stops the recording kept behind the list when its switch save is refused and keeps the words', async () => {
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Invented first draft' })).toBeVisible())
    speech.autoText = 'dictated words'
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await emitPiece()
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    expect(speech.stopCount).toBe(0)

    await act(async () => {
      release(false)
      await held
      await flush()
    })
    await waitFor(() => expect(speech.stopCount).toBe(1))
    expect(screen.getByRole('heading', { level: 1, name: 'Drafts' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    await expectPendingText()
  })

  // Review DS M1 / Opus L3 / Fable L2: the end of a switch save re-renders the dictation consumers by itself. A
  // recording kept behind the list stops when a Back switch save with nothing held is refused, though the refusal
  // changes no app state of its own.
  it('stops a recording kept behind the list when a Back switch save with nothing held is refused', async () => {
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'))
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented second draft' })
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'))
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    // Back to #/drafts keeps draft 2 open behind the list; Back again asks for draft 1 and starts its save.
    await act(async () => {
      window.history.back()
    })
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'))
    await act(async () => {
      window.history.back()
      await flush()
    })
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    // Draft 2 comes back in front while the save waits, and the advocate records in it.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeVisible())
    speech.autoText = 'dictated words'
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await emitPiece()
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    expect(speech.stopCount).toBe(0)

    await act(async () => {
      release(false)
      await held
      await flush()
    })
    await waitFor(() => expect(speech.stopCount).toBe(1))
    expect(screen.getByRole('heading', { level: 1, name: 'Drafts' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()
  })

  // Review Opus MEDIUM: during a switch save only a recorder already recording is kept. A start still asking for
  // microphone permission stops as soon as the draft is not shown, so allowing the microphone never records behind
  // the Drafts list and leaves no hidden Stop button.
  it('stops a start still asking for microphone permission when Drafts is pressed during a slow switch save', async () => {
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Invented first draft' })).toBeVisible())
    let allowMic!: () => void
    const permission = new Promise<void>((resolve) => {
      allowMic = resolve
    })
    speech.startImpl = () => permission
    speech.autoText = 'dictated words'
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    expect(speech.startCount).toBe(1)

    // Drafts pressed while the permission prompt waits and the save waits: the start stops and the recorder stops.
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    await waitFor(() => expect(speech.stopCount).toBe(1))
    await act(async () => {
      allowMic()
      await permission
      await flush()
    })
    expect(speech.stopCount).toBe(1)
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()

    await act(async () => {
      release(true)
      await held
    })
  })

  // Review M1: the shortcut must not start a recorder behind the Drafts list while a switch save is pending.
  it('starts no recorder when the shortcut is pressed during a slow switch save', async () => {
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    fireEvent.change(facts, { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()

    await act(async () => {
      fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
      await flush()
    })
    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()

    await act(async () => {
      release(true)
      await held
    })
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeTruthy(),
    )
    expect(speech.startCount).toBe(0)
  })

  // Review M1 / Fable M1: the first-use notice closes as soon as the draft is not in front, as it always has, so a
  // pending switch save behind the Drafts list never leaves the notice over it. No recorder starts and Continue is
  // gone from the page.
  it('starts no recorder when Continue on the first-use notice is pressed during a slow switch save', async () => {
    window.localStorage.removeItem('arzi.dictation.notice')
    const { fake } = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
    await waitFor(() => {
      fireEvent.focus(facts)
      expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
    })
    fireEvent.change(facts, { target: { value: 'Invented facts typed by hand' } })
    let release!: (stored: boolean) => void
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    fake.store.replaceIf.mockImplementationOnce(() => held)

    // The first-use notice is open before the switch is asked for.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    expect(screen.getByRole('dialog', { name: 'Before you start' })).toBeTruthy()
    const continueButton = screen.getByRole('button', { name: 'Continue' })
    // The draft leaves the front while the save waits: the notice closes at once, as it did before the switch-save work.
    await act(async () => {
      within(nav).getByRole('button', { name: 'Drafts' }).click()
      screen.getByRole('button', { name: 'Invented second draft', hidden: true }).click()
      await flush()
    })
    expect(screen.queryByRole('dialog', { name: 'Before you start' })).toBeNull()
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()

    // The Continue button that was taken from the notice is gone from the page: even a press of it starts no recorder.
    await act(async () => {
      fireEvent.click(continueButton)
      await flush()
    })
    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop', hidden: true })).toBeNull()

    await act(async () => {
      release(true)
      await held
    })
  })

  // Review 40b item 1: Back across drafts goes through the same guard as a press in the list.
  it('asks first when Back crosses to another draft with dictated text waiting, and Close anyway opens it', async () => {
    window.history.replaceState(null, '', '/')
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented second draft' })
    await startPendingDictation()

    // Back once lands on the Drafts view, the second draft still mounted behind it; Back again names the first draft.
    await act(async () => {
      window.history.back()
    })
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'))
    await act(async () => {
      window.history.back()
    })
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    // Still on the second draft, open behind the list, with its dictated text kept; the address shows that place.
    expect(screen.getByText('Still open: Invented second draft')).toBeTruthy()
    // Stage 6 review: the browser goes back to the entry of the place shown (an asynchronous move, no entry rewritten).
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'))

    // Go back keeps the draft shown and its address.
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(screen.getByText('Still open: Invented second draft')).toBeTruthy()
    expect(window.location.hash).toBe('#/drafts')

    // Choose the first draft from the list and answer Close anyway: it opens on its Brief stage.
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented first draft' })).toBeTruthy(),
    )
    expect(screen.getByRole('tab', { name: 'Brief' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })

  // Review 40c item 1: Back onto a ghost draft entry asks the dictation guard first, as any switch does.
  const toGhostWithPending = async () => {
    window.history.replaceState(null, '', '/');
    const { fake } = renderApp();
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' });
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));

    // The first draft is deleted elsewhere; the list reads again.
    fake.rows.set('d1', record({ id: 'd1', title: 'Invented first draft', deleted: true, versions: { [DEVICE]: 2 }, revision: 2 }, {}));
    fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));

    // Open the second draft and dictate into it, leaving the words uninserted.
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }));
    await screen.findByRole('heading', { level: 1, name: 'Invented second draft' });
    await startPendingDictation();
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));

    // Back past the started draft and the views between lands on the deleted draft's entry.
    for (const expected of ['#/draft/d2/brief', '#/drafts', '#/settings']) {
      await act(async () => {
        window.history.back();
      });
      await waitFor(() => expect(window.location.hash).toBe(expected));
    }
    await act(async () => {
      window.history.back();
    });
  };

  it('asks first when Back lands on a ghost draft entry with dictated text waiting; Go back keeps the draft and its address', async () => {
    await toGhostWithPending();
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy();
    // Still on the second draft, open behind the list, with its text kept; the address shows the place shown
    // (Settings, which the refused Back came from).
    expect(screen.getByText('Still open: Invented second draft')).toBeTruthy();
    expect(window.location.hash).toBe('#/settings');

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
    expect(screen.getByText('Still open: Invented second draft')).toBeTruthy();
    expect(window.location.hash).toBe('#/settings');

    // Back again leaves the replaced ghost entry rather than bouncing onto it.
    await act(async () => {
      window.history.back();
    });
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(screen.getByText('Still open: Invented second draft')).toBeTruthy();
  }, 20_000);

  it('closes the draft and settles on Drafts when Close anyway answers a Back onto a ghost entry', async () => {
    await toGhostWithPending();
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Drafts' })).toBeVisible());
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(screen.queryByText('Still open: Invented second draft')).toBeNull();
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
  }, 20_000);
})
