// An edit at another place in the field before a Shusha word has ended still converts that pending word.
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

const select = (el: HTMLTextAreaElement, start: number, end = start): void => {
  el.setSelectionRange(start, end)
  fireEvent.mouseDown(el)
}

const erase = (el: HTMLTextAreaElement, start: number, end: number): void => {
  act(() => {
    el.setSelectionRange(start, end)
    fireEvent.keyDown(el, { key: 'Backspace' })
    el.value = el.value.slice(0, start) + el.value.slice(end)
    el.setSelectionRange(start, start)
    fireEvent.input(el, { inputType: 'deleteContentBackward' })
  })
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('a pending Shusha word when the text is edited elsewhere', () => {
  it('is converted when another word is typed before it, and the new word converts too on leaving', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    select(el, 0)
    type(el, 'kma- ')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('कर्म Alpha Betaकिताब')
  })

  it('converts the waiting copy, not an earlier same-letter copy, when a copy before it is deleted', () => {
    const el = setup('XiktabaiktabaZ')
    select(el, 7)
    type(el, 'iktaba')
    erase(el, 1, 7)
    expect(el.value).toBe('XकिताबiktabaZ')
  })

  it('is converted when older text before it is deleted and a space is typed at the end', () => {
    const el = setup('alpha ')
    type(el, 'iktaba')
    erase(el, 0, 5)
    select(el, el.value.length)
    type(el, ' ')
    expect(el.value).toBe(' किताब ')
  })

  it('deletes a key typed before the waiting word with Backspace, and the waiting word stays converted', () => {
    const el = setup('Alpha Beta ')
    type(el, 'kml')
    select(el, 0)
    type(el, 'x')
    expect(el.value).toBe('xAlpha Beta कम्ल्')
    act(() => {
      el.setSelectionRange(1, 1)
      const kept = fireEvent.keyDown(el, { key: 'Backspace' }) === false
      if (kept) return
      el.value = el.value.slice(0, 0) + el.value.slice(1)
      el.setSelectionRange(0, 0)
      fireEvent.input(el, { inputType: 'deleteContentBackward' })
    })
    expect(el.value).toBe('Alpha Beta कम्ल्')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('Alpha Beta कम्ल्')
  })

  it('converts the waiting word when text is dropped before it with the dropped text left selected', () => {
    const el = setup('Alpha Beta ')
    type(el, 'kml')
    act(() => {
      el.setSelectionRange(0, 0)
      el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'insertFromDrop' }))
      el.value = 'GAMMA ' + el.value
      el.setSelectionRange(0, 6)
      fireEvent.input(el, { inputType: 'insertFromDrop' })
    })
    expect(el.value).toBe('GAMMA Alpha Beta कम्ल्')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('GAMMA Alpha Beta कम्ल्')
  })

  it('converts the waiting word when dictated text is put in before it, and the dictation stays as dictated', () => {
    const el = setup('Alpha Beta ')
    type(el, 'kml')
    act(() => {
      el.setSelectionRange(0, 0)
      el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'insertFromDictation' }))
      el.value = 'GAMMA ' + el.value
      el.setSelectionRange(6, 6)
      fireEvent.input(el, { inputType: 'insertFromDictation' })
    })
    expect(el.value).toBe('GAMMA Alpha Beta कम्ल्')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('GAMMA Alpha Beta कम्ल्')
  })

  it('keeps the rest of the waiting word waiting after a history undo of one letter', () => {
    const el = setup('Alpha Beta ')
    type(el, 'kml')
    act(() => {
      el.value = 'Alpha Beta km'
      el.setSelectionRange(13, 13)
      fireEvent.input(el, { inputType: 'historyUndo' })
    })
    expect(el.value).toBe('Alpha Beta km')
    type(el, 'l ')
    expect(el.value).toBe('Alpha Beta कम्ल् ')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('Alpha Beta कम्ल् ')
  })

  it('keeps the waiting word for a history redo after an undo takes the whole word back', () => {
    const el = setup('Alpha ')
    type(el, 'kml')
    act(() => {
      el.value = 'Alpha '
      el.setSelectionRange(6, 6)
      fireEvent.input(el, { inputType: 'historyUndo' })
    })
    expect(el.value).toBe('Alpha ')
    act(() => {
      el.value = 'Alpha kml'
      el.setSelectionRange(9, 9)
      fireEvent.input(el, { inputType: 'historyRedo' })
    })
    expect(el.value).toBe('Alpha kml')
    type(el, ' ')
    expect(el.value).toBe('Alpha कम्ल् ')
  })

  it('converts only the letters before a space typed inside the waiting word, and keeps the rest waiting', () => {
    const el = setup('Alpha Beta ')
    type(el, 'kml')
    select(el, 13)
    type(el, ' ')
    expect(el.value).toBe('Alpha Beta कम् l')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('Alpha Beta कम् ल्')
  })

  it('converts only the waiting word when a key is typed into the old text after it', () => {
    const el = setup('Alpha Beta')
    select(el, 0)
    type(el, 'iktaba')
    select(el, 12)
    type(el, 'k')
    expect(el.value).toContain('किताब')
    expect(el.value).toContain('Alpha')
    expect(el.value).toContain('Beta')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toContain('Alpha')
    expect(el.value).toContain('Beta')
  })
})
