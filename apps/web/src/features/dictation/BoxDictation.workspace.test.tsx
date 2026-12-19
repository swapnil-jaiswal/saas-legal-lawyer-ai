// The workspace side of dictation with the single bar on: the bar is given a token through the workspace's own
// account binding (so a token for another account sends nothing), and the one Dictate button of the draft header
// sits there while dictation is on and is gone while it is off. The microphone and the relay client are fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from '../../app/appFakes'
import { MatterWorkspace } from '../../app/MatterWorkspace'
import { emitPiece, flush, resetSpeech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
// The real relay client is used here so the workspace's own token binding is what is tested.

const tokenFor = (sub: string): string => {
  const payload = btoa(JSON.stringify({ sub })).replace(/\+/g, '-').replace(/\//g, '_')
  return `made-up.${payload}.signature`
}

const RELAY = 'https://relay.example.test'

interface Sent {
  url: string
  authorization: string | null
}

const mount = (o: { token: string | null; accountKey: string; dictation?: { enabled: boolean; secondsLeftToday: number } }) => {
  const sent: Sent[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (url.includes('/v1/dictate')) {
      sent.push({ url, authorization: headers.get('authorization') })
      return new Response(JSON.stringify({ text: 'dictated words', secondsLeftToday: 280 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('{}', { status: 500 })
  }) as unknown as typeof fetch
  const view = render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1', title: 'Invented bail plea' }, {})]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl={RELAY}
      getIdToken={() => o.token}
      accountKey={o.accountKey}
      dictation={o.dictation}
      fetchImpl={fetchImpl}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  )
  return { view, sent }
}

const dictateOnce = async (): Promise<void> => {
  const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement
  // A box's focus listener is attached in an effect after it first renders; focus again until the header names it.
  await waitFor(() => {
    fireEvent.focus(facts)
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy()
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  await emitPiece()
  const stop = screen.queryByRole('button', { name: 'Stop' })
  if (stop !== null) {
    await act(async () => {
      fireEvent.click(stop)
      await flush()
    })
  }
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  cleanup()
})

describe('MatterWorkspace dictation wiring', () => {
  it('passes the workspace account binding to dictation: a token for another account sends nothing', async () => {
    const { sent } = mount({
      token: tokenFor('sub-0002'),
      accountKey: 'sub-0001',
      dictation: { enabled: true, secondsLeftToday: 300 },
    })
    await screen.findAllByRole('heading', { level: 1 })
    await dictateOnce()
    // The binding's token() is null for another account, so no speech piece reaches the relay at all.
    expect(sent).toEqual([])
  })

  it('passes a token of the workspace account through', async () => {
    const token = tokenFor('sub-0001')
    const { sent } = mount({ token, accountKey: 'sub-0001', dictation: { enabled: true, secondsLeftToday: 300 } })
    await screen.findAllByRole('heading', { level: 1 })
    await dictateOnce()
    expect(sent.length).toBeGreaterThanOrEqual(1)
    expect(sent[0]?.authorization).toBe(`Bearer ${token}`)
  })

  it('puts one Dictate button last in the header bar while dictation is on, and none while off', async () => {
    const on = mount({ token: tokenFor('sub-0001'), accountKey: 'sub-0001', dictation: { enabled: true, secondsLeftToday: 300 } })
    const heading = await screen.findByRole('heading', { level: 1, name: 'Invented bail plea' })
    const button = screen.getByRole('button', { name: 'Dictate' })
    const header = heading.parentElement as HTMLElement
    expect(header.contains(button)).toBe(true)
    // Design stage 6: the stage strip closes the header, so the Dictate toolbar is the last of the header's own
    // controls, directly above the strip.
    const strip = screen.getByRole('tablist', { name: 'Workspace' })
    expect(header.lastElementChild).toBe(strip)
    expect(strip.previousElementSibling?.contains(button)).toBe(true)
    expect(screen.getAllByRole('button', { name: 'Dictate' })).toHaveLength(1)
    // The language select moved into the review bar: the header carries no second language control.
    expect(screen.queryByLabelText('Dictation language')).toBeNull()
    on.view.unmount()

    mount({ token: tokenFor('sub-0001'), accountKey: 'sub-0001', dictation: { enabled: false, secondsLeftToday: 0 } })
    await screen.findByRole('heading', { level: 1, name: 'Invented bail plea' })
    expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull()
    expect(screen.queryByLabelText('Dictation language')).toBeNull()
  })
})
