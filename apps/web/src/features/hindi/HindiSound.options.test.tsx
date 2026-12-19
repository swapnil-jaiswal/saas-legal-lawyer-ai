// Design stage 3 piece H, decision A-32: the switch, its state word and its hint stay in sight; the shortcut line,
// the convert button and the help table fold behind one "Typing options" fold, closed at first.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { HINDI_SOUND_SCHEME } from '@arzi/core/hindiSound'
import { HindiSoundToggle } from './HindiSoundToggle'

const t = (key: string): string => `[${key}]`

describe('HindiSoundToggle typing options', () => {
  it('keeps the switch, state and hint in sight and folds the rest behind Typing options', () => {
    const onConvert = vi.fn(() => true)
    render(<HindiSoundToggle t={t} on={false} onToggle={vi.fn()} scheme={HINDI_SOUND_SCHEME} onConvert={onConvert} />)

    expect(screen.getByRole('checkbox', { name: '[stagesix_entry.hindi_switch_label]' })).toBeDefined()
    expect(screen.getByText('[hindi.switch.off]')).toBeDefined()
    expect(screen.getByText('[hindi.switch.hint]')).toBeDefined()

    // The fold keeps its body mounted with `hidden`: the words are in the page but not shown.
    expect(screen.getByText('[hindi.switch.shortcut]')).not.toBeVisible()
    expect(screen.getByRole('button', { name: '[hindi.switch.convert]', hidden: true })).not.toBeVisible()
    expect(screen.getByRole('button', { name: '[hindi.help.open]', hidden: true })).not.toBeVisible()
    expect(screen.queryByRole('table', { hidden: true })).toBeNull()

    const options = screen.getByRole('button', { name: '[design_h.hindi.options]' })
    expect(options.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(options)
    expect(options.getAttribute('aria-expanded')).toBe('true')

    expect(screen.getByText('[hindi.switch.shortcut]')).toBeDefined()
    const convert = screen.getByRole('button', { name: '[hindi.switch.convert]' })
    fireEvent.click(convert)
    expect(onConvert).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '[hindi.help.open]' }))
    expect(screen.getByRole('table')).toBeDefined()
  })

  it('leaves the convert button out when there is no field to convert', () => {
    render(<HindiSoundToggle t={t} on onToggle={vi.fn()} scheme={HINDI_SOUND_SCHEME} />)
    fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
    expect(screen.queryByRole('button', { name: '[hindi.switch.convert]' })).toBeNull()
    expect(screen.getByText('[hindi.switch.on]')).toBeDefined()
  })
})
