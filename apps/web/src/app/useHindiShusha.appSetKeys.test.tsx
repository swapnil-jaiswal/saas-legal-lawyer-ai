// Text the app writes into a focused field without an input event is never read as typed Shusha keys.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../lib/hindiShushaStore'
import { useHindiShusha } from './useHindiShusha'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

const typeReal = (el: HTMLTextAreaElement, key: string): void => {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  fireEvent.keyDown(el, { key })
  el.value = el.value.slice(0, start) + key + el.value.slice(end)
  const at = start + key.length
  el.setSelectionRange(at, at)
  fireEvent.input(el, { inputType: 'insertText', data: key })
}

describe('the Shusha keys hook and text the app writes itself', () => {
  it('does not read the app text as keys when the next real key is typed', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    act(() => {
      hook.result.current.setOn(true)
    })
    const el = document.createElement('textarea')
    document.body.appendChild(el)
    el.focus()
    fireEvent.focusIn(el)

    // The app writes text into the focused field with no input event.
    el.value = 'kml'
    el.setSelectionRange(3, 3)

    // A real space key is then typed.
    typeReal(el, ' ')
    expect(el.value).toBe('kml ')
    hook.unmount()
    el.remove()
  })
})

const focusedBox = () => {
  const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
  act(() => {
    hook.result.current.setOn(true)
  })
  const el = document.createElement('textarea')
  document.body.appendChild(el)
  el.focus()
  fireEvent.focusIn(el)
  return {
    el,
    done: () => {
      hook.unmount()
      el.remove()
    },
  }
}

/** The app writes text into the box with no input event, after what is already there. */
const appWrites = (el: HTMLTextAreaElement, text: string): void => {
  el.value = `${el.value}${text}`
  el.setSelectionRange(el.value.length, el.value.length)
}

describe('the Shusha keys hook, one order at a time of typed, written by the app and focus out', () => {
  const orders: { name: string; expected: string; run: (el: HTMLTextAreaElement, focusOut: () => void) => void }[] = [
    {
      name: 'typed, written by the app, focus out: nothing waiting is converted, the app text stays',
      expected: 'k note ',
      run: (el, focusOut) => {
        typeReal(el, 'k')
        appWrites(el, ' note ')
        focusOut()
      },
    },
    {
      name: 'typed, focus out, written by the app: the typed word converts, the app text stays',
      expected: 'क note ',
      run: (el, focusOut) => {
        typeReal(el, 'k')
        focusOut()
        appWrites(el, ' note ')
      },
    },
    {
      name: 'written by the app, typed, focus out: the app text stays, the typed word converts',
      expected: ' note क',
      run: (el, focusOut) => {
        appWrites(el, ' note ')
        typeReal(el, 'k')
        focusOut()
      },
    },
    {
      name: 'written by the app, focus out, typed: the app text stays and the typed word waits',
      expected: ' note k',
      run: (el, focusOut) => {
        appWrites(el, ' note ')
        focusOut()
        typeReal(el, 'k')
      },
    },
    {
      name: 'focus out, typed, written by the app: the app text stays',
      expected: 'k note ',
      run: (el, focusOut) => {
        focusOut()
        typeReal(el, 'k')
        appWrites(el, ' note ')
      },
    },
    {
      name: 'focus out, written by the app, typed: the app text stays and the typed word waits',
      expected: ' note k',
      run: (el, focusOut) => {
        focusOut()
        appWrites(el, ' note ')
        typeReal(el, 'k')
      },
    },
  ]

  it.each(orders)('$name', ({ expected, run }) => {
    const { el, done } = focusedBox()
    run(el, () => fireEvent.focusOut(el))
    expect(el.value).toBe(expected)
    done()
  })

  it('keeps the app text as it is when the field loses the focus', () => {
    const { el, done } = focusedBox()
    el.value = 'note '
    el.setSelectionRange(5, 5)
    fireEvent.focusOut(el)
    expect(el.value).toBe('note ')
    done()
  })
})