// A seeded random comparison of the by-sound hook against the repaired base rules (the word the caret touches stays
// out of the base, the text after the caret stays in it, and a deletion keeps the base only while the base is still
// the field with one run of typed letters left out). Every string here is invented.
//
// The hook runs on two plain textareas. Beside it a small model does the same steps with the same base rules and the
// same core conversion (hindiSoundCommit), a paste and the app setting the field put the whole field in the base, and
// one undo straight after a conversion takes it back. The hook's field is read back after every step and must equal
// the model's text character for character: a character the model holds as typed English text (old text, pasted
// text, app text, the letters of a word not yet finished) is never changed, so no character the advocate did not
// type by sound ever changes.
import { describe, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { hindiSoundCommit } from '@arzi/core/hindiSoundText'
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

const LETTERS = 'aaaeiiooukmnrstdghlyx bcp'.replace(/[^a-z ]/g, '')
// Old text is written in capitalised words, as names and headings are, so the scheme leaves it alone either way.
const APP_TEXTS = ['the old english text', 'invented words here', 'draft text', 'Old Heading Text']
const PASTES = ['kal ghar ', 'abc def ', 'nyayalaya ']

const beforeCaretWord = (text: string, caret: number): string => {
  let at = Math.max(0, Math.min(Math.trunc(caret), text.length))
  while (at > 0 && /\S/.test(text.charAt(at - 1))) at -= 1
  return text.slice(0, at)
}

interface UndoRecord {
  before: string
  caretBefore: number
  after: string
  baseBefore: string
  restored?: boolean
}

/** A field as the r/main hook sees it: value, caret and the base the conversion reads from. */
interface Model {
  value: string
  caret: number
  base: string | undefined
  undo: UndoRecord | null
}

const clamp = (value: number, length: number): number =>
  Math.min(Math.max(Number.isInteger(value) ? value : 0, 0), length)

/** The r/main typing step: one conversion; no write when nothing changed. */
const modelCommit = (m: Model, final: boolean): void => {
  if (m.base === undefined) {
    m.base = m.value
    return
  }
  const text = m.value
  const base = m.base
  const caret = clamp(m.caret, text.length)
  const step = hindiSoundCommit(text, base, caret, { final })
  if (step.changed === false || step.text === text) return
  const place = clamp(step.caret, step.text.length)
  m.base = beforeCaretWord(step.text, place) + step.text.slice(place)
  m.undo = { before: text, caretBefore: caret, after: step.text, baseBefore: base }
  m.value = step.text
  m.caret = place
}

const modelTyping = (m: Model, text: string): void => {
  m.undo = null
  m.value = m.value.slice(0, m.caret) + text + m.value.slice(m.caret)
  m.caret += text.length
  modelCommit(m, false)
}

const modelDelete = (m: Model, forward: boolean): void => {
  m.undo = null
  if (forward) {
    if (m.caret < m.value.length) m.value = m.value.slice(0, m.caret) + m.value.slice(m.caret + 1)
  } else if (m.caret > 0) {
    m.value = m.value.slice(0, m.caret - 1) + m.value.slice(m.caret)
    m.caret -= 1
  }
  // The base stays only while it is still the field with one run of typed letters left out.
  const base = m.base
  if (base !== undefined) {
    const limit = Math.min(m.value.length, base.length)
    let prefix = 0
    while (prefix < limit && m.value.charAt(prefix) === base.charAt(prefix)) prefix += 1
    const rest = base.slice(prefix)
    m.base = m.value.length >= prefix + rest.length && m.value.endsWith(rest) ? base : m.value
  }
}

const modelPaste = (m: Model, text: string): void => {
  m.undo = null
  m.value = m.value.slice(0, m.caret) + text + m.value.slice(m.caret)
  m.caret += text.length
  m.base = m.value
}

/** The app redraws the field with its own text, with no input event: the base does not move. */
const modelAppSet = (m: Model, text: string): void => {
  m.value = text
  m.caret = text.length
}

const modelUndo = (m: Model): void => {
  const record = m.undo
  if (record === null) return
  if (m.value !== record.after && m.value !== record.before) {
    m.undo = null
    return
  }
  if (record.restored === true) return
  m.undo = { ...record, restored: true }
  m.base = record.baseBefore
  m.value = record.before
  m.caret = Math.min(record.caretBefore, record.before.length)
}

const modelFocusOut = (m: Model): void => {
  modelCommit(m, true)
  m.undo = null
}

const modelFocusIn = (m: Model): void => {
  m.base = m.value
  m.undo = null
}

/**
 * Reads the hook's field against the model's text: equal character for character. Returns where each offset of the
 * model's text stands in the field.
 */
const align = (m: Model, got: string): number[] => {
  const want = m.value
  if (want !== got) {
    let at = 0
    while (at < want.length && at < got.length && want.charAt(at) === got.charAt(at)) at += 1
    throw new Error(`differs at ${at}: model ${JSON.stringify(want)} got ${JSON.stringify(got)}`)
  }
  const map: number[] = []
  for (let k = 0; k <= want.length; k += 1) map.push(k)
  return map
}

interface Field {
  model: Model
  el: HTMLTextAreaElement
}

const place = (f: Field, map: number[]): void => {
  const at = map[clamp(f.model.caret, f.model.value.length)] ?? 0
  f.el.setSelectionRange(at, at)
}

/** Offsets of the model's text a caret can stand at, outside the middle of converted Devanagari. */
const validCarets = (m: Model, map: number[]): number[] => {
  const out: number[] = []
  for (let k = 0; k <= m.value.length; k += 1) {
    const left = k === 0 || (map[k] ?? 0) - (map[k - 1] ?? 0) === 1
    const right = k === m.value.length || (map[k + 1] ?? 0) - (map[k] ?? 0) === 1
    if (left && right) out.push(k)
  }
  return out
}

const runOne = (rng: () => number): void => {
  const pick = (list: readonly string[]): string => list[Math.floor(rng() * list.length)] ?? ''
  const int = (n: number): number => Math.floor(rng() * n)
  const fields: Field[] = [0, 1].map(() => {
    const text = rng() < 0.5 ? '' : pick(APP_TEXTS)
    const el = document.createElement('textarea')
    el.value = text
    document.body.appendChild(el)
    return { model: { value: text, caret: text.length, base: undefined, undo: null }, el }
  })
  const first = fields[0] as Field
  let focused = 0
  const placeAll = (): void => {
    for (const item of fields) place(item, align(item.model, item.el.value))
  }
  const focus = (at: number): void => {
    if (focused === at) return
    const old = fields[focused] as Field
    const next = fields[at] as Field
    old.el.blur()
    modelFocusOut(old.model)
    align(old.model, old.el.value)
    next.el.focus()
    fireEvent.focusIn(next.el)
    modelFocusIn(next.model)
    place(next, align(next.model, next.el.value))
    focused = at
  }
  first.el.focus()
  modelFocusIn(first.model)
  placeAll()
  fireEvent.focusIn(first.el)

  const steps = 6 + int(10)
  for (let step = 0; step < steps; step += 1) {
    if (rng() < 0.12) focus(1 - focused)
    const f = fields[focused] as Field
    const m = f.model
    const el = f.el
    const map = align(m, el.value)
    const valid = validCarets(m, map)
    if (valid.includes(m.caret) === false) m.caret = valid[0] ?? 0
    place(f, map)
    const roll = rng()
    if (roll < 0.6) {
      const count = 1 + int(3)
      for (let n = 0; n < count; n += 1) {
        const char = LETTERS.charAt(int(LETTERS.length))
        const at = map[clamp(m.caret, m.value.length)] ?? 0
        el.value = el.value.slice(0, at) + char + el.value.slice(at)
        el.setSelectionRange(at + char.length, at + char.length)
        fireEvent.input(el, { inputType: 'insertText' })
        modelTyping(m, char)
        map.splice(0, map.length, ...align(m, el.value))
        place(f, map)
      }
    } else if (roll < 0.7) {
      if (m.caret > 0 && (map[m.caret] ?? 0) - (map[m.caret - 1] ?? 0) === 1) {
        const at = map[m.caret] ?? 0
        el.value = el.value.slice(0, at - 1) + el.value.slice(at)
        el.setSelectionRange(at - 1, at - 1)
        fireEvent.input(el, { inputType: 'deleteContentBackward' })
        modelDelete(m, false)
        align(m, el.value)
        placeAll()
      }
    } else if (roll < 0.77) {
      if (m.caret < m.value.length && (map[m.caret + 1] ?? 0) - (map[m.caret] ?? 0) === 1) {
        const at = map[m.caret] ?? 0
        el.value = el.value.slice(0, at) + el.value.slice(at + 1)
        el.setSelectionRange(at, at)
        fireEvent.input(el, { inputType: 'deleteContentForward' })
        modelDelete(m, true)
        align(m, el.value)
        placeAll()
      }
    } else if (roll < 0.86) {
      m.caret = valid[Math.floor(rng() * valid.length)] ?? 0
      place(f, map)
    } else if (roll < 0.92) {
      const text = pick(PASTES)
      const at = map[clamp(m.caret, m.value.length)] ?? 0
      el.value = el.value.slice(0, at) + text + el.value.slice(at)
      el.setSelectionRange(at + text.length, at + text.length)
      fireEvent.input(el, { inputType: 'insertFromPaste' })
      modelPaste(m, text)
      align(m, el.value)
      placeAll()
    } else if (roll < 0.95) {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
      modelUndo(m)
      align(m, el.value)
      placeAll()
    } else if (roll < 0.975) {
      const text = pick(APP_TEXTS)
      el.value = text
      modelAppSet(m, text)
      el.setSelectionRange(text.length, text.length)
      align(m, el.value)
    } else {
      focus(1 - focused)
    }
    for (const item of fields) align(item.model, item.el.value)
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

describe('a random comparison with the r/main deletion base, 3,000 runs in two parts', () => {
  it('part one: 1,500 runs', () => {
    runBatch(0x51a7e, 1500)
  }, 120000)

  it('part two: 1,500 runs', () => {
    runBatch(0x9c3f1, 1500)
  }, 120000)
})
