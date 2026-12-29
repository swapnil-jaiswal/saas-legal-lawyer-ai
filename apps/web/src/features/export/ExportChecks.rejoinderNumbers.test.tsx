// The rejoinder affidavit's paragraph-number warning names its own two sections, in Hindi as well as in English.
import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import type { ExportGate, ExportGateItem } from '@arzi/core/export'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { renderHindi } from '../../i18n/testing'
import { ExportChecks } from './ExportChecks'

const gateText = (): string => 'Made-up step.'
const item = (id: ExportGateItem['id'], status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail })
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] })
const DETAIL = ['Reply to the preliminary submissions: 1-2', 'Para-wise reply to the counter affidavit: 3-4']
const words = (key: string, params: Record<string, string> = {}): string =>
  (UI_CATALOGUE[key]?.hi ?? key).replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? '')

describe('the rejoinder affidavit verification-number warning in Hindi', () => {
  it('names both rejoinder parts in Hindi and leaves no English line', () => {
    renderHindi(<ExportChecks gate={gateOf([item('verification_numbers', 'warn', DETAIL)])} gateText={gateText} />)
    const list = screen.getByRole('list', { name: words('export_panel.places.verification_numbers') })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      words('export_panel.detail.rejoinder_preliminary_numbers', { numbers: '1-2' }),
      words('export_panel.detail.rejoinder_parawise_numbers', { numbers: '3-4' }),
    ])
  })
})
