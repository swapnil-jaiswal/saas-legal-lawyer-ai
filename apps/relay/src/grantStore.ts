// One sign-in: the GrantStore the routes use. Contract: ./signaturesAuth.ts.
//
// Grants and sessions live in their own Durable Object instance of UsageLedgerDO (name GRANT_OBJECT_NAME), so a
// sign-in never waits behind the ledger's money ops and the two sets of keys never share storage.
import type { CreateGrantStore, GrantStore, RenewableSession, SealedGrant } from './signaturesAuth'

export const GRANT_OBJECT_NAME = 'google-grants'

const GRANT_URL = 'https://grant.invalid/'

export const createGrantStore: CreateGrantStore = (ns) => {
  async function post<R>(op: unknown): Promise<R> {
    const res = await ns.get(ns.idFromName(GRANT_OBJECT_NAME)).fetch(GRANT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    // Anything but a 200 leaves the outcome unknown, so the caller is told by a rejected promise.
    if (res.status !== 200) throw new Error('grant store failed with status ' + String(res.status))
    const body = (await res.json()) as { result: R }
    return body.result
  }

  const store: GrantStore = {
    get: (account) => post<SealedGrant | null>({ op: 'grantGet', account }),
    put: (account, sealed, ifId) =>
      post<null>({ op: 'grantPut', account, sealed, ...(ifId === undefined ? {} : { ifId }) }).then(() => undefined),
    remove: (account, id) => post<null>({ op: 'grantDelete', account, id }).then(() => undefined),
    signIn: (account, o) =>
      post<boolean>({
        op: 'signIn',
        account,
        sealed: o.sealed,
        expectId: o.expectId,
        session: o.session,
        nowMs: o.nowMs,
      }),
    findSession: (account, hash, nowMs) => post<RenewableSession | null>({ op: 'sessionFind', account, hash, nowMs }),
    removeSession: (account, hash) =>
      post<null>({ op: 'sessionRemove', account, hash }).then(() => undefined),
    endSession: (account, hash, nowMs) =>
      post<null>({ op: 'sessionEnd', account, hash, nowMs }).then(() => undefined),
  }
  return store
}
