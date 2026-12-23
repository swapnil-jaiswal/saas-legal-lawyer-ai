// The damaged drafts on this device, above the drafts list: each can be saved as a text file and, once the advocate
// has the file, put out of sight. Nothing is deleted.
import { useId, useSyncExternalStore, useState } from 'react'
import type { CSSProperties } from 'react'
import { dateInWordsBy } from '@arzi/core/dateWords'
import { indiaDayOf } from '@arzi/core/indiaTime'
import type { UnreadableDraft } from '../../contract'
import type { T } from '../../contractNext'
import { browserDownload } from '../../app/exportDeps'
import { saveFile } from '../../export/download'

const boxStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px', padding: 16, overflowWrap: 'anywhere' }
const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }
const nameStyle: CSSProperties = { flex: '1 1 180px', minWidth: 0 }
const buttonStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, padding: '6px 12px', fontSize: 15 }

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

// The marks live outside the component for this session only: Due and Drafts draw this list separately, and saving
// on one page offers to stop showing the same record on the other.
let savedMarks: ReadonlySet<string> = new Set()
const savedListeners = new Set<() => void>()
const subscribeSaved = (listener: () => void): (() => void) => {
  savedListeners.add(listener)
  return () => { savedListeners.delete(listener) }
}
const getSaved = (): ReadonlySet<string> => savedMarks
const markSaved = (mark: string): void => {
  savedMarks = new Set(savedMarks).add(mark)
  for (const listener of [...savedListeners]) listener()
}
/** Clears the session's marks; for tests only. */
export const clearDamagedSaved = (): void => { savedMarks = new Set() }

export const DamagedDrafts = ({ damaged, onKeep, t }: {
  damaged: UnreadableDraft[] | null | undefined
  onKeep?: (draft: UnreadableDraft) => Promise<boolean>
  t: T
}) => {
  const introId = useId()
  const saved = useSyncExternalStore(subscribeSaved, getSaved, getSaved)
  const [failed, setFailed] = useState<'' | 'draft_search.damaged_save_failed' | 'draft_search.damaged_keep_failed'>('')

  if (damaged === null) {
    return <p className="callout callout--info" role="status">{t('draft_search.damaged_unknown')}</p>
  }
  if (damaged === undefined || damaged.length === 0) return null

  const press = (draft: UnreadableDraft, number: number): void => {
    setFailed('')
    try {
      save(draft, number)
      markSaved(markOf(draft))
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
          return (
            <li key={draft.key} style={rowStyle}>
              <span style={nameStyle}>
                {draft.title ?? t('draft_search.damaged_untitled')}
                {date === null ? null : <span className="muted" style={{ display: 'block' }}>{date}</span>}
              </span>
              <button type="button" style={buttonStyle} onClick={() => press(draft, at + 1)}>
                {t('draft_search.damaged_save')}
              </button>
              {saved.has(markOf(draft)) && onKeep !== undefined ? (
                <button type="button" style={buttonStyle} onClick={() => void keep(draft)}>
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
