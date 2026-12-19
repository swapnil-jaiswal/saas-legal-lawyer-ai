// The workspace side of the dictation contract: the provider is given a token through the workspace's own account
// binding (so a token for another account sends nothing), and the one DictationLanguageSelect is the last item in
// the header bar, drawn only while dictation is on.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from '../../app/appFakes'
import { MatterWorkspace } from '../../app/MatterWorkspace'

vi.mock('./DictateButton', () => ({
  DictateButton: (props: { status: { enabled: boolean }; getIdToken(): string | null; label?: string }) => {
    if (!props.status.enabled) return null
    return (
      <button
        type="button"
        data-label={props.label ?? ''}
        onClick={() => {
          const output = document.getElementById('token-out')
          if (output !== null) output.textContent = String(props.getIdToken())
        }}
      >
        Check dictation token
      </button>
    )
  },
  FAILED_PART_MARKER: '[not transcribed]',
}))

const tokenFor = (sub: string): string => {
  const payload = btoa(JSON.stringify({ sub })).replace(/\+/g, '-').replace(/\//g, '_')
  return `made-up.${payload}.signature`
}

const mount = (o: { token: string | null; accountKey: string; dictation?: { enabled: boolean; secondsLeftToday: number } }) =>
  render(
    <>
      <output id="token-out" data-testid="token-out" />
      <MatterWorkspace
        draftId="d1"
        store={fakeStore([record({ id: 'd1', title: 'Invented bail plea' }, {})]).store}
        deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.test"
        getIdToken={() => o.token}
        accountKey={o.accountKey}
        dictation={o.dictation}
        fetchImpl={(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW}
        newId={() => 'id-1'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />
    </>,
  )

afterEach(() => {
  cleanup()
})

describe('MatterWorkspace dictation wiring', () => {
  it('passes the workspace account binding to dictation: a token for another account sends nothing', async () => {
    mount({ token: tokenFor('sub-0002'), accountKey: 'sub-0001', dictation: { enabled: true, secondsLeftToday: 300 } })
    const buttons = await screen.findAllByRole('button', { name: 'Check dictation token' })
    fireEvent.click(buttons[0]!)
    expect(screen.getByTestId('token-out').textContent).toBe('null')
  })

  it('passes a token of the workspace account through', async () => {
    const token = tokenFor('sub-0001')
    mount({ token, accountKey: 'sub-0001', dictation: { enabled: true, secondsLeftToday: 300 } })
    const buttons = await screen.findAllByRole('button', { name: 'Check dictation token' })
    fireEvent.click(buttons[0]!)
    expect(screen.getByTestId('token-out').textContent).toBe(token)
  })

  it('puts one DictationLanguageSelect last in the header bar while dictation is on, and none while off', async () => {
    const view = mount({ token: tokenFor('sub-0001'), accountKey: 'sub-0001', dictation: { enabled: true, secondsLeftToday: 300 } })
    const select = await waitFor(() => screen.getByLabelText('Dictation language'))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeTruthy())
    const heading = screen.getByRole('heading', { level: 1, name: 'Invented bail plea' })
    const bar = heading.parentElement as HTMLElement
    expect(bar.contains(select)).toBe(true)
    // Design stage 6: the stage strip closes the header, so the language is the last of the header's own controls,
    // directly above the strip.
    const strip = screen.getByRole('tablist', { name: 'Workspace' })
    expect(bar.lastElementChild).toBe(strip)
    expect(strip.previousElementSibling?.contains(select)).toBe(true)
    expect(screen.getAllByLabelText('Dictation language')).toHaveLength(1)
    view.unmount()

    mount({ token: tokenFor('sub-0001'), accountKey: 'sub-0001', dictation: { enabled: false, secondsLeftToday: 0 } })
    await screen.findByRole('heading', { level: 1, name: 'Invented bail plea' })
    expect(screen.queryByLabelText('Dictation language')).toBeNull()
  })
})
