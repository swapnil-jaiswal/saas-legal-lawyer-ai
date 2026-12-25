// The state of the switch and the one listener behind it (piece S4B-3), typing word by word (piece S4B-FIN).
//
// Decisions taken here, and why.
// 1. The hook is mounted once (the wiring piece owns that mount) and puts ONE listener on the document, for `input`
//    only. It never edits a field in place with React state: it writes the text with the native value setter of
//    HTMLTextAreaElement (the setter React's own tracking would bypass is the very point) and sends one bubbling
//    `input` event, so the controlled field above it takes the converted text and every other field of the app is
//    untouched.
// 2. The word the caret still touches is left exactly as it was typed, and so is every word the advocate has not yet
//    finished: a space, a sign of punctuation, Enter or leaving the field is what turns a word into Devanagari. The
//    conversion itself is hindiSoundCommit (packages/core/src/hindiSoundText.ts), which reads only the part of the
//    field typed since the last conversion.
// 3. That part is found from a base: the text of the field as it stood when the switch was turned on for it (or when
//    the field took the focus, or when the last conversion ran). English that stood in the field before is therefore
//    never read as a word, even when the caret is put in the middle of it. A conversion keeps the word the caret still
//    touches out of the base, so that word is not cut in two: it is the word the advocate is typing.
// 4. A paste is never converted: the pasted text becomes part of the base, so neither it nor the words typed next to
//    it are touched by it. The advocate asks for a pasted field to be converted with the small button of the switch,
//    which calls convertLastField (the field typed into last). The same holds for any text that did not arrive as the
//    advocate's own letters by sound: a correction the keyboard makes for itself (insertReplacementText) and dictation
//    (insertFromDictation). None of them is a word of the scheme, and reading one would rewrite text the advocate never
//    spelled by sound.
// 5. One undo straight after a conversion takes it back: Ctrl+Z, or Backspace, puts the letters the advocate typed
//    back in the field (one press, and only while nothing else has been typed since). The presses that follow it are
//    answered with nothing, and ordinary undo returns with the next key typed. Why not "the next press works as usual":
//    a real browser records the hook's own write of the value, and its undo of that write is the very Devanagari the
//    advocate just refused, so a second press would put the conversion back.
// 6. The event we send ourselves comes back to our own document listener. One flag, true for the length of that one
//    dispatch, stops a second pass: the conversion runs once per typing step.
// 7. Fields that are somebody else's are left alone: a field marked data-hindi-sound="off" (the mask preview), a
//    disabled or read-only field, a password or search field, a content-editable box and anything that is not a
//    textarea. Nothing is guessed about a field that is not a plain textarea; it simply keeps its text.
// 8. A composition (a physical Devanagari keyboard, a phone keyboard, another input method) is never touched: while
//    compositionstart is open the hook does nothing, an event that carries isComposing is skipped, and so is an input
//    event whose inputType says it is the end of a composition. The shortcut is not read while a composition is open.
// 9. The caret from the conversion is put back with setSelectionRange, and the field is focused first, because a caret
//    that is not in a focused field is not shown. A caret that comes back outside the text is brought to the nearer end
//    instead of being trusted. A conversion made while the advocate leaves the field never takes the focus back.
// 10. Every value that comes from outside (the store, a field, an event, the converted text) is read as untrusted: a
//    store that throws reads as off, a hostile field is skipped and nothing here throws into a key press or a typing
//    step.
import { useCallback, useEffect, useRef, useState } from 'react'
import { hindiSoundCommit, hindiSoundEdit } from '@arzi/core/hindiSoundText'
import { HINDI_SOUND_OFF_ATTRIBUTE, HINDI_SOUND_SHORTCUT_KEY } from '../contractHindiSound'
import type { HindiShortcutKey, HindiSoundStore, HindiSoundHook } from '../contractHindiSound'

type Digits = { digits?: 'latin' | 'devanagari' }

/** One typing step's options: the digit form, and the run the hook has just read from the event. */
type StepOptions = Digits & { base?: string; runStart?: number; runEnd?: number }

/** The hook as this file hands it out: the contract's own shape, plus the one call the switch's button makes. */
export interface HindiSoundTyping extends Omit<HindiSoundHook, 'onKeyDown'> {
  onKeyDown(event: HindiShortcutKey, toggle?: (next: boolean) => void): boolean
  /** Converts the whole of the field the advocate typed into last, on request (a paste is never converted by itself). */
  convertLastField(): boolean
}

/** One conversion that an undo straight after it can take back. */
interface Undoable {
  /** The field as it stood before the conversion, and the caret the advocate had. */
  before: string
  caretBefore: number
  /** The field after the conversion: the undo is offered only while the field still holds exactly this. */
  after: string
  /** Where the conversion left the caret: the undo is offered only while the caret is still there. */
  afterCaret: number
  /** The run state before the conversion, put back with the text so the re-typed word can be converted again. */
  stateBefore: RunState
  /**
   * The letters went back already. The record is kept, and the next press of Ctrl+Z or Backspace is answered here with
   * nothing, so the browser's own history cannot put the Devanagari back: a real browser records the hook's write of
   * the value, and its undo of that write is exactly the conversion the advocate just refused.
   */
  restored?: boolean
}

/** The typed run of one field: the run ends at the caret, and `base` is the field with that run taken out. */
interface RunState {
  /** The field's text after the last step (as the hook left it). */
  value: string
  /** The text of the field with the current typed run taken out: text before, after, and the old text between. */
  base: string
  /** Where the typed run starts in the field. */
  runStart: number
  /** Where the typed run ends: the caret just after the last typing step. */
  runEnd: number
}

const freshState = (value: string, caret: number): RunState => ({
  value,
  base: value,
  runStart: caret,
  runEnd: caret,
})

/**
 * True only for a plain textarea. The instance check covers the page the hook lives in; the shape check covers a field
 * made by another window (an iframe, a detached document in a test), where instanceof answers wrongly.
 */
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

/** A field that asks to be left alone, or is not a field the advocate types Hindi into. */
const isOffLimits = (field: HTMLTextAreaElement): boolean => {
  if (field.disabled === true || field.readOnly === true) return true
  // A textarea has no type of its own, so a type that came from the markup is the author asking for something else.
  const type = (field.getAttribute('type') ?? '').trim().toLowerCase()
  if (type === 'password' || type === 'search') return true
  if ((field.getAttribute(HINDI_SOUND_OFF_ATTRIBUTE) ?? '').trim().toLowerCase() === 'off') return true
  if (field.isContentEditable === true) return true
  return false
}

const isField = (field: unknown): field is HTMLTextAreaElement => isPlainTextarea(field) && isOffLimits(field) === false

/** The caret the field holds, read as a length inside the text it shows. */
const caretOf = (field: HTMLTextAreaElement): number => {
  const start = field.selectionStart
  if (typeof start !== 'number' || Number.isFinite(start) === false) return field.value.length
  if (start < 0) return 0
  return Math.min(start, field.value.length)
}

/**
 * The run the advocate just typed: it ends at the caret and its length comes from event.data (a whole word in one
 * event too, as phones send it). When the event carries no data the length is read from the field as it was before
 * the step, with the old text after the caret held fixed. A key starts a new run when it does not follow on from the
 * last one, or when the text after the caret is not the end of the base.
 */
const typedStep = (
  event: Event,
  state: RunState | undefined,
  text: string,
  caret: number,
): { base: string; runStart: number; runEnd: number } => {
  const data = (event as InputEvent).data
  let inserted = typeof data === 'string' ? data.length : -1
  if (inserted < 0 && state !== undefined) {
    const prev = state.value
    const suffixLen = text.length - caret
    if (suffixLen <= prev.length && text.slice(caret) === prev.slice(prev.length - suffixLen)) {
      const oldEnd = prev.length - suffixLen
      let prefix = 0
      const limit = Math.min(caret, oldEnd)
      while (prefix < limit && text.charAt(prefix) === prev.charAt(prefix)) prefix += 1
      inserted = caret - prefix
    }
  }
  if (inserted < 0) inserted = 1
  if (inserted > caret) inserted = caret
  const runStart = caret - inserted
  const continues =
    state !== undefined &&
    state.runEnd === runStart &&
    text.slice(caret) === state.base.slice(state.runStart)
  if (continues) return { base: state.base, runStart: state.runStart, runEnd: caret }
  // A key placed inside the run the advocate is typing extends that run, so a letter corrected inside the word does
  // not cut the word in two.
  if (
    state !== undefined &&
    inserted > 0 &&
    runStart >= state.runStart &&
    runStart < state.runEnd &&
    state.runEnd <= state.value.length &&
    text.slice(0, runStart) + text.slice(caret) === state.value
  ) {
    return { base: state.base, runStart: state.runStart, runEnd: state.runEnd + inserted }
  }
  // A letter replaced inside the run (or a composed word the phone reopens) keeps the run alive when everything
  // outside the typed span is unchanged.
  if (state !== undefined && inserted > 0) {
    const oldEnd = state.value.length - (text.length - caret)
    if (
      runStart >= state.runStart &&
      runStart <= oldEnd &&
      oldEnd <= state.runEnd &&
      caret >= runStart &&
      text.slice(0, runStart) === state.value.slice(0, runStart) &&
      text.slice(caret) === state.value.slice(oldEnd)
    ) {
      return { base: state.base, runStart: state.runStart, runEnd: state.runEnd + caret - oldEnd }
    }
  }
  return { base: text.slice(0, runStart) + text.slice(caret), runStart, runEnd: caret }
}

/** True when this press is the shortcut of the switch: Alt and H, and no other key of the browser. */
const isShortcut = (event: HindiShortcutKey): boolean => {
  if (event === null || typeof event !== 'object' || typeof event.key !== 'string') return false
  if (event.key.toLowerCase() !== HINDI_SOUND_SHORTCUT_KEY) return false
  if (event.altKey !== true) return false
  if (event.ctrlKey === true || event.metaKey === true) return false
  // Alt and Shift and H belongs to the advocate's own shortcuts, not to this switch.
  if (event.shiftKey === true) return false
  if ((event as { isComposing?: boolean }).isComposing === true) return false
  return true
}

/** Writes the text with the native setter, so the controlled field above takes it through its own state. */
const writeValue = (field: HTMLTextAreaElement, text: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  if (typeof setter === 'function') setter.call(field, text)
  else field.value = text
}

export const useHindiSound = (store: HindiSoundStore): HindiSoundTyping => {
  const [on, setOnState] = useState<boolean>(() => {
    try {
      return store.load() === true
    } catch {
      // A store that is not the one we were written for: the switch starts off.
      return false
    }
  })

  // The listener lives for the whole mount and the state changes under it, so the value is kept twice: once for React
  // and once for the listener.
  const onRef = useRef(on)
  const composingRef = useRef(false)
  const writingRef = useRef(false)
  /** The typed run of each field: the run ending at the caret, and the base it is read against. */
  const stateOf = useRef(new WeakMap<HTMLTextAreaElement, RunState>())
  /** The one conversion an undo straight after it can take back, per field. */
  const undoOf = useRef(new WeakMap<HTMLTextAreaElement, Undoable>())
  /** The field the advocate typed into last: the one the switch's button converts on request. */
  const lastField = useRef<HTMLTextAreaElement | null>(null)

  const setOn = useCallback(
    (next: boolean) => {
      const value = next === true
      onRef.current = value
      setOnState(value)
      try {
        store.save(value)
      } catch {
        // A storage that fails keeps the choice for this page only; it never breaks the press.
      }
      // Turning it on takes the field in front as it is: everything in it stood there before the switch was on.
      if (value === true && typeof document !== 'undefined' && isField(document.activeElement)) {
        stateOf.current.set(document.activeElement, freshState(document.activeElement.value, caretOf(document.activeElement)))
      }
    },
    [store],
  )

  /** Does the switch not bother? One guard for the listener and for every public call. */
  const mayConvert = useCallback((): boolean => {
    if (onRef.current !== true) return false
    if (composingRef.current === true) return false
    return true
  }, [])

  /** Puts text and caret into a field as the advocate's own typing step would, and tells the field's owner. */
  const writeField = useCallback((field: HTMLTextAreaElement, text: string, caret: number, focus: boolean) => {
    writeValue(field, text)
    if (focus) {
      // A caret shows only in the field that has the focus, so the field being typed into takes it first.
      try {
        if (typeof document !== 'undefined' && document.activeElement !== field) field.focus({ preventScroll: true })
      } catch {
        // A field from another document cannot be focused here; the text is still converted.
      }
    }
    try {
      field.setSelectionRange(caret, caret)
    } catch {
      // A field that refuses a selection keeps the caret where the browser put it.
    }
    writingRef.current = true
    try {
      field.dispatchEvent(new Event('input', { bubbles: true }))
    } finally {
      writingRef.current = false
    }
  }, [])

  /**
   * One typing step or the end of one: the words the advocate has ended turn into Devanagari, the word the caret still
   * touches stays as typed. `final` is the advocate leaving the field, which ends that word too.
   */
  const commitStep = useCallback(
    (field: HTMLTextAreaElement, final: boolean, options?: StepOptions) => {
      if (mayConvert() === false) return
      if (isField(field) === false) return
      try {
        const text = field.value
        const state = stateOf.current.get(field)
        if (state === undefined) {
          // Nothing is known about what stood here before, so nothing here is read as a word.
          stateOf.current.set(field, freshState(text, caretOf(field)))
          return
        }
        const caret = caretOf(field)
        // Leaving the field finishes the word the hook was left holding: text the app wrote since is not that word.
        if (final === true && state.value !== text) {
          stateOf.current.set(field, freshState(text, caret))
          return
        }
        const base = options?.base ?? state.base
        const runStart = options?.runStart ?? state.runStart
        const runEnd = options?.runEnd ?? (options?.runStart !== undefined ? caret : state.runEnd)
        const typed = Math.max(0, runEnd - runStart)
        const nowState: RunState = { value: text, base, runStart, runEnd }
        const step = hindiSoundCommit(text, base, caret, { ...(options ?? {}), final, typed, runEnd })
        if (step === null || typeof step !== 'object' || typeof step.text !== 'string') return
        if (step.changed === false || step.text === text) {
          stateOf.current.set(field, final === true ? freshState(text, caret) : nowState)
          return
        }
        const place = Math.min(Math.max(Number.isFinite(step.caret) ? Math.trunc(step.caret) : text.length, 0), step.text.length)
        stateOf.current.set(
          field,
          final === true
            ? freshState(step.text, place)
            : { value: step.text, base, runStart, runEnd: step.text.length - (text.length - runEnd) },
        )
        undoOf.current.set(field, {
          before: text,
          caretBefore: caret,
          after: step.text,
          afterCaret: place,
          stateBefore: nowState,
        })
        // Leaving the field never takes the focus back from where the advocate put it.
        writeField(field, step.text, place, final === false)
      } catch {
        // A hostile field, a converted value that is not text, a document that is gone: the field keeps its text.
      }
    },
    [mayConvert, writeField],
  )

  /** Converts the whole of a field, because the advocate asked (the switch's button). */
  const convertField = useCallback(
    (field: HTMLTextAreaElement, options?: Digits) => {
      // Our own input event, on its way back through the document listener: one pass per typing step.
      if (writingRef.current === true) return
      if (mayConvert() === false) return
      try {
        if (isField(field) === false) return
        const before = field.value
        const caretBefore = caretOf(field)
        const edit = hindiSoundEdit(before, caretBefore, options)
        if (edit === null || typeof edit !== 'object' || typeof edit.text !== 'string') return
        if (edit.text === before) return
        const caret = Math.min(Math.max(Number.isFinite(edit.caret) ? Math.trunc(edit.caret) : before.length, 0), edit.text.length)
        const stateBefore = freshState(before, caretBefore)
        stateOf.current.set(field, freshState(edit.text, caret))
        writeField(field, edit.text, caret, true)
        // The button can turn a whole field of English into letters, so one undo takes it back. Set after the write:
        // the field takes the focus back from the button there, which ends older offers.
        undoOf.current.set(field, { before, caretBefore, after: edit.text, afterCaret: caret, stateBefore })
      } catch {
        // A hostile field, a converted value that is not text, a document that is gone: the field keeps its text.
      }
    },
    [mayConvert, writeField],
  )

  /** The switch's small button: convert the field the advocate typed into last, whole. */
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
        if (composingRef.current === true) return false
        if (isShortcut(event) === false) return false
        const next = onRef.current !== true
        if (toggle === undefined) setOn(next)
        else toggle(next)
        // The press was the shortcut and the switch moved: the caller stops the press.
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
      stateOf.current.set(active, freshState(active.value, caretOf(active)))
      undoOf.current.delete(active)
    }

    const onInput = (event: Event): void => {
      if (writingRef.current === true) return
      if (mayConvert() === false) return
      // The end of a composition (and every step inside it) belongs to the other input method. Its text is not added to
      // the base: the word the advocate types next converts it too, as the planner's own case asks for a composition.
      if ((event as InputEvent).isComposing === true) return
      const inputType = typeof (event as InputEvent).inputType === 'string'
        ? (event as InputEvent).inputType.toLowerCase()
        : ''
      if (inputType.includes('composition')) return
      const field = event.target
      if (isField(field) === false) return
      lastField.current = field
      undoOf.current.delete(field)
      // Text that did not arrive as the advocate's own letters by sound: a paste, a drop, a correction the keyboard
      // made for itself, dictation, an undo or redo. None of it is read as a word, and all of it becomes part of what
      // stood in the field, so the words typed after it are not read against the text before them either.
      if (/paste|drop|yank|dictation|replacement|history|undo|redo/.test(inputType)) {
        stateOf.current.set(field, freshState(field.value, caretOf(field)))
        return
      }
      // A deletion types nothing new. A deletion inside the run the advocate is typing shrinks the run; any other
      // deletion (old text, or the app setting the field) starts from the field as it stands now.
      if (/^delete/i.test(inputType)) {
        const text = field.value
        const caret = caretOf(field)
        const state = stateOf.current.get(field)
        if (state !== undefined) {
          const prev = state.value
          // One letter, or a selection, taken out at the caret: the whole of it must lie inside the run.
          const gone = prev.length - text.length
          if (gone > 0 && prev.slice(0, caret) + prev.slice(caret + gone) === text &&
            caret >= state.runStart && caret + gone <= state.runEnd) {
            stateOf.current.set(field, {
              value: text,
              base: state.base,
              runStart: state.runStart,
              runEnd: state.runEnd - gone,
            })
            return
          }
        }
        stateOf.current.set(field, freshState(text, caret))
        return
      }
      if (stateOf.current.has(field) === false) {
        // An empty field certainly held nothing before this key: everything in it was typed after the switch was on.
        stateOf.current.set(field, freshState(field.value, caretOf(field)))
        return
      }
      const text = field.value
      const caret = caretOf(field)
      const step = typedStep(event, stateOf.current.get(field), text, caret)
      commitStep(field, false, step)
    }

    /** A conversion straight after it can be taken back once: Ctrl+Z, or Backspace. */
    const onKeyDownRestore = (event: KeyboardEvent): void => {
      if (writingRef.current === true) return
      if (mayConvert() === false) return
      const field = event.target
      if (isField(field) === false) return
      const record = undoOf.current.get(field)
      if (record === undefined) return
      // Only straight after: anything typed since the conversion ends the offer.
      if (field.value !== record.after && field.value !== record.before) {
        undoOf.current.delete(field)
        return
      }
      const undo = (event.key === 'z' || event.key === 'Z') && event.ctrlKey === true &&
        event.shiftKey !== true && event.altKey !== true && event.metaKey !== true
      const backspace = event.key === 'Backspace' && event.ctrlKey !== true && event.altKey !== true &&
        event.metaKey !== true
      if (undo === false && backspace === false) return
      // Only while the caret is where the conversion left it: a click elsewhere makes this press an ordinary one.
      if (record.restored !== true && caretOf(field) !== record.afterCaret) {
        undoOf.current.delete(field)
        return
      }
      try {
        // The press is the switch's own from here on, so the browser's own history never runs on it.
        event.preventDefault()
        if (record.restored === true) {
          // The letters are already back. A second press is answered with nothing rather than with the Devanagari again.
          return
        }
        undoOf.current.set(field, { ...record, restored: true })
        stateOf.current.set(field, record.stateBefore)
        writeField(field, record.before, Math.min(record.caretBefore, record.before.length), true)
      } catch {
        // A field that refuses the text keeps what it has.
      }
    }

    /** The field that takes the focus: what stands in it now is what stood there before this typing.
     *  The field that loses it: the word it still held is finished, so it is converted. */
    const onFocusIn = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      lastField.current = field
      if (mayConvert() === false) return
      stateOf.current.set(field, freshState(field.value, caretOf(field)))
      undoOf.current.delete(field)
    }

    const onFocusOut = (event: Event): void => {
      const field = event.target
      if (isField(field) === false) return
      if (mayConvert() === false) return
      commitStep(field, true)
      undoOf.current.delete(field)
    }

    const onCompositionStart = (): void => {
      composingRef.current = true
    }
    const onCompositionEnd = (event: Event): void => {
      composingRef.current = false
      // The composed word is the advocate's own typing: store it as the run the next key continues from, so the
      // space that ends it converts the whole word and leaving the field finishes it too.
      try {
        if (mayConvert() === false) return
        const field = event.target
        if (isField(field) === false) return
        const state = stateOf.current.get(field)
        if (state === undefined) return
        const text = field.value
        const caret = caretOf(field)
        const step = typedStep(new Event('compositionend'), state, text, caret)
        stateOf.current.set(field, { value: text, base: step.base, runStart: step.runStart, runEnd: step.runEnd })
        undoOf.current.delete(field)
      } catch {
        // A hostile field or a document that is gone: the next key reads the field as it stands.
      }
    }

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
  }, [commitStep, mayConvert, writeField])

  return { on, setOn, onKeyDown, convertField, convertLastField }
}
