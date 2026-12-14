// The bench's Google sign-in stand-in, held to the shapes the relay's adapter sends and reads. No sockets and no
// real clock: every case is asked for directly, with made-up values only.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createGoogleOAuthStandIn, GOOGLE_PEOPLE } from './googleOAuth.mjs'

const REDIRECT = 'http://127.0.0.1:5242/'
const CLIENT_ID = 'bench-client.apps.example'
const CLIENT_SECRET = 'fake-secret-1'
const VERIFIER = 'fake-verifier-1'
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')
const NOW = 1_800_000_000

interface Reply {
  status: number;
  location?: string;
  html?: string;
  contentType?: string;
  json?: Record<string, unknown>;
}

const standIn = () =>
  createGoogleOAuthStandIn({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, nowSec: () => NOW }) as unknown as {
    authorize(params: URLSearchParams): Reply;
    token(params: URLSearchParams): Reply;
    revoke(params: URLSearchParams): Reply;
  }

const authQuery = (extra: Record<string, string> = {}): URLSearchParams => {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    response_type: 'code',
    scope: 'openid email profile https://www.googleapis.com/auth/drive.appdata',
    state: 'fake-state-1',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    access_type: 'offline',
    ...extra,
  })
  params.delete('code_challenge_method')
  params.set('code_challenge_method', 'S256')
  return params
}

/** Takes the code out of a redirect page and exchanges it, as the browser and the relay do. */
const exchange = (oauth: ReturnType<typeof standIn>, location: string, verifier = VERIFIER) => {
  const code = new URL(location).searchParams.get('code') ?? ''
  return oauth.token(new URLSearchParams({
    grant_type: 'authorization_code', code, code_verifier: verifier, client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET, redirect_uri: REDIRECT,
  }))
}

const payloadOf = (idToken: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>

describe('the bench stand-in for Google sign-in', () => {
  it('shows the three made-up people, each linking back to the site with a code and the state', () => {
    const oauth = standIn()
    const page = oauth.authorize(authQuery())
    expect(page.status).toBe(200)
    expect(String(page.contentType)).toContain('text/html')
    const html = String(page.html)
    for (const person of GOOGLE_PEOPLE) expect(html).toContain(`>${person.sub}</a>`)
    const links = Array.from(html.matchAll(/href="([^"]+)"/g), (match) => match[1] ?? '')
      .map((href) => new URL(href.replace(/&amp;/g, '&')))
    expect(links).toHaveLength(3)
    for (const link of links) {
      expect(`${link.origin}${link.pathname}`).toBe(REDIRECT)
      expect(link.searchParams.get('code') ?? '').toMatch(/^fake-code-/)
      expect(link.searchParams.get('state')).toBe('fake-state-1')
      expect(link.searchParams.get('scope')).toContain('drive.appdata')
    }
  })

  it('shows the account list for select_account and consent, and refuses any other prompt', () => {
    const oauth = standIn()
    for (const prompt of ['select_account', 'consent']) {
      const page = oauth.authorize(authQuery({ prompt }))
      expect(page.status).toBe(200)
      expect(String(page.html)).toContain('testbench-a')
    }
    for (const prompt of ['login', 'none consent', 'SELECT_ACCOUNT']) {
      const page = oauth.authorize(authQuery({ prompt }))
      expect(page.status).toBe(400)
      expect(JSON.stringify(page)).not.toContain(prompt)
    }
  })

  it('refuses a redirect address that would leave this machine or is not the site root', () => {
    const oauth = standIn()
    for (const redirect of [
      'https://example.com/',
      'http://127.0.0.1:5242/other',
      'http://127.0.0.1:5242/?x=1',
      'http://127.0.0.1:5242/#part',
    ]) {
      const page = oauth.authorize(authQuery({ redirect_uri: redirect }))
      expect(page.status).toBe(400)
      expect(JSON.stringify(page)).not.toContain('example.com')
      expect(JSON.stringify(page)).not.toContain('other')
    }
  })

  it('refuses a request that breaks the authorization shape', () => {
    const oauth = standIn()
    expect(oauth.authorize(authQuery({ response_type: 'token' })).status).toBe(400)
    expect(oauth.authorize(authQuery({ access_type: 'online' })).status).toBe(400)
    expect(oauth.authorize(authQuery({ scope: '' })).status).toBe(400)
    expect(oauth.authorize(authQuery({ state: '' })).status).toBe(400)
    expect(oauth.authorize(authQuery({ include_granted_scopes: 'true' })).status).toBe(400)
    const noChallenge = authQuery()
    noChallenge.delete('code_challenge')
    expect(oauth.authorize(noChallenge).status).toBe(400)
    const plainChallenge = authQuery()
    plainChallenge.set('code_challenge_method', 'plain')
    expect(oauth.authorize(plainChallenge).status).toBe(400)
    expect(oauth.authorize(authQuery({ client_id: 'another-client' })).status).toBe(400)
  })

  it('refuses an email in login_hint, and never repeats it in the answer', () => {
    const oauth = standIn()
    const email = ['advocate', 'example.com'].join('@')
    const page = oauth.authorize(authQuery({ login_hint: email }))
    expect(page.status).toBe(400)
    expect(JSON.stringify(page)).not.toContain(email)
    const silent = oauth.authorize(authQuery({ login_hint: email, prompt: 'none' }))
    expect(silent.status).toBe(400)
    expect(JSON.stringify(silent)).not.toContain(email)
  })

  it('answers a silent try at once for a known account and asks for a screen otherwise', () => {
    const oauth = standIn()
    const silent = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-a' }))
    expect(silent.status).toBe(302)
    const back = new URL(String(silent.location))
    expect(back.searchParams.get('code') ?? '').toMatch(/^fake-code-/)
    expect(back.searchParams.get('state')).toBe('fake-state-1')
    const unsure = oauth.authorize(authQuery({ prompt: 'none' }))
    expect(unsure.status).toBe(302)
    const error = new URL(String(unsure.location))
    expect(error.searchParams.get('error')).toBe('login_required')
    expect(error.searchParams.get('state')).toBe('fake-state-1')
    const stranger = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'not-any-person' }))
    expect(stranger.status).toBe(302)
    expect(new URL(String(stranger.location)).searchParams.get('error')).toBe('login_required')
  })

  it('swaps a code for tokens and an ID token the bench relay accepts', () => {
    const oauth = standIn()
    const away = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-a' }))
    const answer = exchange(oauth, String(away.location))
    expect(answer.status).toBe(200)
    const body = answer.json as Record<string, unknown>
    expect(typeof body.access_token).toBe('string')
    expect(typeof body.refresh_token).toBe('string')
    expect(body.expires_in).toBe(3600)
    expect(String(body.scope)).toContain('drive.appdata')
    const payload = payloadOf(String(body.id_token))
    expect(payload.sub).toBe('testbench-a')
    expect(payload.email).toBe(['advocate', 'example.com'].join('@'))
    expect(payload.email_verified).toBe(true)
    expect(payload.aud).toBe(CLIENT_ID)
    expect(payload.exp).toBe(NOW + 3600)
  })

  it('refuses a code used twice, a wrong client secret and a verifier that does not fit', () => {
    const oauth = standIn()
    const away = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-a' }))
    const location = String(away.location)
    expect(exchange(oauth, location).status).toBe(200)
    expect(exchange(oauth, location).status).toBe(400)

    const fresh = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-a' }))
    const badSecret = oauth.token(new URLSearchParams({
      grant_type: 'authorization_code', code: new URL(String(fresh.location)).searchParams.get('code') ?? '',
      code_verifier: VERIFIER, client_id: CLIENT_ID, client_secret: 'wrong-secret', redirect_uri: REDIRECT,
    }))
    expect(badSecret.status).toBe(401)
    expect((badSecret.json as { error: string }).error).toBe('invalid_client')

    const another = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-a' }))
    const badVerifier = exchange(oauth, String(another.location), 'fake-other-verifier')
    expect(badVerifier.status).toBe(400)
    expect((badVerifier.json as { error: string }).error).toBe('invalid_grant')
  })

  it('rotates a refresh token and stops it after the revoke address is called', () => {
    const oauth = standIn()
    const away = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-b' }))
    const first = exchange(oauth, String(away.location)).json as Record<string, unknown>
    const oldRefresh = String(first.refresh_token)
    const refreshed = oauth.token(new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: oldRefresh, client_id: CLIENT_ID, client_secret: CLIENT_SECRET,
    }))
    expect(refreshed.status).toBe(200)
    const second = refreshed.json as Record<string, unknown>
    expect(second.refresh_token).not.toBe(oldRefresh)
    expect(payloadOf(String(second.id_token)).sub).toBe('testbench-b')
    // The rotated-away token no longer works.
    const reused = oauth.token(new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: oldRefresh, client_id: CLIENT_ID, client_secret: CLIENT_SECRET,
    }))
    expect(reused.status).toBe(400)

    const newRefresh = String(second.refresh_token)
    expect(oauth.revoke(new URLSearchParams({ token: newRefresh })).status).toBe(200)
    const revoked = oauth.token(new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: newRefresh, client_id: CLIENT_ID, client_secret: CLIENT_SECRET,
    }))
    expect(revoked.status).toBe(400)
    // Revoking a token Google never issued is still a 200; a missing token is a bad request.
    expect(oauth.revoke(new URLSearchParams({ token: 'fake-never-issued' })).status).toBe(200)
    expect(oauth.revoke(new URLSearchParams()).status).toBe(400)
  })

  it('ends the grant when its access token is withdrawn', () => {
    const oauth = standIn()
    const away = oauth.authorize(authQuery({ prompt: 'none', login_hint: 'testbench-a' }))
    const first = exchange(oauth, String(away.location)).json as Record<string, unknown>
    const access = String(first.access_token)
    const refresh = String(first.refresh_token)
    expect(oauth.revoke(new URLSearchParams({ token: access })).status).toBe(200)
    const after = oauth.token(new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: refresh, client_id: CLIENT_ID, client_secret: CLIENT_SECRET,
    }))
    expect(after.status).toBe(400)
    expect((after.json as { error: string }).error).toBe('invalid_grant')
  })
})
