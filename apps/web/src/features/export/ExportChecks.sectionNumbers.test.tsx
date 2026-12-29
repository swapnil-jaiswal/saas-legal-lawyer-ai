// The paragraph-number warning of every other numbered type names the section's own heading, in Hindi as in English.
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { ExportGate, ExportGateItem } from '@arzi/core/export'
import { renderHindi } from '../../i18n/testing'
import { ExportChecks } from './ExportChecks'

const gateText = (): string => 'Made-up step.'
const item = (id: ExportGateItem['id'], status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail })
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] })
const DETAIL = ['Facts: 1-3']

describe('the verification-number warning of a numbered document type', () => {
  it('names the section and its numbers in Hindi', () => {
    renderHindi(<ExportChecks gate={gateOf([item('verification_numbers', 'warn', DETAIL)])} gateText={gateText} />)
    const list = screen.getByRole('list', { name: 'अनुच्छेदों के अभी के नंबर' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['तथ्य के अनुच्छेद: 1-3'])
  })

  it('shows the line exactly as the gate reports it in English', () => {
    render(<ExportChecks gate={gateOf([item('verification_numbers', 'warn', DETAIL)])} gateText={gateText} />)
    const list = screen.getByRole('list', { name: 'Numbers the paragraphs now have' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(DETAIL)
  })
})
