// Piece S4-FIN: Hindi by sound where the workspace saves by itself. The app is real in every step (the one hook, the
// real autosave, the real store) and only Google and the relay are faked, so what is read back is what the advocate's
// own draft holds. The words are made up and the only email is advocate@example.com.
import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { App } from './App'
import { createApprovalStore } from './approval'
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes'

/** A network that refuses every call: this file sends no draft anywhere. */
const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch

const approvalStore = () => {
  const allowed = new Map<string, string>()
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  })
}

const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...over })

const renderApp = (initial: MatterBodyV1 = body()) => {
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
        fetchImpl: fakeFetch,
      }}
    />,
  )
  return fake
}

/** Types into a text area one key at a time, as the keyboard of the advocate does, with the caret in it. */
const typeInto = async (field: HTMLTextAreaElement, text: string): Promise<void> => {
  await userEvent.click(field)
  for (const char of text) {
    const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    native?.call(field, `${field.value}${char}`)
    field.setSelectionRange(field.value.length, field.value.length)
    fireEvent.input(field, { inputType: 'insertText' })
  }
}

/** The body this browser stored for the draft, read back from the store the autosave wrote to. */
const stored = (fake: ReturnType<typeof fakeStore>): MatterBodyV1 =>
  (fake.rows.get('d1')?.body ?? {}) as unknown as MatterBodyV1

const openDraft = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }))
}

/** The switch beside the fields of the open draft, turned on. */
const switchOn = async (): Promise<void> => {
  const typing = await screen.findByRole('button', { name: 'Typing in Hindi' });
  if (typing.getAttribute('aria-expanded') === 'false') await userEvent.click(typing);
  const box = await screen.findByRole('checkbox', { name: 'Type Hindi with English letters' })
  await userEvent.click(box)
  expect(box).toBeChecked()
}

describe('Hindi typed by sound in a field the workspace saves by itself', () => {
  beforeEach(() => {
    localStorage.clear()
    // Each test starts on a clean address: the one before it leaves the draft open on Draft in the address, and a
    // Drafts row now resumes the open draft on the stage it is on (review 27) instead of starting it on Brief.
    window.history.replaceState(null, '', '/')
    document.documentElement.lang = 'en'
  })

  it('stores the converted text, and a save in the middle of a word loses nothing', async () => {
    const fake = renderApp()
    await openDraft()
    await switchOn()
    const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement

    await typeInto(facts, 'nyayalaya ')
    expect(facts.value).toBe('न्यायालय ')
    // The autosave wrote the Devanagari, not the letters that were typed.
    await waitFor(() => expect(stored(fake).bareFacts).toBe('न्यायालय '), { timeout: 4000 })

    // A word half typed, and a save that lands while it is still half typed.
    await userEvent.clear(facts)
    await waitFor(() => expect(stored(fake).bareFacts).toBe(''), { timeout: 4000 })
    await typeInto(facts, 'sha')
    expect(facts.value).toBe('sha')
    await waitFor(() => expect(stored(fake).bareFacts).toBe('sha'), { timeout: 4000 })
    // The store now holds the half typed word; the rest of it, and the space that finishes it, are typed after that save.
    await typeInto(facts, 'path ')
    expect(facts.value).toBe('शपथ ')
    await waitFor(() => expect(stored(fake).bareFacts).toBe('शपथ '), { timeout: 4000 })
    // Not one letter of the word was lost across the save in the middle of it.
    expect(stored(fake).bareFacts).not.toContain('sha')
  }, 20_000)

  it('turns a typed save into the stored word when the field loses the focus too', async () => {
    const fake = renderApp()
    await openDraft()
    await switchOn()
    const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement
    // The word is not finished by a space: the advocate leaves the field instead, which ends it.
    await typeInto(facts, 'aadesh')
    expect(facts.value).toBe('aadesh')
    // Leaving the field: a press on another stage takes the focus out of the facts box.
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }))
    await waitFor(() => expect(stored(fake).bareFacts).toBe('आदेश'), { timeout: 4000 })
  }, 20_000)

  it('works in the text fields of the case diary, and never in its date boxes', async () => {
    renderApp()
    await openDraft()
    await switchOn()
    expect(await screen.findByRole('tab', { name: 'Brief' })).toBeTruthy()
    // The diary is a step of Brief; its own panel opens from its summary button first.
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add an entry' }))
    const row = screen.getByRole('list', { name: 'Case diary entries' }).querySelectorAll('li')[0] as HTMLElement
    const where = within(row)

    const court = where.getByRole('textbox', { name: 'Court or judge' }) as HTMLTextAreaElement
    await typeInto(court, 'nyayalaya ')
    // The diary stores trimmed words, but the box keeps the space, so the next word does not join this one.
    expect(court.value).toBe('न्यायालय ')

    const toDo = where.getByRole('textbox', { name: 'What is to be done' }) as HTMLTextAreaElement
    await typeInto(toDo, 'aadesh ')
    expect(toDo.value).toBe('आदेश ')

    // The date boxes are boxes of their own kind, which the switch never reads, and the words beside them never move them.
    const hearing = where.getByLabelText('Date of hearing') as HTMLInputElement
    const next = where.getByLabelText('Next date') as HTMLInputElement
    expect(hearing.type).toBe('date')
    expect(next.type).toBe('date')
    expect(hearing.value).toBe('')
    expect(next.value).toBe('')
  }, 20_000)
})
