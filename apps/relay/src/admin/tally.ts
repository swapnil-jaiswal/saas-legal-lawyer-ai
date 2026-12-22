// Admin page LATER items (9) and (15), piece AL-2: error counts by code per UTC day (aggregate, no account) and the
// short refusal history per account per day (code and count only). Recorded only while the admin is on. Pure apart
// from noteOutcome, which only schedules the ledger call.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { ERROR_KEEP_DAYS, REFUSAL_CODES, REFUSAL_KEEP_DAYS } from '@arzi/core/apiAdminLater'
import type { ErrorDay, RefusalCode, RefusalDay } from '@arzi/core/apiAdminLater'
import type { AccountId } from '../signatures'
import type {
  ApplyTally, ErrorCodeOf, IsRefusalCode, NoteOutcome, ReadErrorDays, ReadRefusalDays, SweepTally, TallyEvent, TallyKeys,
} from '../signaturesAdminLater'

export const errorsKey = (day: string): string => `errors:${day}`
export const refusalsKey = (day: string, account: AccountId): string => `refusals:${day}:${account}`

const DAY_MS = 86_400_000

/** The UTC day of a moment: YYYY-MM-DD. */
const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

const REFUSAL_SET: ReadonlySet<string> = new Set<string>(REFUSAL_CODES)
const ERROR_CODES: readonly ErrorCode[] = Object.keys(ERROR_STATUS) as ErrorCode[]
const ERROR_SET: ReadonlySet<string> = new Set<string>(ERROR_CODES)

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** A stored counter read as code → count, or null when the stored value is not one (the tally restarts it). */
const readCounter = (raw: unknown): Record<string, number> | null => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const out: Record<string, number> = {}
  for (const [code, count] of Object.entries(raw as Record<string, unknown>)) {
    if (!isCount(count)) return null
    out[code] = count
  }
  return out
}

export const isRefusalCode: IsRefusalCode = (code: ErrorCode): code is RefusalCode => REFUSAL_SET.has(code)

export const tallyKeys: TallyKeys = (event: TallyEvent) => {
  const keys = [errorsKey(event.day)]
  if (event.account !== null && isRefusalCode(event.code)) keys.push(refusalsKey(event.day, event.account))
  return keys
}

export const applyTally: ApplyTally = (values, event) => {
  const writes = new Map<string, unknown>()
  for (const key of tallyKeys(event)) {
    const current = readCounter(values.get(key))
    // An unreadable counter restarts at this one: a lost count never blocks a request.
    const next = current === null
      ? { [event.code]: 1 }
      : { ...current, [event.code]: (current[event.code] ?? 0) + 1 }
    writes.set(key, next)
  }
  return writes
}

export const sweepTally: SweepTally = (keys, nowMs) => {
  const swept = new Map<string, null>()
  const refusalCutoff = utcDay(nowMs - (REFUSAL_KEEP_DAYS - 1) * DAY_MS)
  const errorCutoff = utcDay(nowMs - (ERROR_KEEP_DAYS - 1) * DAY_MS)
  for (const key of keys) {
    const errors = /^errors:(\d{4}-\d{2}-\d{2})$/.exec(key)
    if (errors !== null) {
      if ((errors[1] as string) < errorCutoff) swept.set(key, null)
      continue
    }
    const refusals = /^refusals:(\d{4}-\d{2}-\d{2}):(.+)$/.exec(key)
    if (refusals !== null && (refusals[1] as string) < refusalCutoff) swept.set(key, null)
  }
  return swept
}

/** The keys readRefusalDays needs: refusalsKey(day, account) for the REFUSAL_KEEP_DAYS days ending today (UTC). */
export const refusalDayKeys = (account: AccountId, nowMs: number): string[] => {
  const keys: string[] = []
  for (let back = 0; back < REFUSAL_KEEP_DAYS; back += 1) keys.push(refusalsKey(utcDay(nowMs - back * DAY_MS), account))
  return keys
}

/** The keys readErrorDays needs: errorsKey(day) for the ERROR_KEEP_DAYS days ending today (UTC). */
export const errorDayKeys = (nowMs: number): string[] => {
  const keys: string[] = []
  for (let back = 0; back < ERROR_KEEP_DAYS; back += 1) keys.push(errorsKey(utcDay(nowMs - back * DAY_MS)))
  return keys
}

export const readRefusalDays: ReadRefusalDays = (values, account, nowMs) => {
  const days: RefusalDay[] = []
  for (const key of refusalDayKeys(account, nowMs)) {
    const stored = readCounter(values.get(key))
    if (stored === null) continue
    const counts: Partial<Record<RefusalCode, number>> = {}
    let any = false
    for (const code of REFUSAL_CODES) {
      const count = stored[code]
      if (count !== undefined && count >= 1) {
        counts[code] = count
        any = true
      }
    }
    if (any) days.push({ day: key.slice('refusals:'.length, 'refusals:'.length + 10), counts })
  }
  return days
}

export const readErrorDays: ReadErrorDays = (values, nowMs) => {
  const days: ErrorDay[] = []
  for (const key of errorDayKeys(nowMs)) {
    const stored = readCounter(values.get(key))
    if (stored === null) continue
    const counts: Partial<Record<ErrorCode, number>> = {}
    let any = false
    for (const code of ERROR_CODES) {
      const count = stored[code]
      if (count !== undefined && count >= 1) {
        counts[code] = count
        any = true
      }
    }
    if (any) days.push({ day: key.slice('errors:'.length), counts })
  }
  return days
}

export const errorCodeOf: ErrorCodeOf = async (response) => {
  if (response.status < 400) return null
  try {
    const body: unknown = await response.clone().json()
    if (typeof body !== 'object' || body === null) return null
    const error = (body as { error?: unknown }).error
    if (typeof error !== 'object' || error === null) return null
    const code = (error as { code?: unknown }).code
    if (typeof code !== 'string' || !ERROR_SET.has(code)) return null
    return code as ErrorCode
  } catch {
    return null
  }
}

/** Relay failures are never tallied (fix AF-2, Opus H1): an overloaded ledger must not receive one more request
 *  from every 5xx it causes. upstream_error stays tallied: a provider 502 is a real provider failure the admin
 *  counts must show. The answer of a failed ledger claim is marked instead (markNotTallied), so it is not tallied. */
const UNTALLIED: ReadonlySet<string> = new Set<string>(['upstream_unavailable', 'upstream_busy', 'internal'])

/** Answers that must not be tallied whatever their code: the ledger claim itself failed, so the ledger is the
 *  service that just failed and must receive no extra noteOutcome request. Kept off the wire. */
const NOT_TALLIED: WeakSet<Response> = new WeakSet<Response>()
export const markNotTallied = (response: Response): Response => {
  NOT_TALLIED.add(response)
  return response
}
export const isNotTallied = (response: Response): boolean => NOT_TALLIED.has(response)

export const noteOutcome: NoteOutcome = (input) => {
  if (!input.adminOn || input.ledger === null) return
  if (NOT_TALLIED.has(input.response)) return
  if (input.response.status < 400) return
  // Fix AF-2 (Opus H1): the tally belongs to a signed-in, allowed account only. An answer with no account (401 no
  // token, 404 unknown path, 405, origin_not_allowed) sends nothing and schedules nothing.
  const account = input.account
  if (account === null) return
  const ledger = input.ledger
  const day = utcDay(input.nowMs)
  const pending = errorCodeOf(input.response)
    .then((code) => (code === null || UNTALLIED.has(code) ? undefined : ledger.noteOutcome({ day, code, account })))
    .catch(() => undefined)
  input.waitUntil(pending)
}
