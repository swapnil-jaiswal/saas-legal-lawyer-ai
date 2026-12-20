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

// Final design check, item 6: in the Brief the switch is one quiet line, "Type Hindi with English letters · Off",
// and the hint, the example and the rest of the help hide behind one "How it works" disclosure.
describe('HindiSoundToggle in the Brief: one line, help behind How it works', () => {
  it('shows the state on the switch line and keeps the hint and the example behind How it works', () => {
    render(<HindiSoundToggle t={t} on={false} onToggle={vi.fn()} scheme={HINDI_SOUND_SCHEME} compact onConvert={vi.fn()} />)
    const box = screen.getByRole('checkbox', { name: '[stagesix_entry.hindi_switch_label]' })
    const row = box.parentElement as HTMLElement
    // One line: the switch words, then "· Off", in the same row as the box.
    expect(row.textContent).toBe('[stagesix_entry.hindi_switch_label] · [hindi.switch.off]')
    expect(row.style.flexWrap).toBe('wrap')
    // The switch reads its state word; the hidden hint is not named to the screen reader while the help is closed.
    const described = (box.getAttribute('aria-describedby') ?? '').split(' ')
    expect(described).toHaveLength(1)
    expect(screen.getByText('[hindi.switch.off]')).toHaveProperty('id', described[0])
    // The hint, the example and the other help stay in the page but out of sight until How it works is opened.
    expect(screen.getByText('[hindi.switch.hint]')).not.toBeVisible()
    expect(screen.getByText('[stagesix_entry.hindi_switch_example]')).not.toBeVisible()
    expect(screen.queryByRole('table')).toBeNull()
    const how = screen.getByRole('button', { name: '[design_p.hindi_how_it_works]' })
    expect(how.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(how)
    expect(how.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('[hindi.switch.hint]')).toBeVisible()
    expect(screen.getByText('[stagesix_entry.hindi_switch_example]')).toBeVisible()
    expect(screen.getByRole('button', { name: '[hindi.switch.convert]' })).toBeVisible()
    expect(screen.getByRole('button', { name: '[hindi.help.open]' })).toBeVisible()
    // The state word follows the saved choice on the line too.
    expect(screen.getByText('[hindi.switch.off]')).toBeVisible()
  })

  it('says On in words on the line when the choice is on, and still ticks nothing itself', () => {
    render(<HindiSoundToggle t={t} on onToggle={vi.fn()} scheme={HINDI_SOUND_SCHEME} compact />)
    const box = screen.getByRole('checkbox', { name: '[stagesix_entry.hindi_switch_label]' })
    expect(box).toBeChecked()
    expect((box.parentElement as HTMLElement).textContent).toBe('[stagesix_entry.hindi_switch_label] · [hindi.switch.on]')
    expect(screen.getByText('[hindi.switch.hint]')).not.toBeVisible()
  })
})
