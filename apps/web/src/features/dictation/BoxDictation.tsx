// Dictation under any text box: one provider for the open draft and one row of Dictate under each box that takes it.
//
// Decisions taken here, and why.
// 1. No provider, or dictation off, draws nothing at all: no wrapper, no space, no margin.
// 2. The cursor or selection the box held when Dictate was pressed is kept, and follows later typing in the box.
// 3. Insert goes through the box's own change handler once, with one space where words would touch, and the focus
//    returns to the box with the cursor after the inserted text.
// 4. If the box has closed meanwhile, Insert is held back so the preview stays and nothing is lost.
// 5. Only one box records at a time: a press in a second box does nothing and says so in plain words.
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FC, MouseEvent, ReactNode, RefObject } from 'react'
import type { DictationLanguage, DictationStatus } from '@arzi/core/apiDictation'
import { useT } from '../../i18n/language'
import { DictateButton } from './DictateButton'
import './boxDictation.css'

export interface BoxDictationContextValue {
  status: DictationStatus
  language: DictationLanguage
  getIdToken(): string | null
  relayBaseUrl: string
  accountKey: string
  fetchImpl?: typeof fetch
}

interface Coordinator {
  rows: Map<string, HTMLDivElement>
  hasActiveOther(id: string): boolean
  /** The box whose Dictate button was last pressed to start; one recording at a time. */
  press(id: string): void
  clear(id: string): void
}

const Ctx = createContext<{ value: BoxDictationContextValue; coordinator: Coordinator } | null>(null)

export interface BoxDictationProviderProps {
  /** /v1/me's dictation block. Missing (an older relay) means off. */
  status?: DictationStatus
  /** A second name for the same block, for callers that name the field as the answer does. */
  dictation?: DictationStatus
  language?: DictationLanguage
  getIdToken(): string | null
  relayBaseUrl: string
  accountKey?: string
  fetchImpl?: typeof fetch
  children?: ReactNode
}

export const BoxDictationProvider: FC<BoxDictationProviderProps> = ({
  status,
  dictation,
  language = 'en',
  getIdToken,
  relayBaseUrl,
  accountKey = '',
  fetchImpl,
  children,
}) => {
  const coordinatorRef = useRef<Coordinator | null>(null)
  if (coordinatorRef.current === null) {
    const rows = new Map<string, HTMLDivElement>()
    let activeId: string | null = null
    coordinatorRef.current = {
      rows,
      hasActiveOther: (id) => {
        for (const [key, row] of rows) {
          if (key === id) continue
          // The coordinator's activeId is the one that holds while recording, whatever the
          // button says. A pressed button (aria-pressed) is the button's own semantic state
          // and covers a box that started before the coordinator knew it; no wording is read.
          if (key === activeId) return true
          if (row.querySelector('button[aria-pressed="true"]') !== null) return true
        }
        return false
      },
      press: (id) => {
        activeId = activeId === id ? null : id
      },
      clear: (id) => {
        if (activeId === id) activeId = null
      },
    }
  }
  const coordinator = coordinatorRef.current

  const block = status ?? dictation
  const enabled = block?.enabled === true
  const secondsLeftToday = enabled ? (block?.secondsLeftToday ?? 0) : 0

  const value = useMemo<BoxDictationContextValue>(
    () => ({
      status: { enabled, secondsLeftToday },
      language,
      getIdToken,
      relayBaseUrl,
      accountKey,
      fetchImpl,
    }),
    [enabled, secondsLeftToday, language, getIdToken, relayBaseUrl, accountKey, fetchImpl],
  )

  const context = useMemo(() => ({ value, coordinator }), [value, coordinator])
  return <Ctx.Provider value={context}>{children}</Ctx.Provider>
}

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && ch !== '' && /[\p{L}\p{N}]/u.test(ch)

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)
const OPENS = /^[([{"'“‘/-]$/
const CLOSES = /^[.,;:!?)\]}»"'”’]$/

/** Places the dictated text at [start, end) of value, with one space where words would touch. */
export const insertDictatedText = (
  value: string,
  start: number,
  end: number,
  text: string,
): { value: string; caret: number } => {
  const s = Math.max(0, Math.min(Math.trunc(start), value.length))
  const e = Math.max(s, Math.min(Math.trunc(end), value.length))
  const before = value.slice(0, s)
  const after = value.slice(e)
  let insert = text
  if (insert === '') return { value, caret: e }
  const prevChar = before.length > 0 ? before[before.length - 1] : undefined
  const nextChar = after.length > 0 ? after[0] : undefined
  if (prevChar !== undefined && !isSpace(prevChar) && !OPENS.test(prevChar) && isWordChar(insert[0])) {
    insert = ` ${insert}`
  }
  if (nextChar !== undefined && !isSpace(nextChar) && !CLOSES.test(nextChar) && isWordChar(insert[insert.length - 1])) {
    insert = `${insert} `
  }
  return { value: before + insert + after, caret: before.length + insert.length }
}

type BoxElement = HTMLTextAreaElement | HTMLInputElement

export interface BoxDictationProps {
  boxRef: RefObject<BoxElement | null>
  value: string
  onChange(next: string): void
  disabled?: boolean
}

interface PendingCaret {
  expected: string
  caret: number
}

export const BoxDictation: FC<BoxDictationProps> = ({ boxRef, value, onChange, disabled = false }) => {
  const ctx = useContext(Ctx)
  const t = useT()
  const id = useId()
  const rowRef = useRef<HTMLDivElement | null>(null)
  const cursorRef = useRef<{ start: number; end: number } | null>(null)
  const activeRef = useRef(false)
  const prevValueRef = useRef(value)
  const pendingRef = useRef<PendingCaret | null>(null)
  const timerRef = useRef<number | null>(null)
  const [blocked, setBlocked] = useState(false)

  const coordinator = ctx?.coordinator ?? null

  useEffect(() => {
    if (coordinator === null) return undefined
    const row = rowRef.current
    if (row === null) return undefined
    coordinator.rows.set(id, row)
    return () => {
      coordinator.rows.delete(id)
      coordinator.clear(id)
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [coordinator, id])

  // A box that is busy or off gives up its hold on the one recording slot.
  const enabled = ctx !== null && ctx.value.status.enabled
  useEffect(() => {
    if (coordinator === null) return
    if (disabled || !enabled) coordinator.clear(id)
  }, [coordinator, id, disabled, enabled])

  // The cursor follows typing in the box while a dictation is waiting to be inserted.
  useEffect(() => {
    const prev = prevValueRef.current
    prevValueRef.current = value
    if (!activeRef.current || prev === value) return
    const cur = cursorRef.current
    if (cur === null) return
    let prefix = 0
    const minLen = Math.min(prev.length, value.length)
    while (prefix < minLen && prev[prefix] === value[prefix]) prefix += 1
    let suffix = 0
    const maxSuffix = minLen - prefix
    while (suffix < maxSuffix && prev[prev.length - 1 - suffix] === value[value.length - 1 - suffix]) suffix += 1
    const changeStart = prefix
    const changeEnd = prev.length - suffix
    const delta = value.length - prev.length
    if (changeEnd <= cur.start) {
      cursorRef.current = { start: Math.max(0, cur.start + delta), end: Math.max(0, cur.end + delta) }
    } else if (changeStart < cur.end && changeEnd > cur.start) {
      const at = Math.max(0, changeStart + Math.max(0, value.length - suffix - prefix))
      cursorRef.current = { start: at, end: at }
    }
  }, [value])

  // The focus goes back to the box with the cursor after the new text, once the box holds it.
  useEffect(() => {
    const pending = pendingRef.current
    if (pending === null || value !== pending.expected) return
    const el = boxRef.current
    if (el === null) return
    pendingRef.current = null
    try {
      el.focus()
      el.setSelectionRange(pending.caret, pending.caret)
    } catch {
      // A box that refuses the selection still has the text.
    }
  }, [value, boxRef])

  const captureCursor = useCallback(() => {
    const el = boxRef.current
    const start = el !== null && typeof el.selectionStart === 'number' ? el.selectionStart : value.length
    const end = el !== null && typeof el.selectionEnd === 'number' ? el.selectionEnd : start
    cursorRef.current = {
      start: Math.max(0, Math.min(start, value.length)),
      end: Math.max(0, Math.min(end, value.length)),
    }
    activeRef.current = true
  }, [boxRef, value])

  const onClickCapture = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target as Element | null
    if (target === null || typeof target.closest !== 'function') return
    const button = target.closest('button')
    if (button === null) return
    const preview = button.closest('.dictate-preview')
    if (preview !== null) {
      // The box has closed (or is busy): hold Insert where it is, so nothing is lost.
      if (button.closest('.dictate-preview__actions') !== null && (disabled || boxRef.current === null)) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    if (button.closest('.dictate__notice') !== null) return
    // Every other button in the row is DictateButton's own toggle, whatever its wording or class.
    if (disabled) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (coordinator !== null && coordinator.hasActiveOther(id)) {
      event.preventDefault()
      event.stopPropagation()
      setBlocked(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        setBlocked(false)
        timerRef.current = null
      }, 4000)
      return
    }
    setBlocked(false)
    captureCursor()
    coordinator?.press(id)
  }

  const direct = ctx === null ? null : ctx.value
  if (direct === null || !direct.status.enabled) return null

  const handleInsert = (text: string): void => {
    if (disabled) return
    coordinator?.clear(id)
    const el = boxRef.current
    const current = el !== null ? el.value : value
    const cur = cursorRef.current ?? { start: current.length, end: current.length }
    const result = insertDictatedText(current, cur.start, cur.end, text)
    activeRef.current = false
    pendingRef.current = { expected: result.value, caret: result.caret }
    onChange(result.value)
  }

  return (
    <div
      ref={rowRef}
      className="box-dictation"
      onClickCapture={onClickCapture}
      onMouseDownCapture={(event) => {
        const target = event.target as Element | null
        if (target === null || typeof target.closest !== 'function') return
        const button = target.closest('button')
        if (button === null) return
        if (button.closest('.dictate-preview') !== null || button.closest('.dictate__notice') !== null) return
        captureCursor()
      }}
    >
      <DictateButton
        status={direct.status}
        language={direct.language}
        onInsert={handleInsert}
        getIdToken={direct.getIdToken}
        relayBaseUrl={direct.relayBaseUrl}
        fetchImpl={direct.fetchImpl}
        {...{ accountKey: direct.accountKey }}
      />
      {blocked ? (
        <p role="alert" className="box-dictation__notice">
          {t('dictation_box.busy')}
        </p>
      ) : null}
    </div>
  )
}
