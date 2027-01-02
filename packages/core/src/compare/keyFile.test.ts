import { describe, expect, it } from 'vitest'
import { checkKeyFile, safeError, withoutKey } from './keyFile'

// Invented data only. The hash is a pretend function; no real key, no crypto.
const pretendHash = (text: string) => `pretend-hash:${text.length}:${text}`
const KEY = 'demo-key-0001'
const LIVE_HASH = pretendHash(KEY)
const PATH = '/pretend/keys/relay.key'

const base = (extra: Partial<Parameters<typeof checkKeyFile>[0]> = {}) => ({
  path: PATH,
  exists: true,
  mode: 0o600,
  text: `${KEY}\n`,
  liveKeyHash: pretendHash('live-key-elsewhere'),
  sha256: pretendHash,
  ...extra,
})

describe('K3b key file', () => {
  // Table row 1: no key file, or a file others can read -> refuses; names the file, never its content.
  it('refuses a missing key file or one others can read, names the file and never its content', () => {
    const missing = checkKeyFile(base({ exists: false, text: '' }))
    expect(missing).toMatchObject({ ok: false, reason: 'missing', path: PATH })
    expect(JSON.stringify(missing)).not.toContain(KEY)

    for (const mode of [0o640, 0o604, 0o644, 0o660, 0o602, 0o601, 0o666]) {
      const open = checkKeyFile(base({ mode }))
      expect(open).toMatchObject({ ok: false, reason: 'readable_by_others', path: PATH })
      expect(JSON.stringify(open)).not.toContain(KEY)
    }
    expect(checkKeyFile(base({ mode: 0o400 })).ok).toBe(true)
    expect(checkKeyFile(base({ mode: 0o600 }))).toMatchObject({ ok: true, key: KEY, path: PATH })
  })

  it('refuses an empty key file', () => {
    for (const text of ['', '   \n\t ']) {
      expect(checkKeyFile(base({ text, liveKeyHash: pretendHash('') }))).toMatchObject({ ok: false, reason: 'empty' })
    }
  })

  // Table row 2: the key is the live relay's key (same hash) -> refuses.
  it('refuses when the trimmed key hashes to the live relay key', () => {
    const same = checkKeyFile(base({ text: `  ${KEY}\n\n`, liveKeyHash: LIVE_HASH }))
    expect(same).toMatchObject({ ok: false, reason: 'same_as_live', path: PATH })
    expect(JSON.stringify(same)).not.toContain(KEY)
    expect(checkKeyFile(base({ text: `${KEY}\n`, liveKeyHash: pretendHash('another-key') })).ok).toBe(true)
  })

  it('row 4: a missing or empty live key hash is refused, never taken as not the live key', () => {
    for (const liveKeyHash of ['', '   ']) {
      const out = checkKeyFile(base({ liveKeyHash }))
      expect(out).toMatchObject({ ok: false, reason: 'live_hash_missing', path: PATH })
      expect(JSON.stringify(out)).not.toContain(KEY)
    }
    expect(checkKeyFile(base({ liveKeyHash: undefined as unknown as string }))).toMatchObject({ ok: false, path: PATH })
  })

  // Table row 3: an error that holds the key -> the key is removed before anything is printed or saved.
  it('removes the key from an error before it is printed or saved', () => {
    const error = new Error(`request to https://host.invalid/v1?auth=${encodeURIComponent(KEY)} failed with 401`)
    const printed = safeError(error, KEY)
    expect(printed).toContain('[key]')
    expect(printed).not.toContain(KEY)
    expect(printed).not.toContain(encodeURIComponent(KEY))
    const asJson = safeError({ message: JSON.stringify({ key: KEY }) }, KEY)
    expect(asJson).not.toContain(KEY)
    expect(safeError(KEY, KEY)).toBe('[key]')
    expect(safeError('no secret here', KEY)).toBe('no secret here')
  })

  it('removes every place of the key, also inside URL and JSON encodings', () => {
    const tricky = 'k3/demo+key="q"'
    const upper = encodeURIComponent(tricky)
    const lower = upper.replace(/%[0-9A-F]{2}/g, match => match.toLowerCase())
    const jsonEscaped = JSON.stringify(tricky).slice(1, -1)
    const jsonSlash = jsonEscaped.replace(/\//g, '\\/')
    const text = [
      `plain ${tricky} end`,
      `first ${tricky} and again ${tricky}`,
      `url https://host.invalid/?k=${upper}&x=1`,
      `lower https://host.invalid/?k=${lower}`,
      `json {"a":"${jsonEscaped}"}`,
      `slash {"a":"${jsonSlash}"}`,
    ].join('\n')
    const cleaned = withoutKey(text, tricky)
    expect(cleaned).not.toContain(tricky)
    expect(cleaned).not.toContain(upper)
    expect(cleaned).not.toContain(lower)
    expect(cleaned).not.toContain(jsonEscaped)
    expect(cleaned).not.toContain(jsonSlash)
    expect(cleaned).toContain('[key]')
    expect(cleaned.match(/\[key\]/g)?.length).toBeGreaterThanOrEqual(7)
    expect(withoutKey('nothing here', tricky)).toBe('nothing here')
    expect(withoutKey(`keep ${tricky}`, '')).toBe(`keep ${tricky}`)
  })
})
