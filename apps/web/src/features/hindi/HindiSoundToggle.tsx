// The Hindi by sound switch and its help panel (piece S4B-3). Off by default, panel closed by default.
//
// Decisions taken here, and why.
// 1. One checkbox with the words of the switch beside it, the state written out in a word ('On' or 'Off'), the hint and
//    the shortcut. The advocate sees what the switch does before turning it on, so nothing is discovered by surprise.
// 2. The state shown is the `on` prop, never a box's own tick: the click leaves through onToggle and the screen says
//    what the saved choice is. A box that ticks itself would say 'on' while the listener was off.
// 3. The help panel is closed until its button is pressed, and while it is closed the table is not in the document at
//    all: a saved screenshot and the existing browser tests do not move, and a screen reader has nothing to skip.
// 4. The table is the scheme's own rows, and the rules the core names (scheme.about) are written under it, one line
//    each, from the catalogue. The advocate reads the rule instead of trusting the app.
// 5. Phone first: nothing is fixed wide, long words wrap, and the table scrolls inside its own box instead of pushing
//    the page sideways.
// 6. Final design check, item 6: in the Brief the switch is one quiet line, "Type Hindi with English letters · Off",
//    and its whole help (the hint, the example, the shortcut, the convert button and the sound key) hides behind one
//    "How it works" disclosure. Settings keeps the longer form: the hint and the example stay in sight there.
import { useId, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import type { HindiSoundToggleProps } from '../../contractHindiSound'
import { Fold } from '../../ui/Fold'
import { SideSheet } from '../../ui/SideSheet'
import { usePhone } from '../entry/usePhone'

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 },
  row: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 6px', minWidth: 0, flexWrap: 'wrap' },
  // The Brief line: the box, the switch words and its state on one line, "· Off".
  compactRow: { display: 'flex', alignItems: 'center', gap: 6, margin: 0, minWidth: 0, flexWrap: 'wrap' },
  // 24px is the smallest box that is comfortable to hit on a phone; the shared sheet asks for 20px.
  box: { width: 24, height: 24, margin: 0, flex: '0 0 auto' },
  label: { minWidth: 0, fontWeight: 600, overflowWrap: 'anywhere' },
  state: { minWidth: 0, fontSize: '0.875rem', overflowWrap: 'anywhere' },
  stateCompact: { minWidth: 0, fontSize: '0.875rem', overflowWrap: 'anywhere', whiteSpace: 'normal' },
  note: { margin: '0 0 6px', maxWidth: '100%', fontSize: '0.875rem', overflowWrap: 'anywhere' },
  example: { margin: '0 0 6px', maxWidth: '100%', fontSize: '0.875rem', overflowWrap: 'anywhere' },
  open: { margin: '0 8px 8px 0', minHeight: 44, padding: '8px 12px' },
  boxed: {
    maxWidth: '100%',
    minWidth: 0,
    overflowX: 'auto',
  },
  table: { width: '100%', fontSize: '0.875rem' },
  cell: { padding: '6px 10px', textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' },
  head: { padding: '6px 10px', textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' },
  rules: { margin: '10px 0 0', paddingInlineStart: 20, maxWidth: '100%' },
  rule: { margin: '0 0 6px', overflowWrap: 'anywhere' },
  rulesTitle: { margin: '14px 0 4px', fontSize: '0.875rem', fontWeight: 600 },
} as const satisfies Record<string, CSSProperties>

export const HindiSoundToggle: FC<HindiSoundToggleProps & { onConvert?: () => boolean; compact?: boolean }> = ({
  t, on, onToggle, scheme, onConvert, compact = false,
}) => {
  const id = useId()
  const boxId = `${id}-box`
  const stateId = `${id}-state`
  const hintId = `${id}-hint`
  const exampleId = `${id}-example`
  const tableId = `${id}-table`
  const [open, setOpen] = useState(false)
  // Phone rules (below 640 px): the sound key is opened in a sheet, so its thirty rows do not stretch the order
  // step. A laptop or tablet keeps the table inside the step as before.
  const inSheet = usePhone()
  const stateWord = on === true ? t('hindi.switch.on') : t('hindi.switch.off')

  // The sound key's table and the rules it follows, drawn inside the step on a laptop and in the sheet on a phone.
  const help = (
    <div>
      <div className="card" style={styles.boxed}>
        <table id={tableId} className="table" style={styles.table}>
          <thead>
            <tr>
              <th scope="col" style={styles.head}>
                {t('hindi.help.typed')}
              </th>
              <th scope="col" style={styles.head}>
                {t('hindi.help.result')}
              </th>
            </tr>
          </thead>
          <tbody>
            {scheme.rows.map((row) => (
              <tr key={row.typed}>
                <td style={styles.cell}>{row.typed}</td>
                <td style={styles.cell} lang="hi">
                  {row.result}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={styles.rulesTitle}>{t('hindi.help.rules')}</p>
      <ul style={styles.rules}>
        {scheme.about.map((rule) => (
          <li key={rule} style={styles.rule}>
            {t(`hindi.help.rule.${rule}`)}
          </li>
        ))}
      </ul>
    </div>
  )

  // The words that explain the switch before it is turned on: in sight in Settings, behind "How it works" in Brief.
  const hintAndExample = (
    <>
      <p id={hintId} className="muted" style={styles.note}>
        {t('hindi.switch.hint')}
      </p>
      {/* Item 15: the old words read as dictation. The example shows the typing in English letters and the Hindi
          it gives, so what the switch does is plain before it is turned on. */}
      <p id={exampleId} className="muted" style={styles.example}>
        {t('stagesix_entry.hindi_switch_example', { typed: 'nyayalaya', result: 'न्यायालय' })}
      </p>
    </>
  )

  // The shortcut, the convert button and the sound key: folded in Settings under "Typing options", and in the Brief
  // together with the hint and the example under "How it works".
  const foldBody = (
    <>
      {compact ? hintAndExample : null}
      <p className="muted" style={styles.note}>{t('hindi.switch.shortcut')}</p>

      {/* A pasted text is never converted by itself, so the advocate needs one small way to ask for it. It is drawn
          only beside the fields, where there is a field it can convert. */}
      {onConvert === undefined ? null : (
        <button
          type="button"
          onClick={() => {
            onConvert()
          }}
          style={styles.open}
        >
          {t('hindi.switch.convert')}
        </button>
      )}

      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? tableId : undefined}
        aria-haspopup={inSheet ? 'dialog' : undefined}
        onClick={() => {
          setOpen((was) => was === false)
        }}
        style={styles.open}
      >
        {!inSheet && open ? t('hindi.help.close') : t('hindi.help.open')}
      </button>

      {/* Closed means out of the document, not hidden: a screenshot and a screen reader see the panel only when asked. */}
      {!inSheet && open ? help : null}
    </>
  )

  return (
    <section style={styles.panel} aria-label={t('stagesix_entry.hindi_switch_label')}>
      <div style={compact ? styles.compactRow : styles.row}>
        <input
          id={boxId}
          type="checkbox"
          checked={on === true}
          aria-describedby={compact ? stateId : `${stateId} ${hintId} ${exampleId}`}
          onChange={(event) => {
            onToggle(event.currentTarget.checked)
          }}
          style={styles.box}
        />
        <label htmlFor={boxId} style={styles.label}>
          {t('stagesix_entry.hindi_switch_label')}
        </label>
        {/* The state in words follows the saved choice, not the click: the box stays as the setting is. */}
        {compact ? (
          <span id={stateId} className="muted" style={styles.stateCompact}>
            {' '}<span aria-hidden="true">·</span> {stateWord}
          </span>
        ) : (
          <span id={stateId} className="muted" style={styles.state}>
            {stateWord}
          </span>
        )}
      </div>

      {compact ? null : hintAndExample}

      {/* The switch, its state word and its hint stay in sight; the shortcut, the convert button and the help table
          fold behind one quiet heading. */}
      <Fold title={compact ? t('design_p.hindi_how_it_works') : t('design_h.hindi.options')} level={2}>
        {foldBody}
      </Fold>

      {/* Phone: the sound key opens in a sheet (full screen below 1024 px), so it covers nothing of the step behind it. */}
      {inSheet ? (
        <SideSheet open={open} title={t('hindi.help.open')} closeLabel={t('hindi.help.close')}
          onClose={() => {
            setOpen(false)
          }}>
          {help}
        </SideSheet>
      ) : null}
    </section>
  )
}
