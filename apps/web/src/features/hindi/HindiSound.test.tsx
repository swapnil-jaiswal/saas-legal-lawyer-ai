// Piece S4B-3: the switch of this browser, the switch's screen and the one listener behind it.
// Fails today: lib/hindiSoundStore.ts, app/useHindiSound.ts and features/hindi/HindiSoundToggle.tsx are stubs.
import { describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import { fireEvent } from '@testing-library/react'
import { HINDI_SOUND_STORAGE_KEY } from '../../contractHindiSound'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'
import { HindiSoundToggle } from './HindiSoundToggle'
import { HINDI_SOUND_SCHEME } from '@arzi/core/hindiSound'
import { hindiSoundWords } from '@arzi/core/i18n-areas/hindi_sound'
import { translate } from '@arzi/core/i18n'

const t = (key: string): string => `[${key}]`

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

describe('the switch of this browser', () => {
  it('is off in a browser that never turned it on', () => {
    expect(createHindiSoundStore(memory()).load()).toBe(false)
    expect(createHindiSoundStore(null).load()).toBe(false)
  })

  it('keeps the choice under its own key', () => {
    const storage = memory()
    const set = vi.spyOn(storage, 'setItem')
    const store = createHindiSoundStore(storage)
    store.save(true)
    expect(set).toHaveBeenCalled()
    expect(set.mock.calls[0]?.[0]).toBe(HINDI_SOUND_STORAGE_KEY)
    expect(createHindiSoundStore(storage).load()).toBe(true)
    store.save(false)
    expect(createHindiSoundStore(storage).load()).toBe(false)
  })

  it('reads a damaged value as off and never throws on a storage that fails', () => {
    const damaged = { getItem: () => '{', setItem: () => undefined }
    expect(createHindiSoundStore(damaged).load()).toBe(false)
    const failing = { getItem: (): string => { throw new Error('denied') }, setItem: (): void => { throw new Error('denied') } }
    expect(() => createHindiSoundStore(failing).load()).not.toThrow()
    expect(createHindiSoundStore(failing).load()).toBe(false)
    expect(() => createHindiSoundStore(failing).save(true)).not.toThrow()
  })
})

describe('the switch and its help panel', () => {
  it('is one labelled checkbox that is closed until it is ticked', () => {
    const onToggle = vi.fn()
    render(<HindiSoundToggle t={t} on={false} onToggle={onToggle} scheme={HINDI_SOUND_SCHEME} />)
    const box = screen.getByRole('checkbox', { name: '[stagesix_entry.hindi_switch_label]' })
    expect(box).not.toBeChecked()
    expect(screen.getByText('[hindi.switch.off]')).toBeDefined()
    expect(screen.getByText('[hindi.switch.hint]')).toBeDefined()
    // The shortcut and the rest of the typing options fold behind one heading, closed at first. The fold keeps its
    // body mounted with `hidden`, so the words are in the page but not shown.
    expect(screen.getByText('[hindi.switch.shortcut]')).not.toBeVisible()
    expect(screen.getByRole('button', { name: '[hindi.help.open]', hidden: true })).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
    expect(screen.getByText('[hindi.switch.shortcut]')).toBeDefined()
    fireEvent.click(box)
    expect(onToggle).toHaveBeenCalledWith(true)
    // The state in words follows the setting, not the click: this render still says off.
    expect(box).not.toBeChecked()
  })

  it('keeps the help table closed until the button opens it, and closes it again', () => {
    render(<HindiSoundToggle t={t} on scheme={HINDI_SOUND_SCHEME} onToggle={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
    expect(screen.queryByRole('table')).toBeNull()
    const open = screen.getByRole('button', { name: '[hindi.help.open]' })
    fireEvent.click(open)
    const table = screen.getByRole('table')
    expect(table).toBeDefined()
    for (const row of HINDI_SOUND_SCHEME.rows.slice(0, 3)) {
      expect(screen.getAllByText(row.typed).length).toBeGreaterThan(0)
    }
    fireEvent.click(screen.getByRole('button', { name: '[hindi.help.close]' }))
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('explains every rule the scheme names, in both languages', () => {
    render(<HindiSoundToggle t={t} on scheme={HINDI_SOUND_SCHEME} onToggle={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
    fireEvent.click(screen.getByRole('button', { name: '[hindi.help.open]' }))
    for (const rule of HINDI_SOUND_SCHEME.about) {
      expect(screen.getByText(`[hindi.help.rule.${rule}]`)).toBeDefined()
      // The words live in the stream's own catalogue pair; the wiring piece merges the pair into the catalogue.
      const entry = hindiSoundWords[`hindi.help.rule.${rule}`]
      expect(entry, rule).toBeDefined()
      expect(entry!.en.trim()).not.toBe('')
      expect(entry!.hi).toMatch(/[\u0900-\u097F]/)
    }
    // The switch reads in English and Hindi, like every other screen.
    for (const [key, entry] of Object.entries(hindiSoundWords)) {
      expect(entry.en, key).not.toMatch(/[\u0900-\u097F]/)
      expect(entry.hi, key).toMatch(/[\u0900-\u097F]/)
      expect(entry.hi, key).not.toBe(entry.en)
    }
  })
})

describe('the one listener behind the switch', () => {
  const field = (value: string): HTMLTextAreaElement => {
    const el = document.createElement('textarea')
    el.value = value
    document.body.appendChild(el)
    return el
  }

  it('turns Alt and H on and off and says that it took the press', () => {
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    expect(hook.result.current.on).toBe(false)
    act(() => {
      expect(hook.result.current.onKeyDown({ key: 'h', altKey: true, ctrlKey: false, metaKey: false })).toBe(true)
    })
    expect(hook.result.current.on).toBe(true)
    act(() => {
      hook.result.current.onKeyDown({ key: 'h', altKey: true, ctrlKey: false, metaKey: false })
    })
    expect(hook.result.current.on).toBe(false)
    // A plain h and a Ctrl H are somebody else's keys.
    act(() => {
      expect(hook.result.current.onKeyDown({ key: 'h', altKey: false, ctrlKey: false, metaKey: false })).toBe(false)
      expect(hook.result.current.onKeyDown({ key: 'h', altKey: false, ctrlKey: true, metaKey: false })).toBe(false)
    })
    expect(hook.result.current.on).toBe(false)
  })

  it('changes a field only while it is on, and sends one input event', () => {
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    const el = field('kal')
    const heard = vi.fn()
    el.addEventListener('input', heard)

    hook.result.current.convertField(el)
    expect(el.value).toBe('kal')
    expect(heard).not.toHaveBeenCalled()

    act(() => {
      hook.result.current.setOn(true)
    })
    hook.result.current.convertField(el)
    expect(el.value).toBe('कल')
    expect(heard).toHaveBeenCalledTimes(1)

    // A field that asks to be left alone keeps its text.
    const masked = field('kal')
    masked.setAttribute('data-hindi-sound', 'off')
    hook.result.current.convertField(masked)
    expect(masked.value).toBe('kal')
  })

  it('never throws on hostile input', () => {
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    const el = field('[[PARTY_1]] SHARMA advocate@example.com')
    act(() => {
      hook.result.current.setOn(true)
    })
    expect(() => hook.result.current.convertField(el)).not.toThrow()
    expect(el.value).toBe('[[PARTY_1]] SHARMA advocate@example.com')
  })
})

// Added by piece S4B-3: the edges of the switch, the shortcut and the guards that the planner's cases do not reach.
// Nothing above this line is changed.
describe('the choice, as it is kept', () => {
  const raw = (saved: string | null): Pick<Storage, 'getItem' | 'setItem'> => ({
    getItem: () => saved,
    setItem: () => undefined,
  })

  it('holds the two words on and off, and reads every other value as off', () => {
    expect(createHindiSoundStore(raw('on')).load()).toBe(true)
    for (const damaged of ['off', 'ON', 'true', '1', '', '{', ' on']) {
      expect(createHindiSoundStore(raw(damaged)).load(), damaged).toBe(false)
    }
  })

  it('writes the word that was chosen, and keeps quiet on a storage it cannot use', () => {
    const storage = memory()
    const store = createHindiSoundStore(storage)
    store.save(false)
    expect(storage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('off')
    store.save(true)
    expect(storage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('on')
    expect(() => createHindiSoundStore(null).save(true)).not.toThrow()
    expect(createHindiSoundStore(null).load()).toBe(false)
  })

  it('starts off when the store itself fails to answer', () => {
    const hostile = { load: () => { throw new Error('no') }, save: () => { throw new Error('no') } }
    const hook = renderHook(() => useHindiSound(hostile))
    expect(hook.result.current.on).toBe(false)
    act(() => {
      expect(() => hook.result.current.setOn(true)).not.toThrow()
    })
    expect(hook.result.current.on).toBe(true)
  })
})

describe('the keys the shortcut is not', () => {
  const press = (key: string, extra: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }>) => ({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...extra,
  })

  it('takes Alt and H only, and stops the press only when it moved the switch', () => {
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    const others = [
      press('h', { metaKey: true, altKey: true }),
      press('h', { shiftKey: true, altKey: true }),
      press('h', {}),
      press('k', { altKey: true }),
      press('H', {}),
    ]
    act(() => {
      for (const event of others) expect(hook.result.current.onKeyDown(event)).toBe(false)
    })
    expect(hook.result.current.on).toBe(false)

    // Alt and H, however the letter was typed, moves the switch and says so both ways.
    act(() => {
      expect(hook.result.current.onKeyDown(press('H', { altKey: true }))).toBe(true)
    })
    expect(hook.result.current.on).toBe(true)
    expect(store.load()).toBe(true)
    act(() => {
      expect(hook.result.current.onKeyDown(press('h', { altKey: true, shiftKey: false }))).toBe(true)
    })
    expect(hook.result.current.on).toBe(false)
    expect(store.load()).toBe(false)
  })

  it('does not read the shortcut while another input method has a composition open', () => {
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    const el = document.createElement('textarea')
    document.body.appendChild(el)
    fireEvent.compositionStart(el)
    act(() => {
      expect(hook.result.current.onKeyDown({ key: 'h', altKey: true, ctrlKey: false, metaKey: false })).toBe(false)
    })
    expect(hook.result.current.on).toBe(false)
    fireEvent.compositionEnd(el)
    act(() => {
      expect(hook.result.current.onKeyDown({ key: 'h', altKey: true, ctrlKey: false, metaKey: false })).toBe(true)
    })
    expect(hook.result.current.on).toBe(true)
  })
})

describe('the screen, at its edges', () => {
  it('shows the switch as on when the choice is on, and never ticks the box itself', () => {
    render(<HindiSoundToggle t={t} on scheme={HINDI_SOUND_SCHEME} onToggle={() => undefined} />)
    expect(screen.getByRole('checkbox', { name: '[stagesix_entry.hindi_switch_label]' })).toBeChecked()
    expect(screen.getByText('[hindi.switch.on]')).toBeDefined()
    expect(screen.queryByText('[hindi.switch.off]')).toBeNull()
    expect(screen.getByText('[hindi.switch.hint]')).toBeDefined()
  })

  it('shows one row for every row of the scheme, once the table is open', () => {
    const scheme = {
      ...HINDI_SOUND_SCHEME,
      rows: [
        { typed: 'kal', result: 'कल' },
        { typed: 'aaj', result: 'आज' },
      ],
      about: ['consonants', 'danda'] as const,
    }
    render(<HindiSoundToggle t={t} on={false} scheme={scheme} onToggle={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
    fireEvent.click(screen.getByRole('button', { name: '[hindi.help.open]' }))
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(screen.getByRole('columnheader', { name: '[hindi.help.typed]' })).toBeDefined()
    expect(screen.getByRole('columnheader', { name: '[hindi.help.result]' })).toBeDefined()
    for (const row of scheme.rows) {
      expect(screen.getAllByText(row.typed).length).toBeGreaterThan(0)
      expect(screen.getAllByText(row.result).length).toBeGreaterThan(0)
    }
    expect(screen.getByText('[hindi.help.rule.consonants]')).toBeDefined()
    expect(screen.getByText('[hindi.help.rule.danda]')).toBeDefined()
    expect(screen.queryByText('[hindi.help.rule.end]')).toBeNull()
  })
})

// Design stage 6, item 15: the switch no longer says "by sound" (it read as dictation). It says "Type Hindi with
// English letters", with the example nyayalaya → न्यायालय, in both interface languages.
describe('the switch words of stage 6', () => {
  const words = (lang: 'en' | 'hi') => (key: string, params?: Readonly<Record<string, string | number>>): string =>
    translate(lang, key, params)

  it('names the switch "Type Hindi with English letters" and shows the example, in English and in Hindi', () => {
    const english = render(
      <HindiSoundToggle t={words('en')} on={false} onToggle={() => undefined} scheme={HINDI_SOUND_SCHEME} />,
    )
    const boxEn = screen.getByRole('checkbox', { name: 'Type Hindi with English letters' })
    expect(boxEn).toBeDefined()
    expect(screen.queryByRole('checkbox', { name: 'Type Hindi by sound' })).toBeNull()
    expect(screen.getByText('Example: nyayalaya → न्यायालय')).toBeDefined()
    const described = boxEn.getAttribute('aria-describedby') ?? ''
    expect(screen.getByText('Example: nyayalaya → न्यायालय').id).toBeTruthy()
    expect(described.split(' ')).toContain(screen.getByText('Example: nyayalaya → न्यायालय').id)
    english.unmount()

    render(<HindiSoundToggle t={words('hi')} on={false} onToggle={() => undefined} scheme={HINDI_SOUND_SCHEME} />)
    expect(screen.getByRole('checkbox', { name: 'अंग्रेज़ी अक्षरों से हिन्दी लिखें' })).toBeDefined()
    expect(screen.getByText('उदाहरण: nyayalaya → न्यायालय')).toBeDefined()
    expect(screen.queryByRole('checkbox', { name: 'Type Hindi by sound' })).toBeNull()
  })
})

// Phone rules, item 11: below 640 px (max-width: 639.98px) the sound key opens in a sheet instead of stretching the
// order step; a laptop (640 px and wider) keeps the table inside the step as before.
describe('the sound key on a phone and on a laptop', () => {
  const mediaWith = (matches: (query: string) => boolean): typeof window.matchMedia =>
    ((query: string): MediaQueryList => ({
      matches: matches(query), media: query, onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia
  const withMedia = (media: typeof window.matchMedia, run: () => void): void => {
    const own = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: media })
    try {
      run()
    } finally {
      if (own === undefined) Reflect.deleteProperty(window, 'matchMedia')
      else Object.defineProperty(window, 'matchMedia', own)
    }
  }

  it('on a phone opens the sound key in a sheet, the table inside it, and closes it from the sheet', () => {
    withMedia(mediaWith((query) => query === '(max-width: 639.98px)'), () => {
      render(<HindiSoundToggle t={t} on={false} onToggle={() => undefined} scheme={HINDI_SOUND_SCHEME} />)
      fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '[hindi.help.open]' }))
      const sheet = screen.getByRole('dialog', { name: '[hindi.help.open]' })
      expect(sheet).toBeDefined()
      expect(sheet).toHaveAttribute('aria-modal', 'true')
      expect(sheet.querySelector('table')).not.toBeNull()
      expect(sheet).toHaveTextContent('[hindi.help.rules]')
      expect(sheet).toHaveTextContent('[hindi.help.rule.consonants]')
      // The inline copy is not drawn beside the sheet: the table lives in the sheet alone.
      expect(screen.getAllByRole('table')).toHaveLength(1)
      fireEvent.click(screen.getByRole('button', { name: '[hindi.help.close]' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.queryByRole('table')).toBeNull()
    })
  })

  it('on a laptop keeps the table in the step, with no sheet, and the button closes it again', () => {
    withMedia(mediaWith((query) => query.startsWith('(min-width')), () => {
      render(<HindiSoundToggle t={t} on={false} onToggle={() => undefined} scheme={HINDI_SOUND_SCHEME} />)
      fireEvent.click(screen.getByRole('button', { name: '[design_h.hindi.options]' }))
      const open = screen.getByRole('button', { name: '[hindi.help.open]' })
      expect(open).not.toHaveAttribute('aria-haspopup')
      fireEvent.click(open)
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByRole('table')).toBeDefined()
      const close = screen.getByRole('button', { name: '[hindi.help.close]' })
      expect(close).toBe(open)
      fireEvent.click(close)
      expect(screen.queryByRole('table')).toBeNull()
    })
  })
})
