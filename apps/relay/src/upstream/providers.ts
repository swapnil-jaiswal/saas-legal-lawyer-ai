import type { CallProvider, ProviderOutcome } from '../signaturesProvider'
import { callAnthropic } from './anthropic'
import { callOpenAI } from './openai'

/**
 * PROV-3. The one place a provider is chosen for a call. Contract: signaturesProvider.ts.
 *
 * Nothing is sent when the code does not know the provider, or when the target's options name the other provider:
 * the answer says so and bills nothing, because nothing ran. A throw from an adapter is an answer too (a provider
 * that never answered proves nothing about billing), so this function never throws.
 */

/** Nothing ran: the target cannot be served by this code, so no call, no bill. */
const nothingRan = (): ProviderOutcome => ({
  ok: false,
  kind: 'bad_response',
  status: null,
  retryable: false,
  billing: 'none',
})

/** A throw from an adapter is a lost connection as far as the route can tell: retryable, billing unknown. */
const threwInAdapter = (): ProviderOutcome => ({
  ok: false,
  kind: 'network',
  status: null,
  retryable: true,
  billing: 'unknown',
})

export const callProvider: CallProvider = async (target, call, fetchImpl) => {
  try {
    // fetch is passed along as a value and never called as a method of another object (decision 7).
    if (target.provider === 'anthropic') {
      const options = target.options
      if (options.provider !== 'anthropic') return nothingRan()
      return await callAnthropic(call, {
        apiKey: target.apiKey,
        version: options.version,
        timeoutMs: target.timeoutMs,
        fetchImpl,
        messagesUrl: options.messagesUrl,
        outputMode: options.outputMode,
        ...(options.thinkingLevel === undefined ? {} : { thinkingLevel: options.thinkingLevel }),
      })
    }
    if (target.provider === 'openai') {
      const options = target.options
      if (options.provider !== 'openai') return nothingRan()
      return await callOpenAI(call, {
        apiKey: target.apiKey,
        timeoutMs: target.timeoutMs,
        fetchImpl,
        reasoningEffort: options.reasoningEffort,
      })
    }
    return nothingRan()
  } catch {
    return threwInAdapter()
  }
}
