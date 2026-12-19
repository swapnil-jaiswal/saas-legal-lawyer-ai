// Admin page LATER items (9) and (15), piece AL-2: error counts by code per UTC day (aggregate, no account) and the
// short refusal history per account per day (code and count only). Recorded only while the admin is on. Pure apart
// from noteOutcome, which only schedules the ledger call. Not built yet (contract AL-0).
import type { ErrorCode } from '@arzi/core/api'
import type { RefusalCode } from '@arzi/core/apiAdminLater'
import type { AccountId } from '../signatures'
import type {
  ApplyTally, ErrorCodeOf, IsRefusalCode, NoteOutcome, ReadErrorDays, ReadRefusalDays, SweepTally, TallyKeys,
} from '../signaturesAdminLater'

export const errorsKey = (day: string): string => `errors:${day}`
export const refusalsKey = (day: string, account: AccountId): string => `refusals:${day}:${account}`

const notBuilt = (): never => {
  throw new Error('not built yet')
}

export const isRefusalCode: IsRefusalCode = (code: ErrorCode): code is RefusalCode => {
  void code
  return notBuilt()
}
export const tallyKeys: TallyKeys = (event) => {
  void event
  return notBuilt()
}
export const applyTally: ApplyTally = (values, event) => {
  void values
  void event
  return notBuilt()
}
export const sweepTally: SweepTally = (keys, nowMs) => {
  void keys
  void nowMs
  return notBuilt()
}
/** The keys readRefusalDays needs: refusalsKey(day, account) for the REFUSAL_KEEP_DAYS days ending today (UTC). */
export const refusalDayKeys = (account: AccountId, nowMs: number): string[] => {
  void account
  void nowMs
  return notBuilt()
}
/** The keys readErrorDays needs: errorsKey(day) for the ERROR_KEEP_DAYS days ending today (UTC). */
export const errorDayKeys = (nowMs: number): string[] => {
  void nowMs
  return notBuilt()
}
export const readRefusalDays: ReadRefusalDays = (values, account, nowMs) => {
  void values
  void account
  void nowMs
  return notBuilt()
}
export const readErrorDays: ReadErrorDays = (values, nowMs) => {
  void values
  void nowMs
  return notBuilt()
}
export const errorCodeOf: ErrorCodeOf = async (response) => {
  void response
  return notBuilt()
}
export const noteOutcome: NoteOutcome = (input) => {
  void input
  notBuilt()
}
