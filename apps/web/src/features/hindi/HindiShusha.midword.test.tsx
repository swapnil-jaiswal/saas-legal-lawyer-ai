// A Shusha word corrected inside itself, or left for another place in the field, is still converted. Invented text only.
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

const setup = (value = '') => {
  const map = new Map<string, string>()
  const store = createHindiShushaStore({
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, v) => {
      map.set(key, v)
    },
  })
  const hook = renderHook(() => useHindiShusha(store))
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  el.focus()
  el.setSelectionRange(value.length, value.length)
  act(() => {
    hook.result.current.setOn(true)
  })
  return el
}

const type = (el: HTMLTextAreaElement, keys: string): void => {
  for (const key of keys) {
    act(() => {
      const start = el.selectionStart
      el.value = el.value.slice(0, start) + key + el.value.slice(el.selectionEnd)
      el.setSelectionRange(start + 1, start + 1)
      fireEvent.input(el, { inputType: 'insertText', data: key })
    })
  }
}

const backspace = (el: HTMLTextAreaElement): void => {
  act(() => {
    if (fireEvent.keyDown(el, { key: 'Backspace' }) === false) return
    const end = el.selectionEnd
    const start = el.selectionStart === end ? end - 1 : el.selectionStart
    el.value = el.value.slice(0, start) + el.value.slice(end)
    el.setSelectionRange(start, start)
    fireEvent.input(el, { inputType: 'deleteContentBackward' })
  })
}

const caret = (el: HTMLTextAreaElement, start: number, end = start): void => {
  el.setSelectionRange(start, end)
  fireEvent.mouseDown(el)
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('a Shusha word corrected inside itself', () => {
  it('leaves English that the app wrote into the box as it is, also after a correction in it', () => {
    const el = setup()
    type(el, 'Gr')
    el.value = 'Gr The petitioner filed ths petition.'
    caret(el, el.value.indexOf('hs petition') + 1)
    type(el, 'i')
    act(() => { fireEvent.blur(el) })
    expect(el.value).toBe('Gr The petitioner filed this petition.')
  })

  it('converts only the typed letters when a key is typed at the start of the waiting word', () => {
    const el = setup('Alpha Beta')
    caret(el, 8)
    type(el, 'e')
    caret(el, 8)
    type(el, 'Ae')
    type(el, ' ')
    expect(el.value).toBe('Alpha Beअए eta')
    act(() => { fireEvent.blur(el) })
    expect(el.value).toBe('Alpha Beअए एta')
  })

  it('leaves the app text also when it ends as the held word does', () => {
    const el = setup()
    type(el, 'Gr')
    el.value = 'Gr The petitioner filed for'
    caret(el, el.value.length - 1)
    type(el, 'u')
    act(() => { fireEvent.blur(el) })
    expect(el.value).toBe('Gr The petitioner filed four')
  })

  it('keeps one word when a key is typed at the start of the waiting word', () => {
    const el = setup('Alpha ')
    type(el, 'ktaba')
    caret(el, 6)
    type(el, 'i')
    expect(el.value).toBe('Alpha iktaba')
    act(() => { fireEvent.blur(el) })
    expect(el.value).toBe('Alpha किताब')
  })

  it('converts after a letter is added inside it', () => {
    const el = setup()
    type(el, 'Gr')
    caret(el, 1)
    type(el, 'a')
    caret(el, el.value.length)
    type(el, ' ')
    expect(el.value).toBe('घर ')
  })

  it('converts after a Backspace inside it', () => {
    const el = setup('राम ')
    type(el, 'Gaxr')
    caret(el, 7)
    backspace(el)
    caret(el, el.value.length)
    type(el, ' ')
    expect(el.value).toBe('राम घर ')
  })

  it('converts after a selected letter inside it is replaced', () => {
    const el = setup()
    type(el, 'Gxr')
    caret(el, 1, 2)
    type(el, 'a')
    caret(el, el.value.length)
    type(el, ' ')
    expect(el.value).toBe('घर ')
  })

  it('leaves older English alone while it does so', () => {
    const el = setup('Alpha ')
    type(el, 'Gr')
    caret(el, 7)
    type(el, 'a')
    caret(el, el.value.length)
    type(el, ' ')
    expect(el.value).toBe('Alpha घर ')
  })
})

const leave = (el: HTMLTextAreaElement): void => {
  act(() => {
    el.blur()
  })
}

describe('a Shusha word left with the caret somewhere else', () => {
  it('is converted when the box is left, as it is by sound', () => {
    const el = setup()
    type(el, 'Gar Gar')
    caret(el, 1)
    leave(el)
    expect(el.value).toBe('घर घर')
    expect(el.selectionStart).toBe(1)
  })

  it('is converted when typed in the middle of older text', () => {
    const el = setup('Alpha Beta')
    caret(el, 6)
    type(el, 'Gar')
    caret(el, 0)
    leave(el)
    expect(el.value).toBe('Alpha घरBeta')
  })

  it('leaves text the app wrote since alone', () => {
    const el = setup()
    type(el, 'Gar')
    el.value = 'Gar Beta'
    caret(el, 0)
    leave(el)
    expect(el.value).toBe('Gar Beta')
  })
})
