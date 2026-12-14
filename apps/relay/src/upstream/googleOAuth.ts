import type { CreateGoogleOAuth, GoogleTokenResult, GoogleTokens } from '../signaturesAuth'

/**
 * Google's token and revoke endpoints, behind an adapter. The client secret, the form bodies and every reply
 * body stay in this file: a caller gets contract types and one of the contract's fixed reasons, never a line
 * of Google's text. docs/ONE_SIGN_IN.md holds the rules.
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const DEFAULT_TIMEOUT_MS = 10000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A field Google may leave out. An empty or non-string value counts as not sent. */
const optionalString = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null

/** The scopes Google says the token carries. A missing or garbled field grants nothing. */
const scopesOf = (value: unknown): string[] =>
  typeof value === 'string' ? value.split(' ').filter((scope) => scope !== '') : []

/**
 * One token answer, read strictly: an access token that is not a non-empty string, or an expires_in that is
 * not a positive finite number, is unusable rather than guessed at.
 */
const tokensOf = (body: Record<string, unknown>): GoogleTokens | null => {
  const accessToken = body.access_token
  const expiresIn = body.expires_in
  if (typeof accessToken !== 'string' || accessToken === '') return null
  if (typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0) return null
  return {
    accessToken,
    expiresInSeconds: expiresIn,
    refreshToken: optionalString(body.refresh_token),
    idToken: optionalString(body.id_token),
    scopes: scopesOf(body.scope),
  }
}

/** A JSON object reply, or null when the text is not JSON or not an object. */
const jsonOf = (text: string): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export const createGoogleOAuth: CreateGoogleOAuth = ({ clientId, clientSecret, fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS }) => {
  /**
   * One form-encoded POST with a bounded wait that covers the body too. A timeout, a network failure or a late
   * answer all come back as null, so Google's own error text can never travel out of this file.
   */
  const post = async (url: string, form: Record<string, string>): Promise<{ status: number; text: string } | null> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ ...form, client_id: clientId, client_secret: clientSecret }).toString(),
        redirect: 'manual',
        signal: controller.signal,
      })
      // An answer that arrives after the abort is late and is dropped rather than trusted.
      if (controller.signal.aborted) return null
      const text = await response.text()
      // The body is read before the timer is cleared, so a stalled body times out like a stalled connect.
      if (controller.signal.aborted) return null
      return { status: response.status, text }
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  const tokenCall = async (form: Record<string, string>): Promise<GoogleTokenResult> => {
    const reply = await post(TOKEN_URL, form)
    if (reply === null) return { ok: false, reason: 'unavailable' }
    const body = jsonOf(reply.text)
    // Only invalid_grant with HTTP 400 means the code or refresh token is no good. Every other rejection is
    // an outage on our side or Google's, so it must not be read as a refusal.
    if (reply.status === 400 && body !== null && body.error === 'invalid_grant') {
      return { ok: false, reason: 'refused' }
    }
    if (reply.status !== 200 || body === null) return { ok: false, reason: 'unavailable' }
    const tokens = tokensOf(body)
    return tokens === null ? { ok: false, reason: 'unavailable' } : { ok: true, tokens }
  }

  const revoke = async (token: string): Promise<boolean> => {
    const reply = await post(REVOKE_URL, { token })
    if (reply === null) return false
    if (reply.status === 200) return true
    if (reply.status !== 400) return false
    // invalid_token means Google has already forgotten the grant, which is the outcome revoke wants.
    const body = jsonOf(reply.text)
    return body !== null && body.error === 'invalid_token'
  }

  return {
    exchangeCode: (o) =>
      tokenCall({ grant_type: 'authorization_code', code: o.code, code_verifier: o.codeVerifier, redirect_uri: o.redirectUri }),
    refresh: (refreshToken) => tokenCall({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    revoke,
  }
}
