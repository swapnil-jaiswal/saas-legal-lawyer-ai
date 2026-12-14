// S3-FIX, the tester's third note: the settings screen kept its rows from the settings it was handed, so a court that
// changed while the screen stayed open would show one court's switches under another court's heading and save them
// there. The screen reads its rows again when the settings of the court in force change, and never takes away a change
// the advocate made while the caller hands back the same settings. Every court name below is made up.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { annexureRulesWords } from '@arzi/core/i18n-areas/annexure_rules'
import { defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRuleSetting } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'
import { AnnexureRuleSettings } from './AnnexureRuleSettings'
import type { AnnexureRuleSettingsProps } from './AnnexureRuleSettings'

const words: T = (key, params = {}) => {
  const entry = annexureRulesWords[key]
  const text = entry?.en ?? key
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}
const ORDER_RULE = words('annexure_rules.rule.order_of_mention')
const settingsWith = (over: Partial<AnnexureRuleSetting>): AnnexureRuleSetting[] =>
  defaultAnnexureRuleSettings().map((setting) => (setting.id === 'order_of_mention' ? { ...setting, ...over } : setting))
const props = (over: Partial<AnnexureRuleSettingsProps> = {}): AnnexureRuleSettingsProps => ({
  courtName: 'Made-up Court Alpha',
  settings: defaultAnnexureRuleSettings(),
  t: words,
  onSave: vi.fn(),
  onReset: vi.fn(),
  ...over,
})

describe('the settings of one court while another court is chosen', () => {
  it('reads the switches of the court in force again when the court changes under the open screen', () => {
    const off = settingsWith({ enabled: false })
    const { rerender } = render(<AnnexureRuleSettings {...props({ settings: off })} />)
    const alpha = () => screen.getByRole('list', { name: 'Checks for Made-up Court Alpha' })
    expect(within(alpha()).getByRole('checkbox', { name: ORDER_RULE })).not.toBeChecked()

    rerender(<AnnexureRuleSettings {...props({ courtName: 'Made-up Court Beta', settings: defaultAnnexureRuleSettings() })} />)
    // The heading and the rows now say the same court: Beta's rule is on, and nothing of Alpha's set is left in sight.
    const beta = screen.getByRole('list', { name: 'Checks for Made-up Court Beta' })
    expect(within(beta).getByRole('checkbox', { name: ORDER_RULE })).toBeChecked()
    expect(screen.queryByRole('list', { name: 'Checks for Made-up Court Alpha' })).not.toBeInTheDocument()
  })

  it('saves the switches of the court the heading names, after the change', async () => {
    const onSave = vi.fn()
    const { rerender } = render(<AnnexureRuleSettings {...props({ onSave })} />)
    rerender(<AnnexureRuleSettings {...props({ courtName: 'Made-up Court Beta', settings: settingsWith({ enabled: false }), onSave })} />)
    expect(screen.getByRole('list', { name: 'Checks for Made-up Court Beta' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save these checks' }))
    const saved: readonly AnnexureRuleSetting[] = vi.mocked(onSave).mock.calls[0]?.[0] ?? []
    expect(saved.find((rule: AnnexureRuleSetting) => rule.id === 'order_of_mention')?.enabled).toBe(false)
  })

  it('keeps a change the advocate made while the caller hands the same settings back', async () => {
    // A caller that rebuilds the array on every render hands back the same content: that must never wipe a tick.
    const first = props()
    const { rerender } = render(<AnnexureRuleSettings {...first} />)
    const list = () => screen.getByRole('list', { name: 'Checks for Made-up Court Alpha' })
    await userEvent.click(within(list()).getByRole('checkbox', { name: ORDER_RULE }))
    expect(within(list()).getByRole('checkbox', { name: ORDER_RULE })).not.toBeChecked()
    rerender(<AnnexureRuleSettings {...props()} />)
    expect(within(list()).getByRole('checkbox', { name: ORDER_RULE })).not.toBeChecked()
  })
})
