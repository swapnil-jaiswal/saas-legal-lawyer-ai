// The stay application's title lines for one draft, edited beside the stay application section. The lines are the
// template part "stayTitle" with the draft's own override laid over it (packages/core/src/stayTitle.ts): above the
// editor the title is shown as the paper prints it (the placeholders filled, a value not typed yet as the blank the
// paper prints, and the placeholders that could not be filled named in plain words, never a {{...}} in a line). The
// editor itself, which shows the lines with their placeholders, sits folded behind "Change title": the advocate can
// edit, add or remove a line, and can reset to the court default. Every change leaves as the whole list (or null for
// the default), so this screen keeps no state of its own.
import { useId, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import {
  MAX_STAY_TITLE_LINE_LENGTH, MAX_STAY_TITLE_LINES,
  sameStayTitleLines, STAY_TITLE_PLACEHOLDERS, unknownStayTitlePlaceholders,
} from '@arzi/core/stayTitle'
import type { StayTitleOverride, StayTitlePlaceholder } from '@arzi/core/stayTitle'
import { useT } from '../../i18n/language'

export interface StayTitleEditorProps {
  /** The shipped court default lines of the stay title. */
  defaultLines: readonly string[]
  /** This draft's override, or null when it prints the court default. */
  override: StayTitleOverride | null
  /** The edited lines, or null to reset to the court default. */
  onChange(lines: readonly string[] | null): void
  /** The placeholders the chosen court template fills (stayTitlePlaceholdersFor). Default: the whole catalogue. */
  placeholders?: readonly StayTitlePlaceholder[]
  /** The title as the paper prints it, and the placeholders that could not be filled (core parts.stayTitlePreview). */
  preview?: { readonly lines: readonly string[]; readonly missing: readonly string[] } | null
}

const styles = {
  box: { boxSizing: 'border-box', maxWidth: '100%', padding: 16, marginBottom: 12 },
  heading: { margin: '0 0 4px', fontSize: '1.05em' },
  text: { margin: '4px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' },
  row: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 },
  input: { boxSizing: 'border-box', flex: '1 1 240px', minWidth: 0, minHeight: 44, padding: '4px 8px', fontSize: '0.9375rem' },
  button: {
    boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, padding: '4px 12px', fontSize: '0.9375rem',
    whiteSpace: 'normal', overflowWrap: 'anywhere',
  },
  list: { margin: '4px 0 0', paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' },
  warning: { margin: '6px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' },
  preview: { margin: '6px 0 0', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 6, maxWidth: '100%' },
  previewLine: { margin: 0, textAlign: 'center', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>

const TOKEN = /\{\{\s*([a-z_]+)\s*\}\}/g

// The plain words of one placeholder that could not be filled: the catalogue's own description when the title
// knows it, and otherwise its name without the braces (never a {{...}} token on the screen).
const placeholderWords = (t: (key: string) => string, token: string): string => {
  const canonical = token.replace(/^\{\{\s*/, '{{').replace(/\s*\}\}$/, '}}')
  const known = STAY_TITLE_PLACEHOLDERS.find((entry) => entry.token === canonical)
  if (known !== undefined) return t(known.descriptionKey)
  return token.replace(/[{}]/g, '').trim().replace(/_/g, ' ')
}

// Without a preview from the workspace (a screen drawn on its own): the lines with every placeholder shown as the
// blank the paper prints and each one named as missing, so no {{...}} token ever stands where the title is shown.
const fallbackPreview = (lines: readonly string[]): { lines: string[]; missing: string[] } => {
  const missing: string[] = []
  const out: string[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (line === '') continue
    out.push(line.replace(TOKEN, (token: string) => {
      if (!missing.includes(token)) missing.push(token)
      return '__________'
    }))
  }
  return { lines: out, missing }
}

export const StayTitleEditor: FC<StayTitleEditorProps> = ({
  defaultLines, override, onChange, placeholders = STAY_TITLE_PLACEHOLDERS, preview = null,
}) => {
  const t = useT()
  const headingId = useId()
  const editorId = `${headingId}-editor`
  const unknownId = `${headingId}-unknown`
  const limitId = `${headingId}-limit`
  const [extraKey, setExtraKey] = useState(0)
  const [open, setOpen] = useState(false)
  const lines = override === null ? defaultLines : override.lines
  const unknown = unknownStayTitlePlaceholders(lines)
  const atLineLimit = lines.length >= MAX_STAY_TITLE_LINES
  const shown = preview ?? fallbackPreview(lines)

  const report = (next: readonly string[]): void => {
    onChange(sameStayTitleLines(next, defaultLines) ? null : next)
  }

  const changeLine = (index: number, value: string): void => {
    report(lines.map((line, at) => (at === index ? value : line)))
  }

  const removeLine = (index: number): void => {
    if (lines.length <= 1) return
    report(lines.filter((_, at) => at !== index))
  }

  const addLine = (): void => {
    if (atLineLimit) return
    setExtraKey((key) => key + 1)
    onChange([...lines, ''])
  }

  return (
    <section className="card" aria-labelledby={headingId} style={styles.box}>
      <h3 id={headingId} style={styles.heading}>{t('stay_title.heading')}</h3>
      <div className="sheet-text" style={styles.preview} data-stay-title-preview>
        {shown.lines.map((line, index) => (
          <p key={`${String(index)}`} style={styles.previewLine}>{line}</p>
        ))}
      </div>
      {shown.missing.length === 0 ? null : (
        <p role="status" className="muted" style={styles.warning}>
          {t('stay_title.missing', { items: shown.missing.map((token) => placeholderWords(t, token)).join(', ') })}
        </p>
      )}
      <p style={styles.text}>{t('stay_title.intro')}</p>
      <p className="muted" style={styles.text}>
        {override === null ? t('stay_title.using_default') : t('stay_title.own')}
      </p>
      <div style={styles.row}>
        <button type="button" aria-expanded={open} aria-controls={editorId} style={styles.button}
          onClick={() => { setOpen((was) => !was) }}>
          {t('stay_title.change')}
        </button>
      </div>

      {!open ? null : (
        <div id={editorId}>
          {lines.map((line, index) => {
            const lineUnknown = unknownStayTitlePlaceholders([line]).length > 0
            return (
            <div key={`${String(extraKey)}-${String(index)}`} style={styles.row}>
              <input
                type="text"
                aria-label={t('stay_title.line', { number: index + 1 })}
                aria-invalid={lineUnknown}
                aria-describedby={lineUnknown ? unknownId : undefined}
                value={line}
                maxLength={MAX_STAY_TITLE_LINE_LENGTH}
                onChange={(event) => {
                  changeLine(index, event.currentTarget.value)
                }}
                style={styles.input}
              />
              <button
                type="button"
                aria-label={t('stay_title.remove', { number: index + 1 })}
                disabled={lines.length <= 1}
                onClick={() => {
                  removeLine(index)
                }}
                style={styles.button}
              >
                {t('stay_title.remove', { number: index + 1 })}
              </button>
            </div>
            )
          })}
          <div style={styles.row}>
            <button type="button" onClick={addLine} disabled={atLineLimit} style={styles.button}
              aria-describedby={atLineLimit ? limitId : undefined}>
              {t('stay_title.add')}
            </button>
            {override === null ? null : (
              <button type="button" onClick={() => onChange(null)} style={styles.button}>{t('stay_title.reset')}</button>
            )}
          </div>

          {atLineLimit ? (
            <p id={limitId} role="status" className="muted" style={styles.warning}>
              {t('stay_title.lines_limit', { max: MAX_STAY_TITLE_LINES })}
            </p>
          ) : null}

          {unknown.length === 0 ? null : (
            <p id={unknownId} role="status" className="muted" style={styles.warning}>
              {unknown.map((token) => t('stay_title.unknown_placeholder', { token })).join(' ')}
            </p>
          )}

          <h4 style={styles.heading}>{t('stay_title.placeholders_heading')}</h4>
          <ul style={styles.list}>
            {placeholders.map((entry) => (
              <li key={entry.token}>
                <code>{entry.token}</code> <span>{t(entry.descriptionKey)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
