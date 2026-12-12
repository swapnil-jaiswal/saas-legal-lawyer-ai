import { parseModelConfig as parseCoreModelConfig } from '@arzi/core/prices'
import type { ParseModelConfig } from './signatures'

/**
 * MODEL_CONFIG_JSON is the only source of model ids, the Messages URL and the timeouts. Nothing here has a default:
 * a field that is missing or has the wrong shape makes the whole config null, and the route that needed it answers
 * not_configured instead of calling a model with a guess.
 *
 * The shape check and the https-only rule for messagesUrl come from the core parser (packages/core/src/prices.ts),
 * not from a second copy here: the relay sends the API key and the draft text to that address, so a plain http
 * address, localhost included, is refused before any claim. The core parser throws on a bad value and this wrapper
 * turns the throw into null, which is the relay's only "not configured" signal.
 */
export const parseModelConfig: ParseModelConfig = (raw) => {
  if (raw === undefined) return null
  try {
    return parseCoreModelConfig(raw)
  } catch {
    return null
  }
}

