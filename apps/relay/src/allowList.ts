import type { CreateKvAllowList } from './signatures'

/**
 * Approved emails live in Workers KV under the lowercased address, one key per person, written by the owner.
 * The value may be a short word, as the setup guide shows, or a JSON record.
 *
 * The binding to a Google account has a key of its own, `bind:` plus the same address, holding {"sub": "..."},
 * and that key is the only one the relay ever writes. Rewriting the approval was the older way, and it could
 * bring back an approval the owner had deleted: a read answered from a stale cache still saw the old value, and
 * the write put it back. So an address is allowed when the approval exists and either the binding already names
 * this Google account, or nothing is bound yet and this sign-in writes the binding. Deleting the approval is
 * therefore final, and handing the address to another person means deleting the binding too. A `sub` inside the
 * approval record still counts, and it wins over the binding.
 *
 * This store never holds usage or spend: those belong to the ledger. An email or a sub is never logged.
 */
const allowKey = (email: string): string => 'allow:' + email.toLowerCase()
const bindKey = (email: string): string => 'bind:' + email.toLowerCase()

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
    const approval = await kv.get(allowKey(email))
    // Without an approval there is no access, and nothing is written: an approval the owner deleted can
    // therefore never come back, whatever a stale read of the key said before.
    if (approval === null) return false
    const record = readRecord(approval)
    // An approval that names its Google account is complete on its own and wins over the binding.
    if ('sub' in record) return record.sub === sub
    const bound = await kv.get(bindKey(email))
    // A binding that cannot be read as a record names no account, so it allows nobody: the owner clears it.
    if (bound !== null) return readRecord(bound).sub === sub
    // Nothing is bound yet, so this approved sign-in binds the address. A failed write is thrown, never
    // answered as "allowed": the account would not be bound, and the next one to sign in would be taken for it.
    await kv.put(bindKey(email), JSON.stringify({ sub }))
    return true
  },
})
