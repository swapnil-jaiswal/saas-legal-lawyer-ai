// Shusha review fixes for the hook: backspace typing, undo, caret edits and the convert button.
// All strings here are invented.
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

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

const type = (el: HTMLTextAreaElement, value: string, inputType = 'insertText'): void => {
  el.value = value
  el.setSelectionRange(value.length, value.length)
  el.dispatchEvent(new Event('input', { bubbles: true, inputType } as InputEventInit))
}

const setup = (value = '') => {
  const store = createHindiShushaStore(memory())
  const hook = renderHook(() => useHindiShusha(store))
  const el = field(value)
  el.focus()
  act(() => {
    hook.result.current.setOn(true)
  })
  return { hook, el }
}

describe('Shusha fix: typing, undo and the convert button', () => {
  it('converts a word after a Backspace inside it and finishing the word', () => {
    const { el } = setup('')
    act(() => {
      type(el, 'ikta')
    })
    act(() => {
      el.value = 'ikt'
      el.setSelectionRange(3, 3)
      el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'deleteContentBackward' } as InputEventInit))
    })
    act(() => {
      type(el, 'ikta')
    })
    act(() => {
      type(el, 'ikta ')
    })
    expect(el.value).toBe('किता ')
  })

  it('keeps an undone word as typed keys when the next word is typed', () => {
    const { el } = setup('')
    act(() => {
      type(el, 'iktaba ')
    })
    expect(el.value).toBe('किताब ')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('iktaba ')
    act(() => {
      type(el, 'iktaba p~ ')
    })
    expect(el.value).toBe('iktaba पत्र ')
  })

  it('converts keys typed in the middle of a converted word without lost or doubled text', () => {
    const { el } = setup('')
    act(() => {
      type(el, 'rama ')
    })
    expect(el.value).toBe('राम ')
    // Caret after र, then type a. The typed key stays as typed beside the existing matra; the
    // earlier expectation of 'राम ' had locked in silently dropping the advocate's key.
    act(() => {
      el.value = 'रaाम '
      el.setSelectionRange(2, 2)
      el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit))
    })
    expect(el.value).toBe('रaाम ')

    // Select म in राम and type k over it. The caret is before an existing space, so the word
    // stays as typed until it ends or the field loses focus, and the key is never lost.
    act(() => {
      el.value = 'राk '
      el.setSelectionRange(3, 3)
      el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit))
    })
    expect(el.value).toBe('राk ')
    act(() => {
      fireEvent.focusOut(el)
    })
    expect(el.value).toBe('राक ')
  })

  it('takes back a conversion with Backspace only straight after it', () => {
    const { el } = setup('')
    act(() => {
      type(el, 'rama ')
    })
    expect(el.value).toBe('राम ')
    el.setSelectionRange(0, 0)
    act(() => {
      fireEvent.keyDown(el, { key: 'Backspace' })
    })
    // The caret moved, so Backspace does not restore the whole field.
    expect(el.value).toBe('राम ')
  })

  it('takes the convert button change back once, like a typed conversion', () => {
    const { hook, el } = setup('iktaba')
    el.setSelectionRange(6, 6)
    act(() => {
      hook.result.current.convertField(el)
    })
    expect(el.value).toBe('किताब')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('iktaba')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('iktaba')
  })

  it('falls back to the value setter when execCommand insertText is refused, keeping caret and one undo', () => {
    const original = Object.getOwnPropertyDescriptor(Document.prototype, 'execCommand')
    const refused = vi.fn(() => false)
    Object.defineProperty(document, 'execCommand', { value: refused, configurable: true, writable: true })
    const inputs: Event[] = []
    const watch = (event: Event): void => { inputs.push(event) }
    document.addEventListener('input', watch)
    try {
      const { el } = setup('')
      act(() => {
        type(el, 'iktaba ')
      })
      expect(el.value).toBe('किताब ')
      expect(refused).toHaveBeenCalledWith('insertText', false, 'किताब')
      expect(inputs.length).toBeGreaterThan(0)
      expect(el.selectionStart).toBe(6)
      expect(el.selectionEnd).toBe(6)
      act(() => {
        fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
      })
      expect(el.value).toBe('iktaba ')
    } finally {
      document.removeEventListener('input', watch)
      if (original === undefined) delete (document as unknown as Record<string, unknown>).execCommand
      else Object.defineProperty(document, 'execCommand', original)
    }
  })

  it('leaves IME composition Devanagari alone after compositionend and a space', () => {
    const { el } = setup('')
    act(() => {
      el.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    })
    act(() => {
      el.value = 'राम-सीता'
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      el.dispatchEvent(new Event('compositionend', { bubbles: true }))
    })
    act(() => {
      type(el, 'राम-सीता क, ')
    })
    expect(el.value).toBe('राम-सीता क, ')
  })

  it('never rewrites existing Devanagari through the convert button or an input event', () => {
    const { hook, el } = setup('')
    act(() => {
      hook.result.current.convertField(el)
    })
    expect(el.value).toBe('')

    const devanagari = field('राम-सीता')
    act(() => {
      hook.result.current.convertField(devanagari)
    })
    expect(devanagari.value).toBe('राम-सीता')

    const comma = field('क,')
    act(() => {
      hook.result.current.convertField(comma)
    })
    expect(comma.value).toBe('क,')

    const nukta = field('क़,')
    act(() => {
      hook.result.current.convertField(nukta)
    })
    expect(nukta.value).toBe('क़,')

    act(() => {
      type(el, 'राम-सीता ')
    })
    expect(el.value).toBe('राम-सीता ')
    act(() => {
      type(el, 'राम-सीता क, ')
    })
    expect(el.value).toBe('राम-सीता क, ')
  })
})
