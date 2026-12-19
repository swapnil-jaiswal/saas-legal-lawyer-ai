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
