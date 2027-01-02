// K3b part 1: the key file check and key removal of the comparison script (pure: no network, no file access, no
// crypto — the hash function and the file facts are given by the caller).

export type KeyFileRefusal = 'missing' | 'readable_by_others' | 'empty' | 'live_hash_missing' | 'same_as_live'

/** What the caller saw of the key file: its name, whether it exists, its permission bits, its text, the live hash. */
export interface KeyFileFacts {
  path?: string
  exists: boolean
  mode: number
  text: string
  liveKeyHash: string
  sha256: (text: string) => string
}

export type KeyFileResult =
  | { ok: true; key: string; path: string }
  | { ok: false; reason: KeyFileRefusal; path: string }

/** Any right for group or others: group rwx and others rwx. */
const GROUP_OR_OTHERS_BITS = 0o077
export const KEY_MARK = '[key]'

/**
 * Refuses a missing key file, one others can read, an empty one, or the live relay's own key. Every answer names the
 * file, never its content.
 */
export function checkKeyFile(facts: KeyFileFacts): KeyFileResult {
  const path = typeof facts?.path === 'string' ? facts.path : ''
  if (facts == null || facts.exists !== true) return { ok: false, reason: 'missing', path }
  const mode = facts.mode
  if (typeof mode !== 'number' || !Number.isInteger(mode) || mode < 0 || (mode & GROUP_OR_OTHERS_BITS) !== 0) {
    return { ok: false, reason: 'readable_by_others', path }
  }
  const key = typeof facts.text === 'string' ? facts.text.trim() : ''
  if (key === '') return { ok: false, reason: 'empty', path }
  const liveKeyHash = typeof facts.liveKeyHash === 'string' ? facts.liveKeyHash.trim() : ''
  // Without the live key's hash the key cannot be told apart from the live key, so it is refused.
  if (liveKeyHash === '') return { ok: false, reason: 'live_hash_missing', path }
  if (facts.sha256(key) === liveKeyHash) return { ok: false, reason: 'same_as_live', path }
  return { ok: true, key, path }
}

function replaceAll(text: string, needle: string): string {
  if (needle === '') return text
  return text.split(needle).join(KEY_MARK)
}

/** Percent-encodes every byte except the URL unreserved letters, with hex in the given case. */
function percentEncodeAll(text: string, upper: boolean): string {
  let out = ''
  for (const byte of new TextEncoder().encode(text)) {
    const ch = String.fromCharCode(byte)
    if (/[A-Za-z0-9\-_.~]/.test(ch)) {
      out += ch
      continue
    }
    const hex = byte.toString(16).padStart(2, '0')
    out += '%' + (upper ? hex.toUpperCase() : hex)
  }
  return out
}

/** The JSON string escape of a text, without the outer quotes. */
function jsonEscape(text: string, escapeSlash: boolean, escapeNonAscii: boolean): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const code = text.charCodeAt(i)
    if (ch === '\\') out += '\\\\'
    else if (ch === '"') out += '\\"'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\b') out += '\\b'
    else if (ch === '\f') out += '\\f'
    else if (escapeSlash && ch === '/') out += '\\/'
    else if (code < 0x20 || (escapeNonAscii && code > 0x7e)) out += '\\u' + code.toString(16).padStart(4, '0')
    else out += ch
  }
  return out
}

/** Every form the key can take in a text, longest first. */
function keyForms(key: string): string[] {
  const forms = new Set<string>([
    key,
    encodeURIComponent(key),
    percentEncodeAll(key, true),
    percentEncodeAll(key, false),
    jsonEscape(key, false, false),
    jsonEscape(key, true, false),
    jsonEscape(key, false, true),
    jsonEscape(key, true, true),
  ])
  return [...forms].filter(form => form !== '').sort((a, b) => b.length - a.length)
}

/** Every place of the key, also inside a URL or a JSON escape, becomes '[key]'. An empty key leaves the text as is. */
export function withoutKey(text: string, key: string): string {
  const source = typeof text === 'string' ? text : String(text)
  const trimmed = typeof key === 'string' ? key.trim() : ''
  if (trimmed === '') return source
  let out = source
  for (const form of keyForms(trimmed)) out = replaceAll(out, form)
  return out
}

/** A thrown value as plain text, with the key removed before it can be printed or saved. */
export function safeError(error: unknown, key: string): string {
  let raw: string
  if (error instanceof Error) raw = error.message !== '' ? error.message : error.name
  else if (typeof error === 'string') raw = error
  else {
    try {
      const json = JSON.stringify(error)
      raw = typeof json === 'string' ? json : String(error)
    } catch {
      raw = String(error)
    }
  }
  return withoutKey(raw, key)
}
