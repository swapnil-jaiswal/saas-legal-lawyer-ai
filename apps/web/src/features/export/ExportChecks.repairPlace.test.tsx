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
    for (const id of ['placeholder_left', 'token_unknown'] as const) {
      const called = await pressed(id, place);
      expect([called[0], called[1]]).toEqual([call[0], call[1]]);
      expect(called[3]).toContain(`place:${place}`);
    }
  })
})

describe('a blocked case details row caused by the affidavit opening blanks leads to the party register', () => {
  const opening = [
    'Affidavit opening, line 1, deponent age',
    'Affidavit opening, line 1, deponent parentage',
    'Affidavit opening, line 1, deponent address',
  ];

  it('repairs on Brief at Parties for the three opening places', () => {
    expect(repairOf({ id: 'details_missing', status: 'block', detail: opening }))
      .toEqual({ target: 'entry', fold: 'parties' })
  });

  it('the Fix button of the row hands the workspace Parties', async () => {
    const onRepair = vi.fn()
    const view = render(<ExportVerdict gate={{ canExport: false, blockedBy: ['details_missing'],
      items: [{ id: 'details_missing', status: 'block', detail: opening }] }} onRepair={onRepair} />)
    await userEvent.click(screen.getByRole('button', { name: /^Repair in/ }))
    view.unmount()
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'parties', 'party-detail:deponent:age'])
  });

  it('keeps Court and counsel when the row names court fields beside the opening', () => {
    expect(repairOf({ id: 'details_missing', status: 'block',
      detail: ['advocate enrolment', 'counsel for', ...opening] }))
      .toEqual({ target: 'entry', fold: 'case' })
  })
})

describe('the section 138 amount warning links to the two boxes it names', () => {
  it('opens the Questions step with the keyboard in the cheque amount box', async () => {
    const pane = document.createElement('div')
    pane.id = 'step-questions'
    pane.innerHTML = '<label for="q1-cheque_amount">The amount of the cheque</label>'
      + '<input id="q1-cheque_amount" value="5000" />'
      + '<label for="q1-demand_amount">The amount demanded in the notice</label>'
      + '<input id="q1-demand_amount" value="5500" />'
    document.body.appendChild(pane)
    const onRepair = vi.fn()
    const gate: ExportGate = { canExport: false, blockedBy: ['cheque_demand_amount'], items: [{ id: 'cheque_demand_amount',
      status: 'block', detail: ['Cheque amount: 5000', 'Amount demanded: 5500'] }] }
    render(<ExportVerdict gate={gate} onRepair={onRepair} />)
    const [questions, draft] = screen.getAllByRole('button', { name: /^Repair in/ })
    await userEvent.click(questions!)
    expect(onRepair.mock.calls[0]).toEqual(['entry', undefined, 'q1-cheque_amount'])
    expect(document.activeElement).toBe(document.getElementById('q1-cheque_amount'))
    // The second place is the demand in the notice text.
    await userEvent.click(draft!)
    expect(onRepair.mock.calls[1]).toEqual(['sections', undefined, undefined, 'section:notice_body'])
    pane.remove()
  })
})

describe('filed against a bare no in the Brief names both places', () => {
  it('says so and opens Case details, then the questions', async () => {
    const onRepair = vi.fn()
    const gate: ExportGate = { canExport: false, blockedBy: ['earlier_petition'],
      items: [{ id: 'earlier_petition', status: 'block', detail: ['conflict_filed_no'] }] }
    render(<ExportVerdict gate={gate} onRepair={onRepair} onChecks={() => undefined} gateText={() => 'Invented line.'} />)
    expect(screen.getByText(/you chose that one was filed, but the answer in the Brief says no/)).toBeTruthy()
    for (const button of screen.getAllByRole('button', { name: /^Repair in/ })) await userEvent.click(button)
    expect(onRepair.mock.calls).toEqual([['entry', 'case', undefined, undefined], ['entry', 'questions', undefined, undefined]]
      .map((call) => call.slice(0, 2)))
  })
})

describe('the blocked section 138 amount check leads to the amount questions', () => {
  it('repairs on Brief at the Questions step', () => {
    expect(repairOf({ id: 'cheque_demand_amount', status: 'block', detail: [] }))
      .toEqual({ target: 'entry', fold: 'questions' })
  })
})
