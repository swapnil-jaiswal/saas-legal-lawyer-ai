// STUB (PLAN3 piece A7): the admin Spending read. Pure; not registered in ledgerAdminLater.ts yet.

import type { MonthKey } from '@arzi/core/types'
import type { AdminSpendResponse } from '@arzi/core/period'
import type { AdvocateRef } from './signaturesAdmin'

export interface SpendRead { month: MonthKey; advocates: AdvocateRef[]; nowMs: number }

export function spendReadKeys(_read: SpendRead): string[] { throw new Error('not built yet') }
export function readSpend(_values: ReadonlyMap<string, unknown>, _read: SpendRead): AdminSpendResponse { throw new Error('not built yet') }
