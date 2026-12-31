// Piece PG5-WEB-DRAFT: inside one draft, on the Export tab: the page values this draft prints with. It chooses a set
// (a copy of the set's values, kept with the draft), says how the draft stands to that copy, offers the set's new
// values when the set was edited, changes single values for this draft only, and offers the two ways back. Every
// change leaves as a whole DraftPageSettings (or null), so this screen keeps no state of its own.
// Contract: apps/web/src/contractPages.ts. Decisions: packages/core/src/pageFormat.ts.
import { useId } from 'react'
import type { CSSProperties, FC } from 'react'
import type { PageValueKey, PageValues } from '@arzi/core/pageFormat'
import { PAGE_VALUE_KEYS } from '@arzi/core/pageFormat'
import {
  draftSettingsFromSet, draftSetLink, effectivePageValues, refreshFromSet, setOwnPageValue,
} from '@arzi/core/pageSets'
import { standardPageValues } from '@arzi/core/pageSettings'
import type { DraftPagePanelProps } from '../../contractPages'
import { PageValuesForm } from './PageValuesForm'

const styles = {
  box: { boxSizing: 'border-box', maxWidth: '100%', padding: 16 },
  label: { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 },
  select: { boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, padding: '4px 8px', fontSize: '0.9375rem' },
  line: { margin: '8px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' },
  quiet: { margin: '4px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' },
  action: {
    boxSizing: 'border-box', maxWidth: '100%', margin: '8px 0 0', minHeight: 44, padding: '4px 12px', fontSize: '0.9375rem',
    whiteSpace: 'normal', overflowWrap: 'anywhere',
  },
  form: { marginTop: 16, maxWidth: '100%' },
} as const satisfies Record<string, CSSProperties>

// Two page values are the same when every field of the one is the field of the other. A paper choice is an object.
const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => sameValue(left[key], right[key]))
}

export const DraftPagePanel: FC<DraftPagePanelProps> = ({ t, settings, library, standard, paperSize, onChange }) => {
  const selectId = useId()
  const link = draftSetLink(settings, library)
  const setId = settings?.setId ?? null
  // A set renamed on this device is shown under the name it has now, the one the list beside it shows.
  const setName = library.sets.find((set) => set.id === setId)?.name ?? settings?.setName ?? ''
  const fromSet = settings?.fromSet ?? {}
  const own = settings?.own ?? {}
  const ownKeys = Object.keys(own) as PageValueKey[]
  // The draft's set may be gone from this device; the select still shows the name the draft keeps.
  const inLibrary = setId !== null && library.sets.some((set) => set.id === setId)

  // The standard values only when every value the draft prints with is the standard one, paper size included. The
  // list of own keys alone is not enough: a stored value can equal the standard, or a copy can differ with no set.
  const standardValues = standardPageValues(standard, paperSize)
  const shown = effectivePageValues(settings)
  const atStandard = PAGE_VALUE_KEYS.every((key) => sameValue(shown[key] ?? standardValues[key], standardValues[key]))

  const statusLine = link === 'same'
    ? t('pages_draft.using_set', { name: setName })
    : link === 'set_changed'
      ? t('pages_draft.set_changed', { name: setName })
      : link === 'set_missing'
        ? t('pages_draft.set_missing', { name: setName })
        : atStandard
          ? t('pages_draft.using_standard')
          : t('pages_draft.own_values')

  const chooseSet = (value: string): void => {
    if (value === '') {
      onChange(null)
      return
    }
    const set = library.sets.find((candidate) => candidate.id === value)
    if (set !== undefined) onChange(draftSettingsFromSet(set))
  }

  // The form holds the effective values of this draft. The draft keeps its own value for a key when the value the
  // advocate chose differs from what the draft would print without one: the set's copy of that value, or the standard
  // value where the set names none. A key the form leaves out means the standard value, so it is the draft's own when
  // the set says otherwise. A value equal to the set's copy is the set's again, not repeated in the draft.
  const chosenOrStandard = (next: PageValues, key: PageValueKey): PageValues[PageValueKey] =>
    next[key] === undefined ? standardValues[key] : next[key]
  const changeValues = (next: PageValues): void => {
    const wanted = PAGE_VALUE_KEYS.filter((key) => {
      const inherited = Object.hasOwn(fromSet, key) ? fromSet[key] : standardValues[key]
      return !sameValue(chosenOrStandard(next, key), inherited)
    })
    let draft = settings
    for (const key of ownKeys) if (!wanted.includes(key)) draft = setOwnPageValue(draft, key, undefined)
    for (const key of wanted) draft = setOwnPageValue(draft, key, chosenOrStandard(next, key))
    onChange(draft)
  }

  const backToSet = (): void => {
    if (settings === null) return
    let draft = settings
    for (const key of ownKeys) draft = setOwnPageValue(draft, key, undefined)
    onChange(draft)
  }

  return (
    <div className="card" style={styles.box}>
      <label htmlFor={selectId} style={styles.label}>
        {t('pages_draft.set')}
      </label>
      <select
        id={selectId}
        value={setId ?? ''}
        onChange={(event) => {
          chooseSet(event.currentTarget.value)
        }}
        style={styles.select}
      >
        <option value="">{t('pages_draft.standard')}</option>
        {/* The draft's own set, shown as the choice in hand even when it is no longer on this device. */}
        {setId === null || inLibrary ? null : (
          <option value={setId} hidden>
            {setName}
          </option>
        )}
        {library.sets.map((set) => (
          <option key={set.id} value={set.id}>
            {set.name}
          </option>
        ))}
      </select>

      <p style={styles.line}>{statusLine}</p>
      {link === 'set_changed' && settings !== null ? (
        <button type="button" style={styles.action} onClick={() => onChange(refreshFromSet(settings, library))}>
          {t('pages_draft.take_new')}
        </button>
      ) : null}
      <p className="muted" style={styles.quiet}>{t('pages_draft.text_unchanged')}</p>

      <div style={styles.form}>
        <PageValuesForm
          t={t}
          legend={t('pages_draft.values_legend')}
          values={effectivePageValues(settings)}
          standard={standard}
          paperSize={paperSize}
          keepStandardValues
          onChange={changeValues}
          onReset={() => onChange(null)}
        />
      </div>

      {setId !== null && ownKeys.length > 0 ? (
        <button type="button" style={styles.action} onClick={backToSet}>
          {t('pages_draft.back_to_set')}
        </button>
      ) : null}
    </div>
  )
}
