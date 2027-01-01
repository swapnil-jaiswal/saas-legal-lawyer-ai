// Registry defect checks: the built-in checks with a switch to turn each off, and the advocate's own checks, which
// they can add, edit, switch off and delete. Own checks are reminders the advocate ticks in the checklist before
// download; they are never automatic checks and never hold a download back. Every word comes from the catalogue.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FC, KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { DefectCheck } from '@arzi/core/courtFormat'
import { DEFECT_CHECKLIST_DATA } from '@arzi/core/templateData'
import { parseDefectChecklist } from '@arzi/core/defects'
import {
  MAX_OWN_DESCRIPTION, MAX_OWN_TITLE, addOwnCheck, deleteOwnCheck, editOwnCheck, isValidDefectSettings,
  setBuiltInEnabled, setOwnCheckEnabled,
} from '@arzi/core/defectSettings'
import { useT } from '../../i18n/language'
import { saveDefectSettings, useDefectSettings } from '../../lib/defectSettingsStore'

export interface DefectChecksSettingsProps {
  /** The built-in checks to show; the shipped registry when absent, which avoids a read fault failing the screen. */
  builtIn?: readonly DefectCheck[]
}

const readBuiltIn = (): readonly DefectCheck[] => {
  try {
    return parseDefectChecklist(DEFECT_CHECKLIST_DATA).checks
  } catch {
    return []
  }
}

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 16, margin: '0 0 16px' },
  heading: { fontSize: '1.125rem', margin: '0 0 6px', overflowWrap: 'anywhere' },
  subheading: { fontSize: '0.9375rem', margin: '14px 0 4px', overflowWrap: 'anywhere' },
  note: { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 8px', fontSize: 'var(--small-text, 13px)',
    overflowWrap: 'anywhere' },
  list: { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' },
  item: { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, borderTop: '1px solid var(--line)', padding: '10px 0' },
  row: { display: 'flex', alignItems: 'flex-start', gap: 8, maxWidth: '100%', minWidth: 0, minHeight: 44 },
  box: { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 },
  label: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', maxWidth: '100%', minWidth: 0,
    minHeight: 44, justifyContent: 'center', fontSize: '1rem', overflowWrap: 'anywhere' },
  detail: { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 6px', fontSize: 'var(--small-text, 13px)',
    overflowWrap: 'anywhere' },
  field: { display: 'block', margin: '0 0 8px', maxWidth: '100%' },
  input: { boxSizing: 'border-box', display: 'block', width: '100%', maxWidth: 480, minWidth: 0, minHeight: 44,
    padding: '8px 10px', fontSize: '1rem' },
  textarea: { boxSizing: 'border-box', display: 'block', width: '100%', maxWidth: 480, minWidth: 0, minHeight: 88,
    padding: '8px 10px', fontSize: '1rem', resize: 'vertical' },
  button: { boxSizing: 'border-box', display: 'inline-block', maxWidth: '100%', minHeight: 44, minWidth: 44,
    padding: '10px 16px', fontSize: '1rem', cursor: 'pointer', margin: '4px 8px 4px 0' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: '100%' },
  error: { margin: '6px 0 0', color: 'var(--danger)', maxWidth: '100%', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>

let idCounter = 0
const makeOwnId = (taken: readonly string[]): string => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    idCounter += 1
    const random = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/[^A-Za-z0-9]/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    const id = `own-${random.slice(0, 24)}-${idCounter}`.replace(/[^A-Za-z0-9_-]/g, '')
    if (id.length <= 64 && !taken.includes(id)) return id
  }
  // A fallback that always fits the id rule, even if the random source is broken.
  return `own-${Date.now().toString(36)}-${idCounter}`.slice(0, 64)
}

export const DefectChecksSettings: FC<DefectChecksSettingsProps> = ({ builtIn }) => {
  const t = useT()
  const settings = useDefectSettings()
  const builtIns = useMemo<readonly DefectCheck[]>(
    () => (builtIn === undefined ? readBuiltIn() : builtIn),
    [builtIn],
  )
  const prefix = useId()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [addError, setAddError] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const editTitleRef = useRef<HTMLInputElement | null>(null)
  const addTitleRef = useRef<HTMLInputElement | null>(null)
  const editButtons = useRef(new Map<string, HTMLButtonElement>())
  const lastEditingId = useRef<string | null>(null)

  // Entering the edit form moves the keyboard into its title field; saving or cancelling returns focus to the Edit
  // button the form came from, so focus never drops to the page body.
  useEffect(() => {
    if (editingId !== null) {
      lastEditingId.current = editingId
      editTitleRef.current?.focus()
      return
    }
    const last = lastEditingId.current
    if (last !== null) {
      lastEditingId.current = null
      editButtons.current.get(last)?.focus()
    }
  }, [editingId])

  const commit = (next: typeof settings): void => {
    if (isValidDefectSettings(next)) saveDefectSettings(next)
  }

  const add = (): void => {
    if (title.trim() === '') {
      setAddError(true)
      return
    }
    const id = makeOwnId(settings.own.map((entry) => entry.id))
    const next = addOwnCheck(settings, { id, title, description })
    if (next.own.length === settings.own.length) {
      setAddError(true)
      return
    }
    commit(next)
    setTitle('')
    setDescription('')
    setAddError(false)
  }

  const startEdit = (id: string, currentTitle: string, currentDescription: string): void => {
    setEditingId(id)
    setEditTitle(currentTitle)
    setEditDescription(currentDescription)
  }

  const saveEdit = (): void => {
    if (editingId === null || editTitle.trim() === '') return
    const next = editOwnCheck(settings, editingId, { title: editTitle, description: editDescription })
    commit(next)
    setEditingId(null)
  }

  // Enter saves the edit (or adds the new check), Escape leaves the edit without saving, and neither runs while an
  // IME composition is ending.
  const composing = (event: ReactKeyboardEvent): boolean =>
    event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
  const editKeys = (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    if (composing(event)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      setEditingId(null)
      return
    }
    if (event.key === 'Enter' && event.currentTarget instanceof HTMLInputElement) {
      event.preventDefault()
      saveEdit()
    }
  }
  const addTitleKeys = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (composing(event) || event.key !== 'Enter') return
    event.preventDefault()
    add()
  }

  return (
    <section className="card" style={styles.panel} aria-labelledby={`${prefix}-heading`}>
      <h2 className="section-title" id={`${prefix}-heading`} style={styles.heading}>
        {t('defect_checks.heading')}
      </h2>
      <p className="muted" style={styles.note}>{t('defect_checks.note')}</p>

      <h3 style={styles.subheading}>{t('defect_checks.built_in_heading')}</h3>
      {builtIns.length === 0 ? (
        <p className="muted" style={styles.note}>{t('defect_checks.built_in_empty')}</p>
      ) : (
        <ul style={styles.list} aria-label={t('defect_checks.list_label')}>
          {builtIns.map((check, index) => {
            const boxId = `${prefix}-builtin-${index}`
            const detailId = `${boxId}-detail`
            return (
              <li key={check.id} style={styles.item}>
                <div style={styles.row}>
                  <input
                    id={boxId}
                    type="checkbox"
                    style={styles.box}
                    aria-label={check.question}
                    aria-describedby={detailId}
                    checked={!settings.disabledBuiltIn.includes(check.id)}
                    onChange={(event) => {
                      commit(setBuiltInEnabled(settings, check.id, event.target.checked))
                    }}
                  />
                  <label htmlFor={boxId} style={styles.label}>
                    <span>{check.question}</span>
                    <span id={detailId} className="muted" style={styles.detail}>{check.lookAt}</span>
                  </label>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <h3 style={styles.subheading}>{t('defect_checks.own_heading')}</h3>
      {settings.own.length === 0 ? (
        <p className="muted" style={styles.note}>{t('defect_checks.own_empty')}</p>
      ) : (
        <ul style={styles.list} aria-label={t('defect_checks.own_list_label')}>
          {settings.own.map((check, index) => {
            const boxId = `${prefix}-own-${index}`
            const editing = editingId === check.id
            const detailId = `${boxId}-detail`
            const stateId = `${boxId}-state`
            const ownDescription = check.description === '' ? stateId : `${detailId} ${stateId}`
            const editTitleId = `${prefix}-edit-title-${index}`
            const editErrorId = `${editTitleId}-error`
            const editTitleMissing = editing && editTitle.trim() === ''
            return (
              <li key={check.id} style={styles.item}>
                {editing ? (
                  <div>
                    <label htmlFor={editTitleId} style={styles.field}>
                      {t('defect_checks.title_label')}
                    </label>
                    <input
                      ref={editTitleRef}
                      id={editTitleId}
                      type="text"
                      style={styles.input}
                      value={editTitle}
                      maxLength={MAX_OWN_TITLE}
                      aria-invalid={editTitleMissing}
                      aria-describedby={editTitleMissing ? editErrorId : undefined}
                      onKeyDown={editKeys}
                      onChange={(event) => {
                        setEditTitle(event.target.value)
                      }}
                    />
                    {editTitleMissing ? (
                      <p id={editErrorId} role="alert" style={styles.error}>{t('defect_checks.title_required')}</p>
                    ) : null}
                    <label htmlFor={`${prefix}-edit-desc-${index}`} style={styles.field}>
                      {t('defect_checks.description_label')}
                    </label>
                    <textarea
                      id={`${prefix}-edit-desc-${index}`}
                      style={styles.textarea}
                      value={editDescription}
                      maxLength={MAX_OWN_DESCRIPTION}
                      onKeyDown={editKeys}
                      onChange={(event) => {
                        setEditDescription(event.target.value)
                      }}
                    />
                    <div style={styles.actions}>
                      <button
                        type="button"
                        style={styles.button}
                        disabled={editTitleMissing}
                        onClick={saveEdit}
                      >
                        {t('defect_checks.save')}
                      </button>
                      <button
                        type="button"
                        style={styles.button}
                        onClick={() => {
                          setEditingId(null)
                        }}
                      >
                        {t('defect_checks.cancel')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={styles.row}>
                      <input
                        id={boxId}
                        type="checkbox"
                        style={styles.box}
                        aria-label={check.title}
                        aria-describedby={ownDescription}
                        checked={check.enabled}
                        onChange={(event) => {
                          commit(setOwnCheckEnabled(settings, check.id, event.target.checked))
                        }}
                      />
                      <label htmlFor={boxId} style={styles.label}>
                        <span style={{ fontWeight: 600 }}>{check.title}</span>
                        {check.description === '' ? null : (
                          <span id={detailId} className="muted" style={styles.detail}>{check.description}</span>
                        )}
                      </label>
                    </div>
                    <span id={stateId} className="muted" style={styles.detail}>{t('defect_checks.enabled')}</span>
                    <div style={styles.actions}>
                      <button
                        type="button"
                        style={styles.button}
                        ref={(node) => {
                          if (node === null) editButtons.current.delete(check.id)
                          else editButtons.current.set(check.id, node)
                        }}
                        aria-label={t('defect_checks.edit_title', { title: check.title })}
                        onClick={() => {
                          startEdit(check.id, check.title, check.description)
                        }}
                      >
                        {t('defect_checks.edit')}
                      </button>
                      <button
                        type="button"
                        style={styles.button}
                        aria-label={t('defect_checks.delete_title', { title: check.title })}
                        onClick={() => {
                          commit(deleteOwnCheck(settings, check.id))
                          addTitleRef.current?.focus()
                        }}
                      >
                        {t('defect_checks.delete')}
                      </button>
                    </div>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <h3 style={styles.subheading}>{t('defect_checks.add_heading')}</h3>
      <label htmlFor={`${prefix}-new-title`} style={styles.field}>
        {t('defect_checks.title_label')}
      </label>
      <input
        ref={addTitleRef}
        id={`${prefix}-new-title`}
        type="text"
        style={styles.input}
        value={title}
        maxLength={MAX_OWN_TITLE}
        aria-invalid={addError}
        aria-describedby={addError ? `${prefix}-new-title-error` : undefined}
        onKeyDown={addTitleKeys}
        onChange={(event) => {
          setTitle(event.target.value)
          if (addError) setAddError(false)
        }}
      />
      <label htmlFor={`${prefix}-new-desc`} style={styles.field}>
        {t('defect_checks.description_label')}
      </label>
      <textarea
        id={`${prefix}-new-desc`}
        style={styles.textarea}
        value={description}
        maxLength={MAX_OWN_DESCRIPTION}
        onChange={(event) => {
          setDescription(event.target.value)
        }}
      />
      {addError ? (
        <p id={`${prefix}-new-title-error`} role="alert" style={styles.error}>{t('defect_checks.title_required')}</p>
      ) : null}
      <div style={styles.actions}>
        <button type="button" style={styles.button} onClick={add}>{t('defect_checks.add')}</button>
      </div>
    </section>
  )
}
