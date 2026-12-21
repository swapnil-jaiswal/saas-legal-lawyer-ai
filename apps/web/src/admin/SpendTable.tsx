// STUB (PLAN3 piece A8): the Spending table. Renders nothing until built; not wired anywhere yet.

import type { FC } from 'react'
import type { AdminSpendResponse } from '@arzi/core/period'

export interface SpendTableProps { spend: AdminSpendResponse; nowMs: number }

export const SpendTable: FC<SpendTableProps> = () => null
