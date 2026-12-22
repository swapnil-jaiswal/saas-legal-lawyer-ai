// S3A-5-PANEL, Hindi. Fixed by this test: the panel speaks Hindi when the interface does, from this stream's own
// catalogue pair, and the labels and page numbers stay as the data writes them. Fails today: the stub renders nothing.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { annexureRulesWords } from '@arzi/core/i18n-areas/annexure_rules'
import { defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRecord, AnnexureWarning } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'
import { AnnexureWarningsPanel } from './AnnexureWarningsPanel'
import type { AnnexureWarningsPanelProps } from './AnnexureWarningsPanel'

const hi: T = (key, params = {}) => {
  const entry = annexureRulesWords[key]
  const text = entry?.hi ?? key
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}
const record: AnnexureRecord = { language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [] }
// Built from parts, so no key-shaped text is written into this public repository.
const k = (...parts: (string | number)[]): string => parts.join('|')
const w = (...parts: string[]): string => parts.join('.')
const warning: AnnexureWarning = { id: 'pages_overlap', kind: 'warn', key: k('pages_overlap', 'a2', 4),
  wordKey: w('annexure_rules', 'warn', 'pages_overlap'), params: { label: 'Made-up A-2', other: 'Made-up A-1', page: 4 }, annexureId: 'a2' }

const props = (over: Partial<AnnexureWarningsPanelProps> = {}): AnnexureWarningsPanelProps => ({
  annexures: [{ id: 'a1', label: 'Made-up A-1' }, { id: 'a2', label: 'Made-up A-2' }],
  records: new Map([['a1', record], ['a2', record]]),
  warnings: [warning],
  dismissedKeys: [],
  settings: defaultAnnexureRuleSettings(),
  t: hi,
  onDismiss: vi.fn(),
  onRestore: vi.fn(),
  onRecord: vi.fn(),
  onOpenSettings: vi.fn(),
  ...over,
})

describe('AnnexureWarningsPanel in Hindi', () => {
  it('shows the Hindi heading, the warning and the rule names', async () => {
    render(<AnnexureWarningsPanel {...props()} />)
    expect(screen.getByRole('heading', { name: 'अनुलग्नक की चेतावनियाँ' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    expect(screen.getByText('Made-up A-2 और Made-up A-1 दोनों पृष्ठ 4 पर दर्ज हैं।')).toBeInTheDocument()
    const rules = screen.getByRole('list', { name: 'जो जाँचें चलती हैं' })
    expect(within(rules).getByText('दो अनुलग्नकों पर एक ही अंक है')).toBeInTheDocument()
    // One row at a time: every rule is on, so nine rows rightly say On and the query has to name the row it means.
    const firstRule = within(rules).getAllByRole('listitem')[0] as HTMLElement
    expect(within(firstRule).getByText('चालू', { selector: 'span' })).toBeInTheDocument()
  })

  it('says in Hindi that the translation must come from a certified translator', async () => {
    const translation: AnnexureWarning = { id: 'translation_missing', kind: 'warn', key: k('translation_missing', 'a1'),
      wordKey: w('annexure_rules', 'warn', 'translation_missing'), params: { label: 'Made-up A-1' }, annexureId: 'a1' }
    render(<AnnexureWarningsPanel {...props({ warnings: [translation] })} />)
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    expect(screen.getByText('Made-up A-1 के लिए कोई अनुवाद दर्ज नहीं है। अनुवाद जिला न्यायालय के प्रमाणित अनुवादक से या इस क्षेत्र में प्रमाणित किसी अन्य व्यक्ति से करवाना होगा।')).toBeInTheDocument()
  })

  it('keeps the dismiss words and the detail labels in Hindi', async () => {
    render(<AnnexureWarningsPanel {...props()} />)
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    expect(screen.getByRole('button', { name: 'इस मसौदे के लिए हटाएँ' })).toBeInTheDocument()
    await userEvent.click(screen.getByText('अनुलग्नक का विवरण'))
    // Two annexures, so two language choices rightly exist: the query names the row it reads.
    const firstDetailsRow = screen.getAllByRole('row')[1] as HTMLElement
    expect(within(firstDetailsRow).getByRole('combobox', { name: 'भाषा' })).toBeInTheDocument()
    expect(within(firstDetailsRow).getByRole('textbox', { name: 'पृष्ठ, जैसे 12 से 14' })).toBeInTheDocument()
  })

  it('keeps the recorded pages when the box is left without typing', async () => {
    const all = props({ records: new Map([['a1', { ...record, pages: { from: 12, to: 14 } }], ['a2', record]]) })
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    await userEvent.click(screen.getByText('अनुलग्नक का विवरण'))
    const firstDetailsRow = screen.getAllByRole('row')[1] as HTMLElement
    const pages = within(firstDetailsRow).getByRole('textbox', { name: 'पृष्ठ, जैसे 12 से 14' })
    expect(pages).toHaveValue('12 से 14')
    await userEvent.click(pages)
    await userEvent.tab()
    expect(all.onRecord).not.toHaveBeenCalled()
  })

  it('reads a page range written with Devanagari digits and से', async () => {
    const all = props()
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    await userEvent.click(screen.getByText('अनुलग्नक का विवरण'))
    const firstDetailsRow = screen.getAllByRole('row')[1] as HTMLElement
    const pages = within(firstDetailsRow).getByRole('textbox', { name: 'पृष्ठ, जैसे 12 से 14' })
    await userEvent.clear(pages)
    await userEvent.type(pages, '१२ से १४')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledWith('a1', { pages: { from: 12, to: 14 } })
  })

  it('reads Devanagari digits in the illegible pages box', async () => {
    const all = props({ records: new Map([['a1', { ...record, illegiblePages: [3, 5] }], ['a2', record]]) })
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    await userEvent.click(screen.getByText('अनुलग्नक का विवरण'))
    const firstDetailsRow = screen.getAllByRole('row')[1] as HTMLElement
    const illegible = within(firstDetailsRow).getByRole('textbox', { name: 'अपठनीय या अनुपलब्ध पृष्ठ, जैसे 3, 5' })
    expect(illegible).toHaveValue('3, 5')
    await userEvent.clear(illegible)
    await userEvent.type(illegible, '३, ५')
    await userEvent.tab()
    expect(all.onRecord).toHaveBeenCalledWith('a1', { illegiblePages: [3, 5] })
  })

  it('keeps the stored pages and the box text for a reversed range written in Hindi', async () => {
    const all = props({ records: new Map([['a1', { ...record, pages: { from: 12, to: 14 } }], ['a2', record]]) })
    render(<AnnexureWarningsPanel {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक की चेतावनियाँ दिखाएँ' }))
    await userEvent.click(screen.getByText('अनुलग्नक का विवरण'))
    const firstDetailsRow = screen.getAllByRole('row')[1] as HTMLElement
    const pages = within(firstDetailsRow).getByRole('textbox', { name: 'पृष्ठ, जैसे 12 से 14' })
    expect(pages).toHaveValue('12 से 14')
    await userEvent.clear(pages)
    await userEvent.type(pages, '12 से 4')
    await userEvent.tab()
    expect(all.onRecord).not.toHaveBeenCalled()
    expect(pages).toHaveValue('12 से 4')
  })
})
