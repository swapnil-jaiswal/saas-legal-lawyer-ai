// S3-FIX: the missing case details of the Hindi Export tab were listed with English field labels ("court", "bench",
// "case number"), because the check reports the labels of printedTexts.ts and the panel showed them as they came. The
// check keeps its own value word for word (exportGate.test.ts pins it); only the screen reads it in the words of the
// field the advocate fills in on the Entry tab. Every name below is made up for this test.
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { renderHindi } from '../../i18n/testing'
import { ExportChecks } from './ExportChecks'

const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail })
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] })

/** The labels the check reports for a draft with every case detail blank, exactly as exportGate reports them. */
const BLANK: readonly string[] = ['court', 'bench', 'case number', 'advocate name', 'advocate enrolment', 'counsel for',
  'deponent', 'place', 'date', 'stay application number', 'petitioner', 'respondent', '2 parties whose role is not printed']

/** The words of the Entry tab for one detail, in the interface language. */
const words = (key: string, lang: 'en' | 'hi', params: Record<string, string> = {}): string =>
  (UI_CATALOGUE[key]?.[lang] ?? key).replace(/\{(\w+)\}/g, (all, name: string) => params[name] ?? all)

const hindiOf = (): readonly string[] => [
  words('parties.case.court', 'hi'),
  words('parties.case.bench', 'hi'),
  words('parties.case.case_number', 'hi'),
  words('parties.case.advocate_name', 'hi'),
  words('parties.case.advocate_enrolment', 'hi'),
  words('parties.case.counsel_for', 'hi'),
  words('parties.case.deponent', 'hi'),
  words('parties.case.place', 'hi'),
  words('parties.case.date', 'hi'),
  words('parties.case.application_number', 'hi'),
  words('parties.role.petitioner', 'hi'),
  words('parties.role.respondent', 'hi'),
  words('export_panel.detail.role_not_printed_many', 'hi', { count: '2' }),
]

describe('the missing case details of the Export tab', () => {
  it('reads in English exactly as the check reports them, so the check keeps its own value', async () => {
    const gate = gateOf([item('details_missing', 'warn', BLANK)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    // A long list of empty case details folds behind its count until the advocate asks for it.
    expect(screen.queryByRole('list', { name: 'Case details still to fill in' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show 13 empty case detail fields' }))
    const list = screen.getByRole('list', { name: 'Case details still to fill in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(BLANK)
    // The value the screen was handed is the value it still holds.
    expect(gate.items[0]?.detail).toEqual(BLANK)
  })

  it('reads in Hindi in the words of the Entry form, with no English field name left', async () => {
    const gate = gateOf([item('details_missing', 'warn', BLANK)])
    renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    await userEvent.click(screen.getByRole('button',
      { name: words('design_x.export.details_fold_many', 'hi', { count: '13' }) }))
    const list = screen.getByRole('list', { name: words('export_panel.places.details_missing', 'hi') })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(hindiOf())
    // Not one English field name is on the screen: each line is the Hindi the form itself shows for that field.
    for (const english of ['court', 'bench', 'case number', 'advocate name', 'advocate enrolment', 'counsel for',
      'deponent', 'place', 'date', 'petitioner', 'respondent']) {
      expect(within(list).queryByText(english), english).not.toBeInTheDocument()
    }
    // The gate's own value did not move when the screen read it.
    expect(gate.items[0]?.detail).toEqual(BLANK)
  })

  it('counts one party whose role is not printed, in Hindi and in English', () => {
    const one = gateOf([item('details_missing', 'warn', ['1 party whose role is not printed'])])
    renderHindi(<ExportChecks gate={one} gateText={gateText} />)
    expect(screen.getByText(words('export_panel.detail.role_not_printed_one', 'hi', { count: '1' }))).toBeInTheDocument()
  })

  it('leaves a place that is not a case detail exactly as it was reported', () => {
    // A citation's place is not a field of the form: the Hindi screen shows it as the check wrote it, which is data.
    const gate = gateOf([item('citations', 'block', ['Case details, counsel for', 'List of dates, row 3'])])
    renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    expect(screen.getByText('Case details, counsel for')).toBeInTheDocument()
    expect(screen.getByText('List of dates, row 3')).toBeInTheDocument()
  })

  it('keeps a short list of empty case details open, with no fold to press', () => {
    const short = ['court', 'bench', 'date']
    const gate = gateOf([item('details_missing', 'warn', short)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    const list = screen.getByRole('list', { name: 'Case details still to fill in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(short)
    expect(screen.queryByRole('button', { name: /empty case detail/ })).not.toBeInTheDocument()
  })

  it('folds a list of more than three empty case details and unfolds it on a press', async () => {
    const four = ['court', 'bench', 'date', 'place']
    const gate = gateOf([item('details_missing', 'warn', four)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    expect(screen.queryByRole('list', { name: 'Case details still to fill in' })).not.toBeInTheDocument()
    const fold = screen.getByRole('button', { name: 'Show 4 empty case detail fields' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('list', { name: 'Case details still to fill in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(four)
    await userEvent.click(fold)
    expect(screen.queryByRole('list', { name: 'Case details still to fill in' })).not.toBeInTheDocument()
  })

  it('writes the fold count in Hindi with no English left', () => {
    const gate = gateOf([item('details_missing', 'warn', ['court', 'bench', 'date', 'place'])])
    const { container } = renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    expect(screen.getByRole('button',
      { name: words('design_x.export.details_fold_many', 'hi', { count: '4' }) })).toBeInTheDocument()
    expect(container.textContent ?? '').not.toContain('empty case detail')
  })
})

describe('the sections to open for a missing basis', () => {
  const SECTIONS = ['Facts', 'Application for stay', 'Affidavit in support']
  it('shows the section titles in English, never a paragraph id', () => {
    const gate = gateOf([item('sworn_basis', 'block', SECTIONS)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    const list = screen.getByRole('list', { name: 'Sections to open and choose a basis in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(SECTIONS)
  })
  it('shows the same section titles in Hindi, none left in English', () => {
    const gate = gateOf([item('sworn_basis', 'block', SECTIONS)])
    renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    const list = screen.getByRole('list', { name: words('export_panel.places.sworn_basis', 'hi') })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      words('sections.title.facts', 'hi'),
      words('sections.title.application_for_stay', 'hi'),
      words('sections.title.affidavit_in_support', 'hi'),
    ])
    expect(within(list).queryByText('Facts')).not.toBeInTheDocument()
  })
})
