// The damaged drafts on this device, above the drafts list: each can be saved as a text file and, once the advocate
// has the file, put out of sight. Nothing is deleted.
import { createContext, useCallback, useContext, useEffect, useId, useSyncExternalStore, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { dateInWordsBy } from '@arzi/core/dateWords'
import { indiaDayOf } from '@arzi/core/indiaTime'
import type { UnreadableDraft } from '../../contract'
import type { T } from '../../contractNext'
import { browserDownload } from '../../app/exportDeps'
import { saveFile } from '../../export/download'

const boxStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px', padding: 16, overflowWrap: 'anywhere' }
const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }
const nameStyle: CSSProperties = { flex: '1 1 180px', minWidth: 0 }
const buttonStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, padding: '6px 12px', fontSize: '0.9375rem' }

const ID_FIELD = /^ids?$|Ids?$/

/** Every text of the record in the order it is stored, each under its field name. */
const textsOf = (value: unknown, field: string): string[] => {
  if (typeof value === 'string') return ID_FIELD.test(field) || value.trim() === '' ? [] : [`${field}:\n${value}`]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, inner]) => textsOf(inner, Array.isArray(value) ? field : key))
}

const save = (draft: UnreadableDraft, number: number): void => {
  const printable = Array.from(draft.title ?? '', (c) => (c.charCodeAt(0) < 32 ? ' ' : c)).join('')
  const name = printable.replace(/[/\\:*?"<>|]+/g, ' ').trim().slice(0, 80)
  const text = [...textsOf(draft.record, 'record'), JSON.stringify(draft.record, null, 2)].join('\n\n')
  saveFile({ fileName: `damaged draft ${name || number}.txt`, mime: 'text/plain;charset=utf-8', bytes: new TextEncoder().encode(text) },
    browserDownload)
}

// A saved file is remembered for the record it holds, not for the key alone.
const markOf = (draft: UnreadableDraft): string => `${draft.key}\n${JSON.stringify(draft.record)}`

// The marks live outside the component for this session only, under the account that saved them: Due and Drafts draw
// this list separately, and saving on one page offers to stop showing the same record on the other page of the same
// account. A change of account clears the marks, so another account is never offered a file it did not save.
const EMPTY_SAVED: ReadonlySet<string> = new Set()
let savedByAccount: ReadonlyMap<string, ReadonlySet<string>> = new Map()
let markedAccount: string | null = null
let hasMarkedAccount = false
const savedListeners = new Set<() => void>()
const subscribeSaved = (listener: () => void): (() => void) => {
  savedListeners.add(listener)
  return () => { savedListeners.delete(listener) }
}
const accountBucket = (account: string): ReadonlySet<string> => savedByAccount.get(account) ?? EMPTY_SAVED
const markSaved = (account: string, mark: string): void => {
  const next = new Set(accountBucket(account)).add(mark)
  const all = new Map(savedByAccount)
  all.set(account, next)
  savedByAccount = all
  for (const listener of [...savedListeners]) listener()
}
/** Makes this the signed-in account: any marks of another account are cleared, so only its own saves are offered. */
export const trackDamagedAccount = (accountKey: string | null): void => {
  if (hasMarkedAccount && markedAccount === accountKey) return
  hasMarkedAccount = true
  markedAccount = accountKey
  if (savedByAccount.size > 0) {
    savedByAccount = new Map()
    for (const listener of [...savedListeners]) listener()
  }
}
/** Clears the session's marks; for tests only. */
export const clearDamagedSaved = (): void => {
  savedByAccount = new Map()
  markedAccount = null
  hasMarkedAccount = false
}

// The signed-in account for every damaged list beneath the provider, so a list drawn by another component still
// reads and writes the marks of the right account.
const DamagedAccountContext = createContext<string | null | undefined>(undefined)
export const DamagedAccountProvider = ({ accountKey, children }: { accountKey: string | null; children: ReactNode }) => (
  <DamagedAccountContext.Provider value={accountKey}>{children}</DamagedAccountContext.Provider>
)

export const DamagedDrafts = ({ damaged, onKeep, t, accountKey: boundAccount }: {
  damaged: UnreadableDraft[] | null | undefined
  onKeep?: (draft: UnreadableDraft) => Promise<boolean>
  t: T
  accountKey?: string | null
}) => {
  const introId = useId()
  const fromProvider = useContext(DamagedAccountContext)
  const account = boundAccount !== undefined ? boundAccount : fromProvider ?? null
  const bucketKey = account ?? ''
  const saved = useSyncExternalStore(
    subscribeSaved,
    useCallback(() => accountBucket(bucketKey), [bucketKey]),
    useCallback(() => accountBucket(bucketKey), [bucketKey]),
  )
  useEffect(() => { trackDamagedAccount(account) }, [account])
  const [failed, setFailed] = useState<'' | 'draft_search.damaged_save_failed' | 'draft_search.damaged_keep_failed'>('')

  if (damaged === null) {
    return <p className="callout callout--info" role="status">{t('draft_search.damaged_unknown')}</p>
  }
  if (damaged === undefined || damaged.length === 0) return null

  const press = (draft: UnreadableDraft, number: number): void => {
    setFailed('')
    try {
      save(draft, number)
      markSaved(bucketKey, markOf(draft))
    } catch {
      setFailed('draft_search.damaged_save_failed')
    }
  }
  const keep = async (draft: UnreadableDraft): Promise<void> => {
    setFailed('')
    if (!(await onKeep?.(draft))) setFailed('draft_search.damaged_keep_failed')
  }

  return (
    <section className="card" style={boxStyle} aria-labelledby={introId}>
      <p id={introId} style={{ margin: 0 }}>{t('draft_search.damaged_intro')}</p>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {damaged.map((draft, at) => {
          const day = draft.updatedAt === null ? null : indiaDayOf(Date.parse(draft.updatedAt))
          const date = day === null ? null : dateInWordsBy(day, (key) => t(key))
          const nameId = `${introId}-${at}`
          return (
            <li key={draft.key} style={rowStyle}>
              <span id={nameId} style={nameStyle}>
                {draft.title ?? t('draft_search.damaged_untitled')}
                {date === null ? null : <span className="muted" style={{ display: 'block' }}>{date}</span>}
              </span>
              <button type="button" style={buttonStyle} aria-describedby={nameId}
                onClick={() => press(draft, at + 1)}>
                {t('draft_search.damaged_save')}
              </button>
              {saved.has(markOf(draft)) && onKeep !== undefined ? (
                <button type="button" style={buttonStyle} aria-describedby={nameId}
                  onClick={() => void keep(draft)}>
                  {t('draft_search.damaged_kept')}
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {failed === '' ? null : <p role="alert" className="callout callout--danger">{t(failed)}</p>}
    </section>
  )
}
