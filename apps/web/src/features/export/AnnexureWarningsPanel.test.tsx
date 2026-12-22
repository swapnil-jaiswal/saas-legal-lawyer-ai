// S3A-5-PANEL. Fixed by this test: the panel is closed by default, so nothing saved and no existing browser test moves.
// A button "Show annexure warnings" opens it and "Hide annexure warnings" closes it again. One row per warning, in the
// words of this stream's own catalogue pair, each with "Dismiss for this draft"; a warning whose key is dismissed shows
// "Dismissed in this draft" and "Show again". The rules in force are listed by their plain name with On or Off, and
// "Open the settings for this court" asks for the settings screen. The details the advocate records are behind
// "Annexure details" and send one patch per change. Nothing here stops a download and no field holds a party name.
// Fails today: the stub renders nothing.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { annexureRulesWords } from '@arzi/core/i18n-areas/annexure_rules'
import { ANNEXURE_RULE_SPECS, defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRecord, AnnexureWarning } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'
import { AnnexureWarningsPanel } from './AnnexureWarningsPanel'
import type { AnnexureWarningsPanelProps } from './AnnexureWarningsPanel'

// The catalogue pair of this stream, read directly: the wiring piece is what merges it into the application catalogue.
const words = (lang: 'en' | 'hi'): T => (key, params = {}) => {
  const entry = annexureRulesWords[key]
  const text = entry?.[lang] ?? key
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}

// The key of a warning and the catalogue key of its line are built from their parts, so no key-shaped text is
// written into this public repository (the way selfCheck.test.ts builds one).
const k = (...parts: (string | number)[]): string => parts.join('|')
const w = (...parts: string[]): string => parts.join('.')

const duplicate: AnnexureWarning = { id: 'number_duplicate', kind: 'warn', key: k('number_duplicate', 'a2', 'made-up'),
  wordKey: w('annexure_rules', 'warn', 'number_duplicate'), params: { label: 'Made-up A-1', other: 'Made-up A-2' }, annexureId: 'a2' }
const notRecorded: AnnexureWarning = { id: 'pages_missing', kind: 'not_recorded', key: k('pages_missing', '-', ''),
  wordKey: w('annexure_rules', 'not_recorded', 'pages'), params: {}, annexureId: null }
const record = (over: Partial<AnnexureRecord> = {}): AnnexureRecord =>
  ({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [], ...over })
const props = (over: Partial<AnnexureWarningsPanelProps> = {}): AnnexureWarningsPanelProps => ({
  annexures: [{ id: 'a1', label: 'Made-up A-1' }, { id: 'a2', label: 'Made-up A-2' }],
  records: new Map([['a1', record()], ['a2', record()]]),
  warnings: [duplicate, notRecorded],
  dismissedKeys: [],
  settings: defaultAnnexureRuleSettings(),
  t: words('en'),
  onDismiss: vi.fn(),
  onRestore: vi.fn(),
  onRecord: vi.fn(),
  onOpenSettings: vi.fn(),
  ...over,
})
const open = async (over: Partial<AnnexureWarningsPanelProps> = {}) => {
  const all = props(over)
  render(<AnnexureWarningsPanel {...all} />)
  await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
  return all
}

describe('AnnexureWarningsPanel', () => {
  it('is closed by default, so a saved screen and an existing test do not move', () => {
    render(<AnnexureWarningsPanel {...props()} />)
    const toggle = screen.getByRole('button', { name: 'Show annexure warnings' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Made-up A-1 and Made-up A-2 carry the same number.')).not.toBeInTheDocument()
    expect(screen.queryByText('Checks that run')).not.toBeInTheDocument()
  })

  it('opens on the keyboard and closes again, and the words are this stream’s own', async () => {
    render(<AnnexureWarningsPanel {...props()} />)
    const toggle = screen.getByRole('button', { name: 'Show annexure warnings' })
    toggle.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Hide annexure warnings' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Made-up A-1 and Made-up A-2 carry the same number.')).toBeInTheDocument()
    expect(screen.getByText('No page numbers are recorded for any annexure in this draft.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hide annexure warnings' }))
    expect(screen.queryByText('Made-up A-1 and Made-up A-2 carry the same number.')).not.toBeInTheDocument()
  })

  it('dismisses one warning of this draft with its own key', async () => {
    const all = await open()
    const list = screen.getByRole('list', { name: 'Annexure warnings' })
    const row = within(list).getByText('Made-up A-1 and Made-up A-2 carry the same number.').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss for this draft' }))
    expect(all.onDismiss).toHaveBeenCalledWith('number_duplicate|a2|made-up')
    expect(all.onRestore).not.toHaveBeenCalled()
  })

  it('shows a dismissed warning again when the advocate restores it', async () => {
    const all = await open({ dismissedKeys: ['number_duplicate|a2|made-up'] })
    const list = screen.getByRole('list', { name: 'Annexure warnings' })
    const row = within(list).getByText('Made-up A-1 and Made-up A-2 carry the same number.').closest('li') as HTMLElement
    expect(within(row).getByText('Dismissed in this draft')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Show again' }))
    expect(all.onRestore).toHaveBeenCalledWith('number_duplicate|a2|made-up')
    expect(all.onDismiss).not.toHaveBeenCalled()
  })

  it('lists the rules in force by their plain name, on or off, and says where to change them', async () => {
    const all = await open({ settings: defaultAnnexureRuleSettings().map((r) => (r.id === 'order_of_mention' ? { ...r, enabled: false } : r)) })
    const list = screen.getByRole('list', { name: 'Checks that run' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(ANNEXURE_RULE_SPECS.length)
    const row = within(list).getByText('The order of the numbers is not the order of the list').closest('li') as HTMLElement
    expect(row).toHaveTextContent('Off')
    expect(within(list).getByText('Two annexures carry one number').closest('li')).toHaveTextContent('On')
    expect(screen.getByText('These defaults are not confirmed by a lawyer. Change them for this court in the settings.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Open the settings for this court' }))
    expect(all.onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('says there is nothing to warn about when the draft has no warning', async () => {
    await open({ warnings: [], dismissedKeys: [] })
    expect(screen.getByText('Nothing to warn about in this draft.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Annexure warnings' })).not.toBeInTheDocument()
  })

  it('records one detail at a time, behind its own closed group', async () => {
    const all = await open()
    const details = screen.getByText('Annexure details')
    expect(details.closest('details')).not.toHaveAttribute('open')
    await userEvent.click(details)
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    await userEvent.selectOptions(within(first).getByRole('combobox', { name: 'Language' }), 'Another language')
    expect(all.onRecord).toHaveBeenCalledWith('a1', { language: 'other' })
    await userEvent.click(within(first).getByRole('checkbox', { name: 'True copy marked' }))
    expect(all.onRecord).toHaveBeenCalledWith('a1', { trueCopy: true })
  })

  it('reads a page range and a list of pages the way the advocate writes them', async () => {
    const all = await open()
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    const pages = within(first).getByRole('textbox', { name: 'Pages, such as 12 to 14' })
    await userEvent.clear(pages)
    await userEvent.type(pages, '12 to 14')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledWith('a1', { pages: { from: 12, to: 14 } })
    const illegible = within(first).getByRole('textbox', { name: 'Illegible or missing pages, such as 3, 5' })
    await userEvent.type(illegible, '3, 5')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledWith('a1', { illegiblePages: [3, 5] })
  })

  it('clears the stored pages for a blank box, and keeps them and the typed text for a damaged one', async () => {
    const start = new Map([['a1', record({ pages: { from: 3, to: 4 } })], ['a2', record()]])
    const all = props({ records: start })
    let stored = start
    const view = render(<AnnexureWarningsPanel {...all} />)
    ;(all.onRecord as ReturnType<typeof vi.fn>).mockImplementation((id: string, patch: Partial<AnnexureRecord>) => {
      const next = new Map(stored)
      next.set(id, { ...(next.get(id) ?? record()), ...patch })
      stored = next
      view.rerender(<AnnexureWarningsPanel {...all} records={stored} />)
    })
    await userEvent.click(screen.getByRole('button', { name: 'Show annexure warnings' }))
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    const pages = within(first).getByRole('textbox', { name: 'Pages, such as 12 to 14' })
    expect(pages).toHaveValue('3 to 4')
    await userEvent.clear(pages)
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledTimes(1)
    expect(all.onRecord).toHaveBeenNthCalledWith(1, 'a1', { pages: null })
    expect(stored.get('a1')?.pages).toBeNull()
    await userEvent.type(pages, 'blah')
    await userEvent.tab()
    // A damaged value is not written: no second call, the stored pages stay as they were and the box keeps 'blah'.
    expect(all.onRecord).toHaveBeenCalledTimes(1)
    expect(stored.get('a1')?.pages).toBeNull()
    expect(pages).toHaveValue('blah')
  })

  it('keeps the recorded pages when the box is left without typing', async () => {
    const all = await open({ records: new Map([['a1', record({ pages: { from: 12, to: 14 } })], ['a2', record()]]) })
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    const pages = within(first).getByRole('textbox', { name: 'Pages, such as 12 to 14' })
    expect(pages).toHaveValue('12 to 14')
    await userEvent.click(pages)
    await userEvent.tab()
    expect(all.onRecord).not.toHaveBeenCalled()
  })

  it('clears the recorded pages when the box is emptied for real', async () => {
    const all = await open({ records: new Map([['a1', record({ pages: { from: 12, to: 14 } })], ['a2', record()]]) })
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    const pages = within(first).getByRole('textbox', { name: 'Pages, such as 12 to 14' })
    await userEvent.clear(pages)
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledWith('a1', { pages: null })
  })

  it('reads Devanagari digits in the illegible pages box, alone or mixed with Latin ones', async () => {
    const all = await open({ records: new Map([['a1', record({ illegiblePages: [3, 5] })], ['a2', record()]]) })
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    const illegible = within(first).getByRole('textbox', { name: 'Illegible or missing pages, such as 3, 5' })
    expect(illegible).toHaveValue('3, 5')
    await userEvent.clear(illegible)
    await userEvent.type(illegible, '३, ५')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledTimes(1)
    expect(all.onRecord).toHaveBeenNthCalledWith(1, 'a1', { illegiblePages: [3, 5] })
    await userEvent.clear(illegible)
    await userEvent.type(illegible, '3, ५')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledTimes(2)
    expect(all.onRecord).toHaveBeenNthCalledWith(2, 'a1', { illegiblePages: [3, 5] })
  })

  it('keeps the stored pages and the box text for a reversed range', async () => {
    const all = await open({ records: new Map([['a1', record({ pages: { from: 3, to: 4 } })], ['a2', record()]]) })
    await userEvent.click(screen.getByText('Annexure details'))
    const group = within(screen.getByRole('group', { name: 'Annexure details' }))
    const first = group.getAllByRole('row')[1] as HTMLElement
    const pages = within(first).getByRole('textbox', { name: 'Pages, such as 12 to 14' })
    expect(pages).toHaveValue('3 to 4')
    // A reversed range is no range the record can keep, like any other damaged value: the stored pages stay and the
    // box keeps showing what the advocate typed.
    await userEvent.clear(pages)
    await userEvent.type(pages, '12 to 4')
    await userEvent.tab()
    expect(all.onRecord).not.toHaveBeenCalled()
    expect(pages).toHaveValue('12 to 4')
    await userEvent.clear(pages)
    await userEvent.type(pages, '12-4')
    await userEvent.tab()
    expect(all.onRecord).not.toHaveBeenCalled()
    expect(pages).toHaveValue('12-4')
  })
})
