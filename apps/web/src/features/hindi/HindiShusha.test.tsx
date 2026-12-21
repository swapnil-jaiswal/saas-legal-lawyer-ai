// Piece p8-shusha: the Shusha keys switch, its store, its toggle and its one document listener.
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { HINDI_SHUSHA_STORAGE_KEY } from '../../contractHindiShusha'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'
import { HindiShushaToggle } from './HindiShushaToggle'
import { shushaToUnicode } from '@arzi/core/hindiShusha'
import { hindiSoundWords } from '@arzi/core/i18n-areas/hindi_sound'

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

const field = (value: string): HTMLTextAreaElement => {
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  return el
}

describe('the Shusha switch store', () => {
  it('is off in a browser that never turned it on', () => {
    expect(createHindiShushaStore(memory()).load()).toBe(false)
    expect(createHindiShushaStore(null).load()).toBe(false)
  })

  it('keeps the choice under its own key, apart from the sound switch', () => {
    const storage = memory()
    const store = createHindiShushaStore(storage)
    store.save(true)
    expect(storage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('on')
    expect(createHindiShushaStore(storage).load()).toBe(true)
    store.save(false)
    expect(storage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('off')
    expect(createHindiShushaStore(storage).load()).toBe(false)
  })

  it('reads a damaged value as off and never throws on a failing storage', () => {
    expect(createHindiShushaStore({ getItem: () => '{', setItem: () => undefined }).load()).toBe(false)
    const failing = {
      getItem: (): string => { throw new Error('denied') },
      setItem: (): void => { throw new Error('denied') },
    }
    expect(createHindiShushaStore(failing).load()).toBe(false)
    expect(() => createHindiShushaStore(failing).save(true)).not.toThrow()
  })
})

describe('the Shusha keys toggle', () => {
  it('is one labelled checkbox that is off by default and reports the click', () => {
    const onToggle = vi.fn()
    render(<HindiShushaToggle t={t} on={false} onToggle={onToggle} />)
    const box = screen.getByRole('checkbox', { name: '[hindi.shusha.switch.label]' })
    expect(box).not.toBeChecked()
    expect(screen.getByText('[hindi.shusha.switch.off]')).toBeDefined()
    fireEvent.click(box)
    expect(onToggle).toHaveBeenCalledWith(true)
  })

  it('opens the key chart only when asked and shows the cited mapping rows', () => {
    render(<HindiShushaToggle t={t} on onToggle={() => undefined} />)
    expect(screen.queryByText('iktaba')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '[hindi.shusha.help.open]' }))
    expect(screen.getByText('iktaba')).toBeDefined()
    expect(screen.getByText('किताब')).toBeDefined()
    expect(screen.getByText('nyaayaalaya')).toBeDefined()
    expect(screen.getByText('न्यायालय')).toBeDefined()
    expect(shushaToUnicode('Praqa-naa p~')).toBe('प्रार्थना पत्र')
    // The four comma and full stop rules are shown in the key help.
    expect(screen.getByText('[hindi.shusha.help.rules]')).toBeDefined()
    for (const key of [
      'hindi.shusha.help.rule.comma',
      'hindi.shusha.help.rule.comma_again',
      'hindi.shusha.help.rule.fullstop',
      'hindi.shusha.help.rule.fullstop_again',
    ]) {
      expect(screen.getByText(`[${key}]`)).toBeDefined()
    }
  })

  it('has its words in English and Hindi, with state wording distinct from the sound switch', () => {
    expect(hindiSoundWords['hindi.shusha.switch.on']?.en).not.toBe('On')
    expect(hindiSoundWords['hindi.shusha.switch.off']?.en).not.toBe('Off')
    expect(hindiSoundWords['hindi.shusha.switch.on']?.en).not.toBe(hindiSoundWords['hindi.switch.on']?.en)
    expect(hindiSoundWords['hindi.shusha.switch.off']?.en).not.toBe(hindiSoundWords['hindi.switch.off']?.en)
    for (const key of [
      'hindi.shusha.switch.label',
      'hindi.shusha.switch.on',
      'hindi.shusha.switch.off',
      'hindi.shusha.switch.hint',
      'hindi.shusha.switch.shortcut',
      'hindi.shusha.switch.convert',
      'hindi.shusha.help.open',
      'hindi.shusha.help.close',
      'hindi.shusha.help.typed',
      'hindi.shusha.help.result',
      'hindi.shusha.help.sources',
      'hindi.shusha.help.rules',
      'hindi.shusha.help.rule.comma',
      'hindi.shusha.help.rule.comma_again',
      'hindi.shusha.help.rule.fullstop',
      'hindi.shusha.help.rule.fullstop_again',
    ]) {
      const entry = hindiSoundWords[key]
      expect(entry, key).toBeDefined()
      expect(entry?.en, key).not.toBe('')
      expect(entry?.hi, key).not.toBe('')
    }
  })
})

describe('the Shusha keys listener', () => {
  it('converts finished words only while the switch is on', () => {
    const store = createHindiShushaStore(memory())
    const hook = renderHook(() => useHindiShusha(store))
    const el = field('')
    el.focus()

    // Off: typing leaves the keys as typed.
    act(() => {
      el.value = 'iktaba '
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(el.value).toBe('iktaba ')

    el.value = ''
    act(() => {
      hook.result.current.setOn(true)
    })
    act(() => {
      el.value = 'iktaba '
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(el.value).toBe('किताब ')
  })

  it('keeps the word the caret touches until it is ended or the field loses focus', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    const el = field('')
    el.focus()
    act(() => {
      hook.result.current.setOn(true)
    })
    act(() => {
      el.value = 'Praqa-naa'
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(el.value).toBe('Praqa-naa')
    act(() => {
      el.dispatchEvent(new Event('focusout', { bubbles: true }))
    })
    expect(el.value).toBe('प्रार्थना')
  })

  it('converts the whole field on the convert call and skips a field marked off', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    act(() => {
      hook.result.current.setOn(true)
    })
    const el = field('rama iktaba')
    hook.result.current.convertField(el)
    expect(el.value).toBe('राम किताब')

    const masked = field('iktaba')
    masked.setAttribute('data-hindi-sound', 'off')
    hook.result.current.convertField(masked)
    expect(masked.value).toBe('iktaba')
  })

  it('turns on and off with Alt and J and says that it took the press', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    expect(hook.result.current.on).toBe(false)
    act(() => {
      expect(hook.result.current.onKeyDown({ key: 'j', altKey: true, ctrlKey: false, metaKey: false })).toBe(true)
    })
    expect(hook.result.current.on).toBe(true)
    act(() => {
      hook.result.current.onKeyDown({ key: 'j', altKey: true, ctrlKey: false, metaKey: false })
    })
    expect(hook.result.current.on).toBe(false)
    expect(hook.result.current.onKeyDown({ key: 'j', altKey: false, ctrlKey: false, metaKey: false })).toBe(false)
  })

  it('takes one Shusha conversion back with Ctrl+Z or Backspace, once', () => {
    const store = createHindiShushaStore(memory())
    const hook = renderHook(() => useHindiShusha(store))
    const el = field('')
    el.focus()
    act(() => {
      hook.result.current.setOn(true)
    })
    act(() => {
      el.value = 'iktaba '
      el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit))
    })
    expect(el.value).toBe('किताब ')

    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('iktaba ')
    // A second press is answered with nothing; the letters stay as the advocate asked.
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('iktaba ')

    // Backspace also restores one conversion, and typing after the restore does not resurrect it.
    act(() => {
      el.value = ''
      el.dispatchEvent(new Event('focusin', { bubbles: true }))
    })
    act(() => {
      el.value = 'rama '
      el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit))
    })
    expect(el.value).toBe('राम ')
    act(() => {
      fireEvent.keyDown(el, { key: 'Backspace' })
    })
    expect(el.value).toBe('rama ')
  })

  it('takes back a conversion with a comma or full stop replacement using the one undo', () => {
    const store = createHindiShushaStore(memory())
    const hook = renderHook(() => useHindiShusha(store))
    const el = field('')
    el.focus()
    act(() => {
      hook.result.current.setOn(true)
    })
    act(() => {
      el.value = 'ek,, '
      el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit))
    })
    expect(el.value).toBe('एक, ')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('ek,, ')
  })

  it('let the caller coordinate the shortcut toggle with the other typing mode', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    const toggle = vi.fn()
    act(() => {
      expect(hook.result.current.onKeyDown({ key: 'j', altKey: true, ctrlKey: false, metaKey: false }, toggle)).toBe(true)
    })
    expect(toggle).toHaveBeenCalledWith(true)
    // The hook's own state did not move: the coordinated setter owns both modes.
    expect(hook.result.current.on).toBe(false)
  })
})