// Admin page v1, piece P5: POST /v1/admin/{nonce, overview, preview-bonus, give-bonus, pause, allow-add,
// allow-remove, audit}. Contract stub (A0): throws until P5 builds it. Not mounted in router.ts yet, so no request
// reaches it.
import type { AdminOperationFor, HandleAdmin } from '../signaturesAdmin'

export const adminOperation: AdminOperationFor = (_pathname) => {
  throw new Error('not built yet')
}

export const handleAdmin: HandleAdmin = async (_req, _env, _deps, _op) => {
  throw new Error('not built yet')
}
