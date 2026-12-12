import type { CreateKvAllowList } from './signatures'

/**
 * Approved emails live in Workers KV under the lowercased address, one key per person, written by the owner.
 * This store only ever reads: usage and spend belong to the ledger, never to KV.
 */
const allowKey = (email: string): string => 'allow:' + email.toLowerCase()

export const createKvAllowList: CreateKvAllowList = (kv) => ({
  async isAllowed(email: string): Promise<boolean> {
    const value = await kv.get(allowKey(email))
    return value !== null
  },
})
