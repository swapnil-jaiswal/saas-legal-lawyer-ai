// S3A-6-SETTINGS. Fixed by this test: the settings for a court list every rule by its plain name with a checkbox, the
// one rule that takes a value gets a number box, Save sends all nine rules in order, "Back to the standard values"
// asks for the reset, and the not-confirmed note is on the screen. The name of the court is data and is inserted as
// written. Fails today: the file does not exist.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { annexureRulesWords } from '@arzi/core/i18n-areas/annexure_rules'
import { ANNEXURE_RULE_SPECS, defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'
import { AnnexureRuleSettings } from './AnnexureRuleSettings'
import type { AnnexureRuleSettingsProps } from './AnnexureRuleSettings'

const words = (lang: 'en' | 'hi'): T => (key, params = {}) => {
  const entry = annexureRulesWords[key]
  const text = entry?.[lang] ?? key
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}
const props = (over: Partial<AnnexureRuleSettingsProps> = {}): AnnexureRuleSettingsProps => ({
  courtName: 'Made-up Court',
  settings: defaultAnnexureRuleSettings(),
  t: words('en'),
  onSave: vi.fn(),
  onReset: vi.fn(),
  ...over,
})

describe('AnnexureRuleSettings', () => {
  it('lists every rule with its plain name and its switch', () => {
    render(<AnnexureRuleSettings {...props()} />)
    const list = screen.getByRole('list', { name: 'Checks for Made-up Court' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(ANNEXURE_RULE_SPECS.length)
    expect(within(list).getAllByRole('checkbox')).toHaveLength(ANNEXURE_RULE_SPECS.length)
    for (const rule of ANNEXURE_RULE_SPECS) expect(within(list).getByRole('checkbox', { name: words('en')(rule.wordKey) })).toBeChecked()
    expect(screen.getByText(/not confirmed by a lawyer/)).toBeInTheDocument()
  })

  it('gives a number box to the one rule that takes a value, and to no other', () => {
    render(<AnnexureRuleSettings {...props()} />)
    const list = screen.getByRole('list', { name: 'Checks for Made-up Court' })
    expect(within(list).getAllByRole('spinbutton')).toHaveLength(1)
    expect(within(list).getByRole('spinbutton', { name: 'Missing numbers allowed' })).toHaveValue(0)
  })

  it('saves every rule in order, with the change the advocate made', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    const list = screen.getByRole('list', { name: 'Checks for Made-up Court' })
    await userEvent.click(within(list).getByRole('checkbox', { name: 'The order of the numbers is not the order of the list' }))
    await userEvent.clear(within(list).getByRole('spinbutton'))
    await userEvent.type(within(list).getByRole('spinbutton'), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Save these checks' }))
    const saved = vi.mocked(all.onSave).mock.calls[0]?.[0] ?? []
    expect(saved.map((rule) => rule.id)).toEqual(ANNEXURE_RULE_SPECS.map((rule) => rule.id))
    expect(saved.find((rule) => rule.id === 'order_of_mention')?.enabled).toBe(false)
    expect(saved.find((rule) => rule.id === 'number_skipped')?.value).toBe(2)
  })

  it('refuses a value outside the rule its limits and keeps the last good one', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    const list = screen.getByRole('list', { name: 'Checks for Made-up Court' })
    await userEvent.clear(within(list).getByRole('spinbutton'))
    await userEvent.type(within(list).getByRole('spinbutton'), '99')
    await userEvent.click(screen.getByRole('button', { name: 'Save these checks' }))
    expect(all.onSave).not.toHaveBeenCalled()
    expect(screen.getByText('A missing numbers allowed value is out of range.')).toBeInTheDocument()
  })

  it('asks for the standard values back', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'Back to the standard values' }))
    expect(all.onReset).toHaveBeenCalledTimes(1)
  })

  it('is a form: enter does not submit anything by itself', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    const box = within(screen.getByRole('list', { name: 'Checks for Made-up Court' })).getByRole('spinbutton')
    box.focus()
    await userEvent.keyboard('{Enter}')
    expect(all.onSave).not.toHaveBeenCalled()
  })
})
