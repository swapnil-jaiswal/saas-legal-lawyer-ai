// The Shusha keys listener (piece p8-shusha): one document listener over plain textareas, like useHindiSound.
// The typed words the advocate has finished turn into Unicode Devanagari through the pure core mapping;
// the word the caret still touches stays as typed until a space, Enter or leaving the field ends it.
// Pasted text, compositions, disabled fields and fields marked data-hindi-sound="off" are never touched.
import { useCallback, useEffect, useRef, useState } from 'react'
import { shushaCommit, shushaEdit, shushaTypedRun } from '@arzi/core/hindiShusha'
import { HINDI_SOUND_OFF_ATTRIBUTE } from '../contractHindiSound'
import { HINDI_SHUSHA_SHORTCUT_KEY } from '../contractHindiShusha'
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
  /** Written through the browser's own insertText, so Ctrl+Z is left to the browser's undo stack. */
  native?: boolean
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

const beforeCaretWord = (text: string, caret: number): string => {
  let at = Math.max(0, Math.min(Math.trunc(caret), text.length))
  while (at > 0 && /\S/.test(text.charAt(at - 1))) at -= 1
  return text.slice(0, at)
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

  /**
   * Replaces only the changed span through the browser's own insertText, so the conversion lands on the
   * native undo stack. Returns true only when the field now holds exactly `text`.
   */
  const insertNative = (field: HTMLTextAreaElement, text: string, caret: number): boolean => {
    if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false
    if (document.activeElement !== field) return false
    const old = field.value
    if (old === text) return false
    let start = 0
    const limit = Math.min(old.length, text.length)
    while (start < limit && old.charAt(start) === text.charAt(start)) start += 1
    let endOld = old.length
    let endNew = text.length
    while (endOld > start && endNew > start && old.charAt(endOld - 1) === text.charAt(endNew - 1)) {
      endOld -= 1
      endNew -= 1
    }
    const replacement = text.slice(start, endNew)
    try {
      field.setSelectionRange(start, endOld)
      if (document.execCommand('insertText', false, replacement) !== true) return false
      if (field.value !== text) return false
      try {
        field.setSelectionRange(caret, caret)
      } catch {
        // A field that refuses a selection keeps the browser's caret.
      }
      return true
    } catch {
      return false
    }
  }

  const writeField = useCallback((field: HTMLTextAreaElement, text: string, caret: number, focus: boolean): boolean => {
    if (focus) {
      try {
        if (typeof document !== 'undefined' && document.activeElement !== field) field.focus({ preventScroll: true })
      } catch {
        // A field from another document cannot be focused here; the text is still converted.
      }
    }
    let native = false
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      writingRef.current = true
      try {
        native = insertNative(field, text, caret)
      } finally {
        writingRef.current = false
      }
    }
    if (native === false) {
      writeValue(field, text)
      try {
        field.setSelectionRange(caret, caret)
      } catch {
        // A field that refuses a selection keeps the browser's caret.
      }
    }
    writingRef.current = true
    try {
      field.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit))
    } finally {
      writingRef.current = false
    }
    return native
  }, [])

  const commit = useCallback(
    (field: HTMLTextAreaElement, final: boolean) => {
      if (mayConvert() === false || isField(field) === false) return
      try {
        const text = field.value
        const base = baseOf.current.get(field)
        if (base === undefined) {
          baseOf.current.set(field, text)
          return
        }
        const caret = caretOf(field)
        const run = shushaTypedRun(text, base, caret)
        if (run.ok === false) {
          // The base no longer matches both sides of one run ending at the caret: keep the text as is
          // and take it as the new base.
          baseOf.current.set(field, text)
          return
        }
        const step = shushaCommit(text, base, caret, { final })
        if (step.changed === false || step.text === text) {
          if (final === true) {
            baseOf.current.set(field, text)
            return
          }
          const typedRun = text.slice(run.start, run.end)
          if (typedRun !== '' && /[ \t\n\r]$/.test(typedRun)) {
            baseOf.current.set(field, text)
          } else {
            // Keep the unfinished typed run out of the base so the next key extends the same run.
            baseOf.current.set(field, text.slice(0, run.start) + text.slice(run.end))
          }
          return
        }
        const place = Math.min(Math.max(Number.isFinite(step.caret) ? Math.trunc(step.caret) : text.length, 0), step.text.length)
        let newBase = step.text
        if (final === false) {
          const convertedRun = step.text.slice(run.start, place)
          if (convertedRun !== '' && /[ \t\n\r]$/.test(convertedRun) === false) {
            let lastBreak = -1
            for (let at = convertedRun.length - 1; at >= 0; at -= 1) {
              if (/[ \t\n\r]/.test(convertedRun.charAt(at))) {
                lastBreak = at
                break
              }
            }
            const pendingStart = lastBreak + 1
            newBase = step.text.slice(0, run.start + pendingStart) + step.text.slice(place)
          }
        }
        baseOf.current.set(field, newBase)
        const record: Undoable = { before: text, caretBefore: caret, after: step.text, afterCaret: place, baseBefore: base }
        undoOf.current.set(field, record)
        const native = writeField(field, step.text, place, final === false)
        if (native === true) undoOf.current.set(field, { ...record, native: true })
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
        const record: Undoable = { before, caretBefore, after: edit.text, afterCaret, baseBefore }
        undoOf.current.set(field, record)
        const native = writeField(field, edit.text, afterCaret, true)
        if (native === true) undoOf.current.set(field, { ...record, native: true })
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
      if (/paste|drop|yank|dictation|replacement|history|undo|redo/.test(inputType)) {
        baseOf.current.set(field, field.value)
        return
      }
      if (baseOf.current.has(field) === false) {
        baseOf.current.set(field, field.value === '' ? '' : field.value)
        return
      }
      commit(field, false)
    }

    /** One conversion straight after it can be taken back once: Ctrl+Z, or Backspace. */
    const onKeyDownRestore = (event: KeyboardEvent): void => {
      if (writingRef.current === true) return
      if (mayConvert() === false) return
      const field = event.target
      if (isField(field) === false) return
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
      if (undo === true && record.native === true) {
        // The conversion is on the browser's own undo stack: let the browser's Ctrl+Z (or Cmd+Z) walk it.
        undoOf.current.delete(field)
        return
      }
      if (field.value !== record.after && field.value !== record.before) {
        undoOf.current.delete(field)
        return
      }
      if (backspace === true) {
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
        writeField(field, record.before, Math.min(record.caretBefore, record.before.length), true)
      } catch {
        // A field that refuses the text keeps what it has.
      }
    }

    const onMouseDown = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      undoOf.current.delete(field)
    }

    const onFocusIn = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      lastField.current = field
      if (mayConvert() === false) return
      baseOf.current.set(field, field.value)
      undoOf.current.delete(field)
    }

    const onFocusOut = (event: Event): void => {
      const field = event.target
      if (isField(field) === false || mayConvert() === false) return
      commit(field, true)
      undoOf.current.delete(field)
    }

    const onCompositionStart = (): void => { composingRef.current = true }
    const onCompositionEnd = (): void => { composingRef.current = false }

    document.addEventListener('input', onInput)
    document.addEventListener('keydown', onKeyDownRestore, true)
    document.addEventListener('mousedown', onMouseDown, true)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('compositionstart', onCompositionStart, true)
    document.addEventListener('compositionend', onCompositionEnd, true)
    return () => {
      document.removeEventListener('input', onInput)
      document.removeEventListener('keydown', onKeyDownRestore, true)
      document.removeEventListener('mousedown', onMouseDown, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('compositionstart', onCompositionStart, true)
      document.removeEventListener('compositionend', onCompositionEnd, true)
    }
  }, [commit, mayConvert, writeField])

  return { on, setOn, onKeyDown, convertField, convertLastField }
}
