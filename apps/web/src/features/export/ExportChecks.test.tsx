// The part the two Export screens share, read on its own: the checks with the blocked rows first, then the warnings,
// then one quiet button that unfolds the rows that passed; the one primary Download with its reason directly under it;
// and the paper control, which shows the size the draft's own page values really print on.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { PaperSize } from '@arzi/core/types'
import { renderHindi } from '../../i18n/testing'
import { DownloadAction, ExportChecks, ExportLayoutNote, PaperField } from './ExportChecks'

const ALL_IDS: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures',
  'details_missing', 'sections_missing', 'dates_unconfirmed', 'dates_not_printed', 'format_unconfirmed',
  'import_pending', 'registry_defects', 'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown',
  'placeholder_left']
const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail })
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] })
const nameOf = (id: ExportGateItemId): string => UI_CATALOGUE[`export_panel.check.${id}`]?.en ?? ''

const renderChecks = (gate: ExportGate) => render(<ExportChecks gate={gate} gateText={gateText} />)
/** The row a name stands in, wherever it is: a check that needs something, or one that passed. */
const rowOf = (id: ExportGateItemId): HTMLElement => screen.getByText(nameOf(id)).closest('li') as HTMLElement

describe('the checks of an export', () => {
  it('puts the blocked row first, then the warnings, then the count of the ones that passed', () => {
    // The gate reports the warning first and the block last: the screen orders the rows itself.
    renderChecks(gateOf([
      item('annexures', 'warn', ['ann-1']),
      item('import_pending', 'pass'),
      item('citations', 'block', ['List of dates, row 3']),
      item('details_missing', 'warn', ['court']),
    ]))
    const rows = [...screen.getByRole('list', { name: 'Export checks' }).children].map((row) => row.textContent ?? '')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Citations')
    expect(rows[1]).toContain('Annexures')
    expect(rows[2]).toContain('Case details')
    expect(screen.getByRole('button', { name: '1 check passed' })).toBeInTheDocument()
  })

  it('folds the rows that passed until the quiet button is pressed, and folds them again', async () => {
    renderChecks(gateOf([
      item('citations', 'block'),
      item('annexures', 'pass'),
      item('details_missing', 'pass'),
      item('registry_defects', 'pass'),
    ]))
    const button = screen.getByRole('button', { name: '3 checks passed' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveClass('btn-quiet')
    // Nothing of a passed row is in sight: the word of the check is not on the screen at all.
    for (const id of ['annexures', 'details_missing', 'registry_defects'] as const) {
      expect(screen.queryByText(nameOf(id))).not.toBeInTheDocument()
    }
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(rowOf('annexures')).toHaveTextContent(nameOf('annexures'))
    expect(within(rowOf('annexures')).getByText('Pass')).toBeInTheDocument()
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(nameOf('annexures'))).not.toBeInTheDocument()
  })

  it('gives every row words and the status as a word, and a row that passed carries no step to take', async () => {
    renderChecks(gateOf([
      ...ALL_IDS.filter((id) => id !== 'citations' && id !== 'refs_missing').map((id) => item(id, 'pass')),
      item('citations', 'block', ['List of dates, row 3']),
      item('refs_missing', 'warn', ['Grounds: 2 references']),
    ]))
    // A warning says its name, the step to take and the place: three things, each of them words.
    const warning = rowOf('refs_missing')
    expect(within(warning).getByText(nameOf('refs_missing'))).toBeInTheDocument()
    expect(within(warning).getByText(gateText('refs_missing'))).toBeInTheDocument()
    expect(within(warning).getByText('Grounds: 2 references')).toBeInTheDocument()
    expect(within(warning).getByText('Warning')).toHaveClass('export-check-status')
    const blocked = rowOf('citations')
    expect(within(blocked).getByText(nameOf('citations'))).toBeInTheDocument()
    expect(within(blocked).getByText('List of dates, row 3')).toBeInTheDocument()
    expect(within(blocked).getByText('Blocked')).toHaveClass('export-check-status')
    // Every id the gate can report is named in plain words, never by the key it is filed under.
    await userEvent.click(screen.getByRole('button', { name: '14 checks passed' }))
    for (const id of ALL_IDS) {
      const row = rowOf(id)
      expect(within(row).getByText(nameOf(id)), id).toBeInTheDocument()
      expect(nameOf(id), id).not.toBe(`export_panel.check.${id}`)
    }
    // A passed row says only its name and its status: no step is invented for it.
    expect(rowOf('dates_not_printed')).not.toHaveTextContent(gateText('dates_not_printed'))
  })

  it('says nothing of a count when every check passed, and keeps the one that passed countable', () => {
    renderChecks(gateOf([item('citations', 'pass')]))
    expect(screen.queryByRole('list', { name: 'Export checks' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 check passed' })).toBeInTheDocument()
  })

  it('is never folded while a check blocks the file', () => {
    renderChecks(gateOf([item('citations', 'block'), item('annexures', 'pass')]))
    const blocked = rowOf('citations')
    expect(within(blocked).getByText('Blocked')).toBeInTheDocument()
    expect(screen.getByText(gateText('citations'))).toBeVisible()
  })

  it('puts icon, check name and status on one line, with the explanation below at full width and the name said once', () => {
    renderChecks(gateOf([item('citations', 'block', ['List of dates, row 3'])]))
    const row = rowOf('citations')
    // The name of the check is said once in the row, never repeated beside the explanation.
    expect(within(row).getAllByText(nameOf('citations'))).toHaveLength(1)
    const name = within(row).getByText(nameOf('citations'))
    const status = within(row).getByText('Blocked')
    const head = name.parentElement as HTMLElement
    expect(head.style.display).toBe('flex')
    expect(head).toContainElement(status)
    expect(head.querySelector('svg')).not.toBeNull()
    const explanation = within(row).getByText(gateText('citations'))
    // The explanation stands below the line, not inside it, in a block that takes the full width and wraps anywhere.
    expect(head).not.toContainElement(explanation)
    const body = explanation.parentElement as HTMLElement
    expect(body.style.maxWidth).toBe('100%')
    expect(body.style.minWidth).toBe('0px')
  })
})

describe('the repair link of a blocked check', () => {
  it('leads to the Authorities tab from a blocked citations check', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([item('citations', 'block', ['List of dates, row 3'])])} gateText={gateText}
      onRepair={onRepair} />)
    const link = within(rowOf('citations')).getByRole('button', { name: 'Fix this in Authorities' })
    // Link-styled and still a full 44 px target with its focus ring left to the browser styles.
    expect(link.style.textDecoration).toBe('underline')
    expect(link.style.minHeight).toBe('44px')
    expect(link.style.border).toBe('0px')
    await userEvent.click(link)
    expect(onRepair).toHaveBeenCalledTimes(1)
    expect(onRepair).toHaveBeenCalledWith('authorities')
  })

  it('leads to Entry and its case details fold from blocked case details, and to Sections from a missing basis', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([
      item('details_missing', 'block', ['court']),
      item('sworn_basis', 'block', ['Facts']),
    ])} gateText={gateText} onRepair={onRepair} />)
    await userEvent.click(within(rowOf('details_missing')).getByRole('button', { name: 'Fix this in Entry' }))
    await userEvent.click(within(rowOf('sworn_basis')).getByRole('button', { name: 'Fix this in Sections' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case'], ['sections']])
  })

  it('shows no repair link on a warning, a passed check or a block with no known screen', async () => {
    render(<ExportChecks gate={gateOf([
      item('details_missing', 'warn', ['court']),
      item('annexures', 'pass'),
      item('template_invalid', 'block'),
    ])} gateText={gateText} onRepair={vi.fn()} />)
    expect(within(rowOf('details_missing')).queryByRole('button')).not.toBeInTheDocument()
    expect(within(rowOf('template_invalid')).queryByRole('button')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '1 check passed' }))
    expect(within(rowOf('annexures')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows no repair link when the screen passes no callback', () => {
    renderChecks(gateOf([item('citations', 'block', ['List of dates, row 3'])]))
    expect(within(rowOf('citations')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('maps every blocking check that has a fixing screen to its tab and fold', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([
      item('revision_missing', 'block', ['Facts']),
      item('placeholder_left', 'block', ['Grounds, paragraph 1']),
      item('import_pending', 'block'),
      item('token_unknown', 'block', ['Grounds, paragraph 2']),
      item('dates_unconfirmed', 'block', ['1 date not confirmed']),
      item('annexures', 'block', ['an-1']),
      item('citations', 'block', ['List of dates, row 3']),
      item('sworn_basis', 'block', ['Facts']),
    ])} gateText={gateText} onRepair={onRepair} />)
    const fix = async (id: ExportGateItemId, name: string): Promise<void> => {
      await userEvent.click(within(rowOf(id)).getByRole('button', { name: `Fix this in ${name}` }))
    }
    await fix('revision_missing', 'Sections')
    await fix('placeholder_left', 'Sections')
    await fix('import_pending', 'Entry')
    await fix('token_unknown', 'Entry')
    await fix('dates_unconfirmed', 'Entry')
    await fix('annexures', 'Export')
    await fix('citations', 'Authorities')
    await fix('sworn_basis', 'Sections')
    // The Entry checks say which fold holds their fix, so the workspace can open it and put the focus there.
    expect(onRepair.mock.calls).toEqual([
      ['sections'], ['sections'],
      ['entry', 'import'], ['entry', 'parties'], ['entry', 'facts'],
      ['export'], ['authorities'], ['sections'],
    ])
  })

  it('names the target tab in Hindi with no English left', () => {
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? ''
    const tab = UI_CATALOGUE['workspace.tab.authorities']?.hi ?? ''
    renderHindi(<ExportChecks gate={gateOf([item('citations', 'block', ['List of dates, row 3'])])}
      gateText={gateText} onRepair={vi.fn()} />)
    expect(screen.getByRole('button', { name: fixIn.replace('{tab}', tab) })).toBeInTheDocument()
  })
})

describe('the layout note', () => {
  it('says in one sentence that the layout is not confirmed, and folds its settings', async () => {
    render(<ExportLayoutNote unconfirmed={['margins.topMm', 'body.fontFamily']} templateName="Made-up Bench Format"
      templateRevision={7} />)
    expect(screen.getByText(/has not been confirmed by an advocate yet/)).toBeInTheDocument()
    expect(screen.getByText(/Made-up Bench Format/)).toBeInTheDocument()
    expect(screen.getByText(/revision 7/)).toBeInTheDocument()
    // No internal setting name is on the screen before the button is pressed.
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
    const show = screen.getByRole('button', { name: 'Show the 2 layout settings' })
    expect(show).toHaveClass('btn-quiet')
    expect(show).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(show)
    expect(screen.getByText('margins.topMm')).toBeInTheDocument()
    expect(screen.getByText('body.fontFamily')).toBeInTheDocument()
    const hide = screen.getByRole('button', { name: 'Hide the layout settings' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(hide)
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
  })
})

describe('the Download of an export', () => {
  it('is the one primary button and calls back once', async () => {
    const onExport = vi.fn()
    render(<DownloadAction canExport busy={false} onExport={onExport} />)
    const button = screen.getByRole('button', { name: 'Download' })
    expect(button).toHaveClass('btn-primary')
    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-describedby')
    await userEvent.click(button)
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('says why it is off when a check blocks, in a line the button points at', () => {
    render(<DownloadAction canExport={false} busy={false} onExport={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Download' })
    expect(button).toBeDisabled()
    const reason = screen.getByText('Download is off until the blocked points above are cleared.')
    expect(button).toHaveAttribute('aria-describedby', reason.id)
    // The reason stands directly under the button.
    expect(button.nextElementSibling).toBe(reason)
  })

  it('says that the file is being made while it is busy', () => {
    render(<DownloadAction canExport busy onExport={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Download' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    const reason = screen.getByText('The file is being made. Download is off until it is ready.')
    expect(button).toHaveAttribute('aria-describedby', reason.id)
  })
})

describe('the paper control', () => {
  const options = [{ value: 'A4' as PaperSize, label: 'Sheet Alpha' }, { value: 'legal' as PaperSize, label: 'Sheet Beta' }]
  const renderPaper = (over: Partial<Parameters<typeof PaperField>[0]> = {}) =>
    render(<PaperField id="paper-field" label="Paper size" value="A4" options={options} onPaperSize={vi.fn()} {...over} />)

  it('shows the named sizes as they are when the file prints on one of them', () => {
    renderPaper()
    const select = screen.getByRole('combobox', { name: 'Paper size' })
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Sheet Alpha', 'Sheet Beta'])
    expect((select as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Sheet Alpha')
  })

  it('shows the size of the draft as the chosen one when the file really prints on a custom size', () => {
    renderPaper({ customPaper: { widthMm: 203, heightMm: 330 } })
    const select = screen.getByRole('combobox', { name: 'Paper size' }) as HTMLSelectElement
    expect(within(select).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['Own size: 203 x 330 mm', 'Sheet Alpha', 'Sheet Beta'])
    // What the reader sees is the paper the file prints on, not a named size beside it.
    expect(select.selectedOptions[0]?.textContent).toBe('Own size: 203 x 330 mm')
  })

  it('still calls back with a named size, and the own size goes once the draft prints on a named one', async () => {
    const onPaperSize = vi.fn()
    const { rerender } = render(<PaperField id="paper-field" label="Paper size" value="A4" options={options}
      customPaper={{ widthMm: 203, heightMm: 330 }} onPaperSize={onPaperSize} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Paper size' }), 'Sheet Beta')
    expect(onPaperSize).toHaveBeenCalledWith('legal')
    // Picking the own size again is not a choice the paper list can carry: nothing is called.
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Paper size' }),
      screen.getByRole('option', { name: 'Own size: 203 x 330 mm' }))
    expect(onPaperSize).toHaveBeenCalledTimes(1)
    rerender(<PaperField id="paper-field" label="Paper size" value="legal" options={options}
      customPaper={null} onPaperSize={onPaperSize} />)
    const select = screen.getByRole('combobox', { name: 'Paper size' })
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Sheet Alpha', 'Sheet Beta'])
    expect((select as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Sheet Beta')
  })
})
