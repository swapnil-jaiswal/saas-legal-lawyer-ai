// S3A-5-PANEL. The annexure warnings of stream S3A, with the one dismissal that belongs to this draft and the details
// the advocate records for each annexure. Closed by default, so no saved screenshot and no existing browser test moves.
// This file owns its props type on purpose: contract45.ts belongs to the wiring piece.
//
// Nothing here computes a warning, sorts one, or reads a stored value: the caller hands in the warnings in the order
// the rules reported them, the settings in force for the court of the moment and what the advocate recorded. Every word
// is a catalogue key of this stream's own pair (i18n-areas/annexure_rules.ts), so a label, a warning line and a page
// number go on screen exactly as the data writes them and never as markup.
import { useEffect, useId, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import { ANNEXURE_RULE_SPECS } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRecord, AnnexureRuleSetting, AnnexureWarning } from '@arzi/core/annexureRuleFormat'
import type { T } from '../../contractNext'

export interface AnnexureWarningsPanelProps {
  /** The list as the screen shows it, in index order: the id and the label of every annexure. */
  annexures: readonly { id: string; label: string }[]
  /** What the advocate recorded, read by readAnnexureRecords. A missing entry reads as nothing recorded. */
  records: ReadonlyMap<string, AnnexureRecord>
  /** Every warning of the enabled rules, dismissed ones included. A dismissed one is shown with the restore action. */
  warnings: readonly AnnexureWarning[]
  /** The keys this draft holds as dismissed, from readAnnexureDismissals. */
  dismissedKeys: readonly string[]
  /** The rules in force for the court of the moment, from courtRuleSettings. */
  settings: readonly AnnexureRuleSetting[]
  t: T
  onDismiss: (key: string) => void
  onRestore: (key: string) => void
  onRecord: (id: string, patch: Partial<AnnexureRecord>) => void
  onOpenSettings: () => void
}

/** Every key this file asks for. Kept together so a missing line of the catalogue is visible in one place. */
const KEY = {
  heading: 'annexure_rules.panel.heading',
  show: 'annexure_rules.panel.show',
  hide: 'annexure_rules.panel.hide',
  none: 'annexure_rules.panel.none',
  not_a_stop: 'annexure_rules.panel.not_a_stop',
  dismiss: 'annexure_rules.panel.dismiss',
  restore: 'annexure_rules.panel.restore',
  dismissed: 'annexure_rules.panel.dismissed',
  rules_heading: 'annexure_rules.panel.rules_heading',
  open_settings: 'annexure_rules.panel.open_settings',
  on: 'annexure_rules.panel.on',
  off: 'annexure_rules.panel.off',
  not_confirmed: 'annexure_rules.panel.not_confirmed',
  records_heading: 'annexure_rules.panel.records_heading',
  records_note: 'annexure_rules.panel.records_note',
  language: 'annexure_rules.records.language',
  language_en: 'annexure_rules.records.language_en',
  language_other: 'annexure_rules.records.language_other',
  translation: 'annexure_rules.records.translation',
  true_copy: 'annexure_rules.records.true_copy',
  pages: 'annexure_rules.records.pages',
  illegible: 'annexure_rules.records.illegible',
  range: 'annexure_rules.records.pages_range',
} as const

/**
 * The pages the record of an annexure can keep: whole pages from 1 to 9999 (annexureContentChecks.ts, MIN_PAGE and
 * MAX_PAGE). A box that read anything else would show a value the record drops without a word.
 */
const MIN_PAGE = 1
const MAX_PAGE = 9999

/**
 * A page box read the way an advocate writes it: one number, a range joined by the word for it, by a hyphen or by a
 * dash. A page the record cannot keep is not a page here either, so a number above 9999 reads as nothing recorded
 * rather than as a range that is silently thrown away afterwards. A reversed range is not a range the record can keep
 * (core reads it as nothing recorded), so it reads as nothing here too. Blank and everything else reads as nothing
 * recorded too, so a damaged entry never stands in the way of the next one. Pure, so it can be read without a screen.
 */
const READ_PAGE = /^(\d{1,4})$/
/** Devanagari digits ० to ९ read as 0 to 9, so a Hindi page number or range is read like a Latin one. */
const readDigits = (text: string): string => text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
export const readAnnexurePages = (text: string): { from: number; to: number } | null => {
  const clean = readDigits(text.replace(/[\u2010-\u2015\u2212]/g, '-')).replace(/\s+/g, ' ').trim()
  if (clean === '') return null
  const kept = (page: string): number | null => {
    const value = Number(page)
    return value >= MIN_PAGE && value <= MAX_PAGE ? value : null
  }
  const one = READ_PAGE.exec(clean)
  if (one !== null) {
    const page = kept(one[1] ?? '')
    return page === null ? null : { from: page, to: page }
  }
  const range = /^(\d{1,4}) ?(?:-|to|से) ?(\d{1,4})$/i.exec(clean)
  if (range === null) return null
  const from = kept(range[1] ?? '')
  const to = kept(range[2] ?? '')
  if (from === null || to === null || from > to) return null
  return { from, to }
}

/**
 * The illegible pages of a box: every whole number in it, in any mix of commas and spaces, ascending and once each.
 * Devanagari digits read as Latin ones, so a Hindi list is read like any other. Only a page the record can keep is
 * read, so the box and the record never disagree. Blank reads as an empty list, so clearing the box clears the record.
 */
export const readAnnexureIllegiblePages = (text: string): readonly number[] => {
  const pages = new Set<number>()
  // A run of digits is one number, never the first four digits of a longer one: 10000 is no page, and it is not 1000.
  for (const found of readDigits(text).matchAll(/\d+/g)) {
    const page = Number(found[0])
    if (page >= MIN_PAGE && page <= MAX_PAGE) pages.add(page)
  }
  return [...pages].sort((a, b) => a - b)
}

const panelStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }

const headingStyle: CSSProperties = { ...panelStyle, margin: '0 0 8px', fontSize: '1.125rem' }

const subHeadingStyle: CSSProperties = { ...panelStyle, margin: '16px 0 8px', fontSize: '1rem' }

const lineStyle: CSSProperties = { ...panelStyle, margin: '8px 0', overflowWrap: 'anywhere' }

const listStyle: CSSProperties = { ...panelStyle, margin: 0, padding: '0 0 0 20px' }

const itemStyle: CSSProperties = {
  ...panelStyle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  padding: '6px 0',
  overflowWrap: 'anywhere',
}

const itemTextStyle: CSSProperties = { ...panelStyle, flex: '1 1 240px', minWidth: 0, overflowWrap: 'anywhere' }

const statusStyle: CSSProperties = { flex: '0 0 auto', fontWeight: 600 }

const ruleNameStyle: CSSProperties = { ...panelStyle, flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }

/** A button is 44 px high on a laptop and 48 px on a phone (--tap-target) whatever the words around it do; it never sets a colour of its own. */
const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 'var(--tap-target, 44px)',
  padding: '10px 16px',
  fontSize: '1rem',
}

// The disclosure link sits on the card's text edge (Fable item F / Astra 6) with no padding of its own inline and no
// negative margin, so its focus ring stays inside the card and the words line up with the heading above.
const disclosureStyle: CSSProperties = { ...buttonStyle, paddingInline: 0 }

/** A typed or chosen control is 44 px high and never wider than the box it stands in. */
const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 200,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: '1rem',
}

/** The target of one tick is 44 px square, the tick inside it a comfortable size. */
const tickStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 44,
  minHeight: 44,
}

const tableScrollStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  overflowX: 'auto',
}

const tableStyle: CSSProperties = { borderCollapse: 'collapse', minWidth: 720 }

const cellStyle: CSSProperties = { boxSizing: 'border-box', padding: '4px 8px 4px 0', textAlign: 'left', verticalAlign: 'middle' }

const headStyle: CSSProperties = { ...cellStyle, fontWeight: 600 }

const summaryStyle: CSSProperties = { boxSizing: 'border-box', minHeight: 44, padding: '10px 0', cursor: 'pointer' }

/**
 * One warning of this draft. Its line is the catalogue line of its own words with its own parameters; a dismissed key
 * says so and offers to come back, every other one offers one dismissal for this draft and nothing else.
 */
const WarningRow: FC<{
  warning: AnnexureWarning
  dismissed: boolean
  t: T
  onDismiss: (key: string) => void
  onRestore: (key: string) => void
}> = ({ warning, dismissed, t, onDismiss, onRestore }) => (
  <li style={itemStyle}>
    {/* Text, never markup: a label that carries a < is read out as the advocate typed it. */}
    <span style={itemTextStyle}>{t(warning.wordKey, warning.params)}</span>
    {dismissed ? (
      <>
        <span style={statusStyle}>{t(KEY.dismissed)}</span>
        <button type="button" className="btn-quiet" style={buttonStyle} onClick={() => { onRestore(warning.key) }}>
          {t(KEY.restore)}
        </button>
      </>
    ) : (
      <button type="button" className="btn-quiet" style={buttonStyle} onClick={() => { onDismiss(warning.key) }}>
        {t(KEY.dismiss)}
      </button>
    )}
  </li>
)

/**
 * The details of one annexure. The two boxes keep what the advocate types until the box is left, because a page range
 * is only a page range once it is written; they go back to the recorded value whenever that value changes, so the box
 * never shows a draft the record does not hold.
 */
const RecordsRow: FC<{
  id: string
  label: string
  record: AnnexureRecord
  t: T
  onRecord: (id: string, patch: Partial<AnnexureRecord>) => void
}> = ({ id, label, record, t, onRecord }) => {
  const recordedPages = record.pages === null ? '' : t(KEY.range, { from: record.pages.from, to: record.pages.to })
  const recordedIllegible = record.illegiblePages.join(', ')
  const [pagesText, setPagesText] = useState(recordedPages)
  const [illegibleText, setIllegibleText] = useState(recordedIllegible)
  useEffect(() => { setPagesText(recordedPages) }, [recordedPages])
  useEffect(() => { setIllegibleText(recordedIllegible) }, [recordedIllegible])

  return (
    <tr>
      <td style={cellStyle}>
        <span style={{ ...panelStyle, overflowWrap: 'anywhere' }}>{label}</span>
      </td>
      <td style={cellStyle}>
        <select
          aria-label={t(KEY.language)}
          style={controlStyle}
          value={record.language ?? ''}
          onChange={(event) => {
            const value = event.target.value
            onRecord(id, { language: value === 'en' ? 'en' : value === 'other' ? 'other' : null })
          }}
        >
          <option value="" />
          <option value="en">{t(KEY.language_en)}</option>
          <option value="other">{t(KEY.language_other)}</option>
        </select>
      </td>
      <td style={cellStyle}>
        <label style={tickStyle}>
          <input
            type="checkbox"
            aria-label={t(KEY.translation)}
            style={{ boxSizing: 'border-box', width: 24, height: 24, margin: 0 }}
            checked={record.translation === true}
            onChange={(event) => { onRecord(id, { translation: event.target.checked }) }}
          />
        </label>
      </td>
      <td style={cellStyle}>
        <label style={tickStyle}>
          <input
            type="checkbox"
            aria-label={t(KEY.true_copy)}
            style={{ boxSizing: 'border-box', width: 24, height: 24, margin: 0 }}
            checked={record.trueCopy === true}
            onChange={(event) => { onRecord(id, { trueCopy: event.target.checked }) }}
          />
        </label>
      </td>
      <td style={cellStyle}>
        <input
          type="text"
          aria-label={t(KEY.pages)}
          style={controlStyle}
          value={pagesText}
          onChange={(event) => { setPagesText(event.target.value) }}
          onBlur={() => {
            if (pagesText === recordedPages) return
            const pages = readAnnexurePages(pagesText)
            // Blank clears what was recorded. A value the record cannot keep, a reversed range among them, leaves the
            // stored pages alone and the box showing what the advocate typed, so nothing recorded is wiped by it.
            if (pages === null && pagesText.trim() !== '') return
            onRecord(id, { pages })
          }}
        />
      </td>
      <td style={cellStyle}>
        <input
          type="text"
          aria-label={t(KEY.illegible)}
          style={controlStyle}
          value={illegibleText}
          onChange={(event) => { setIllegibleText(event.target.value) }}
          onBlur={() => {
            if (illegibleText !== recordedIllegible) onRecord(id, { illegiblePages: readAnnexureIllegiblePages(illegibleText) })
          }}
        />
      </td>
    </tr>
  )
}

/**
 * The panel: a heading that is always there, one button that folds it, the warnings of this draft, the checks in force
 * and the details the advocate records. Folded by default and nothing of the body in the page while folded, so a saved
 * screen does not move. Everything is a button, a native control or a native details, so it is all reachable by keyboard.
 */
export const AnnexureWarningsPanel: FC<AnnexureWarningsPanelProps> = ({
  annexures,
  records,
  warnings,
  dismissedKeys,
  settings,
  t,
  onDismiss,
  onRestore,
  onRecord,
  onOpenSettings,
}) => {
  const [open, setOpen] = useState(false)
  const headingId = useId()
  const bodyId = useId()
  const rulesNameId = useId()

  return (
    <section className="card annexure-warnings" style={{ ...panelStyle, padding: 16 }}>
      <h2 id={headingId} className="section-title" style={headingStyle}>{t(KEY.heading)}</h2>
      <button
        type="button"
        className="btn-quiet"
        style={disclosureStyle}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => { setOpen(!open) }}
      >
        {t(open ? KEY.hide : KEY.show)}
      </button>
      {open ? (
        <div id={bodyId} style={panelStyle}>
          <p style={lineStyle}>{t(KEY.not_a_stop)}</p>
          {warnings.length === 0 ? (
            <p style={lineStyle}>{t(KEY.none)}</p>
          ) : (
            <ul style={listStyle} aria-labelledby={headingId}>
              {warnings.map((warning) => (
                <WarningRow
                  key={warning.key}
                  warning={warning}
                  dismissed={dismissedKeys.includes(warning.key)}
                  t={t}
                  onDismiss={onDismiss}
                  onRestore={onRestore}
                />
              ))}
            </ul>
          )}

          <h3 id={rulesNameId} className="section-title" style={subHeadingStyle}>{t(KEY.rules_heading)}</h3>
          <ul style={listStyle} aria-labelledby={rulesNameId}>
            {settings.map((setting) => {
              const spec = ANNEXURE_RULE_SPECS.find((entry) => entry.id === setting.id)
              const name = spec === undefined ? `annexure_rules.rule.${setting.id}` : spec.wordKey
              return (
                <li key={setting.id} style={itemStyle}>
                  <span style={ruleNameStyle}>{t(name)}</span>
                  <span style={statusStyle}>{t(setting.enabled ? KEY.on : KEY.off)}</span>
                </li>
              )
            })}
          </ul>
          <p style={lineStyle}>{t(KEY.not_confirmed)}</p>
          <button type="button" className="btn-quiet" style={buttonStyle} onClick={onOpenSettings}>
            {t(KEY.open_settings)}
          </button>

          {/* Closed until the advocate opens it; a native details, so the keyboard opens it the same way. */}
          <details style={{ ...panelStyle, marginTop: 16 }}>
            <summary style={summaryStyle}>{t(KEY.records_heading)}</summary>
            <section role="group" aria-label={t(KEY.records_heading)} style={panelStyle}>
              <p style={lineStyle}>{t(KEY.records_note)}</p>
              <div style={tableScrollStyle}>
                <table className="table" style={tableStyle}>
                  <thead>
                    <tr>
                      <th scope="col" style={headStyle} />
                      <th scope="col" style={headStyle}>{t(KEY.language)}</th>
                      <th scope="col" style={headStyle}>{t(KEY.translation)}</th>
                      <th scope="col" style={headStyle}>{t(KEY.true_copy)}</th>
                      <th scope="col" style={headStyle}>{t(KEY.pages)}</th>
                      <th scope="col" style={headStyle}>{t(KEY.illegible)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {annexures.map((annexure) => (
                      <RecordsRow
                        key={annexure.id}
                        id={annexure.id}
                        label={annexure.label}
                        record={records.get(annexure.id) ?? {
                          language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [],
                        }}
                        t={t}
                        onRecord={onRecord}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </details>
        </div>
      ) : null}
    </section>
  )
}
