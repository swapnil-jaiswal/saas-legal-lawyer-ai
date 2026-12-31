// The Shusha keys switch and its help panel (piece p8-shusha). Off by default, help closed by default.
// One checkbox with the state written in a word; the mapping table and the sources sit behind one button.
import { useId, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import type { HindiShushaToggleProps } from '../../contractHindiShusha'
import { SHUSHA_SCHEME } from '@arzi/core/hindiShusha'

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 16px' },
  row: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 6px', minWidth: 0, flexWrap: 'wrap' },
  compactRow: { display: 'flex', alignItems: 'center', gap: 6, margin: 0, minWidth: 0, flexWrap: 'wrap' },
  box: { width: 24, height: 24, margin: 0, flex: '0 0 auto' },
  label: { minWidth: 0, fontWeight: 600, overflowWrap: 'anywhere' },
  state: { minWidth: 0, fontSize: '0.875rem', overflowWrap: 'anywhere' },
  note: { margin: '0 0 6px', maxWidth: '100%', fontSize: '0.875rem', overflowWrap: 'anywhere' },
  button: { margin: '0 8px 8px 0', minHeight: 44, padding: '8px 12px' },
  boxed: { maxWidth: '100%', minWidth: 0, overflowX: 'auto' },
  table: { width: '100%', fontSize: '0.875rem' },
  cell: { padding: '6px 10px', textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' },
  head: { padding: '6px 10px', textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' },
  rulesTitle: { margin: '14px 0 4px', fontSize: '0.875rem', fontWeight: 600 },
  rules: { margin: '10px 0 0', paddingInlineStart: 20, maxWidth: '100%' },
  rule: { margin: '0 0 6px', overflowWrap: 'anywhere' },
  sources: { margin: '8px 0 0', paddingInlineStart: 20, fontSize: '0.75rem', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>

export const HindiShushaToggle: FC<HindiShushaToggleProps & { onConvert?: () => boolean; compact?: boolean }> = ({
  t, on, onToggle, onConvert, compact = false,
}) => {
  const id = useId()
  const boxId = `${id}-box`
  const hintId = `${id}-hint`
  const tableId = `${id}-table`
  const [open, setOpen] = useState(false)
  const stateWord = on === true ? t('hindi.shusha.switch.on') : t('hindi.shusha.switch.off')

  return (
    <section style={styles.panel} aria-label={t('hindi.shusha.switch.label')}>
      <div style={compact ? styles.compactRow : styles.row}>
        <input
          id={boxId}
          type="checkbox"
          checked={on === true}
          aria-describedby={compact ? undefined : hintId}
          onChange={(event) => {
            onToggle(event.currentTarget.checked)
          }}
          style={styles.box}
        />
        <label htmlFor={boxId} style={styles.label}>
          {t('hindi.shusha.switch.label')}
        </label>
        <span className="muted" style={styles.state}>
          {stateWord}
        </span>
      </div>
      {compact ? null : (
        <p id={hintId} className="muted" style={styles.note}>
          {t('hindi.shusha.switch.hint')}
        </p>
      )}
      <p className="muted" style={styles.note}>
        {t('hindi.shusha.switch.shortcut')}
      </p>
      {onConvert === undefined ? null : (
        <button
          type="button"
          onClick={() => {
            onConvert()
          }}
          style={styles.button}
        >
          {t('hindi.shusha.switch.convert')}
        </button>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? tableId : undefined}
        onClick={() => {
          setOpen((was) => was === false)
        }}
        style={styles.button}
      >
        {open ? t('hindi.shusha.help.close') : t('hindi.shusha.help.open')}
      </button>
      {open ? (
        <div>
          <div className="card" style={styles.boxed}>
            <table id={tableId} className="table" style={styles.table}>
              <thead>
                <tr>
                  <th scope="col" style={styles.head}>{t('hindi.shusha.help.typed')}</th>
                  <th scope="col" style={styles.head}>{t('hindi.shusha.help.result')}</th>
                </tr>
              </thead>
              <tbody>
                {SHUSHA_SCHEME.rows.map((row) => (
                  <tr key={row.reading}>
                    <td style={styles.cell}>{row.keys}</td>
                    <td style={styles.cell} lang="hi">{row.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={styles.rulesTitle}>{t('hindi.shusha.help.rules')}</p>
          <ul style={styles.rules}>
            {SHUSHA_SCHEME.rules.map((rule) => (
              <li key={rule} style={styles.rule}>
                {t(`hindi.shusha.help.rule.${rule}`)}
              </li>
            ))}
          </ul>
          <p className="muted" style={styles.note}>{t('hindi.shusha.help.sources')}</p>
          <ul style={styles.sources}>
            {SHUSHA_SCHEME.sources.map((url) => (
              <li key={url}>{url}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
