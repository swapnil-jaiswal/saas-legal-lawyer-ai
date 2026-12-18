// The dictation client sends the personal words saved for the signed-in account with each piece, and never logs them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDictationClient } from './dictationClient'
import { dictationWordsStorageKey, saveStoredWords, trackPersonalWordsAccount } from './personalWords'
import type { AudioPiece } from './recorder'

const piece: AudioPiece = { bytes: new Uint8Array([1, 2, 3]), mime: 'audio/webm', durationMs: 1000 }
const answer = () => ({ ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify({ text: 'ok', secondsLeftToday: 9 }) })

const sentBody = (fetchImpl: ReturnType<typeof vi.fn>): Record<string, unknown> =>
  JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as Record<string, unknown>

describe('dictation client: personal words', () => {
  beforeEach(() => {
    trackPersonalWordsAccount(null)
    window.localStorage.clear()
    trackPersonalWordsAccount('sub-0001')
  })

  afterEach(() => {
    trackPersonalWordsAccount(null)
    window.localStorage.clear()
  })

  it('sends the words given by getWords with each piece', async () => {
    const fetchImpl = vi.fn(async () => answer())
    const client = createDictationClient({
      baseUrl: 'https://relay.example', getIdToken: () => 'token-test', language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => 'District Court Meerut',
    })
    expect((await client.send(piece)).ok).toBe(true)
    expect(sentBody(fetchImpl)['words']).toBe('District Court Meerut')
  })

  it('leaves the field out when there are no words', async () => {
    const fetchImpl = vi.fn(async () => answer())
    const client = createDictationClient({
      baseUrl: 'https://relay.example', getIdToken: () => 'token-test', language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => '',
    })
    await client.send(piece)
    expect('words' in sentBody(fetchImpl)).toBe(false)
  })

  it('reads the words saved for the signed-in account, one line joined with spaces', async () => {
    saveStoredWords('District Court\nMeerut')
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-0001'))).toBe('District Court\nMeerut')
    const fetchImpl = vi.fn(async () => answer())
    const client = createDictationClient({
      baseUrl: 'https://relay.example', getIdToken: () => 'token-test', language: 'hi',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    await client.send(piece)
    expect(sentBody(fetchImpl)['words']).toBe('District Court Meerut')
  })

  it('never sends another account\'s saved words', async () => {
    saveStoredWords('District Court\nMeerut')
    trackPersonalWordsAccount('sub-0002')
    const fetchImpl = vi.fn(async () => answer())
    const client = createDictationClient({
      baseUrl: 'https://relay.example', getIdToken: () => 'token-test', language: 'hi',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    await client.send(piece)
    expect('words' in sentBody(fetchImpl)).toBe(false)
  })

  it('a failing word reader never stops the piece', async () => {
    const fetchImpl = vi.fn(async () => answer())
    const client = createDictationClient({
      baseUrl: 'https://relay.example', getIdToken: () => 'token-test', language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getWords: () => {
        throw new Error('storage denied')
      },
    })
    expect((await client.send(piece)).ok).toBe(true)
    expect('words' in sentBody(fetchImpl)).toBe(false)
  })

  it('never logs the words', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => undefined))
    try {
      const fetchImpl = vi.fn(async () => answer())
      const client = createDictationClient({
        baseUrl: 'https://relay.example', getIdToken: () => 'token-test', language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => 'District Court Meerut',
      })
      await client.send(piece)
      for (const spy of spies) {
        for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain('District Court')
      }
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})
