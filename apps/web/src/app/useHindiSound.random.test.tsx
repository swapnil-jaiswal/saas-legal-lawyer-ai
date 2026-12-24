// A seeded random check of the by-sound hook against the one rule: only the word just typed ever changes.
// Old text is written in letters that are never typed, so any rewrite of it shows at once. Each step reads the
// real field and checks that every old letter is still there, byte for byte and in its order; the check never goes
// through hindiSoundCommit. Sequences type in two fields and in two places of a field, Backspace, forward delete,
// click, select, and insert a whole word in one event. Every string here is invented.
import { describe, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiSoundStore } from '../lib/hindiSoundStore'
import { useHindiSound } from './useHindiSound'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

/** Seeded generator (mulberry32), so any failure can be replayed from its seed. */
const random = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Letters the generator types: disjoint from OLD_RE, so an old letter can never be a typed one. */
const TYPED = 'aeioukmnrstdlghy'
const OLD_LETTERS = 'bcfjpqvwxz0123456789'
const OLD_RE = new RegExp(`[${OLD_LETTERS}]`)
const OLD_TEXTS = [
  'bcfj jpq vwxz',
  'bqvw xzj fcpj 12',
  'cfjp pvb zbcq 9',
  'vwxz bcfq 345',
  'bfjp bcpq 08 xz',
]
const WORDS = ['kal', 'mera', 'ghar', 'tum', 'aadesh', 'nyayalaya']

const oldOf = (text: string): string => Array.from(text).filter((ch) => OLD_RE.test(ch)).join('')
const countOld = (text: string): number => Array.from(text).filter((ch) => OLD_RE.test(ch)).length

interface Field {
  el: HTMLTextAreaElement
  /** Every old letter the field should still hold, in order. */
  old: string
  caret: number
}

const runOne = (rng: () => number): void => {
  const pick = (list: readonly string[]): string => list[Math.floor(rng() * list.length)] ?? ''
  const int = (n: number): number => Math.floor(rng() * n)
  const fields: Field[] = [0, 1].map(() => {
    const text = rng() < 0.2 ? '' : pick(OLD_TEXTS)
    const el = document.createElement('textarea')
    el.value = text
    document.body.appendChild(el)
    return { el, old: oldOf(text), caret: text.length }
  })
  const check = (where: string): void => {
    for (const f of fields) {
      const got = oldOf(f.el.value)
      if (got !== f.old) {
        throw new Error(`${where}: old text ${JSON.stringify(f.old)} became ${JSON.stringify(got)} in ${JSON.stringify(f.el.value)}`)
      }
    }
  }
  let focused = 0
  const place = (f: Field): void => {
    const at = Math.min(Math.max(f.caret, 0), f.el.value.length)
    f.el.setSelectionRange(at, at)
  }
  const focus = (at: number): void => {
    if (focused === at) return
    const from = fields[focused] as Field
    const to = fields[at] as Field
    from.el.blur()
    fireEvent.focusOut(from.el)
    check('focus out')
    to.el.focus()
    fireEvent.focusIn(to.el)
    to.caret = to.el.selectionStart ?? to.caret
    place(to)
    focused = at
  }
  const first = fields[0] as Field
  first.el.focus()
  fireEvent.focusIn(first.el)
  first.caret = first.el.selectionStart ?? first.caret
  place(first)
  let oldValue = first.el.value

  const noteRemoval = (f: Field, start: number, end: number): void => {
    if (end <= start) return
    const beforeOld = countOld(oldValue.slice(0, start))
    const removedOld = countOld(oldValue.slice(start, end))
    f.old = f.old.slice(0, beforeOld) + f.old.slice(beforeOld + removedOld)
  }
  const insert = (f: Field, text: string, oneEvent: boolean): void => {
    oldValue = f.el.value
    const start = f.el.selectionStart ?? f.caret
    const end = f.el.selectionEnd ?? start
    noteRemoval(f, start, end)
    if (oneEvent) {
      f.el.value = oldValue.slice(0, start) + text + oldValue.slice(end)
      f.el.setSelectionRange(start + text.length, start + text.length)
      fireEvent.input(f.el, { inputType: 'insertText', data: text })
      f.caret = f.el.selectionStart ?? start + text.length
      return
    }
    let value = oldValue.slice(0, start) + oldValue.slice(end)
    let at = start
    for (const ch of text) {
      value = value.slice(0, at) + ch + value.slice(at)
      f.el.value = value
      f.el.setSelectionRange(at + ch.length, at + ch.length)
      fireEvent.input(f.el, { inputType: 'insertText', data: ch })
      value = f.el.value
      at = Math.min(f.el.selectionStart ?? at + ch.length, value.length)
    }
    f.caret = at
  }
  /** A whole word composed by a phone keyboard: compositionstart, the input with its data, compositionend. */
  const insertComposed = (f: Field, text: string): void => {
    oldValue = f.el.value
    const start = f.el.selectionStart ?? f.caret
    const end = f.el.selectionEnd ?? start
    noteRemoval(f, start, end)
    f.el.value = oldValue.slice(0, start) + text + oldValue.slice(end)
    f.el.setSelectionRange(start + text.length, start + text.length)
    fireEvent.compositionStart(f.el)
    fireEvent.input(f.el, { inputType: 'insertCompositionText', data: text, isComposing: true })
    fireEvent.compositionEnd(f.el, { data: text })
    fireEvent.input(f.el, { inputType: 'insertFromComposition', data: text })
    f.caret = f.el.selectionStart ?? start + text.length
  }
  const pressUndo = (f: Field): void => {
    fireEvent.keyDown(f.el, { key: 'z', ctrlKey: true })
    f.caret = f.el.selectionStart ?? f.caret
  }

  const steps = 8 + int(10)
  for (let step = 0; step < steps; step += 1) {
    if (rng() < 0.14) focus(1 - focused)
    const f = fields[focused] as Field
    const el = f.el
    const len = el.value.length
    if (f.caret > len) f.caret = len
    const roll = rng()
    if (roll < 0.3) {
      const ch = TYPED.charAt(int(TYPED.length))
      insert(f, ch, true)
    } else if (roll < 0.46) {
      const word = pick(WORDS) + (rng() < 0.5 ? ' ' : '')
      insert(f, word, true)
    } else if (roll < 0.62) {
      const word = pick(WORDS).slice(0, 2 + int(3))
      place(f)
      insert(f, word, false)
    } else if (roll < 0.72) {
      place(f)
      f.el.setSelectionRange(f.caret, f.caret)
      if (f.caret > 0) {
        oldValue = el.value
        const at = f.caret
        noteRemoval(f, at - 1, at)
        el.value = oldValue.slice(0, at - 1) + oldValue.slice(at)
        el.setSelectionRange(at - 1, at - 1)
        fireEvent.input(el, { inputType: 'deleteContentBackward' })
        f.caret = el.selectionStart ?? at - 1
      }
    } else if (roll < 0.79) {
      if (f.caret < len) {
        oldValue = el.value
        const at = f.caret
        noteRemoval(f, at, at + 1)
        el.value = oldValue.slice(0, at) + oldValue.slice(at + 1)
        el.setSelectionRange(at, at)
        fireEvent.input(el, { inputType: 'deleteContentForward' })
        f.caret = el.selectionStart ?? at
      }
    } else if (roll < 0.86) {
      // A click: move the caret, sometimes into the middle of the old text.
      f.caret = int(len + 1)
      el.setSelectionRange(f.caret, f.caret)
    } else if (roll < 0.93) {
      // A selection, which the next typing step replaces.
      const start = int(len + 1)
      const end = start + int(len - start + 1)
      f.caret = start
      el.setSelectionRange(start, end)
      if (rng() < 0.5) insert(f, pick(WORDS) + ' ', true)
    } else if (roll < 0.96) {
      // A composed word, as a phone keyboard sends it.
      place(f)
      insertComposed(f, pick(WORDS) + (rng() < 0.5 ? ' ' : ''))
    } else if (roll < 0.972) {
      // A letter corrected inside the word just typed.
      const pos = Math.max(0, (el.selectionStart ?? len) - 1 - int(Math.min(3, len)))
      f.caret = pos
      el.setSelectionRange(pos, pos)
      insert(f, TYPED.charAt(int(TYPED.length)), true)
    } else if (roll < 0.982) {
      // A letter replaced inside the word just typed.
      if (len > 0) {
        place(f)
        const pos = Math.max(0, Math.min((el.selectionStart ?? len) - 1 - int(Math.min(3, len)), len - 1))
        f.caret = pos
        el.setSelectionRange(pos, Math.min(pos + 1, len))
        insert(f, TYPED.charAt(int(TYPED.length)), true)
      }
    } else if (roll < 0.99) {
      // A space put inside a word.
      if (len > 0) {
        place(f)
        const pos = Math.max(0, Math.min((el.selectionStart ?? len) - 1 - int(Math.min(4, len)), len))
        f.caret = pos
        el.setSelectionRange(pos, pos)
        insert(f, ' ', true)
      }
    } else if (roll < 0.995) {
      // A key typed at another place in the same field.
      f.caret = int(len + 1)
      place(f)
      insert(f, TYPED.charAt(int(TYPED.length)), true)
    } else {
      // Undo after typing in another place: a word typed elsewhere, the undo, then leaving the field.
      f.caret = int(len + 1)
      place(f)
      insert(f, pick(WORDS) + (rng() < 0.5 ? ' ' : ''), true)
      pressUndo(f)
      check('undo')
      focus(1 - focused)
    }
    check(`seed step ${step}`)
  }
  for (const f of fields) f.el.remove()
}

const runBatch = (seed: number, runs: number): void => {
  for (let run = 0; run < runs; run += 1) {
    const hook = renderHook(() => useHindiSound(createHindiSoundStore(memory())))
    act(() => {
      hook.result.current.setOn(true)
    })
    try {
      runOne(random(seed + run * 7919))
    } catch (error) {
      hook.unmount()
      throw new Error(`seed ${seed} run ${run}: ${(error as Error).message}`, { cause: error })
    }
    hook.unmount()
  }
}

describe('the old text never changes: 4,000 seeded sequences in two parts', () => {
  it('part one: 2,000 sequences', () => {
    runBatch(0x51a7e, 2000)
  }, 120000)

  it('part two: 2,000 sequences', () => {
    runBatch(0x9c3f1, 2000)
  }, 120000)
})
