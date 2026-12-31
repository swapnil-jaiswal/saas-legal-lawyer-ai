import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorBody, ErrorCode } from '@arzi/core/api'

/** Every relay answer is personal and short-lived, so a cache must never store it. */
export const JSON_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
}

/** Origins are compared case-insensitively; the configured list is comma separated. */
const isOriginAllowed = (origin: string, allowedOrigins: string): boolean =>
  allowedOrigins
    .split(',')
    .some((entry) => entry.trim() !== '' && entry.trim().toLowerCase() === origin.trim().toLowerCase())

/**
 * Always varies on Origin, and echoes the origin back only when it is on the list. An origin that is not
 * listed gets no Access-Control-Allow-Origin, so the browser refuses to hand the answer to the page.
 */
export function corsHeaders(origin: string | null, allowedOrigins: string): Record<string, string> {
  const headers: Record<string, string> = { Vary: 'Origin' }
  if (origin !== null && isOriginAllowed(origin, allowedOrigins)) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

/** An error the site can read: the code from the contract, a fixed message, and the usual headers. */
export function errorResponse(code: ErrorCode, message: string, cors: Record<string, string> = {}): Response {
  const body: ErrorBody = { error: { code, message } }
  return new Response(JSON.stringify(body), {
    status: ERROR_STATUS[code],
    headers: { ...JSON_HEADERS, ...cors },
  })
}

/**
 * The Origin header as trimmed text when it is present, non-empty and on the allowed list; otherwise null. The
 * admin gate (admin/adminAuth.ts) uses this copy of the rule in routes/auth.ts: a missing or unlisted Origin is
 * refused there as 404, never as 403.
 */
export function allowedOrigin(req: Request, allowedOrigins: string): string | null {
  const raw = req.headers.get('origin')
  if (raw === null) return null
  const origin = raw.trim()
  if (origin === '') return null
  return corsHeaders(origin, allowedOrigins)['Access-Control-Allow-Origin'] === undefined ? null : origin
}

/** A JSON body is sent as application/json, with or without parameters such as charset. */
export function isJsonContentType(req: Request): boolean {
  const contentType = req.headers.get('content-type')
  if (contentType === null) return false
  return (contentType.split(';')[0] ?? '').trim().toLowerCase() === 'application/json'
}

/** The outcome of reading a request body with a byte cap: the text, a body past the cap, or a stream that failed. */
export type LimitedText =
  | { kind: 'ok'; text: string }
  | { kind: 'too_large' }
  | { kind: 'unreadable' }

/**
 * Reads a request body with a byte cap, chunk by chunk, and stops at the first chunk that passes the cap: a large
 * body is refused, never held whole. A body of exactly maxBytes passes. The cancel on a refused body is started
 * but never awaited: a cancel that does not end must not hold the answer back.
 */
export async function readTextLimited(req: Request, maxBytes: number): Promise<LimitedText> {
  const body = req.body
  if (body === null) return { kind: 'ok', text: '' }
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    let step: { done: boolean; value?: Uint8Array }
    try {
      step = await reader.read()
    } catch {
      return { kind: 'unreadable' }
    }
    if (step.done) break
    const value = step.value
    if (value !== undefined) {
      total += value.byteLength
      if (total > maxBytes) {
        try {
          const cancelled = reader.cancel()
          if (cancelled !== undefined && typeof cancelled.catch === 'function') cancelled.catch(() => undefined)
        } catch {
          // The too-large answer goes out either way.
        }
        return { kind: 'too_large' }
      }
      chunks.push(value)
    }
  }
  const all = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    all.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { kind: 'ok', text: new TextDecoder().decode(all) }
}
