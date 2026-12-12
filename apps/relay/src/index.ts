import type { RouterDeps } from './signatures'
import type { Env } from './env'
import { fetchGoogleJwks, verifyGoogleIdToken } from './auth'
import { createKvAllowList } from './allowList'
import { createDoLedger } from './ledgerDo'
import { handleRequest } from './router'

/** Cloudflare needs the Durable Object class exported from the Worker entry. */
export { UsageLedgerDO } from './ledgerDo'

/** Dependencies are built once per request; a missing ledger binding leaves the ledger null and routes answer 503. */
const buildDeps = (env: Env): RouterDeps => ({
  verify: verifyGoogleIdToken,
  fetchJwks: fetchGoogleJwks,
  allowList: createKvAllowList(env.ARZI_KV),
  ledger: env.USAGE_LEDGER === undefined ? null : createDoLedger(env.USAGE_LEDGER),
  now: () => new Date(),
})

const worker: ExportedHandler<Env> = {
  fetch(req, env) {
    return handleRequest(req, env, buildDeps(env))
  },
}

export default worker
