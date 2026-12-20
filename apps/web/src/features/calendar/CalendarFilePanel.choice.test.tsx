// The panel offers the choice of title or names off by default, for the drafts list as well as the open draft.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarFilePanel } from './CalendarFilePanel'
import type { CalendarPanelCase } from './CalendarFilePanel'
import { calendarCasesOf, calendarItemsOf } from './draftsCalendar'
import type { DraftMeta } from '@arzi/core/types'

const TITLE = ['Zorvan Quillfeather', 'v.', 'Mirel Tandakar'].join(' ')
const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1', title: TITLE, status: 'in_progress', dueDate: null, urgent: false, nextDate: '2026-12-24',
  orderNote: '', paperSize: 'A4', docType: 'petition', court: 'Invented High Court',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false, ...over,
})

const save = vi.fn();

describe('CalendarFilePanel and the title', () => {
  it('offers the choice on the drafts list and keeps the title out of the file by default', async () => {
    save.mockClear()
    const rows = [meta()]
    render(
      <CalendarFilePanel
        cases={calendarCasesOf(rows)}
        items={calendarItemsOf(rows)}
        today="2026-12-13"
        stamp="2026-12-13T10:00:00.000Z"
        save={save}
      />,
    )
    expect(screen.getByLabelText('The case reference and the party names')).not.toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [, text] = save.mock.calls[0] as [string, string]
    expect(text).toContain('SUMMARY:Writ petition\\, case number not entered')
    expect(text).not.toContain('Zorvan')
  })

  it('lets the title stand on the drafts list once the advocate chooses it', async () => {
    save.mockClear()
    const rows = [meta()]
    render(
      <CalendarFilePanel
        cases={calendarCasesOf(rows)}
        items={calendarItemsOf(rows)}
        today="2026-12-13"
        stamp="2026-12-13T10:00:00.000Z"
        save={save}
      />,
    )
    await userEvent.click(screen.getByLabelText('The case reference and the party names'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const [, text] = save.mock.calls[0] as [string, string]
    expect(text).toContain(`SUMMARY:${TITLE}`)
  })

  it('shows the draft title and the party names in the open draft only when chosen', async () => {
    save.mockClear()
    const cases: CalendarPanelCase[] = [{
      id: 'd1',
      reference: 'Writ petition, Invented High Court, case number not entered',
      namedReference: TITLE,
      court: 'Invented High Court',
      parties: ['Zorvan Quillfeather', 'Mirel Tandakar'],
    }]
    const items = [{ caseId: 'd1', date: '2026-12-24', kind: 'next_date' as const }]
    const { unmount } = render(
      <CalendarFilePanel cases={cases} items={items} today="2026-12-13" stamp="2026-12-13T10:00:00.000Z" offerNames save={save} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const [, plain] = save.mock.calls[0] as [string, string]
    expect(plain).toContain('SUMMARY:Writ petition\\, Invented High Court\\, case number not entered')
    expect(plain).not.toContain('Zorvan')
    unmount()

    save.mockClear()
    render(
      <CalendarFilePanel cases={cases} items={items} today="2026-12-13" stamp="2026-12-13T10:00:00.000Z" offerNames save={save} />,
    )
    await userEvent.click(screen.getByLabelText('The case reference and the party names'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }))
    const [, flat] = save.mock.calls[0] as [string, string]
    const named = flat.replace(/\r\n /g, '')
    expect(named).toContain(`SUMMARY:${TITLE} (Zorvan Quillfeather\\, Mirel Tandakar)`)
  })
})

it('offers no choice of names for a draft without a title or a party, on a Hindi screen too', () => {
  render(
    <CalendarFilePanel
      cases={[{ id: 'd-1', reference: 'याचिका, केस नंबर दर्ज नहीं', fileReference: 'Writ petition, case number not entered',
        namedReference: 'Writ petition, case number not entered', parties: [], court: 'Invented High Court' }]}
      items={[{ caseId: 'd-1', date: '2026-12-20', kind: 'next_date' }]}
      today="2026-12-15"
      stamp="2026-12-15T00:00:00.000Z"
    />,
  );
  // One box for the date and one for the reminder, which is offered whatever the name choice (CZ M2).
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  expect(screen.queryAllByRole('radio')).toHaveLength(0);
});
