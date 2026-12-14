// One sign-in: at rest the refresh token is sealed with AES-GCM 256. Contract: ./signaturesAuth.ts.
//
// The key is imported non-extractable so nothing can read its bytes back out of the CryptoKey, and every seal
// uses a fresh random 12-byte IV. The account id goes into the additional data, so one account's seal cannot be
// opened as another's even though every account shares one key. docs/ONE_SIGN_IN.md holds the rules.
import type { CreateGrantCipher, Grant, GrantCipher, SealedGrant } from './signaturesAuth'
import type { AccountId } from './signatures'
import { isSealedGrant } from './grantOps'

const KEY_BYTES = 32
const IV_BYTES = 12
const VERSION = 1
const AAD_PREFIX = 'arzi-grant-v1:'

/** Standard base64 with padding, no whitespace and no URL-safe letters. */
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

const encodeBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Strict base64: valid alphabet and padding and the very same text when encoded back, or null. */
const decodeBase64 = (text: unknown): Uint8Array | null => {
  if (typeof text !== 'string' || text.length === 0 || !BASE64.test(text)) return null
  try {
    const binary = atob(text)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    // Non-canonical trailing bits decode to the same bytes but do not encode back to this text.
    if (encodeBase64(bytes) !== text) return null
    return bytes
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })

/** The Grant inside the seal, read strictly: exactly these two fields, text in the token and text in every scope. */
const readGrant = (value: unknown): Grant | null => {
  if (!isRecord(value)) return null
  if (Object.keys(value).length !== 2) return null
  const { refreshToken, scopes } = value
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) return null
  if (!Array.isArray(scopes)) return null
  if (!scopes.every((scope) => typeof scope === 'string' && scope.length > 0)) return null
  return { refreshToken, scopes: [...(scopes as string[])] }
}

export const createGrantCipher: CreateGrantCipher = async (rawKey) => {
  const keyBytes = decodeBase64(rawKey)
  if (keyBytes === null || keyBytes.length !== KEY_BYTES) return null
  // Not extractable: the key bytes never leave the CryptoKey.
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])

  const cipher: GrantCipher = {
    async seal(account: AccountId, grant: Grant, savedAt: string): Promise<SealedGrant> {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
      const aad = textEncoder.encode(AAD_PREFIX + account)
      const plaintext = textEncoder.encode(JSON.stringify({ refreshToken: grant.refreshToken, scopes: [...grant.scopes] }))
      const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plaintext)
      return {
        v: VERSION,
        id: crypto.randomUUID(),
        iv: encodeBase64(iv),
        data: encodeBase64(new Uint8Array(sealed)),
        savedAt,
      }
    },

    async open(account: AccountId, sealed: unknown): Promise<Grant | null> {
      // Wrong key, another account's seal, a damaged payload or an unknown shape all read as nothing stored.
      try {
        if (!isSealedGrant(sealed) || sealed.v !== VERSION) return null
        const iv = decodeBase64(sealed.iv)
        if (iv === null || iv.length !== IV_BYTES) return null
        const data = decodeBase64(sealed.data)
        if (data === null) return null
        const aad = textEncoder.encode(AAD_PREFIX + account)
        const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, data)
        const parsed: unknown = JSON.parse(textDecoder.decode(new Uint8Array(opened)))
        return readGrant(parsed)
      } catch {
        return null
      }
    },
  }
  return cipher
}
