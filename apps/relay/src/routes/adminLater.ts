// Admin page LATER items, piece AL-4: the four new admin paths. routes/admin.ts recognises them (adminOperation) and
// hands them here after its own gate (checkAdmin), so every failure before this point is v1's 404. Not built yet
// (contract AL-0).
import type { AdminLaterPath, LimitOverride } from '@arzi/core/apiAdminLater'
import type { Env } from '../env'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger } from '../signaturesAdminLater'

/** The checked body of each path, or null (the route answers 400 bad_request). Exact keys only, like v1:
 *  refusals {email}; errors {}; set-override {email, override, idempotencyId} with override's keys among
 *  OVERRIDE_FIELDS and each value a non-negative safe integer; announce {text, idempotencyId} with text passing
 *  announcementText (packages/core/src/announcement.ts, which also trims it). email is lowercased; idempotencyId a UUID. */
export type LaterBody =
  | { path: 'refusals'; email: string }
  | { path: 'errors' }
  | { path: 'set-override'; email: string; override: LimitOverride; idempotencyId: string }
  | { path: 'announce'; text: string; idempotencyId: string }
export function parseLaterBody(path: AdminLaterPath, body: unknown): LaterBody | null {
  void path
  void body
  throw new Error('not built yet')
}

/** After v1's gate: refusals and errors are reads (adminLaterRead), set-override and announce are acts
 *  (adminLaterAct) with v1's body hash, idempotency and refusal mapping (no_session 404, rate_limited 429,
 *  bonus_cap_reached 409, bad_request 400, a rejected ledger 503). ledger null: 404. */
export async function handleAdminLater(
  req: Request, env: Env, deps: AdminRouteDeps & { laterLedger: AdminLaterLedger | null }, path: AdminLaterPath,
  admin: AdminSessionClaim, body: unknown,
): Promise<Response> {
  void req
  void env
  void deps
  void path
  void admin
  void body
  throw new Error('not built yet')
}
