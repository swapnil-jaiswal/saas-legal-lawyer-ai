// The Shusha keys listener (piece p8-shusha): one document listener over plain textareas, like useHindiSound.
// The typed words the advocate has finished turn into Unicode Devanagari through the pure core mapping;
// the word the caret still touches stays as typed until a space, Enter or leaving the field ends it.
// Pasted text, compositions, disabled fields and fields marked data-hindi-sound="off" are never touched.
import { useCallback, useEffect, useRef, useState } from 'react'
import { shushaCommit, shushaEdit } from '@arzi/core/hindiShusha'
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
        const step = shushaCommit(text, base, caret, { final })
        if (step.changed === false || step.text === text) return
        const place = Math.min(Math.max(Number.isFinite(step.caret) ? Math.trunc(step.caret) : text.length, 0), step.text.length)
        baseOf.current.set(field, beforeCaretWord(step.text, place))
        undoOf.current.set(field, { before: text, caretBefore: caret, after: step.text, baseBefore: base })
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
        const edit = shushaEdit(before, caretOf(field))
        if (edit.changed === false || edit.text === before) return
        baseOf.current.set(field, edit.text)
        undoOf.current.delete(field)
        writeField(field, edit.text, edit.caret, true)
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
      if (/paste|drop|yank|dictation|replacement/.test(inputType)) {
        baseOf.current.set(field, field.value)
        return
      }
      if (/^delete/i.test(inputType)) {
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
      if (field.value !== record.after && field.value !== record.before) {
        undoOf.current.delete(field)
        return
      }
      const undo = (event.key === 'z' || event.key === 'Z') && event.ctrlKey === true &&
        event.shiftKey !== true && event.altKey !== true && event.metaKey !== true
      const backspace = event.key === 'Backspace' && event.ctrlKey !== true && event.altKey !== true &&
        event.metaKey !== true
      if (undo === false && backspace === false) return
      try {
        event.preventDefault()
        if (record.restored === true) return
        undoOf.current.set(field, { ...record, restored: true })
        baseOf.current.set(field, record.baseBefore)
        writeField(field, record.before, Math.min(record.caretBefore, record.before.length), true)
      } catch {
        // A field that refuses the text keeps what it has.
      }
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
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('compositionstart', onCompositionStart, true)
    document.addEventListener('compositionend', onCompositionEnd, true)
    return () => {
      document.removeEventListener('input', onInput)
      document.removeEventListener('keydown', onKeyDownRestore, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('compositionstart', onCompositionStart, true)
      document.removeEventListener('compositionend', onCompositionEnd, true)
    }
  }, [commit, mayConvert, writeField])

  return { on, setOn, onKeyDown, convertField, convertLastField }
}
