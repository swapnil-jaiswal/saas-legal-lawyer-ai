import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportGate, ExportGateItemId } from '@arzi/core/export'
import { PLACEHOLDER_TEXT } from '@arzi/core/exportGate'
import { ExportVerdict, repairOf } from './ExportChecks'

const gate = (id: ExportGateItemId, detail: string): ExportGate =>
  ({ canExport: false, blockedBy: [id], items: [{ id, status: 'block', detail: [detail] }] })

/** What the repair button of the red panel hands the workspace for one blocked place. */
const pressed = async (id: ExportGateItemId, place: string): Promise<unknown[]> => {
  const onRepair = vi.fn()
  const detail = id === 'placeholder_left' ? `${place}: ${PLACEHOLDER_TEXT.marker}` : place
  const view = render(<ExportVerdict gate={gate(id, detail)} onRepair={onRepair} />)
  await userEvent.click(screen.getByRole('button', { name: /^Repair in/ }))
  view.unmount()
  return onRepair.mock.calls[0] ?? []
}

describe('the repair button of a placeholder or a name code leads to the place it names', () => {
  it.each([
    ['Facts, row 2', ['entry', 'facts']],
    ['List of dates, row 1', ['entry', 'facts']],
    ['Party register, row 1, address', ['entry', 'parties']],
    ['Affidavit opening, line 1, deponent age', ['entry', 'parties']],
    ['Case details, court', ['entry', 'case']],
    ['Cause title, suit number', ['entry', 'questions']],
    ['Appeal particulars, court_fee', ['entry', 'case']],
    ['Annexure list, row 1', ['entry', 'annexures']],
    ['Filed under, provision', ['entry', 'questions']],
    ['Delay, written answer', ['entry', 'questions']],
    ['Answered questions, row 1, answer', ['entry', 'questions']],
    ['Impugned order, typed text', ['entry', 'import']],
    ['Bare facts, typed text', ['entry', 'import']],
    ['Grounds, paragraph 2', ['sections']],
    ['Section heading, grounds', ['sections']],
  ])('%s', async (place, call) => {
    expect(await pressed('placeholder_left', place)).toEqual(call)
    expect(await pressed('token_unknown', place)).toEqual(call)
  })
})

describe('the blocked section 138 amount check leads to the amount questions', () => {
  it('repairs on Brief at the Questions step', () => {
    expect(repairOf({ id: 'cheque_demand_amount', status: 'block', detail: [] }))
      .toEqual({ target: 'entry', fold: 'questions' })
  })
})
