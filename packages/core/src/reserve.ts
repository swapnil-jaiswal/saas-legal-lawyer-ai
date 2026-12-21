// Reservation of input tokens for a model call (PLAN3). Pure functions: no clock, no storage, no fetch.
//
// A reservation counts every byte of the prompt as one token, plus a fixed allowance for the call envelope.
// The result never exceeds the caller's ceiling; when an input is damaged the ceiling is the safe answer.

/** Whole, non-negative number check for a byte count or a ceiling: a safe integer of at least 0. */
const isBytes = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** Fixed tokens added to the prompt bytes for the call envelope. */
const ENVELOPE_TOKENS = 1000

/** The exact sum of the three byte counts and the envelope, saturating at the largest safe integer. */
function requestTokens(systemBytes: number, userBytes: number, toolBytes: number): number {
  let sum = ENVELOPE_TOKENS
  for (const bytes of [systemBytes, userBytes, toolBytes]) {
    if (bytes > Number.MAX_SAFE_INTEGER - sum) return Number.MAX_SAFE_INTEGER
    sum += bytes
  }
  return sum
}

/**
 * Tokens to reserve for one model call: min(ceiling, systemBytes + userBytes + toolBytes + 1000).
 * A byte count that is not a whole number of at least 0 gives the ceiling when the ceiling is a valid safe
 * whole number of at least 0 (otherwise the largest safe integer). A damaged ceiling is not a limit: the
 * exact request sum is used instead, so the result is never below what the call can need.
 */
export function reserveInputTokens(i: { systemBytes: number; userBytes: number; toolBytes: number; ceiling: number }): number {
  const { systemBytes, userBytes, toolBytes, ceiling } = i
  const ceilingOk = isBytes(ceiling)
  if (!isBytes(systemBytes) || !isBytes(userBytes) || !isBytes(toolBytes)) {
    return ceilingOk ? ceiling : Number.MAX_SAFE_INTEGER
  }
  const sum = requestTokens(systemBytes, userBytes, toolBytes)
  return ceilingOk ? Math.min(ceiling, sum) : sum
}

/**
 * Bytes of the UTF-8 encoding of `text`, without building a copy of the text.
 * A lone surrogate counts 3 (it encodes as the replacement character), an emoji 4,
 * and each Devanagari character 3. Steps forward by a whole code point every turn.
 */
export function utf8Bytes(text: string): number {
  let bytes = 0
  let i = 0
  while (i < text.length) {
    const cp = text.codePointAt(i) as number
    if (cp < 0x80) bytes += 1
    else if (cp < 0x800) bytes += 2
    else if (cp < 0x10000) bytes += 3
    else bytes += 4
    i += cp > 0xFFFF ? 2 : 1
  }
  return bytes
}
