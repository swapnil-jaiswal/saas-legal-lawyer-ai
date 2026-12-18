// The speech adapter appends personal words to the built-in hint within its length cap.
import { describe, expect, it, vi } from 'vitest'
import { DICTATION_PROMPT_MAX_CHARS, promptFor } from '@arzi/core/dictationWords'
import type { AiBinding } from '../env'
import type { SpeechRequest } from '../signatures'
import { callSpeech } from './speech'

const aiWith = (run: AiBinding['run']): AiBinding => ({ run })
const REQUEST: SpeechRequest = {
  model: 'model-test', audio: 'bWFkZS11cA==', language: 'en',
  initialPrompt: promptFor('en'), timeoutMs: 1_000,
}

describe('callSpeech with personal words', () => {
  it('sends the built-in hint with the personal words appended', async () => {
    const run = vi.fn(async () => ({ text: 'made-up' }))
    await callSpeech(aiWith(run), { ...REQUEST, words: 'District Court Meerut' })
    expect(run).toHaveBeenCalledWith('model-test', expect.objectContaining({
      initial_prompt: `${promptFor('en')}, District Court Meerut`,
    }))
  })

  it('keeps the prompt within the length cap and the built-in words whole', async () => {
    const sent: Record<string, unknown>[] = []
    const run = vi.fn(async (...args: unknown[]) => {
      sent.push(args[1] as Record<string, unknown>)
      return { text: 'made-up' }
    })
    const words = Array.from({ length: 40 }, () => 'PlaceName').join(' ')
    await callSpeech(aiWith(run), { ...REQUEST, words })
    const initialPrompt = sent[0]?.['initial_prompt'] as string
    expect(initialPrompt.length).toBeLessThanOrEqual(DICTATION_PROMPT_MAX_CHARS)
    expect(initialPrompt.startsWith(promptFor('en'))).toBe(true)
  })

  it('keeps the built-in prompt unchanged without personal words', async () => {
    const run = vi.fn(async () => ({ text: 'made-up' }))
    await callSpeech(aiWith(run), REQUEST)
    expect(run).toHaveBeenCalledWith('model-test', expect.objectContaining({
      initial_prompt: promptFor('en'),
    }))
  })
})
