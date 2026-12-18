// Tests for the speech adapter. Made-up bytes only: the AI binding is a plain fake and no network is called.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiBinding } from '../env'
import type { SpeechRequest } from '../signatures'
import { callSpeech } from './speech'

const REQUEST: SpeechRequest = {
  model: 'model-test',
  audio: 'bWFkZS11cC1ieXRlcw==',
  language: 'hi',
  initialPrompt: 'prompt words',
  timeoutMs: 1_000,
}

const aiWith = (run: AiBinding['run']): AiBinding => ({ run })

afterEach(() => {
  vi.useRealTimers()
})

describe('callSpeech', () => {
  it('calls the binding with the model and the three input fields, and returns only the text', async () => {
    const run = vi.fn(async () => ({ text: 'made-up words', extra: 'ignored', vtt: 'not copied' }))
    const outcome = await callSpeech(aiWith(run), REQUEST)
    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith('model-test', {
      audio: REQUEST.audio,
      language: 'hi',
      initial_prompt: 'prompt words',
      vad_filter: true,
    })
    expect(outcome).toEqual({ ok: true, text: 'made-up words' })
  })

  it('an empty text is a good answer, not a failure', async () => {
    const run = vi.fn(async () => ({ text: '' }))
    expect(await callSpeech(aiWith(run), REQUEST)).toEqual({ ok: true, text: '' })
  })

  it.each([
    ['missing text', {}],
    ['non-string text', { text: 12 }],
    ['a string answer', 'made-up words'],
    ['null', null],
  ])('%s is a failed answer', async (_name, answer) => {
    const run = vi.fn(async () => answer)
    expect(await callSpeech(aiWith(run), REQUEST)).toEqual({ ok: false, reason: 'failed' })
  })

  it('a generic rejection is failed, never the provider text', async () => {
    const run = vi.fn(async () => {
      throw new Error('provider detail')
    })
    expect(await callSpeech(aiWith(run), REQUEST)).toEqual({ ok: false, reason: 'failed' })
  })

  it('a synchronous throw before the binding starts is not_started', async () => {
    const run = vi.fn(() => {
      throw new Error('sync detail')
    })
    expect(await callSpeech(aiWith(run), REQUEST)).toEqual({ ok: false, reason: 'not_started' })
  })

  it.each([
    ['code 4006', Object.assign(new Error('refused'), { code: 4006 })],
    ['message free allocation', new Error('you have used up your daily free allocation of neurons')],
    ['nested cause', Object.assign(new Error('wrapped'), { cause: new Error('4006') })],
  ])('a used-up free allocation is told apart: %s', async (_name, error) => {
    const run = vi.fn(async () => {
      throw error
    })
    expect(await callSpeech(aiWith(run), REQUEST)).toEqual({ ok: false, reason: 'allocation_used_up' })
  })

  it('stops waiting at the time limit', async () => {
    vi.useFakeTimers()
    const run = vi.fn(() => new Promise<never>(() => undefined))
    const pending = callSpeech(aiWith(run), { ...REQUEST, timeoutMs: 50 })
    await vi.advanceTimersByTimeAsync(50)
    expect(await pending).toEqual({ ok: false, reason: 'failed' })
  })

  it('a late rejection after the time limit changes nothing', async () => {
    vi.useFakeTimers()
    let rejectLate: (error: unknown) => void = () => undefined
    const run = vi.fn(() => new Promise<never>((_resolve, reject) => {
      rejectLate = reject
    }))
    const pending = callSpeech(aiWith(run), { ...REQUEST, timeoutMs: 20 })
    await vi.advanceTimersByTimeAsync(20)
    expect(await pending).toEqual({ ok: false, reason: 'failed' })
    rejectLate(new Error('late detail'))
    await Promise.resolve()
  })

  it('a zero or invalid time limit is not_started and calls no binding', async () => {
    const run = vi.fn(async () => ({ text: 'unused' }))
    expect(await callSpeech(aiWith(run), { ...REQUEST, timeoutMs: 0 })).toEqual({ ok: false, reason: 'not_started' })
    expect(await callSpeech(aiWith(run), { ...REQUEST, timeoutMs: Number.NaN })).toEqual({ ok: false, reason: 'not_started' })
    expect(run).not.toHaveBeenCalled()
  })
})
