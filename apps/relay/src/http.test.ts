// http.ts is internal to P1-RELAY-WIRING and has no contract signature. Exports chosen here:
//   errorResponse(code: ErrorCode, message: string, cors?: Record<string, string>): Response
//     status from ERROR_STATUS, body ErrorBody, headers Content-Type application/json,
//     Cache-Control no-store, Vary Origin, plus any cors headers passed in.
//   corsHeaders(origin: string | null, allowedOrigins: string): Record<string, string>
//     always { Vary: 'Origin' }; adds Access-Control-Allow-Origin: <origin> only when origin is in
//     the comma-separated allowedOrigins list.
import { describe, expect, it } from 'vitest'
import { allowedOrigin, corsHeaders, errorResponse, isJsonContentType, readTextLimited } from './http'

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

const post = (body: BodyInit | null | undefined, duplex = false): Request =>
  new Request('https://relay.example/v1/x', duplex
    ? ({ method: 'POST', body, duplex: 'half' } as RequestInit)
    : { method: 'POST', body: body ?? undefined })

describe('readTextLimited', () => {
  it('reads an exact limit, strips the byte order mark, reads no body as empty and refuses one byte more', async () => {
    expect(await readTextLimited(post(new Uint8Array(64).fill(0x61)), 64)).toEqual({ kind: 'ok', text: 'a'.repeat(64) })
    expect(await readTextLimited(post(new Uint8Array(65).fill(0x61)), 64)).toEqual({ kind: 'too_large' })
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x61])
    expect(await readTextLimited(post(bom), 4)).toEqual({ kind: 'ok', text: 'a' })
    expect(await readTextLimited(post(undefined), 4)).toEqual({ kind: 'ok', text: '' })
  })

  it('stops reading at the first chunk past the limit', async () => {
    let pulled = 0
    const chunk = new Uint8Array(1000).fill(0x41)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= 300_000) {
          controller.close()
          return
        }
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
    })
    expect(await readTextLimited(post(body, true), 8 * 1024)).toEqual({ kind: 'too_large' })
    expect(pulled).toBeGreaterThan(0)
    expect(pulled).toBeLessThan(30_000)
  })

  it('answers too_large without waiting for a cancel that never ends', async () => {
    let pulled = 0
    const chunk = new Uint8Array(1000).fill(0x41)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const answer = await Promise.race([
      readTextLimited(post(body, true), 8 * 1024),
      new Promise<'held'>((resolve) => {
        setTimeout(() => resolve('held'), 100)
      }),
    ])
    expect(answer).toEqual({ kind: 'too_large' })
    expect(pulled).toBeLessThan(30_000)
  })

  it('reports a stream that fails as unreadable', async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('gone'))
      },
    })
    expect(await readTextLimited(post(body, true), 64)).toEqual({ kind: 'unreadable' })
  })
})

describe('isJsonContentType', () => {
  it('accepts application/json with or without parameters, in any casing', () => {
    for (const contentType of ['application/json', 'application/json; charset=utf-8', 'APPLICATION/JSON;charset=UTF-8']) {
      const req = new Request('https://relay.example/v1/model', { method: 'POST', headers: { 'Content-Type': contentType }, body: '{}' })
      expect(isJsonContentType(req)).toBe(true)
    }
  })

  it('refuses a request whose Content-Type header is absent', () => {
    // A string body makes the Request add text/plain;charset=UTF-8, so a byte body keeps the header truly absent.
    const req = new Request('https://relay.example/v1/model', { method: 'POST', body: new Uint8Array([123, 125]) })
    expect(req.headers.get('content-type')).toBeNull()
    expect(isJsonContentType(req)).toBe(false)
  })

  it('refuses text/plain and a form body', () => {
    for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', 'text/json', 'application/json-seq']) {
      const req = new Request('https://relay.example/v1/model', { method: 'POST', headers: { 'Content-Type': contentType }, body: '{}' })
      expect(isJsonContentType(req), contentType).toBe(false)
    }
  })
})
