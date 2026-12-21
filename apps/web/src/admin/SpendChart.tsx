// STUB (PLAN3 piece A8): spent per IST day as plain SVG bars. Renders nothing until built; not wired anywhere yet.

import type { FC } from 'react'
import type { AdminSpendResponse } from '@arzi/core/period'

export interface SpendChartProps { month: string; fromMs: number | null; days: AdminSpendResponse['days'] }

export const SpendChart: FC<SpendChartProps> = () => null
