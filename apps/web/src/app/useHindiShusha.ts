// The Shusha keys listener (piece p8-shusha): one document listener over plain textareas, like useHindiSound.
// The typed words the advocate has finished turn into Unicode Devanagari through the pure core mapping;
// the word the caret still touches stays as typed until a space, Enter or leaving the field ends it.
// Pasted text, compositions, disabled fields and fields marked data-hindi-sound="off" are never touched.
import { useCallback, useEffect, useRef, useState } from 'react'
import { shushaCommit, shushaEdit, shushaToUnicode, shushaTypedRun } from '@arzi/core/hindiShusha'
import { HINDI_SOUND_OFF_ATTRIBUTE } from '../contractHindiSound'
import { HINDI_SHUSHA_SETTLE_EVENT, HINDI_SHUSHA_SHORTCUT_KEY } from '../contractHindiShusha'
import type { HindiShushaStore } from '../contractHindiShusha'
import type { HindiShortcutKey } from '../contractHindiSound'

export interface HindiShushaTyping {
  on: boolean
  setOn(on: boolean): void
  onKeyDown(event: HindiShortcutKey, toggle?: (next: boolean) => void): boolean
  convertField(field: HTMLTextAreaElement): void
  convertLastField(): boolean
}

/** One conversion that an undo straight after it can take back (same one-step undo as the by-sound hook). */
interface Undoable {
  before: string
  caretBefore: number
  after: string
  afterCaret: number
  baseBefore: string
  restored?: boolean
}

const isPlainTextarea = (field: unknown): field is HTMLTextAreaElement => {
  if (field === null || typeof field !== 'object') return false
  if (typeof HTMLTextAreaElement !== 'undefined' && field instanceof HTMLTextAreaElement) return true
  const shape = field as { tagName?: unknown; value?: unknown; setSelectionRange?: unknown; getAttribute?: unknown; dispatchEvent?: unknown }
  return (
    shape.tagName === 'TEXTAREA' &&
    typeof shape.value === 'string' &&
    typeof shape.setSelectionRange === 'function' &&
    typeof shape.getAttribute === 'function' &&
    typeof shape.dispatchEvent === 'function'
  )
}

const isField = (field: unknown): field is HTMLTextAreaElement => {
  if (isPlainTextarea(field) === false) return false
  if (field.disabled === true || field.readOnly === true) return false
  const type = (field.getAttribute('type') ?? '').trim().toLowerCase()
  if (type === 'password' || type === 'search') return false
  if ((field.getAttribute(HINDI_SOUND_OFF_ATTRIBUTE) ?? '').trim().toLowerCase() === 'off') return false
  if (field.isContentEditable === true) return false
  return true
}

const caretOf = (field: HTMLTextAreaElement): number => {
  const start = field.selectionStart
  if (typeof start !== 'number' || Number.isFinite(start) === false) return field.value.length
  if (start < 0) return 0
  return Math.min(start, field.value.length)
}

/** Where the text just put in ends: the caret, or the far end of a selection left over it after a drop. */
const editEndOf = (field: HTMLTextAreaElement): number => {
  const start = caretOf(field)
  const end = field.selectionEnd
  if (typeof end !== 'number' || Number.isFinite(end) === false) return start
  const capped = Math.min(Math.max(end, 0), field.value.length)
  return Math.max(start, capped)
}

const beforeCaretWord = (text: string, caret: number): string => {
  let at = Math.max(0, Math.min(Math.trunc(caret), text.length))
  while (at > 0 && /\S/.test(text.charAt(at - 1))) at -= 1
  return text.slice(0, at)
}

/** The word still being typed in one field: where it starts, the base it is left out of, and the field as last read. */
interface Held {
  start: number
  base: string
  value: string
}

/** Where one replacement that ends at the caret and puts in no space starts, or -1. */
const oneEditAt = (before: string, after: string, caret: number): number => {
  const rest = after.length - caret
  if (before.endsWith(after.slice(caret)) === false) return -1
  const most = Math.min(before.length - rest, caret)
  let same = 0
  while (same < most && before.charAt(same) === after.charAt(same)) same += 1
  if (/\s/.test(after.slice(same, caret))) return -1
  return same
}

/**
 * True when the field differs from the base only by the held word, the caret is inside it, not at its end, and one edit
 * without a space, ending at the caret, leads from the field as last read to this text: a text that the app itself wrote
 * into the field is not taken for the held word.
 */
const isInsideHeld = (text: string, held: Held, caret: number): boolean => {
  const tail = held.base.slice(held.start)
  const end = text.length - tail.length
  // A key typed at the held word's very start joins it, so the whole word is converted again from its letters.
  const editAt = caret >= held.start && caret < end ? oneEditAt(held.value, text, caret) : -1
  return editAt >= held.start && text.startsWith(held.base.slice(0, held.start)) && text.endsWith(tail)
}

/**
 * The pending word of `held`, still in `text` unchanged after one small edit at another place. The word is followed
 * by its place, moved by the edit, never found again by its letters: when the same letters stand twice, a deleted
 * copy before the waiting word shifts the waiting word only, and the other copy is left as it was.
 */
const pendingAfterEdit = (
  text: string,
  held: Held,
  caret: number,
  insert: boolean,
  many = false,
  selected: { start: number; end: number } | null = null,
): { start: number; end: number; editStart: number; editOldEnd: number } | null => {
  const pendingEnd = held.value.length - (held.base.length - held.start)
  if (held.start < 0 || pendingEnd <= held.start || pendingEnd > held.value.length) return null
  const word = held.value.slice(held.start, pendingEnd)
  // The edit of one key ends at the caret; its old range is [caret - typed, caret - delta), where `typed` is the one
  // code point a typed key leaves at the caret (none after a deletion or a newline).
  const delta = text.length - held.value.length
  const at = Math.min(Math.max(Number.isFinite(caret) ? Math.trunc(caret) : text.length, 0), text.length)
  let editOldEnd = at - delta
  if (editOldEnd < 0 || editOldEnd > held.value.length) return null
  let editStart = -1
  if (many === true) {
    // A paste, a drop or a replacement is read whatever its length, as long as the pending word stands unchanged.
    // The selection it replaced is the one read before the change: one that touches any letter of the waiting word
    // replaced those letters, so they are pasted letters now and are never converted. The end of the old range is
    // not guessed from the caret, which may stand anywhere after the change.
    if (selected !== null) {
      const selStart = Math.min(Math.max(Math.trunc(selected.start), 0), held.value.length)
      const selEnd = Math.min(Math.max(Math.trunc(selected.end), selStart), held.value.length)
      if (selStart < pendingEnd && selEnd > held.start) return null
      if (held.value.slice(0, selStart) === text.slice(0, selStart) && held.value.slice(selEnd) === text.slice(at)) {
        editStart = selStart
        editOldEnd = selEnd
      }
    }
    // Without the selection read before the change nothing is guessed from the caret out: the waiting word
    // ends unconverted.
    if (editStart < 0) return null
  } else {
    // A typed key leaves one code point at the caret; a deletion leaves none. A selection typed over leaves the key.
    const tries = insert === true ? [1, 2, 0] : [0, 1, 2]
    for (const typed of tries) {
      if (typed > at) continue
      const from = at - typed
      if (from > editOldEnd) continue
      if (Array.from(text.slice(from, at)).length > 1) continue
      if (held.value.slice(0, from) !== text.slice(0, from)) continue
      if (held.value.slice(editOldEnd) !== text.slice(at)) continue
      editStart = from
      break
    }
  }
  if (editStart < 0) return null
  if (editStart < pendingEnd && editOldEnd > held.start) return null
  const start = editOldEnd <= held.start ? held.start + delta : held.start
  return { start, end: start + word.length, editStart, editOldEnd }
}

/**
 * After the browser's own undo or redo: when the change takes letters out of (or puts them back into) the waiting
 * word alone, the remaining letters are still the same waiting word and it is set to stand as the field now is.
 */
const waitingAfterHistory = (held: Held, text: string): boolean => {
  const pendingEnd = held.value.length - (held.base.length - held.start)
  if (held.start < 0 || pendingEnd < held.start || pendingEnd > held.value.length) return false
  const old = held.value
  const most = Math.min(old.length, text.length)
  let i = 0
  while (i < most && old.charAt(i) === text.charAt(i)) i += 1
  let j = 0
  while (j < most - i && old.charAt(old.length - 1 - j) === text.charAt(text.length - 1 - j)) j += 1
  const removed = old.slice(i, old.length - j)
  const added = text.slice(i, text.length - j)
  if (i < held.start || old.length - j > pendingEnd) return false
  if (removed === '' && added === '') return true
  // An undo that takes the whole waiting word back leaves it waiting with no letters, so a redo puts the same
  // typed letters back as the waiting word again.
  return pendingEnd - removed.length + added.length >= held.start
}

const convertWords = (run: string, final: boolean): string => {
  if (run === '') return ''
  return shushaCommit(run, '', run.length, final ? { final: true } : undefined).text
}

interface WaitingEdit {
  text: string
  caret: number
  base: string
  /** Start of the letters still waiting in `text`, or -1 when none is. */
  pendingStart: number
}

/**
 * An edit that lands in or across the waiting word itself (a space typed inside it, a deletion at its first
 * letter): the word's letters with the edit applied are read on their own, so letters and text around the word are
 * never part of the run. Finished words in them convert, a trailing unfinished word stays waiting, and the base is
 * the text with that word left out. Returns null when the edit does not touch the waiting word.
 */
const convertWaitingEdit = (text: string, held: Held, caret: number, insert: boolean): WaitingEdit | null => {
  const pendingEnd = held.value.length - (held.base.length - held.start)
  if (held.start < 0 || pendingEnd <= held.start || pendingEnd > held.value.length) return null
  const old = held.value
  const delta = text.length - old.length
  const at = Math.min(Math.max(Number.isFinite(caret) ? Math.trunc(caret) : text.length, 0), text.length)
  const editOldEnd = at - delta
  if (editOldEnd < 0 || editOldEnd > old.length) return null
  // One key typed leaves one code point at the caret; a deletion leaves none. Anchoring at the caret keeps
  // repeated letters around the edit from being read as the wrong stretch.
  const tries = insert === true ? [1, 2, 0] : [0, 1, 2]
  let from = -1
  for (const typed of tries) {
    if (typed > at) continue
    const start = at - typed
    if (start > editOldEnd) continue
    if (Array.from(text.slice(start, at)).length > 1) continue
    if (old.slice(0, start) !== text.slice(0, start)) continue
    if (old.slice(editOldEnd) !== text.slice(at)) continue
    from = start
    break
  }
  if (from < 0) return null
  if (from >= pendingEnd || editOldEnd <= held.start) return null
  const rStart = Math.min(held.start, from)
  const rEnd = editOldEnd >= pendingEnd ? at : pendingEnd + delta
  if (rEnd < rStart) return null
  const material = text.slice(rStart, rEnd)
  let lastBreak = -1
  for (let k = material.length - 1; k >= 0; k -= 1) {
    if (/[ \t\n\r]/.test(material.charAt(k))) {
      lastBreak = k
      break
    }
  }
  const head = material.slice(0, lastBreak + 1)
  const tail = material.slice(lastBreak + 1)
  const convertedHead = convertWords(head, true)
  const converted = convertedHead + tail
  const next = text.slice(0, rStart) + converted + text.slice(rEnd)
  let newCaret: number
  if (caret >= rEnd) newCaret = caret + (converted.length - material.length)
  else if (caret <= rStart) newCaret = caret
  else newCaret = rStart + convertWords(text.slice(rStart, caret), false).length
  newCaret = Math.min(Math.max(newCaret, 0), next.length)
  const pendingStart = tail === '' ? -1 : rStart + convertedHead.length
  const base = pendingStart < 0
    ? next
    : next.slice(0, pendingStart) + next.slice(pendingStart + tail.length)
  return { text: next, caret: newCaret, base, pendingStart }
}

const writeValue = (field: HTMLTextAreaElement, text: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  if (typeof setter === 'function') setter.call(field, text)
  else field.value = text
}

const isShortcut = (event: HindiShortcutKey): boolean => {
  if (event === null || typeof event !== 'object' || typeof event.key !== 'string') return false
  if (event.key.toLowerCase() !== HINDI_SHUSHA_SHORTCUT_KEY) return false
  if (event.altKey !== true || event.ctrlKey === true || event.metaKey === true) return false
  if (event.shiftKey === true) return false
  if ((event as { isComposing?: boolean }).isComposing === true) return false
  return true
}

export const useHindiShusha = (store: HindiShushaStore): HindiShushaTyping => {
  const [on, setOnState] = useState<boolean>(() => {
    try {
      return store.load() === true
    } catch {
      return false
    }
  })
  const onRef = useRef(on)
  const composingRef = useRef(false)
  const writingRef = useRef(false)
  const baseOf = useRef(new WeakMap<HTMLTextAreaElement, string>())
  const undoOf = useRef(new WeakMap<HTMLTextAreaElement, Undoable>())
  const lastField = useRef<HTMLTextAreaElement | null>(null)
  const heldOf = useRef(new WeakMap<HTMLTextAreaElement, Held>())
  const beforeSel = useRef<{ field: HTMLTextAreaElement; start: number; end: number } | null>(null)

  const setOn = useCallback(
    (next: boolean) => {
      const value = next === true
      onRef.current = value
      setOnState(value)
      try {
        store.save(value)
      } catch {
        // Storage failure keeps the choice for this page only.
      }
      if (value === true && typeof document !== 'undefined' && isField(document.activeElement)) {
        baseOf.current.set(document.activeElement, document.activeElement.value)
      }
    },
    [store],
  )

  const mayConvert = useCallback((): boolean => onRef.current === true && composingRef.current === false, [])

  const writeField = useCallback((field: HTMLTextAreaElement, text: string, caret: number, focus: boolean) => {
    writeValue(field, text)
    if (focus) {
      try {
        if (typeof document !== 'undefined' && document.activeElement !== field) field.focus({ preventScroll: true })
      } catch {
        // A field from another document cannot be focused here; the text is still converted.
      }
    }
    try {
      field.setSelectionRange(caret, caret)
    } catch {
      // A field that refuses a selection keeps the browser's caret.
    }
    writingRef.current = true
    try {
      field.dispatchEvent(new Event('input', { bubbles: true }))
    } finally {
      writingRef.current = false
    }
  }, [])

  /**
   * The word typed and still waiting is converted where it stands, in a field that app-written text has reached
   * after it (dictation, an answer): the waiting word is put into Devanagari and the later text stays as it is.
   */
  const settleWaitingWord = useCallback(
    (field: HTMLTextAreaElement): boolean => {
      try {
        if (isField(field) === false || mayConvert() === false || writingRef.current === true) return false
        const base = baseOf.current.get(field)
        const held = heldOf.current.get(field)
        if (base === undefined || held === undefined || held.base !== base) return false
        const text = field.value
        const pendingEnd = held.value.length - (held.base.length - held.start)
        if (held.start < 0 || pendingEnd <= held.start || pendingEnd > held.value.length || pendingEnd > text.length) {
          return false
        }
        if (text.slice(0, pendingEnd) !== held.value.slice(0, pendingEnd)) return false
        const word = held.value.slice(held.start, pendingEnd)
        const converted = shushaToUnicode(word)
        if (converted === word) return false
        const caret = caretOf(field)
        const shift = converted.length - word.length
        const next = text.slice(0, held.start) + converted + text.slice(pendingEnd)
        let nextCaret: number
        if (caret >= pendingEnd) nextCaret = caret + shift
        else if (caret <= held.start) nextCaret = caret
        else nextCaret = held.start + shushaToUnicode(text.slice(held.start, caret)).length
        nextCaret = Math.min(Math.max(nextCaret, 0), next.length)
        baseOf.current.set(field, next)
        heldOf.current.delete(field)
        undoOf.current.delete(field)
        writeField(field, next, nextCaret, false)
        return true
      } catch {
        return false
      }
    },
    [mayConvert, writeField],
  )

  /**
   * The exact text the keys of this box produced, waiting word included, is the base. Whenever the box holds
   * anything else at any moment (a key, focus, focus out, settle), nothing waiting is converted: the held word
   * is forgotten and the box text becomes the base as it stands.
   */
  const syncBeforeKey = useCallback(
    (field: HTMLTextAreaElement): void => {
      try {
        if (mayConvert() === false || writingRef.current === true || isField(field) === false) return
        const base = baseOf.current.get(field)
        if (base === undefined) return
        const held = heldOf.current.get(field)
        const expected = held !== undefined && held.base === base ? held.value : base
        if (field.value === expected) return
        baseOf.current.set(field, field.value)
        heldOf.current.delete(field)
        undoOf.current.delete(field)
      } catch {
        // A hostile field keeps its text.
      }
    },
    [mayConvert],
  )

  const commit = useCallback(
    (field: HTMLTextAreaElement, final: boolean, insert = false) => {
      if (mayConvert() === false || isField(field) === false) return
      try {
        const sourceText = field.value
        const base = baseOf.current.get(field)
        if (base === undefined) {
          baseOf.current.set(field, sourceText)
          return
        }
        let caret = caretOf(field)
        // A correction inside the word being typed: it is still the same unfinished word, so it stays out of the base.
        const held = heldOf.current.get(field)
        if (final === false && held !== undefined && held.base === base && isInsideHeld(sourceText, held, caret)) {
          heldOf.current.set(field, { ...held, value: sourceText })
          return
        }
        if (final === false && held !== undefined && held.base === base) {
          // An edit in or across the waiting word itself: keep the read to the word's own letters.
          const waiting = convertWaitingEdit(sourceText, held, caret, insert)
          if (waiting !== null) {
            baseOf.current.set(field, waiting.base)
            if (waiting.pendingStart >= 0) {
              heldOf.current.set(field, { start: waiting.pendingStart, base: waiting.base, value: waiting.text })
            } else {
              heldOf.current.delete(field)
            }
            if (waiting.text !== sourceText) {
              undoOf.current.set(field, {
                before: sourceText,
                caretBefore: caret,
                after: waiting.text,
                afterCaret: waiting.caret,
                baseBefore: base,
              })
              writeField(field, waiting.text, waiting.caret, false)
            }
            return
          }
        }
        // Leaving the box with the caret moved away: the held word is finished all the same, and the caret stays.
        const caretNow = caret
        const heldEnd = held === undefined ? 0 : sourceText.length - (held.base.length - held.start)
        const movedAway = final === true && held !== undefined && held.base === base && held.value === sourceText && caret !== heldEnd
        if (movedAway) caret = heldEnd
        let run = shushaTypedRun(sourceText, base, caret, final, insert)
        let text = sourceText
        let at = caret
        let workBase = base
        let wrotePending = false
        // The edit is anywhere but the end of the pending word: the pending word is finished first, so the new edit
        // forms its own run and the old text between them is never read as part of it.
        const pendingWordEnd = held === undefined ? -1 : sourceText.length - (held.base.length - held.start)
        if ((run.ok === false || caret !== pendingWordEnd) && final === false && held !== undefined && held.base === base) {
          // The pending word was typed with these keys before the caret went elsewhere: finish it first, so the new
          // edit can carry on as its own run instead of the whole field becoming the base with the word still Latin.
          const pending = pendingAfterEdit(sourceText, held, caret, insert)
          if (pending !== null) {
            const pendingWord = sourceText.slice(pending.start, pending.end)
            const converted = shushaToUnicode(pendingWord)
            const merged = base.slice(0, held.start) + converted + base.slice(held.start)
            const shift = converted.length - pendingWord.length
            const map = (pos: number): number => (pos <= held.start ? pos : pos + shift)
            const before = pending.editOldEnd <= held.start
            workBase = merged.slice(0, map(pending.editStart)) + merged.slice(map(pending.editOldEnd))
            text = sourceText.slice(0, pending.start) + converted + sourceText.slice(pending.end)
            at = before ? caret : caret + shift
            wrotePending = text !== sourceText
            run = shushaTypedRun(text, workBase, at, final, insert)
          }
        }
        if (run.ok === false) {
          // The base no longer matches both sides of one run ending at the caret: keep the text as is
          // and take it as the new base.
          baseOf.current.set(field, text)
          heldOf.current.delete(field)
          if (wrotePending) {
            undoOf.current.set(field, { before: sourceText, caretBefore: caret, after: text, afterCaret: at, baseBefore: base })
            writeField(field, text, at, false)
          }
          return
        }
        const step = shushaCommit(text, workBase, at, { final, insert })
        if (step.changed === false || step.text === text) {
          if (final === true) {
            baseOf.current.set(field, text)
            heldOf.current.delete(field)
            if (wrotePending) writeField(field, text, at, false)
            return
          }
          const typedRun = text.slice(run.start, run.end)
          if (typedRun !== '' && /[ \t\n\r]$/.test(typedRun)) {
            baseOf.current.set(field, text)
            heldOf.current.delete(field)
          } else {
            // Keep the unfinished typed run out of the base so the next key extends the same run.
            const without = text.slice(0, run.start) + text.slice(run.end)
            baseOf.current.set(field, without)
            heldOf.current.set(field, { start: run.start, base: without, value: text })
          }
          if (wrotePending) {
            undoOf.current.set(field, { before: sourceText, caretBefore: caret, after: text, afterCaret: at, baseBefore: base })
            writeField(field, text, at, false)
          }
          return
        }
        let place = Math.min(Math.max(Number.isFinite(step.caret) ? Math.trunc(step.caret) : text.length, 0), step.text.length)
        if (movedAway && caretNow <= run.start) place = caretNow
        else if (movedAway && caretNow >= heldEnd) place += caretNow - heldEnd
        let newBase = step.text
        if (final === false) {
          const convertedRun = step.text.slice(run.start, place)
          if (convertedRun !== '' && /[ \t\n\r]$/.test(convertedRun) === false) {
            let lastBreak = -1
            for (let scan = convertedRun.length - 1; scan >= 0; scan -= 1) {
              if (/[ \t\n\r]/.test(convertedRun.charAt(scan))) {
                lastBreak = scan
                break
              }
            }
            const pendingStart = lastBreak + 1
            newBase = step.text.slice(0, run.start + pendingStart) + step.text.slice(place)
            heldOf.current.set(field, { start: run.start + pendingStart, base: newBase, value: step.text })
          } else {
            heldOf.current.delete(field)
          }
        } else {
          heldOf.current.delete(field)
        }
        baseOf.current.set(field, newBase)
        undoOf.current.set(field, { before: sourceText, caretBefore: caret, after: step.text, afterCaret: place, baseBefore: base })
        writeField(field, step.text, place, final === false)
      } catch {
        // A hostile field keeps its text.
      }
    },
    [mayConvert, writeField],
  )

  const convertField = useCallback(
    (field: HTMLTextAreaElement) => {
      if (writingRef.current === true || mayConvert() === false) return
      try {
        if (isField(field) === false) return
        const before = field.value
        const caretBefore = caretOf(field)
        const edit = shushaEdit(before, caretBefore)
        if (edit.changed === false || edit.text === before) return
        const afterCaret = Math.min(Math.max(Number.isFinite(edit.caret) ? Math.trunc(edit.caret) : before.length, 0), edit.text.length)
        const baseBefore = baseOf.current.get(field) ?? beforeCaretWord(before, caretBefore)
        baseOf.current.set(field, edit.text)
        heldOf.current.delete(field)
        writeField(field, edit.text, afterCaret, true)
        // Set after the write: the field takes the focus back from the button there, which ends older offers.
        undoOf.current.set(field, { before, caretBefore, after: edit.text, afterCaret, baseBefore })
      } catch {
        // A hostile field keeps its text.
      }
    },
    [mayConvert, writeField],
  )

  const convertLastField = useCallback((): boolean => {
    const field = lastField.current
    if (field === null) return false
    if (typeof field.isConnected === 'boolean' && field.isConnected === false) return false
    convertField(field)
    return true
  }, [convertField])

  const onKeyDown = useCallback(
    (event: HindiShortcutKey, toggle?: (next: boolean) => void): boolean => {
      try {
        if (composingRef.current === true || isShortcut(event) === false) return false
        const next = onRef.current !== true
        if (toggle === undefined) setOn(next)
        else toggle(next)
        return true
      } catch {
        return false
      }
    },
    [setOn],
  )

  useEffect(() => {
    if (typeof document === 'undefined') return
    // A field focused before the hook mounted received no focusin: take its text as the base now.
    const active = document.activeElement
    if (isField(active) && mayConvert()) {
      lastField.current = active
      baseOf.current.set(active, active.value)
      undoOf.current.delete(active)
    }

    // The selection a paste, drop or replacement is about to replace is read before the browser changes the field.
    const onBeforeInput = (event: Event): void => {
      const field = event.target
      const inputType = typeof (event as InputEvent).inputType === 'string'
        ? (event as InputEvent).inputType.toLowerCase()
        : ''
      if (isField(field) === false || /paste|drop|yank|dictation|replacement/.test(inputType) === false) {
        beforeSel.current = null
        return
      }
      const length = field.value.length
      const start = typeof field.selectionStart === 'number' && Number.isFinite(field.selectionStart)
        ? Math.min(Math.max(field.selectionStart, 0), length)
        : length
      const end = typeof field.selectionEnd === 'number' && Number.isFinite(field.selectionEnd)
        ? Math.min(Math.max(field.selectionEnd, start), length)
        : start
      beforeSel.current = { field, start, end }
    }

    const onInput = (event: Event): void => {
      if (writingRef.current === true || mayConvert() === false) return
      if ((event as InputEvent).isComposing === true) return
      const inputType = typeof (event as InputEvent).inputType === 'string'
        ? (event as InputEvent).inputType.toLowerCase()
        : ''
      if (inputType.includes('composition')) return
      const field = event.target
      if (isField(field) === false) return
      lastField.current = field
      undoOf.current.delete(field)
      const selectionBefore = beforeSel.current
      beforeSel.current = null
      if (/paste|drop|yank|dictation|replacement|history|undo|redo/.test(inputType)) {
        if (/paste|drop|yank|dictation|replacement/.test(inputType)) {
          // The waiting word is finished first, so the new text becomes the base with the word already in Hindi and
          // the caret beside the new text; a paste on the word itself leaves the whole field as it is.
          const base = baseOf.current.get(field)
          const held = heldOf.current.get(field)
          if (base !== undefined && held !== undefined && held.base === base) {
            const sourceText = field.value
            const caret = editEndOf(field)
            const selected = selectionBefore !== null && selectionBefore.field === field ? selectionBefore : null
            const pending = pendingAfterEdit(sourceText, held, caret, true, true, selected)
            if (pending !== null) {
              const pendingWord = sourceText.slice(pending.start, pending.end)
              const converted = shushaToUnicode(pendingWord)
              if (converted !== pendingWord) {
                const shift = converted.length - pendingWord.length
                const before = pending.editOldEnd <= held.start
                const text = sourceText.slice(0, pending.start) + converted
                  + sourceText.slice(pending.end)
                const at = Math.min(Math.max(before ? caret : caret + shift, 0), text.length)
                baseOf.current.set(field, text)
                heldOf.current.delete(field)
                undoOf.current.set(field, { before: sourceText, caretBefore: caret, after: text, afterCaret: at, baseBefore: base })
                writeField(field, text, at, false)
                return
              }
            }
          }
        } else if (/history|undo|redo/.test(inputType)) {
          const base = baseOf.current.get(field)
          const held = heldOf.current.get(field)
          const next = field.value
          if (base !== undefined && held !== undefined && held.base === base && waitingAfterHistory(held, next)) {
            heldOf.current.set(field, { start: held.start, base: held.base, value: next })
            return
          }
        }
        baseOf.current.set(field, field.value)
        heldOf.current.delete(field)
        return
      }
      if (baseOf.current.has(field) === false) {
        baseOf.current.set(field, field.value === '' ? '' : field.value)
        heldOf.current.delete(field)
        return
      }
      commit(field, false, inputType === 'inserttext')
    }

    /** One conversion straight after it can be taken back once: Ctrl+Z, or Backspace. */
    const onKeyDownRestore = (event: KeyboardEvent): void => {
      if (writingRef.current === true) return
      if (mayConvert() === false) return
      const field = event.target
      if (isField(field) === false) return
      syncBeforeKey(field)
      const record = undoOf.current.get(field)
      if (record === undefined) return
      const undo = (event.key === 'z' || event.key === 'Z') && event.ctrlKey === true &&
        event.shiftKey !== true && event.altKey !== true && event.metaKey !== true
      const backspace = event.key === 'Backspace' && event.ctrlKey !== true && event.altKey !== true &&
        event.metaKey !== true
      if (undo === false && backspace === false) {
        // Another key in between ends the one-step undo; a bare modifier does not.
        const modifier = event.key === 'Control' || event.key === 'Shift' || event.key === 'Alt' || event.key === 'Meta'
        if (modifier === false) undoOf.current.delete(field)
        return
      }
      if (field.value !== record.after && field.value !== record.before) {
        undoOf.current.delete(field)
        return
      }
      if (backspace === true) {
        // A waiting word at the caret after the conversion: Backspace deletes the key just typed there, and the
        // waiting word, already converted, stays converted.
        if (heldOf.current.has(field)) {
          undoOf.current.delete(field)
          return
        }
        const start = field.selectionStart
        const end = field.selectionEnd
        const atCaret = typeof start === 'number' && typeof end === 'number' &&
          start === record.afterCaret && end === record.afterCaret
        if (field.value !== record.after || atCaret === false) {
          // The caret moved or the text changed: Backspace deletes at the caret as usual.
          undoOf.current.delete(field)
          return
        }
      }
      try {
        event.preventDefault()
        if (record.restored === true) return
        undoOf.current.set(field, { ...record, restored: true })
        baseOf.current.set(field, record.before)
        heldOf.current.delete(field)
        writeField(field, record.before, Math.min(record.caretBefore, record.before.length), true)
      } catch {
        // A field that refuses the text keeps what it has.
      }
    }

    const onMouseDown = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      beforeSel.current = null
      undoOf.current.delete(field)
    }

    const onFocusIn = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      lastField.current = field
      if (mayConvert() === false) return
      syncBeforeKey(field)
      if (heldOf.current.has(field) && settleWaitingWord(field)) return
      baseOf.current.set(field, field.value)
      heldOf.current.delete(field)
      undoOf.current.delete(field)
    }

    const onSettleWaiting = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      lastField.current = field
      syncBeforeKey(field)
      settleWaitingWord(field)
    }

    const onFocusOut = (event: Event): void => {
      const field = event.target
      if (isField(field) === false || mayConvert() === false) return
      syncBeforeKey(field)
      commit(field, true)
      undoOf.current.delete(field)
    }

    const onCompositionStart = (): void => { composingRef.current = true }
    const onCompositionEnd = (): void => { composingRef.current = false }

    document.addEventListener('beforeinput', onBeforeInput, true)
    document.addEventListener('input', onInput)
    document.addEventListener('keydown', onKeyDownRestore, true)
    document.addEventListener('mousedown', onMouseDown, true)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('compositionstart', onCompositionStart, true)
    document.addEventListener('compositionend', onCompositionEnd, true)
    document.addEventListener(HINDI_SHUSHA_SETTLE_EVENT, onSettleWaiting)
    return () => {
      document.removeEventListener('beforeinput', onBeforeInput, true)
      document.removeEventListener('input', onInput)
      document.removeEventListener('keydown', onKeyDownRestore, true)
      document.removeEventListener('mousedown', onMouseDown, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('compositionstart', onCompositionStart, true)
      document.removeEventListener('compositionend', onCompositionEnd, true)
      document.removeEventListener(HINDI_SHUSHA_SETTLE_EVENT, onSettleWaiting)
    }
  }, [commit, mayConvert, writeField, settleWaitingWord, syncBeforeKey])

  return { on, setOn, onKeyDown, convertField, convertLastField }
}
