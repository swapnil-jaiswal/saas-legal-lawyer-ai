// Three seeds of 1,000 random flows of typing, clicks, Backspace, drop, dictation and undo over Devanagari and
// English surroundings. A model keeps for every letter whether it was typed: only typed letters may change (a typed
// word may become its Devanagari form), and no letter is lost or doubled. Invented text only.
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { shushaToUnicode } from '@arzi/core/hindiShusha'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

/** f = parked (seed or pasted) letter, t = typed key not yet converted, s = typed letter already settled. */
type Kind = 'f' | 't' | 's'

interface Model {
  chars: string[]
  kind: Kind[]
}

const setup = (value: string) => {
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

/** Matches a typed run against the field: each letter stands as typed or as part of a Shusha conversion of keys. */
const matchTyped = (text: string, field: string, at: number, rest: (p: number) => Model | null): Model | null => {
  const src = Array.from(text)
  const walk = (i: number, p: number, accChars: string[], accKind: Kind[]): Model | null => {
    if (i === src.length) {
      const tail = rest(p)
      if (tail === null) return null
      return { chars: [...accChars, ...tail.chars], kind: [...accKind, ...tail.kind] }
    }
    const ch = src[i] ?? ''
    if (field.startsWith(ch, p)) {
      const got = walk(i + 1, p + ch.length, [...accChars, ch], [...accKind, 't'])
      if (got !== null) return got
    }
    for (let end = src.length; end > i; end -= 1) {
      const chunk = src.slice(i, end).join('')
      if (/^[\x21-\x7e]+$/.test(chunk) === false) continue
      const converted = shushaToUnicode(chunk)
      if (converted === chunk || field.startsWith(converted, p) === false) continue
      const shown = Array.from(converted)
      const got = walk(end, p + converted.length, [...accChars, ...shown], [...accKind, ...shown.map(() => 's' as Kind)])
      if (got !== null) return got
    }
    return null
  }
  return walk(0, at, [], [])
}

/** Fits the field to the model: parked and settled letters stand as they are, fresh typed words may convert whole. */
const sync = (model: Model, field: string): Model | null => {
  const segs: { kind: Kind; text: string }[] = []
  let i = 0
  while (i < model.chars.length) {
    let j = i
    while (j < model.chars.length && model.kind[j] === model.kind[i]) j += 1
    segs.push({ kind: model.kind[i] ?? 'f', text: model.chars.slice(i, j).join('') })
    i = j
  }
  const align = (index: number, at: number): Model | null => {
    if (index === segs.length) {
      if (at !== field.length) return null
      return { chars: [], kind: [] }
    }
    const seg = segs[index] ?? { kind: 'f', text: '' }
    if (seg.kind !== 't') {
      if (field.startsWith(seg.text, at) === false) return null
      const rest = align(index + 1, at + seg.text.length)
      if (rest === null) return null
      const chars = Array.from(seg.text)
      return { chars: [...chars, ...rest.chars], kind: [...chars.map(() => seg.kind), ...rest.kind] }
    }
    return matchTyped(seg.text, field, at, (p) => align(index + 1, p))
  }
  return align(0, 0)
}

/** After an undo the parked letters still stand; what lies between them was typed. */
const resync = (model: Model, field: string): Model | null => {
  const regions: { parked: boolean; text: string; kind: Kind[] }[] = []
  let i = 0
  while (i < model.chars.length) {
    let j = i
    while (j < model.chars.length && (model.kind[j] === 'f') === (model.kind[i] === 'f')) j += 1
    regions.push({ parked: model.kind[i] === 'f', text: model.chars.slice(i, j).join(''), kind: model.kind.slice(i, j) })
    i = j
  }
  // A parked region is an anchor; a typed region takes the text between anchors. Every anchor is tried where
  // it fits whole, so a letter that also occurs inside a typed region (a space, say) is not taken for one.
  const align = (index: number, at: number): Model | null => {
    if (index === regions.length) return at === field.length ? { chars: [], kind: [] } : null
    const region = regions[index]!
    if (region.parked === true) {
      if (field.startsWith(region.text, at) === false) return null
      const rest = align(index + 1, at + region.text.length)
      if (rest === null) return null
      const chars = Array.from(region.text)
      return { chars: [...chars, ...rest.chars], kind: [...chars.map(() => 'f' as Kind), ...rest.kind] }
    }
    for (let stop = at; stop <= field.length; stop += 1) {
      const rest = align(index + 1, stop)
      if (rest === null) continue
      const shown = Array.from(field.slice(at, stop))
      const same = shown.join('') === region.text
      return {
        chars: [...shown, ...rest.chars],
        kind: [...shown.map((_, k) => (same && (region.kind[k] === 's' || region.kind[k] === 't') ? region.kind[k]! : 't') as Kind), ...rest.kind],
      }
    }
    return null
  }
  return align(0, 0)
}

const modelOf = (text: string): Model => ({ chars: Array.from(text), kind: Array.from(text).map(() => 'f' as Kind) })

const clickAt = (el: HTMLTextAreaElement, at: number): void => {
  el.setSelectionRange(at, at)
  fireEvent.mouseDown(el)
}

const seeded = (seed: number) => (): number => {
  let t = (seed += 0x6d2b79f5)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const SEEDS = ['Alpha Beta Gamma', 'नमस्ते क्षेत्र ', 'Alpha नमस्ते Beta', 'कमल जल थल', 'Alpha Beta Gamma Delta', 'श्री कमल जल ']
const PASTE = ['GAMMA', 'BETA', 'नमस्ते ', 'DELTA', 'क्षेत्र ']
const KEYS = 'kaixmtradhsobeAef~&'

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

const runFlows = (randomAt: (flow: number) => () => number, from: number, count: number): void => {
    for (let flow = from; flow < from + count; flow += 1) {
      const random = randomAt(flow)
      const start = SEEDS[Math.floor(random() * SEEDS.length)] ?? 'Alpha Beta'
      const el = setup(start)
      let model = modelOf(start)
      for (let step = 0; step < 12; step += 1) {
        const pick = random()
        const label = `flow ${flow} step ${step}`
        const at = Math.floor(random() * (el.value.length + 1))
        const describe = () => `${label} field=${JSON.stringify(el.value)} model=${JSON.stringify(model.chars.join(''))} kinds=${model.kind.join('')}`
        if (pick < 0.36) {
          clickAt(el, at)
          const count = 1 + Math.floor(random() * 4)
          let keys = ''
          for (let i = 0; i < count; i += 1) keys += KEYS.charAt(Math.floor(random() * KEYS.length))
          if (random() < 0.3) keys += ' '
          for (const key of Array.from(keys)) {
            const caret = el.selectionStart
            act(() => {
              el.value = el.value.slice(0, caret) + key + el.value.slice(el.selectionEnd)
              el.setSelectionRange(caret + 1, caret + 1)
              fireEvent.input(el, { inputType: 'insertText', data: key })
            })
            model.chars.splice(caret, 0, key)
            model.kind.splice(caret, 0, 't')
            const next = sync(model, el.value)
            expect(next, `${describe()} type ${JSON.stringify(key)} at ${caret}`).not.toBeNull()
            if (next !== null) model = next
          }
        } else if (pick < 0.54) {
          const kind = random()
          const inputType = kind < 0.25 ? 'insertFromPaste'
            : kind < 0.55 ? 'insertFromDrop'
              : kind < 0.75 ? 'insertReplacementText' : 'insertFromDictation'
          const text = PASTE[Math.floor(random() * PASTE.length)] ?? 'GAMMA'
          const selected = inputType === 'insertFromDrop' && random() < 0.5
          act(() => {
            el.setSelectionRange(at, at)
            el.value = el.value.slice(0, at) + text + el.value.slice(at)
            if (selected) el.setSelectionRange(at, at + text.length)
            else el.setSelectionRange(at + text.length, at + text.length)
            fireEvent.input(el, { inputType })
          })
          const inserted = Array.from(text)
          model.chars.splice(at, 0, ...inserted)
          model.kind.splice(at, 0, ...inserted.map(() => 'f' as Kind))
          const next = sync(model, el.value)
          expect(next, `${describe()} ${inputType}${selected ? ' selected' : ''}`).not.toBeNull()
          if (next !== null) model = next
        } else if (pick < 0.66) {
          const to = Math.min(el.value.length, at + Math.floor(random() * 4))
          act(() => {
            el.setSelectionRange(at, to)
            fireEvent.keyDown(el, { key: 'Backspace' })
            el.value = el.value.slice(0, at) + el.value.slice(to)
            el.setSelectionRange(at, at)
            fireEvent.input(el, { inputType: 'deleteContentBackward' })
          })
          model.chars.splice(at, to - at)
          model.kind.splice(at, to - at)
          let next = sync(model, el.value)
          // A Backspace right after a conversion takes that conversion back (one-step undo) instead of deleting.
          if (next === null) next = resync(model, el.value)
          expect(next, `${describe()} delete`).not.toBeNull()
          if (next !== null) model = next
        } else if (pick < 0.74) {
          clickAt(el, at)
          const next = sync(model, el.value)
          expect(next, `${describe()} move`).not.toBeNull()
          if (next !== null) model = next
        } else if (pick < 0.82) {
          act(() => {
            fireEvent.blur(el)
          })
          const next = sync(model, el.value)
          expect(next, `${describe()} blur`).not.toBeNull()
          if (next !== null) model = next
          el.focus()
        } else if (pick < 0.9) {
          const before = el.value
          act(() => {
            fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
          })
          if (el.value !== before) {
            const next = resync(model, el.value)
            expect(next, `${describe()} undo`).not.toBeNull()
            if (next !== null) model = next
          }
        } else {
          // The browser's own undo of the last typed letter: the rightmost letter still standing as typed.
          let idx = -1
          for (let k = 0; k < model.kind.length; k += 1) if (model.kind[k] === 't') idx = k
          if (idx >= 0) {
            const offset = model.chars.slice(0, idx).reduce((sum, ch) => sum + ch.length, 0)
            const cut = model.chars[idx] ?? ''
            act(() => {
              el.value = el.value.slice(0, offset) + el.value.slice(offset + cut.length)
              el.setSelectionRange(offset, offset)
              fireEvent.input(el, { inputType: 'historyUndo' })
            })
            model.chars.splice(idx, 1)
            model.kind.splice(idx, 1)
            const next = sync(model, el.value)
            expect(next, `${describe()} history undo`).not.toBeNull()
            if (next !== null) model = next
          }
        }
      }
      cleanup()
      document.body.innerHTML = ''
    }
}

describe('only typed letters change through random flows with drop, dictation and history undo', () => {
  // Three new seeds of 1,000 flows, each in five parts of 200 so a part stays well under the test timeout.
  for (const seed of [20270101, 20270102, 20270103]) {
    const stream = (flow: number): (() => number) => seeded(seed + Math.imul(flow, 0x51ed270b))
    for (let part = 0; part < 5; part += 1) {
      it(`keeps parked letters and converts typed words whole in 1,000 flows on seed ${seed}, part ${part + 1}`, () => {
        runFlows(stream, part * 200, 200)
      })
    }
  }
})
