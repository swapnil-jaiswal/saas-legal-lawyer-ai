import { promptWithWords } from '@arzi/core/dictationWords'
import type { AiBinding } from '../env'
import type { CallSpeech, SpeechOutcome } from '../signatures'

/** Cloudflare's free allocation is used up: the answer says so without repeating provider text. */
const ALLOCATION_USED_UP = /4006|free allocation|daily free|neurons/i

/** True when a thrown error is Cloudflare refusing because the free allocation is used up. */
export const isAllocationUsedUp = (error: unknown): boolean => {
  if (typeof error === 'string') return ALLOCATION_USED_UP.test(error)
  if (typeof error !== 'object' || error === null) return false
  const candidate = error as { code?: unknown; message?: unknown; cause?: unknown }
  if (candidate.code === 4006 || candidate.code === '4006') return true
  if (typeof candidate.message === 'string' && ALLOCATION_USED_UP.test(candidate.message)) return true
  if (candidate.cause !== undefined && candidate.cause !== error) return isAllocationUsedUp(candidate.cause)
  return false
}

/** Reads only the field text from the model's answer; every other field stays out. */
const readText = (answer: unknown): string | null => {
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) return null
  const text = (answer as { text?: unknown }).text
  return typeof text === 'string' ? text : null
}

/**
 * One speech call: the Workers AI binding is asked for the model with the sound, language and prompt, under a
 * time limit. The outcome carries the text alone or a small failure word; no provider answer is kept or logged.
 * 'not_started' means the binding was never invoked (bad time limit or a synchronous throw before starting),
 * so the caller may give the claim back; 'failed' may have reached the service and keeps it.
 */
export const callSpeech: CallSpeech = (ai: AiBinding, request) => {
  if (!Number.isFinite(request.timeoutMs) || request.timeoutMs <= 0) {
    return Promise.resolve({ ok: false, reason: 'not_started' })
  }
  return new Promise<SpeechOutcome>((resolve) => {
    let settled = false
    const finish = (outcome: SpeechOutcome): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(outcome)
    }
    const timer = setTimeout(() => finish({ ok: false, reason: 'failed' }), request.timeoutMs)

    let running: Promise<unknown>
    try {
      running = ai.run(request.model, {
        audio: request.audio,
        language: request.language,
        initial_prompt: promptWithWords(request.initialPrompt, request.words),
        // Silence and noise come back empty instead of made-up words; real speech is kept.
        vad_filter: true,
      })
    } catch (error) {
      // A synchronous throw means the binding never started; a used-up allocation is refused before working.
      finish({ ok: false, reason: isAllocationUsedUp(error) ? 'allocation_used_up' : 'not_started' })
      return
    }
    Promise.resolve(running).then(
      (answer) => {
        const text = readText(answer)
        finish(text === null ? { ok: false, reason: 'failed' } : { ok: true, text })
      },
      (error) => finish({ ok: false, reason: isAllocationUsedUp(error) ? 'allocation_used_up' : 'failed' }),
    )
  })
}
