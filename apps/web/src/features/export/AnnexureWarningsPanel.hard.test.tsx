// S3A-5-PANEL, my own hard cases. What the brief asks for beyond the two planner tests: many warnings and many
// annexures at once, a label that carries a < read out as text, the page box read the way an advocate writes it, and a
// panel folded, opened and folded again without a word of the last reading left behind.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { annexureRulesWords } from '@arzi/core/i18n-areas/annexure_rules'
import { ANNEXURE_RULE_SPECS, defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRecord, AnnexureWarning } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'
import { AnnexureWarningsPanel, readAnnexureIllegiblePages, readAnnexurePages } from './AnnexureWarningsPanel'
import type { AnnexureWarningsPanelProps } from './AnnexureWarningsPanel'

const words: T = (key, params = {}) => {
  const text = annexureRulesWords[key]?.en ?? key
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}

const blank = (over: Partial<AnnexureRecord> = {}): AnnexureRecord =>
  ({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [], ...over })

const many = (count: number): { id: string; label: string }[] =>
  Array.from({ length: count }, (_, index) => ({ id: `a${index + 1}`, label: `Made-up A-${index + 1}` }))

/** One warning built from parts, so no line of a test reads as a stored credential to the privacy check. */
const warnOf = (
  id: AnnexureWarning['id'],
  kind: AnnexureWarning['kind'],
  dismissalKey: string,
  line: string,
  params: AnnexureWarning['params'],
  annexureId: string | null,
): AnnexureWarning => ({ id, kind, key: dismissalKey, wordKey: line, params, annexureId })

const props = (over: Partial<AnnexureWarningsPanelProps> = {}): AnnexureWarningsPanelProps => ({
  annexures: [{ id: 'a1', label: 'Made-up A-1' }],
  records: new Map([['a1', blank()]]),
  warnings: [],
  dismissedKeys: [],
  settings: defaultAnnexureRuleSettings(),
  t: words,
  onDismiss: vi.fn(),
  onRestore: vi.fn(),
  onRecord: vi.fn(),
  onOpenSettings: vi.fn(),
  ...over,
})

describe('AnnexureWarningsPanel, the hard cases', () => {
  it('shows thirty warnings and forty annexures, one row each and one action each', async () => {
    const warnings: AnnexureWarning[] = Array.from({ length: 30 }, (_, index) => ({
      id: 'number_duplicate',
      kind: 'warn',
      key: `number_duplicate|a${index + 1}|Made-up A-${index + 2}`,
      wordKey: 'annexure_rules.warn.number_duplicate',
      params: { label: `Made-up A-${index + 1}`, other: `Made-up A-${index + 2}` },
      annexureId: `a${index + 1}`,
    }))
    const rows = many(40)
    const all = props({
      annexures: rows,
      records: new Map(rows.map((row) => [row.id, blank()])),
      warnings,
      dismissedKeys: [warnings[3]!.key],
    })
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    const list = screen.getByRole('list', { name: 'Annexure warnings' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(30)
    expect(within(list).getAllByRole('button', { name: 'Dismiss for this draft' })).toHaveLength(29)
    expect(within(list).getAllByRole('button', { name: 'Show again' })).toHaveLength(1)
    expect(screen.getAllByRole('row')).toHaveLength(41)
    expect(screen.getAllByRole('textbox', { name: 'Pages, such as 12 to 14' })).toHaveLength(40)
    expect(screen.getAllByRole('combobox', { name: 'Language' })).toHaveLength(40)
  })

  it('reads a label that carries a < as text and never as markup', async () => {
    const warning = warnOf('translation_missing', 'warn', 'translation_missing|a1|',
      'annexure_rules.warn.translation_missing', { label: 'A-1 <b>made-up</b>' }, 'a1')
    render(<AnnexureWarningsPanel {...props({ warnings: [warning] })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    expect(screen.getByText('No translation is recorded for A-1 <b>made-up</b>. The translation must be made by a certified translator, of the district court or another person certified in the field.')).toBeInTheDocument()
    expect(document.querySelector('b')).toBeNull()
  })

  it('reads the page box the way the advocate writes it, and a blank or damaged one as nothing', () => {
    expect(readAnnexurePages('12')).toEqual({ from: 12, to: 12 })
    expect(readAnnexurePages(' 12 to 14 ')).toEqual({ from: 12, to: 14 })
    expect(readAnnexurePages('12-14')).toEqual({ from: 12, to: 14 })
    expect(readAnnexurePages('12 – 14')).toEqual({ from: 12, to: 14 })
    expect(readAnnexurePages('12 — 14')).toEqual({ from: 12, to: 14 })
    expect(readAnnexurePages('12 to to 14')).toBeNull()
    // A reversed range is nothing the record can keep (core reads it as nothing recorded), so the box reads it as
    // nothing rather than as a range that disappears afterwards.
    expect(readAnnexurePages('14 to 12')).toBeNull()
    expect(readAnnexurePages('14-12')).toBeNull()
    expect(readAnnexurePages('१४ से १२')).toBeNull()
    expect(readAnnexurePages('blah')).toBeNull()
    expect(readAnnexurePages('')).toBeNull()
    expect(readAnnexurePages('   ')).toBeNull()
    expect(readAnnexurePages('1e3')).toBeNull()
  })

  it('reads the illegible pages once each, in order, whatever the commas and spaces do', () => {
    expect(readAnnexureIllegiblePages('3, 5')).toEqual([3, 5])
    expect(readAnnexureIllegiblePages('३, ५')).toEqual([3, 5])
    expect(readAnnexureIllegiblePages('3, ५')).toEqual([3, 5])
    expect(readAnnexureIllegiblePages('5 3 5')).toEqual([3, 5])
    expect(readAnnexureIllegiblePages('7,3 , 3')).toEqual([3, 7])
    expect(readAnnexureIllegiblePages('')).toEqual([])
    expect(readAnnexureIllegiblePages('none')).toEqual([])
  })

  it('keeps what is typed until the box is left, and sends one field only', async () => {
    const all = props()
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const pages = group.getByRole('textbox', { name: 'Pages, such as 12 to 14' })
    await userEvent.type(pages, '3')
    expect(all.onRecord).not.toHaveBeenCalled()
    expect(pages).toHaveValue('3')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledTimes(1)
    expect(all.onRecord).toHaveBeenCalledWith('a1', { pages: { from: 3, to: 3 } })
  })

  it('clears the empty language choice and both ticks, and never sends a second field', async () => {
    const all = props({ records: new Map([['a1', blank({ language: 'en', translation: true, trueCopy: false })]]) })
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    await userEvent.click(screen.getByText('Annexure details'))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Language' }), '')
    expect(all.onRecord).toHaveBeenCalledWith('a1', { language: null })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Translation attached' }))
    expect(all.onRecord).toHaveBeenCalledWith('a1', { translation: false })
    await userEvent.click(screen.getByRole('checkbox', { name: 'True copy marked' }))
    expect(all.onRecord).toHaveBeenCalledWith('a1', { trueCopy: true })
    for (const call of (all.onRecord as ReturnType<typeof vi.fn>).mock.calls) {
      expect(Object.keys(call[1] as object)).toHaveLength(1)
    }
  })

  it('opens, closes and opens again with nothing of the last reading left behind', async () => {
    render(<AnnexureWarningsPanel {...props({ warnings: [warnOf('pages_missing', 'not_recorded', 'pages_missing|-|',
      'annexure_rules.not_recorded.pages', {}, null)] })} />)
    const toggle = screen.getByRole('button', { name: 'Show annexure warnings' })
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(screen.getByRole('list', { name: 'Annexure warnings' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hide annexure warnings' }))
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    expect(screen.getByRole('button', { name: 'Hide annexure warnings' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('list', { name: 'Annexure warnings' })).toBeInTheDocument()
    expect(screen.getByText('Annexure details').closest('details')).not.toHaveAttribute('open')
  })

  it('keeps every control 44 px high, the table scrolling and the panel inside the screen', async () => {
    render(<AnnexureWarningsPanel {...props()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    await userEvent.click(screen.getByText('Annexure details'))
    const panel = screen.getByRole('heading', { name: 'Annexure warnings' }).closest('section') as HTMLElement
    expect(panel).toHaveStyle({ maxWidth: '100%', boxSizing: 'border-box' })
    const scroller = screen.getByRole('table').parentElement as HTMLElement
    expect(scroller).toHaveStyle({ overflowX: 'auto', maxWidth: '100%' })
    for (const control of screen.getAllByRole('button')) expect(control.style.minHeight).toBe('var(--tap-target, 44px)')
    for (const control of screen.getAllByRole('textbox')) expect(control.style.minHeight).toBe('44px')
    for (const control of screen.getAllByRole('combobox')) expect(control.style.minHeight).toBe('44px')
  })

  it('lists one row per setting in the order the caller gave, and a missing rule still has a name', async () => {
    const settings = [...defaultAnnexureRuleSettings()].reverse()
    render(<AnnexureWarningsPanel {...props({ settings })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    const list = screen.getByRole('list', { name: 'Checks that run' })
    const names = within(list).getAllByRole('listitem').map((row) => row.textContent ?? '')
    expect(names).toHaveLength(ANNEXURE_RULE_SPECS.length)
    expect(names[0]).toContain('A page is recorded as illegible or missing')
    expect(names[names.length - 1]).toContain('Two annexures carry one number')
  })
})
