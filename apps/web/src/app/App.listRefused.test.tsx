// Review 6 m8: a press in the drafts list that is refused because the open draft's last change could not be written
// says why on screen, in the words the draft's own Close uses, and the open draft stays. The next press that goes
// through takes the notice away.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { App } from './App'
import { createApprovalStore } from './approval'
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes'

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined })

const renderApp = () => {
  const fake = fakeStore([
    record({ id: 'd1', title: 'Invented first draft' }, {}),
    record({ id: 'd2', title: 'Invented second draft' }, {}),
  ])
  const sync = fakeStartSync()
  const auth = fakeAuth(sessionA)
  render(
    <App
      auth={auth.auth}
      relay={fakeRelay({ ok: true, data: meOk })}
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
  return fake
}

const NOTICE = 'Your last change was not saved. The draft is still open.'

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('a list press refused because the write failed', () => {
  it('says why on screen, keeps the open draft, and clears once a press goes through', async () => {
    const fake = renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }))
    await screen.findByRole('heading', { level: 1, name: 'Invented first draft' })

    // The store refuses every write, so the typed words cannot be stored before the switch.
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'))
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented words the store refuses' } })
    expect(screen.queryByText(NOTICE)).toBeNull()

    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invented second draft' }))
    const notice = await screen.findByText(NOTICE)
    expect(notice).toBeVisible()
    expect(notice.closest('[role="alert"]')).not.toBeNull()
    // Nothing else opened: the first draft is still the open one, behind the list.
    expect(screen.queryByRole('heading', { level: 1, name: 'Invented second draft' })).toBeNull()
    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe('Invented words the store refuses')

    // The store takes writes again: the next press opens the draft and the notice goes.
    fake.store.replaceIf.mockReset()
    fireEvent.click(screen.getByRole('button', { name: 'Invented second draft' }))
    await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull())
    await screen.findByRole('heading', { level: 1, name: 'Invented second draft' })
  })
})
