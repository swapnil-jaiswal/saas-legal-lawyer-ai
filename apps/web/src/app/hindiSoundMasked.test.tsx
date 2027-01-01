// Piece S4-FIN: the name check beside the Hindi by sound switch. A name typed by sound becomes Devanagari letters,
// and Devanagari has no capitals: the check that offers every capitalised run of words must still see it. The app is
// real in every step and only the relay is faked, so the body that is read back is the body that would have been sent.
import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { hindiSoundWord } from '@arzi/core/hindiSound'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { App } from './App'
import { createApprovalStore } from './approval'
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes'

/** The invented party, named by sound: two words the scheme spells, so the advocate can type them letter by letter. */
const ROMAN = 'kamalaa devi'
const NAME = `${hindiSoundWord('kamalaa')} ${hindiSoundWord('devi')}`
const OTHER_NAME = 'Zorvan Quillfeather'

const party = (name: string): Party => ({ id: 'p1', role: 'petitioner', order: 1, name, aliases: [], description: '' })

const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...over })

const approvalStore = () => {
  const allowed = new Map<string, string>()
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  })
}

/** A relay that records every body it is handed and answers with an honest failure. */
const renderApp = (initial: MatterBodyV1) => {
  const sent: string[] = []
  const fetchImpl = (async (_input: unknown, init?: RequestInit): Promise<Response> => {
    sent.push(typeof init?.body === 'string' ? init.body : '')
    return new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })
  }) as unknown as typeof fetch
  const fake = fakeStore([record({ id: 'd1' }, initial as unknown as Record<string, unknown>)])
  const sync = fakeStartSync()
  render(
    <App
      auth={fakeAuth(sessionA).auth}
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
        fetchImpl,
      }}
    />,
  )
  return { sent }
}

const typeInto = async (field: HTMLTextAreaElement, text: string): Promise<void> => {
  await userEvent.click(field)
  for (const char of text) {
    const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    native?.call(field, `${field.value}${char}`)
    field.setSelectionRange(field.value.length, field.value.length)
    fireEvent.input(field, { inputType: 'insertText' })
  }
}

/** Opens the draft, turns the switch on and types the invented name into the facts by sound. */
const typeTheName = async (): Promise<HTMLTextAreaElement> => {
  await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }))
  const typing = await screen.findByRole('button', { name: 'Typing in Hindi' })
  if (typing.getAttribute('aria-expanded') === 'false') await userEvent.click(typing)
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Type Hindi with English letters' }))
  const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement
  await typeInto(facts, `${ROMAN} `)
  expect(facts.value).toBe(`${NAME} `)
  return facts
}

describe('a Hindi name typed by sound, and the name check of the workspace', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.lang = 'en'
  })

  it('is hidden in the next request when the same Hindi name stands in the parties list', async () => {
    const { sent } = renderApp(body({ parties: [party(NAME)] }))
    await typeTheName()

    // The next request: the facts are read for extraction, from the preview sheet's own Confirm.
    await userEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }))
    await userEvent.click((await screen.findAllByRole('button', { name: 'Confirm and send' }))[0]!)
    await waitFor(() => expect(sent.length).toBeGreaterThan(0), { timeout: 4000 })

    const all = sent.join('\n')
    // The converted name reached the register's token, and the letters of it left nothing behind.
    expect(all).toContain('[[PARTY_1]]')
    expect(all).not.toContain(NAME)
    expect(all).not.toContain(hindiSoundWord('kamalaa'))
    expect(all).not.toContain(hindiSoundWord('devi'))
  }, 20_000)

  it('is offered to the register by the name check when it is not in the parties list', async () => {
    renderApp(body({ parties: [party(OTHER_NAME)] }))
    await typeTheName()

    // The check the Latin text always had: the run of words that is not in the register is named to the advocate.
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true')
    const offer = await screen.findByRole('button', { name: new RegExp(NAME) }, { timeout: 4000 })
    expect(offer.textContent ?? '').toContain(NAME)
  }, 20_000)
})
