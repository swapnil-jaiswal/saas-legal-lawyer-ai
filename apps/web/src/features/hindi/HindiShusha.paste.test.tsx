// A paste, a drop or a replacement at another place while a Shusha word is still pending converts that word first.
// Invented text only.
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
  for (const key of Array.from(keys)) {
    act(() => {
      const start = el.selectionStart
      el.value = el.value.slice(0, start) + key + el.value.slice(el.selectionEnd)
      el.setSelectionRange(start + 1, start + 1)
      fireEvent.input(el, { inputType: 'insertText', data: key })
    })
  }
}

const insertAt = (el: HTMLTextAreaElement, start: number, text: string, inputType: string): void => {
  act(() => {
    el.setSelectionRange(start, start)
    el.value = el.value.slice(0, start) + text + el.value.slice(start)
    el.setSelectionRange(start + text.length, start + text.length)
    fireEvent.input(el, { inputType })
  })
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('a pending Shusha word when text arrives at another place', () => {
  it.each(['insertFromPaste', 'insertFromDrop', 'insertReplacementText'])(
    'is converted first when %s puts text before it, and the caret stays after the new text',
    (inputType) => {
      const el = setup('Alpha Beta')
      type(el, 'iktaba')
      insertAt(el, 0, 'zz ', inputType)
      expect(el.value).toBe('zz Alpha Betaकिताब')
      expect(el.selectionStart).toBe(3)
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('zz Alpha Betaकिताब')
    },
  )

  it('is converted first when text is pasted after it, with the caret after the pasted text', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    insertAt(el, el.value.length, 'zz ', 'insertFromPaste')
    expect(el.value).toBe('Alpha Betaकिताबzz ')
    expect(el.selectionStart).toBe('Alpha Betaकिताबzz '.length)
  })

  it('keeps its present behaviour when the paste falls on the pending word itself', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    act(() => {
      el.setSelectionRange(10, 16)
      el.value = 'Alpha Beta' + 'zz '
      el.setSelectionRange(13, 13)
      fireEvent.input(el, { inputType: 'insertFromPaste' })
    })
    expect(el.value).toBe('Alpha Betazz ')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('Alpha Betazz ')
  })

  it.each(['insertFromPaste', 'insertFromDrop', 'insertReplacementText'])(
    'keeps the pending word waiting when %s replaces a selection before it',
    (inputType) => {
      const el = setup('Alpha Beta ')
      type(el, 'kml')
      act(() => {
        el.setSelectionRange(6, 10)
        el.value = 'Alpha GAMMA kml'
        // A drop leaves the dropped text selected; the caret alone is at its end.
        if (inputType === 'insertFromDrop') el.setSelectionRange(6, 11)
        else el.setSelectionRange(11, 11)
        fireEvent.input(el, { inputType })
      })
      expect(el.value).toBe('Alpha GAMMA कम्ल्')
      act(() => {
        el.setSelectionRange(el.value.length, el.value.length)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha GAMMA कम्ल् ')
    },
  )

  it('takes the conversion back with one undo, and the paste stays', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    insertAt(el, 0, 'zz ', 'insertFromPaste')
    expect(el.value).toBe('zz Alpha Betaकिताब')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('zz Alpha Betaiktaba')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('zz Alpha Betaiktaba')
  })
})
