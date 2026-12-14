// S3A-6-SETTINGS, own tests. The planner's test builds `t` from annexureRulesWords alone, and the six settings keys
// live in annexure_rule_settings.ts (annexure_rules.ts has another owner this night), so that file is red until the
// wiring piece merges the six keys into the catalogue the screens read. This file does the merge by hand and then runs
// the planner's six checks and the hard cases the brief names: a set that names a rule twice or misses one, 0, '', -1
// and 2.5, a long court name and one with a "<" in it, Save pressed twice, and the line that must not stay after a good
// save.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { annexureRulesWords } from '@arzi/core/i18n-areas/annexure_rules'
import { annexureRuleSettingsWords } from '@arzi/core/i18n-areas/annexure_rule_settings'
import { ANNEXURE_RULE_SPECS, defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRuleSetting } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'
import { AnnexureRuleSettings } from './AnnexureRuleSettings'
import type { AnnexureRuleSettingsProps } from './AnnexureRuleSettings'

// The catalogue the wiring piece will hand the screens: the stream's words and the settings' words in one.
const catalogue = { ...annexureRulesWords, ...annexureRuleSettingsWords }
const words = (lang: 'en' | 'hi'): T => (key, params = {}) => {
  const entry = catalogue[key]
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

const list = (name = 'Checks for Made-up Court'): HTMLElement => screen.getByRole('list', { name })
const box = (): HTMLElement => within(list()).getByRole('spinbutton')
const save = async (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'Save these checks' }))
const outOfRange = 'A missing numbers allowed value is out of range.'

describe('the six keys of the settings screen', () => {
  it('has every key in both languages, with Hindi that is not the English', () => {
    const keys = [
      'annexure_rules.settings.heading',
      'annexure_rules.settings.value',
      'annexure_rules.settings.save',
      'annexure_rules.settings.reset',
      'annexure_rules.settings.note',
      'annexure_rules.settings.value_out_of_range',
    ]
    expect(Object.keys(annexureRuleSettingsWords).sort()).toEqual([...keys].sort())
    for (const key of keys) {
      // A key that is not there reads as two empty strings, so the length checks below catch it too.
      const entry = annexureRuleSettingsWords[key] ?? { en: '', hi: '' }
      expect(entry.en.length).toBeGreaterThan(0)
      expect(entry.hi.length).toBeGreaterThan(0)
      expect(entry.hi).not.toBe(entry.en)
      expect(entry.en).not.toMatch(/, and| - /)
      expect(entry.hi).not.toMatch(/, and/)
    }
  })
})

describe('AnnexureRuleSettings, with the settings words in the catalogue', () => {
  it('lists every rule with its plain name and its switch', () => {
    render(<AnnexureRuleSettings {...props()} />)
    const shown = list()
    expect(within(shown).getAllByRole('listitem')).toHaveLength(ANNEXURE_RULE_SPECS.length)
    expect(within(shown).getAllByRole('checkbox')).toHaveLength(ANNEXURE_RULE_SPECS.length)
    for (const rule of ANNEXURE_RULE_SPECS) {
      expect(within(shown).getByRole('checkbox', { name: words('en')(rule.wordKey) })).toBeChecked()
    }
    expect(screen.getByText(/not confirmed by a lawyer/)).toBeInTheDocument()
  })

  it('gives a number box to the one rule that takes a value, and to no other', () => {
    render(<AnnexureRuleSettings {...props()} />)
    expect(within(list()).getAllByRole('spinbutton')).toHaveLength(1)
    expect(within(list()).getByRole('spinbutton', { name: 'Missing numbers allowed' })).toHaveValue(0)
    // The limits are the spec's own, so the browser refuses what the screen would refuse.
    expect(box()).toHaveAttribute('min', '0')
    expect(box()).toHaveAttribute('max', '10')
  })

  it('saves every rule in order, with the change the advocate made', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    await userEvent.click(within(list()).getByRole('checkbox', { name: 'The order of the numbers is not the order of the list' }))
    await userEvent.clear(box())
    await userEvent.type(box(), '2')
    await save()
    const saved = vi.mocked(all.onSave).mock.calls[0]?.[0] ?? []
    expect(saved.map((rule) => rule.id)).toEqual(ANNEXURE_RULE_SPECS.map((rule) => rule.id))
    expect(saved.find((rule) => rule.id === 'order_of_mention')?.enabled).toBe(false)
    expect(saved.find((rule) => rule.id === 'number_skipped')?.value).toBe(2)
    expect(saved.find((rule) => rule.id === 'number_duplicate')?.value).toBeNull()
  })

  it('refuses a value outside the rule its limits and keeps the last good one', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    await userEvent.clear(box())
    await userEvent.type(box(), '99')
    await save()
    expect(all.onSave).not.toHaveBeenCalled()
    expect(screen.getByText(outOfRange)).toBeInTheDocument()
    expect(box()).toHaveValue(99)
  })

  it('asks for the standard values back', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    await userEvent.click(screen.getByRole('button', { name: 'Back to the standard values' }))
    expect(all.onReset).toHaveBeenCalledTimes(1)
  })

  it('is not a form: enter does not submit anything by itself', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    expect(document.querySelector('form')).toBeNull()
    box().focus()
    await userEvent.keyboard('{Enter}')
    expect(all.onSave).not.toHaveBeenCalled()
  })
})

describe('AnnexureRuleSettings, hard cases', () => {
  it('shows each rule exactly once when the set names one twice and misses one', async () => {
    const base = defaultAnnexureRuleSettings()
    const twice: AnnexureRuleSetting[] = [
      ...base.filter((rule) => rule.id !== 'page_illegible'),
      { id: 'number_duplicate', enabled: false, value: null },
    ]
    const all = props({ settings: twice })
    render(<AnnexureRuleSettings {...all} />)
    expect(within(list()).getAllByRole('listitem')).toHaveLength(ANNEXURE_RULE_SPECS.length)
    // The first naming wins, so the duplicate's second word cannot switch a rule the advocate left on.
    expect(within(list()).getByRole('checkbox', { name: 'Two annexures carry one number' })).toBeChecked()
    // A rule the set does not name is at the shipped default: on, with its default value.
    expect(within(list()).getByRole('checkbox', { name: 'A page is recorded as illegible or missing' })).toBeChecked()
    await save()
    const saved = vi.mocked(all.onSave).mock.calls[0]?.[0] ?? []
    expect(saved.map((rule) => rule.id)).toEqual(ANNEXURE_RULE_SPECS.map((rule) => rule.id))
  })

  it('takes 0 as a value and saves it', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    await userEvent.clear(box())
    await userEvent.type(box(), '0')
    await save()
    expect(vi.mocked(all.onSave).mock.calls[0]?.[0]?.find((rule) => rule.id === 'number_skipped')?.value).toBe(0)
  })

  it('saves nothing for an empty box, and says why', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    await userEvent.clear(box())
    await save()
    expect(all.onSave).not.toHaveBeenCalled()
    expect(screen.getByText(outOfRange)).toBeInTheDocument()
  })

  it('saves nothing for -1', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    fireEvent.change(box(), { target: { value: '-1' } })
    await save()
    expect(all.onSave).not.toHaveBeenCalled()
    expect(screen.getByText(outOfRange)).toBeInTheDocument()
  })

  it('saves nothing for 2.5', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    fireEvent.change(box(), { target: { value: '2.5' } })
    await save()
    expect(all.onSave).not.toHaveBeenCalled()
    expect(screen.getByText(outOfRange)).toBeInTheDocument()
  })

  it('takes the low and high limits and refuses one step beyond either', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    for (const good of ['0', '10']) {
      fireEvent.change(box(), { target: { value: good } })
      await save()
    }
    expect(vi.mocked(all.onSave).mock.calls.map((call) => call[0].find((rule) => rule.id === 'number_skipped')?.value))
      .toEqual([0, 10])
    for (const bad of ['-1', '11']) {
      fireEvent.change(box(), { target: { value: bad } })
      await save()
    }
    expect(all.onSave).toHaveBeenCalledTimes(2)
  })

  it('shows a 60 character court name, with a "<" in it, as written and as data', () => {
    // Exactly 60 characters, with a "<" in it: the longest name the contract allows, and one that must stay data.
    const courtName = 'Made-up Court of the Long Bench <script> '.padEnd(60, 'x')
    expect(courtName).toHaveLength(60)
    render(<AnnexureRuleSettings {...props({ courtName })} />)
    expect(screen.getByRole('heading', { level: 2, name: `Checks for ${courtName}` })).toBeInTheDocument()
    expect(list(`Checks for ${courtName}`)).toBeInTheDocument()
    expect(document.querySelector('script')).toBeNull()
  })

  it('saves once per press and clears the line after a good save', async () => {
    const all = props()
    render(<AnnexureRuleSettings {...all} />)
    fireEvent.change(box(), { target: { value: '99' } })
    await save()
    expect(screen.getByText(outOfRange)).toBeInTheDocument()
    fireEvent.change(box(), { target: { value: '3' } })
    await save()
    expect(screen.queryByText(outOfRange)).toBeNull()
    await save()
    expect(all.onSave).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(outOfRange)).toBeNull()
    expect(vi.mocked(all.onSave).mock.calls[1]?.[0]?.find((rule) => rule.id === 'number_skipped')?.value).toBe(3)
  })

  it('keeps every control at least 44 px high', () => {
    render(<AnnexureRuleSettings {...props()} />)
    for (const button of screen.getAllByRole('button')) expect(button.style.minHeight).toBe('44px')
    expect(box().style.minHeight).toBe('44px')
  })

  it('loses an abandoned change when the screen closes, and never writes into the set it was handed', async () => {
    const handed = defaultAnnexureRuleSettings()
    const before = JSON.stringify(handed)
    const all = props({ settings: handed })
    const { unmount } = render(<AnnexureRuleSettings {...all} />)
    const switchOf = (): HTMLElement =>
      within(list()).getByRole('checkbox', { name: 'A page is recorded as illegible or missing' })
    await userEvent.click(switchOf())
    expect(switchOf()).not.toBeChecked()
    unmount()
    render(<AnnexureRuleSettings {...all} />)
    // The next screen starts from the set it is handed, so a change the advocate did not save is gone.
    expect(switchOf()).toBeChecked()
    expect(JSON.stringify(handed)).toBe(before)
    expect(all.onSave).not.toHaveBeenCalled()
  })
})
