// S3A-6-SETTINGS. The annexure checks of one court, changed by the advocate: every rule with its plain name and its
// switch and, for the one rule that takes a value, a number box. It reads and writes nothing itself: the settings come
// in and the save and the reset go out as props. This file owns its props type on purpose: contract45.ts belongs to
// the wiring piece.
// The six words of the screen are read through `t` (i18n-areas/annexure_rule_settings.ts), so no sentence of either
// language is written here. The name of a rule is `t(spec.wordKey)`, the same words the panel shows, so the two screens
// can never disagree about what a rule is called.
// Nothing here is a form: Enter in a number box saves nothing, and every button says type="button".
import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import { ANNEXURE_RULE_SPECS } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRuleSetting, AnnexureRuleSpec } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'

export interface AnnexureRuleSettingsProps {
  /** The name of the court these rules are for, as the template writes it. Data, inserted as written. */
  courtName: string
  /** The rules in force for that court, from courtRuleSettings. */
  settings: readonly AnnexureRuleSetting[]
  t: T
  onSave: (settings: readonly AnnexureRuleSetting[]) => void
  onReset: () => void
}

/** One row of the screen: the switch, and the text the advocate typed into the number box (empty for most rules). */
interface Row {
  readonly enabled: boolean
  readonly text: string
}

/**
 * The rows for a stored set, always one per spec in spec order.
 * A set that names one rule twice shows it once, the first time it is named, so damaged data can never double a rule.
 * A rule the set does not name is at the shipped default: on, with its default value.
 */
const rowsFrom = (settings: readonly AnnexureRuleSetting[]): Row[] => {
  const first = new Map<string, AnnexureRuleSetting>()
  for (const setting of settings) if (!first.has(setting.id)) first.set(setting.id, setting)
  return ANNEXURE_RULE_SPECS.map((spec) => {
    const found = first.get(spec.id)
    const value = found?.value ?? spec.valueDefault
    return { enabled: found?.enabled ?? true, text: value === null ? '' : String(value) }
  })
}

/** The value a box holds, or null when it holds no whole number. `''` is not a number, `2.5` is not one either. */
const wholeNumber = (text: string): number | null => {
  const trim = text.trim()
  if (!/^-?\d+$/.test(trim)) return null
  const value = Number(trim)
  return Number.isSafeInteger(value) ? value : null
}

/** A value inside the spec's own limits. A spec without a value carries no limits and is never asked. */
const insideLimits = (spec: AnnexureRuleSpec, value: number): boolean =>
  spec.valueMin === null || (value >= spec.valueMin && (spec.valueMax === null || value <= spec.valueMax))

// Narrow screens first: nothing has a fixed width, text wraps anywhere and a row never grows past the screen.
const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }

const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 8px', overflowWrap: 'anywhere' }

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' }

// One rule per line on a phone: every rule is its own block, so a long plain name wraps under itself.
const itemStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, borderTop: '1px solid var(--line)', padding: '10px 0',
}

const rowStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, maxWidth: '100%', minWidth: 0, minHeight: 44,
}

// A box that keeps its size in a flex row; the label fills the rest of the row, so the whole row is the target.
const checkStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 }

const labelStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', flex: '1 1 auto', maxWidth: '100%', minWidth: 0, minHeight: 44,
  fontSize: '1rem', lineHeight: '24px', overflowWrap: 'anywhere',
}

const valueRowStyle: CSSProperties = { ...rowStyle, marginTop: 4 }

const numberStyle: CSSProperties = {
  boxSizing: 'border-box', flex: '0 0 auto', width: 96, maxWidth: '100%', minHeight: 44, padding: '4px 8px',
  fontSize: '1rem',
}

const noteStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', margin: '12px 0 0', fontSize: 'var(--small-text, 13px)',
  overflowWrap: 'anywhere',
}

const problemStyle: CSSProperties = { ...noteStyle, color: 'var(--danger)' }

const actionsStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, maxWidth: '100%' }

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, minWidth: 44, padding: '10px 16px', fontSize: '1rem',
  cursor: 'pointer',
}

/** The rows' own content, so a caller that hands back the same settings again never wipes what was typed. */
const signatureOf = (settings: readonly AnnexureRuleSetting[]): string =>
  JSON.stringify(ANNEXURE_RULE_SPECS.map((spec) => {
    const found = settings.find((setting) => setting.id === spec.id)
    return [spec.id, found?.enabled ?? true, found?.value ?? spec.valueDefault]
  }))

export const AnnexureRuleSettings: FC<AnnexureRuleSettingsProps> = ({ courtName, settings, t, onSave, onReset }) => {
  // One prefix per screen, so two of these on one page still give every control its own id.
  const prefix = useId()
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(settings))
  const [outOfRange, setOutOfRange] = useState(false)
  // The court these rows were read for. The screen stays open while the draft - and so the court - can change under
  // it, so rows that no longer belong to the heading are read again from the settings in force: a switch is never
  // shown under one court and saved to another. The comparison is on the settings' own content, so handing back the
  // same settings (as a caller that rebuilds the array does) never takes a change away from the advocate.
  const shown = useRef(signatureOf(settings))
  const signature = signatureOf(settings)
  useEffect(() => {
    if (shown.current === signature) return
    shown.current = signature
    setRows(rowsFrom(settings))
    setOutOfRange(false)
  }, [signature, settings])
  const heading = t('annexure_rules.settings.heading', { court: courtName })
  const problemId = `${prefix}-value-problem`

  const setEnabled = (index: number, enabled: boolean): void =>
    setRows((prev) => prev.map((row, at) => (at === index ? { ...row, enabled } : row)))

  const setText = (index: number, text: string): void =>
    setRows((prev) => prev.map((row, at) => (at === index ? { ...row, text } : row)))

  // The rows and the specs are built together, so every index has a row; the fallback keeps the screen standing if that
  // ever stops being true, and it is the shipped default of that rule, never something a save would let through.
  const rowAt = (index: number, spec: AnnexureRuleSpec): Row =>
    rows[index] ?? { enabled: true, text: spec.valueDefault === null ? '' : String(spec.valueDefault) }

  // Every rule, in spec order, each with the switch as shown and the value the box holds (null for a rule that takes
  // none). One box that holds no whole number inside its limits stops the whole save: nothing is sent and the line says
  // why, so a court can never be stored half changed. The line is cleared before a good save, so it never stays on.
  const save = (): void => {
    const next: AnnexureRuleSetting[] = []
    let bad = false
    ANNEXURE_RULE_SPECS.forEach((spec, index) => {
      const row = rowAt(index, spec)
      if (spec.valueMin === null) {
        next.push({ id: spec.id, enabled: row.enabled, value: null })
        return
      }
      const value = wholeNumber(row.text)
      if (value === null || !insideLimits(spec, value)) {
        bad = true
        return
      }
      next.push({ id: spec.id, enabled: row.enabled, value })
    })
    if (bad) {
      setOutOfRange(true)
      return
    }
    setOutOfRange(false)
    onSave(next)
  }

  // The standard values, shown here at once and asked for as well, so the screen never shows a set that is no longer
  // in force while the caller takes a moment to hand the new one back.
  const reset = (): void => {
    setRows(rowsFrom([]))
    setOutOfRange(false)
    onReset()
  }

  return (
    <section className="card" style={{ ...sectionStyle, padding: 16 }}>
      <h2 className="section-title" style={headingStyle}>{heading}</h2>
      {/* The list is named by the heading it sits under, so a reader moving by landmark hears which court it is for. */}
      <ul aria-label={heading} style={listStyle}>
        {ANNEXURE_RULE_SPECS.map((spec, index) => {
          const row = rowAt(index, spec)
          const boxId = `${prefix}-${spec.id}`
          const valueId = `${prefix}-${spec.id}-value`
          return (
            <li key={spec.id} style={itemStyle}>
              <div style={rowStyle}>
                <input
                  id={boxId}
                  type="checkbox"
                  style={checkStyle}
                  checked={row.enabled}
                  onChange={(event) => setEnabled(index, event.target.checked)}
                />
                <label htmlFor={boxId} style={labelStyle}>{t(spec.wordKey)}</label>
              </div>
              {spec.valueMin === null ? null : (
                <div style={valueRowStyle}>
                  <label htmlFor={valueId} style={labelStyle}>{t('annexure_rules.settings.value')}</label>
                  <input
                    id={valueId}
                    type="number"
                    inputMode="numeric"
                    step={1}
                    min={spec.valueMin}
                    max={spec.valueMax ?? undefined}
                    style={numberStyle}
                    value={row.text}
                    aria-invalid={outOfRange}
                    aria-describedby={outOfRange ? problemId : undefined}
                    onChange={(event) => setText(index, event.target.value)}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="muted" style={noteStyle}>{t('annexure_rules.settings.note')}</p>
      {outOfRange ? (
        <p id={problemId} role="alert" style={problemStyle}>{t('annexure_rules.settings.value_out_of_range')}</p>
      ) : null}
      <div style={actionsStyle}>
        <button type="button" style={buttonStyle} onClick={save}>{t('annexure_rules.settings.save')}</button>
        <button type="button" style={buttonStyle} onClick={reset}>{t('annexure_rules.settings.reset')}</button>
      </div>
    </section>
  )
}
