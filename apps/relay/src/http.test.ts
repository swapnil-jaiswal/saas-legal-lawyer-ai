// http.ts is internal to P1-RELAY-WIRING and has no contract signature. Exports chosen here:
//   errorResponse(code: ErrorCode, message: string, cors?: Record<string, string>): Response
//     status from ERROR_STATUS, body ErrorBody, headers Content-Type application/json,
//     Cache-Control no-store, Vary Origin, plus any cors headers passed in.
//   corsHeaders(origin: string | null, allowedOrigins: string): Record<string, string>
//     always { Vary: 'Origin' }; adds Access-Control-Allow-Origin: <origin> only when origin is in
//     the comma-separated allowedOrigins list.
import { describe, expect, it } from 'vitest'
import { allowedOrigin, corsHeaders, errorResponse } from './http'

const ALLOWED = 'https://app.example, https://staging.example'

describe('http', () => {
  it('error body', async () => {
    const res = errorResponse('not_allowed', 'x')
    expect(res.status).toBe(403)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ error: { code: 'not_allowed', message: 'x' } })
  })

  it('CORS allowed', () => {
    const headers = corsHeaders('https://staging.example', ALLOWED)
    expect(headers['Access-Control-Allow-Origin']).toBe('https://staging.example')
    expect(headers['Vary']).toBe('Origin')
  })

  it('CORS other', () => {
    const headers = corsHeaders('https://evil.example', ALLOWED)
    expect(headers['Access-Control-Allow-Origin']).toBeUndefined()
  })

  it('allowedOrigin: trimmed text for a listed origin, null for none, blank or an unlisted one', () => {
    const withOrigin = (origin: string | null) =>
      new Request('https://relay.example/v1/admin/overview', origin === null ? {} : { headers: { Origin: origin } })
    expect(allowedOrigin(withOrigin(' https://staging.example '), ALLOWED)).toBe('https://staging.example')
    expect(allowedOrigin(withOrigin(null), ALLOWED)).toBeNull()
    expect(allowedOrigin(withOrigin(''), ALLOWED)).toBeNull()
    expect(allowedOrigin(withOrigin('https://evil.example'), ALLOWED)).toBeNull()
  })
})
