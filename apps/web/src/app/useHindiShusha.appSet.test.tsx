// The Shusha keys hook when the app sets the whole field to one character and the advocate leaves it.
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

describe('the Shusha keys hook and a one-character field set by the app', () => {
  it('does not convert the app character when the field loses the focus', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    act(() => {
      hook.result.current.setOn(true)
    })
    const el = document.createElement('textarea')
    el.value = 'rama '
    document.body.appendChild(el)
    el.focus()
    fireEvent.focusIn(el)

    // The app writes one character into the field, with no input event.
    el.value = 'k'
    el.setSelectionRange(1, 1)
    fireEvent.focusOut(el)
    expect(el.value).toBe('k')
    hook.unmount()
    el.remove()
  })
})
