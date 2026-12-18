// Admin page v1, piece P4: counts, bonus, pause and removeAccess as ops of the one ledger object (pure, like
// ledger.ts). Contract stub (A0): throws until P4 builds it. Nothing calls it yet.
import type { AdminKeys, ApplyAdminOp } from './signaturesAdmin'

export const adminKeys: AdminKeys = (_op, _first) => {
  throw new Error('not built yet')
}

export const applyAdminOp: ApplyAdminOp = (_values, _op) => {
  throw new Error('not built yet')
}
