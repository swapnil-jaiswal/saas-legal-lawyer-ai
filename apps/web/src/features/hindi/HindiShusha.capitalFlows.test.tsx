// 300 seeded random flows of typing, pasting, dropping, replacing, deleting, moving, blurring and undoing.
// The old text and the pasted text are written in capitals: no key typed may ever change a capital letter.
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

const erase = (el: HTMLTextAreaElement, start: number, end: number): void => {
  const from = Math.max(0, Math.min(start, end))
  const to = Math.max(from, Math.min(Math.max(start, end), el.value.length))
  act(() => {
    el.setSelectionRange(from, to)
    fireEvent.keyDown(el, { key: 'Backspace' })
    el.value = el.value.slice(0, from) + el.value.slice(to)
    el.setSelectionRange(from, from)
    fireEvent.input(el, { inputType: 'deleteContentBackward' })
  })
}

const caps = (text: string): string => text.replace(/[^A-Z]/g, '')

const isSubsequence = (small: string, big: string): boolean => {
  let at = 0
  for (const ch of big) {
    if (at < small.length && ch === small[at]) at += 1
  }
  return at === small.length
}

const seeded = (seed: number) => (): number => {
  let t = (seed += 0x6d2b79f5)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const WORDS = ['GAMMA', 'DELTA', 'OMEGA', 'KAPPA', 'SIGMA']
const KEYS = 'abcdefghiklmnoprstuvy '

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('capitals in old and pasted text through random flows', () => {
  it('never changes a capital letter in 300 seeded flows', () => {
    const random = seeded(20261229)
    for (let flow = 0; flow < 300; flow += 1) {
      const el = setup('ALPHA BETA')
      let previous = caps(el.value)
      for (let step = 0; step < 10; step += 1) {
        const pick = random()
        const at = Math.floor(random() * (el.value.length + 1))
        if (pick < 0.4) {
          el.setSelectionRange(at, at)
          fireEvent.mouseDown(el)
          const count = 1 + Math.floor(random() * 4)
          let keys = ''
          for (let i = 0; i < count; i += 1) keys += KEYS.charAt(Math.floor(random() * KEYS.length))
          type(el, keys)
          expect(caps(el.value), `flow ${flow} step ${step} type`).toBe(previous)
        } else if (pick < 0.55) {
          insertAt(el, at, WORDS[Math.floor(random() * WORDS.length)] ?? 'GAMMA', 'insertFromPaste')
          const now = caps(el.value)
          expect(isSubsequence(previous, now), `flow ${flow} step ${step} paste`).toBe(true)
          previous = now
        } else if (pick < 0.65) {
          insertAt(el, at, WORDS[Math.floor(random() * WORDS.length)] ?? 'DELTA', 'insertFromDrop')
          const now = caps(el.value)
          expect(isSubsequence(previous, now), `flow ${flow} step ${step} drop`).toBe(true)
          previous = now
        } else if (pick < 0.72) {
          insertAt(el, at, WORDS[Math.floor(random() * WORDS.length)] ?? 'OMEGA', 'insertReplacementText')
          const now = caps(el.value)
          expect(isSubsequence(previous, now), `flow ${flow} step ${step} replace`).toBe(true)
          previous = now
        } else if (pick < 0.85) {
          const to = Math.min(el.value.length, at + Math.floor(random() * 4))
          erase(el, at, to)
          const now = caps(el.value)
          expect(isSubsequence(now, previous), `flow ${flow} step ${step} delete`).toBe(true)
          previous = now
        } else if (pick < 0.92) {
          el.setSelectionRange(at, at)
          fireEvent.mouseDown(el)
          expect(caps(el.value), `flow ${flow} step ${step} move`).toBe(previous)
        } else if (pick < 0.97) {
          act(() => {
            fireEvent.blur(el)
          })
          expect(caps(el.value), `flow ${flow} step ${step} blur`).toBe(previous)
          el.focus()
        } else {
          act(() => {
            fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
          })
          previous = caps(el.value)
        }
      }
      cleanup()
      document.body.innerHTML = ''
    }
  })
})
