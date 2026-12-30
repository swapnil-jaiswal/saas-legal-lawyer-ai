// The section 138 amount check says Not checked when nothing was entered to compare, never Pass.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { ExportChecks } from './ExportChecks'

describe('the section 138 amount check with nothing entered', () => {
  it('shows Not checked, never Pass', () => {
    render(<ExportChecks gate={{ canExport: true, blockedBy: [], items: [
      { id: 'cheque_demand_amount', status: 'not_checked' as never, detail: [] },
    ] }} gateText={() => ''} />)
    const word = UI_CATALOGUE['export_panel.status.not_checked']?.en ?? ''
    expect(word).toBe('Not checked')
    expect(screen.getByText(word)).toBeInTheDocument()
    expect(screen.queryByText('Pass')).toBeNull()
  })
})
