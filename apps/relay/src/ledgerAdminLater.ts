// Admin page LATER items, piece AL-3: the new ops of the one ledger object (refusal and error reads, set-override and
// announce acts, the router's tally, /v1/me's getMeAdmin). Reuses v1's gate, rate check, done lookup and audit
// (ledgerAdminGate.ts) and AL-1/AL-2's pure readers. Not built yet (contract AL-0).
import type { AdminLaterKeys, ApplyAdminLaterOp, CreateAdminLaterLedger } from './signaturesAdminLater'

export const ANNOUNCEMENT_KEY = 'admin:announcement'

export const adminLaterKeys: AdminLaterKeys = (op, first) => {
  void op
  void first
  throw new Error('not built yet')
}

export const applyAdminLaterOp: ApplyAdminLaterOp = (values, op) => {
  void values
  void op
  throw new Error('not built yet')
}

/** The client of the four ops. It stays exported from this file (router.ts imports it from here); the ops themselves
 *  are wired into the object in ledgerDo.ts. */
export const createAdminLaterLedger: CreateAdminLaterLedger = (ns) => {
  void ns
  throw new Error('not built yet')
}
