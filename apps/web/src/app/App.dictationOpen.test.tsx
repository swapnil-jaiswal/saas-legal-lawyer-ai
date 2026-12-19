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
  return {
    DictateButton: Fake,
    FAILED_PART_MARKER: '[not transcribed]',
    stripFailedMarkers: (text: string): string => text,
    DICTATION_NOTICE_KEY: 'arzi.dictation.notice',
  }
})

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

/** Opens the first invented draft, dictates into it and keeps the words, then brings the drafts list in front. */
const dictateThenList = async (): Promise<HTMLElement> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' })
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Dictate: Bare facts' }))
  fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
  fireEvent.click(screen.getByRole('button', { name: 'Review masked text' }))
  expect(await screen.findByText('dictated words')).toBeTruthy()
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
  return nav
}

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('opening another draft while dictation is pending', () => {
  it('asks first: Go back keeps draft A and its kept text, Close anyway opens draft B', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))

    // Open draft A and dictate into its Bare facts field.
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Dictate: Bare facts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
    expect(screen.getByLabelText('Text to check')).toHaveValue('dictated words')

    // Leaving the Brief step's facts field closes it and keeps the dictated text in the provider (kept text).
    fireEvent.click(screen.getByRole('button', { name: 'Review masked text' }))
    expect(await screen.findByText('dictated words')).toBeTruthy()

    // Back to the list, with draft A still open behind it, and choose draft B.
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))

    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Close anyway' })).toBeTruthy()
    // Still on draft A: draft B has not opened.
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    expect(screen.getByText('dictated words')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    expect(screen.getByText('dictated words')).toBeTruthy()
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
    expect(screen.queryByText('dictated words')).toBeNull()

    // Closing draft B returns the keyboard to the row that opened it, even though it was opened past the notice.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    await waitFor(() => expect(rowB).toHaveFocus())
  })

  it('Go back on the leave notice puts the keyboard back on the row that was pressed', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Dictate: Bare facts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
    fireEvent.click(screen.getByRole('button', { name: 'Review masked text' }))
    expect(await screen.findByText('dictated words')).toBeTruthy()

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
    fireEvent.click(await screen.findByRole('button', { name: 'Dictate: Bare facts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
    fireEvent.click(screen.getByRole('button', { name: 'Review masked text' }))
    expect(await screen.findByText('dictated words')).toBeTruthy()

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
    renderApp()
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
    fireEvent.click(screen.getByRole('button', { name: 'Dictate: Bare facts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))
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

  // SOLC PR 47 finding 2: a switch asked while no dictation is pending waits on a slow save; speech started in the
  // old workspace during that save must be asked about before the switch leaves and unmounts it.
  it('asks instead of leaving when dictation starts while a slow switch save is pending', async () => {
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
    // The old workspace is still mounted and the advocate starts dictating into it during the save.
    fireEvent.click(screen.getByRole('button', { name: 'Dictate: Bare facts', hidden: true }))
    expect(screen.getByRole('button', { name: 'Stop', hidden: true })).toBeTruthy()

    await act(async () => {
      release(true)
      await held
    })
    // The saved switch stops at the same question instead of unmounting the draft and dropping the speech.
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Close anyway' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Invented second draft' })).toBeTruthy(),
    )
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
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
    fireEvent.click(screen.getByRole('button', { name: 'Dictate: Bare facts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }))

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
    fireEvent.click(screen.getByRole('button', { name: 'Dictate: Bare facts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Receive text' }));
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
