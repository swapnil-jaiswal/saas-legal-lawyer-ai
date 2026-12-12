import type { CreateKvAllowList } from './signatures'

/**
 * Approved emails live in Workers KV under the lowercased address, one key per person, written by the owner.
 * The value may be a short word, as the setup guide shows, or a JSON record. A record that carries a `sub` is
 * bound to that Google account and nobody else. A record without one is bound by the first approved sign-in,
 * which writes the sub in beside the other fields, so an address Google hands to a second account later cannot
 * inherit the approval. This store never holds usage or spend: those belong to the ledger.
 */
const allowKey = (email: string): string => 'allow:' + email.toLowerCase()

type AllowRecord = Record<string, unknown>

const isRecord = (value: unknown): value is AllowRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A stored value as fields: a JSON object as it stands, any other text kept as it was under `value`. */
function readRecord(raw: string): AllowRecord {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (isRecord(parsed)) return parsed
  } catch {
    // A plain word, the way approvals are first written.
  }
  return { value: raw }
}

export const createKvAllowList: CreateKvAllowList = (kv) => ({
  async isAllowed(email: string, sub: string): Promise<boolean> {
    const key = allowKey(email)
    const value = await kv.get(key)
    if (value === null) return false
    const record = readRecord(value)
    if ('sub' in record) return record.sub === sub
    // The first approved sign-in binds the approval to this Google account. A failed write is thrown, never
    // answered as "allowed": the account is not bound yet, so the hole would still be open.
    await kv.put(key, JSON.stringify({ ...record, sub }))
    return true
  },
})
