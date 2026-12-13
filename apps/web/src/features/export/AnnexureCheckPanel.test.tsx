// Labels chosen for this test: a table "Annexure check" with column headers "Annexure", "Status" and "Query",
// one row per report item showing its label, statusText(status) and query; with no items the text
// "No annexures to check." and no table; button "Open annexures" (onOpenAnnexures). When defects has entries,
// a heading "Registry defects" and a list "Registry defects" with one listitem per check showing its question,
// lookAt and severity as the text "Stop" or "Fix"; with no defects neither the heading nor the list.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AnnexureCheckPanelProps } from '../../contract45'
import type { AnnexureReport, AnnexureStatus } from '@arzi/core/export'

import { AnnexureCheckPanel } from './AnnexureCheckPanel'

const statusText = (s: AnnexureStatus) => `Made-up status ${s.replace(/_/g, ' ')}`
const report: AnnexureReport = { complete: false, items: [
  { annexureId: 'an-1', label: 'Made-up A-1', status: 'attached', referencedIn: [], query: null },
  { annexureId: 'an-2', label: 'Made-up A-2', status: 'not_attached', referencedIn: [{ sectionId: 'facts', paragraphId: 'f-3' }],
    query: 'Please attach the order referred to in paragraph 3.' },
  { annexureId: null, label: 'Made-up A-3', status: 'referenced_not_listed', referencedIn: [], query: 'Add this annexure to the list.' },
] }

const renderPanel = (over: Partial<AnnexureCheckPanelProps> = {}) => {
  const props: AnnexureCheckPanelProps = { report, statusText: vi.fn(statusText), defects: [], onOpenAnnexures: vi.fn(), ...over }
  render(<AnnexureCheckPanel {...props} />)
  return props
}

describe('AnnexureCheckPanel', () => {
  it('shows one row per item with label, status text and query', () => {
    renderPanel()
    const table = screen.getByRole('table', { name: 'Annexure check' })
    for (const h of ['Annexure', 'Status', 'Query']) expect(within(table).getByRole('columnheader', { name: h })).toBeInTheDocument()
    const row = within(table).getByText('Made-up A-2').closest('tr') as HTMLElement
    expect(row).toHaveTextContent(statusText('not_attached'))
    expect(row).toHaveTextContent('Please attach the order referred to in paragraph 3.')
    expect(within(table).getByText('Made-up A-3').closest('tr')).toHaveTextContent(statusText('referenced_not_listed'))
    expect(within(table).getAllByRole('row')).toHaveLength(report.items.length + 1)
  })

  it('status comes from statusText as text', () => {
    const props = renderPanel()
    for (const s of ['attached', 'not_attached', 'referenced_not_listed'] as const) expect(props.statusText).toHaveBeenCalledWith(s)
    expect(screen.getByText(statusText('attached'))).toBeInTheDocument()
  })

  it('an empty report shows the nothing-to-check text and no table', () => {
    renderPanel({ report: { items: [], complete: true } })
    expect(screen.getByText('No annexures to check.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('Open annexures calls onOpenAnnexures', async () => {
    const props = renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Open annexures' }))
    expect(props.onOpenAnnexures).toHaveBeenCalledTimes(1)
  })

  it('is read-only: no fields to edit', () => {
    renderPanel({ defects: [{ id: 'd-1', question: 'Is every made-up page numbered?', lookAt: 'Every page', severity: 'fix' }] })
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
  })

  it('an empty defect list renders no heading and no list', () => {
    renderPanel()
    expect(screen.queryByRole('heading', { name: 'Registry defects' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Registry defects' })).not.toBeInTheDocument()
  })

  it('lists defect checks with question, where to look and severity as text', () => {
    renderPanel({ defects: [
      { id: 'd-1', question: 'Is every made-up page numbered?', lookAt: 'Every page', severity: 'fix' },
      { id: 'd-2', question: 'Is the made-up affidavit signed?', lookAt: 'Last page', severity: 'stop' }] })
    expect(screen.getByRole('heading', { name: 'Registry defects' })).toBeInTheDocument()
    const items = within(screen.getByRole('list', { name: 'Registry defects' })).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Is every made-up page numbered?')
    expect(items[0]).toHaveTextContent('Every page')
    expect(within(items[0] as HTMLElement).getByText('Fix')).toBeInTheDocument()
    expect(within(items[1] as HTMLElement).getByText('Stop')).toBeInTheDocument()
  })
})
