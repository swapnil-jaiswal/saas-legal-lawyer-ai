import type { RouterDeps } from './signatures'
import type { Env } from './env'
import { fetchGoogleJwks, verifyGoogleIdToken } from './auth'
import { createKvAllowList } from './allowList'
import { createDoLedger } from './ledgerDo'
import { handleRequest } from './router'

/** Cloudflare needs the Durable Object class exported from the Worker entry. */
export { UsageLedgerDO } from './ledgerDo'

/**
 * One dependency object per request. The routes that came in with stages 2 and 3 read their own configuration,
 * prices and adapters from the environment inside the router, so only waitUntil (the Worker's ExecutionContext)
 * is added here. A missing ledger binding leaves the ledger null and every route that needs it answers 503.
 */
type WorkerDeps = RouterDeps & { waitUntil(promise: Promise<unknown>): void }

const buildDeps = (env: Env, ctx: ExecutionContext): WorkerDeps => ({
  verify: verifyGoogleIdToken,
  fetchJwks: fetchGoogleJwks,
  allowList: createKvAllowList(env.ARZI_KV),
  ledger: env.USAGE_LEDGER === undefined ? null : createDoLedger(env.USAGE_LEDGER),
  now: () => new Date(),
  waitUntil: (promise) => ctx.waitUntil(promise),
})

const worker: ExportedHandler<Env> = {
  fetch(req, env, ctx) {
    return handleRequest(req, env, buildDeps(env, ctx))
  },
}

export default worker
