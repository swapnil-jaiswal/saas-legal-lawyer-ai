// The search and the filters over the drafts list (piece N6). One field searches the title, the party names, the case
// number, the court, the type of document and the diary notes; three selects narrow by type, by the next date and by
// finished or not. Everything happens in this browser: the words are held in this component's own state and never
// stored, sent, or written anywhere. The list itself is the version 1 list, drawn from what answers the search.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { DraftMeta, DraftStatus, IsoDate } from '@arzi/core/types'
import type { MetaPatch } from '../../contract'
import type { DraftStore, UnreadableDraft } from '../../contract'
import type { T } from '../../contractNext'
import { useT } from '../../i18n/language'
import {
  bodySearchFields,
  draftSearchText,
  nameSearchKeys,
  searchDraftIds,
  type DraftStateFilter,
  type NextDateFilter,
  type SearchEntry,
} from '@arzi/core/draftSearch'
import { definitionFor } from '@arzi/core/buildDocument'
import type { DocTypeId } from '@arzi/core/doctype'
import { docTypeName } from '../doctype/docTypeName'
import { DamagedDrafts } from './DamagedDrafts'
import { DraftsList } from './DraftsList'
import { useDraftPanelOpen } from './draftPanel'

/** A draft made before document types existed is a petition: the words its row shows. */
const V1_DOC_TYPE = 'petition'

export interface DraftsSearchProps {
  drafts: DraftMeta[]
  today: IsoDate
  /** The account's store, read once per change of the list for the bodies; null: the meta alone is searched. */
  store: DraftStore | null
  onOpen(id: string, opener?: HTMLElement | null): void
  onUpdateMeta(id: string, patch: MetaPatch): Promise<boolean>
  statuses: DraftStatus[]
  /** Stored drafts on this device that could not be read, shown above the list; null: that could not be checked. */
  damaged?: UnreadableDraft[] | null
  onKeepDamaged?(draft: UnreadableDraft): Promise<boolean>
  t?: T
}

const barStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  gap: 12,
  maxWidth: '100%',
  marginBottom: 12,
  padding: 16,
}

const fieldStyle: CSSProperties = { flex: '1 1 180px', minWidth: 0 }
// The search field shares its row with the clear button, and falls under it on a phone.
const searchFieldStyle: CSSProperties = { ...fieldStyle, flex: '1 1 220px' }
const filtersGridStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  gap: 12,
  maxWidth: '100%',
}
const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', lineHeight: '20px', marginBottom: 4 }

// 44 px high: a thumb on a phone hits the whole control, and a field and a select on one row stay level.
const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '6px 8px',
  fontSize: '1rem',
}

const clearStyle: CSSProperties = {
  flex: '0 0 auto',
  minWidth: 0,
  minHeight: 44,
  padding: '6px 12px',
  fontSize: '0.9375rem',
}

// The Filters toggle shares the search line: one row holds the field, the toggle and the clear link.
const filtersToggleStyle: CSSProperties = {
  flex: '0 0 auto',
  boxSizing: 'border-box',
  minWidth: 0,
  minHeight: 44,
  padding: '6px 12px',
  fontSize: '0.9375rem',
  background: 'none',
  border: '1px solid var(--line)',
  borderRadius: 'var(--radius)',
  color: 'var(--ink)',
  cursor: 'pointer',
}

const filtersPanelStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
  padding: 16,
}

const hintStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginTop: 4 }
const countStyle: CSSProperties = { margin: '0 0 8px', fontSize: 'var(--small-text, 13px)' }

const docTypeOf = (meta: DraftMeta): string => {
  const stored = typeof meta.docType === 'string' ? meta.docType.trim() : ''
  return stored === '' ? V1_DOC_TYPE : stored
}

/** The words a type is shown by on the screen: the catalogue's word, else its definition's title, else its id. */
const docTypeWords = (docType: string, t?: T): string => docTypeName(docType, t)

/** The English name of a type, so a search finds it from a Hindi screen too. */
const docTypeEnglish = (docType: string): string => definitionFor(docType as DocTypeId)?.title ?? docType


interface FoldedText {
  revision: number
  text: string
  court: string
  nameKeys: string[]
}

const NEXT_CHOICES: { value: NextDateFilter; key: string }[] = [
  { value: 'week', key: 'draft_search.next.week' },
  { value: 'month', key: 'draft_search.next.month' },
  { value: 'past', key: 'draft_search.next.past' },
  { value: 'none', key: 'draft_search.next.none' },
]

const STATE_CHOICES: { value: DraftStateFilter; key: string }[] = [
  { value: 'open', key: 'draft_search.state.open' },
  { value: 'finished', key: 'draft_search.state.finished' },
]

// Fable 12: below this many drafts the list is short enough to read whole, so there is no search and no filters.
export const SEARCH_FROM = 8

export const DraftsSearch = ({ drafts, today, store, onOpen, onUpdateMeta, statuses, damaged, onKeepDamaged, t: boundT }: DraftsSearchProps) => {
  const fromLang = useT()
  const t = boundT ?? fromLang
  // Above the list in every state, the empty one too: the drafts that could not be read are still on this device.
  const unreadableNote = <DamagedDrafts damaged={damaged} onKeep={onKeepDamaged} t={t} />
  const fieldId = useId()

  const [query, setQuery] = useState('')
  const [docType, setDocType] = useState('')
  const [nextDate, setNextDate] = useState<'' | NextDateFilter>('')
  const [state, setState] = useState<'' | DraftStateFilter>('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const panelOpen = useDraftPanelOpen()
  const searchRef = useRef<HTMLInputElement | null>(null)

  // The folded text of each draft's body, held here and nowhere else. It is kept per draft with the revision it was
  // read at, so a save reads that one draft again and not the whole store: five hundred drafts stay quick.
  const cacheRef = useRef(new Map<string, FoldedText>())
  const storeRef = useRef<DraftStore | null>(null)
  // One map, set once: the text, the court and the name keys of every draft whose body has been read.
  const [held, setHeld] = useState<ReadonlyMap<string, FoldedText>>(new Map())

  useEffect(() => {
    if (storeRef.current !== store) {
      storeRef.current = store
      cacheRef.current = new Map()
      setHeld(new Map())
    }
    if (store === null) return undefined
    const live = drafts.filter((draft) => !draft.deleted)
    const stale = live.filter((draft) => cacheRef.current.get(draft.id)?.revision !== draft.revision)
    if (stale.length === 0) return undefined

    let cancelled = false
    void (async () => {
      const read = await Promise.all(stale.map(async (draft) => {
        try {
          return { draft, record: await store.get(draft.id) }
        } catch {
          // A store that cannot answer for one draft leaves that draft to its meta; the list is never hidden for it.
          return { draft, record: null }
        }
      }))
      if (cancelled) return
      const cache = new Map(cacheRef.current)
      for (const { draft, record } of read) {
        const fields = record === null || record.meta.deleted
          ? { parties: [], caseNumber: '', court: '', diaryNotes: [] }
          : bodySearchFields(record.body)
        cache.set(draft.id, {
          revision: draft.revision,
          text: draftSearchText({
            parties: fields.parties,
            caseNumber: fields.caseNumber,
            diaryNotes: fields.diaryNotes,
          }),
          court: fields.court,
          nameKeys: nameSearchKeys([draft.title, ...fields.parties]),
        })
      }
      // An entry whose draft is gone from the list is not kept: the list of the account is what the search reads.
      const liveIds = new Set(live.map((draft) => draft.id))
      for (const id of [...cache.keys()]) if (!liveIds.has(id)) cache.delete(id)
      cacheRef.current = cache
      setHeld(new Map(cache))
    })()
    return () => { cancelled = true }
  }, [store, drafts])

  // One entry per live draft: the meta's own words and the folded text of the body, joined once.
  const entries = useMemo<SearchEntry[]>(() => drafts
    .filter((draft) => !draft.deleted)
    .map((draft) => {
      const type = docTypeOf(draft)
      const metaCourt = typeof draft.court === 'string' ? draft.court : ''
      // An old draft's meta has no court: the court its case details hold is searched instead.
      const fromBody = held.get(draft.id)
      const court = metaCourt.trim() === '' ? (fromBody?.court ?? '') : metaCourt
      const metaText = draftSearchText({
        title: draft.title,
        court,
        docType: `${docTypeWords(type, t)} ${docTypeEnglish(type)} ${type}`,
        orderNote: typeof draft.orderNote === 'string' ? draft.orderNote : '',
      })
      const bodyText = fromBody?.text ?? ''
      const nameKeys = fromBody?.nameKeys ?? nameSearchKeys([typeof draft.title === 'string' ? draft.title : ''])
      return {
        id: draft.id,
        docType: type,
        status: draft.status,
        nextDate: typeof draft.nextDate === 'string' ? draft.nextDate : null,
        searchText: bodyText === '' ? metaText : `${metaText} ${bodyText}`,
        nameKeys,
      }
    }), [drafts, held, t])

  const typeChoices = useMemo(() => [...new Set(entries.map((entry) => entry.docType ?? V1_DOC_TYPE))]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), [entries])

  const live = useMemo(() => drafts.filter((draft) => !draft.deleted), [drafts])
  // A row whose Dates form is open stays, under the search and filters it answered when it was opened: rewriting its
  // note or a date must not take the box away mid-word. It goes when Dates closes or the search or a filter changes.
  const [datesRows, setDatesRows] = useState<ReadonlySet<string>>(new Set())
  // The row whose Dates was closed while the keyboard was in a row: if that row leaves the list, so does its button.
  const closedRef = useRef<string | null>(null)
  const onDates = useCallback((id: string, open: boolean): void => {
    if (!open && document.activeElement?.closest('.draft-row')) closedRef.current = id
    setDatesRows((held) => {
      const next = new Set(held)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const answeredRef = useRef(new Map<string, string>())
  const shown = useMemo(() => {
    const asked = JSON.stringify([query, docType, nextDate, state])
    const ids = new Set(searchDraftIds(entries, query, {
      ...(docType === '' ? {} : { docType }),
      ...(nextDate === '' ? {} : { nextDate }),
      ...(state === '' ? {} : { state }),
    }, today))
    for (const id of ids) answeredRef.current.set(id, asked)
    return live.filter((draft) => ids.has(draft.id)
      || (datesRows.has(draft.id) && answeredRef.current.get(draft.id) === asked))
  }, [entries, live, query, docType, nextDate, state, today, datesRows])

  // The keyboard goes to the search box then, as after Clear, and is not dropped on the page.
  useEffect(() => {
    const id = closedRef.current
    closedRef.current = null
    if (id === null || shown.some((draft) => draft.id === id)) return
    if (document.activeElement === document.body) searchRef.current?.focus()
  }, [datesRows, shown])

  const narrowed = query.trim() !== '' || docType !== '' || nextDate !== '' || state !== ''
  const clear = (): void => {
    setQuery('')
    setDocType('')
    setNextDate('')
    setState('')
    searchRef.current?.focus()
  }

  // Below SEARCH_FROM the tools are gone, so nothing they set may still narrow the list: every live draft shows, and the
  // query and filters are cleared, so a count that climbs back to SEARCH_FROM starts the tools afresh.
  const enough = live.length >= SEARCH_FROM
  useEffect(() => {
    if (enough) return
    setQuery('')
    setDocType('')
    setNextDate('')
    setState('')
    setFiltersOpen(false)
  }, [enough])

  const body =
    live.length === 0 ? (
      // The account has no draft at all: the list says so in its own words, as it always has.
      <DraftsList drafts={drafts} today={today} onOpen={onOpen} onUpdateMeta={onUpdateMeta} statuses={statuses} t={t} />
    ) : !enough ? (
      <DraftsList drafts={live} today={today} onOpen={onOpen} onUpdateMeta={onUpdateMeta} statuses={statuses} t={t}
        onDates={onDates} />
    ) : shown.length === 0 ? (
      <p className="muted" style={{ margin: 0 }} role="status">{t('draft_search.none')}</p>
    ) : (
      <DraftsList drafts={shown} today={today} onOpen={onOpen} onUpdateMeta={onUpdateMeta} statuses={statuses} t={t}
        onDates={onDates} />
    )

  // Decision 13: the search stays in sight, and every other filter folds behind one heading that counts the filters
  // that are not at their default. The fold opens at first render only when one of them already is (it starts closed,
  // since the filters begin empty).
  const activeFilters = (docType === '' ? 0 : 1) + (nextDate === '' ? 0 : 1) + (state === '' ? 0 : 1)

  // Fable 12: the search and the filters come only once there are enough drafts to need them. While the New draft
  // panel is in front they stand aside too, but the list itself stays in its place under the dim.
  const tools = enough && !panelOpen

  if (!tools) {
    return <div>{unreadableNote}{body}</div>
  }

  return (
    <div>
      {unreadableNote}
      <div className="card" style={barStyle} role="search">
        <div style={searchFieldStyle}>
          <label style={labelStyle} htmlFor={`${fieldId}-search`}>
            {t('draft_search.label')}
          </label>
          <input
            id={`${fieldId}-search`}
            ref={searchRef}
            style={controlStyle}
            type="search"
            value={query}
            placeholder={t('draft_search.placeholder')}
            aria-describedby={`${fieldId}-hint`}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span id={`${fieldId}-hint`} className="muted" style={hintStyle}>{t('draft_search.hint')}</span>
        </div>

        <button
          type="button"
          id={`${fieldId}-filters`}
          style={filtersToggleStyle}
          aria-expanded={filtersOpen}
          aria-controls={`${fieldId}-filters-body`}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          {t('design_e.filters', { count: activeFilters })}
        </button>

        {/* Clear stands beside the search only while something is narrowed. */}
        {narrowed ? (
          <button type="button" style={clearStyle} onClick={clear}>
            {t('draft_search.clear')}
          </button>
        ) : null}
      </div>

      <div
        id={`${fieldId}-filters-body`}
        role="region"
        aria-label={t('design_e.filters', { count: activeFilters })}
        className="card"
        style={filtersPanelStyle}
        hidden={!filtersOpen}
      >
        <div style={filtersGridStyle}>
          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-type`}>
              {t('draft_search.type')}
            </label>
            <select
              id={`${fieldId}-type`}
              style={controlStyle}
              value={docType}
              onChange={(event) => setDocType(event.target.value)}
            >
              <option value="">{t('draft_search.any')}</option>
              {typeChoices.map((choice) => (
                <option key={choice} value={choice}>{docTypeWords(choice, t)}</option>
              ))}
            </select>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-next`}>
              {t('draft_search.next_date')}
            </label>
            <select
              id={`${fieldId}-next`}
              style={controlStyle}
              value={nextDate}
              onChange={(event) => setNextDate(event.target.value as '' | NextDateFilter)}
            >
              <option value="">{t('draft_search.any')}</option>
              {NEXT_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>{t(choice.key)}</option>
              ))}
            </select>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-state`}>
              {t('draft_search.state')}
            </label>
            <select
              id={`${fieldId}-state`}
              style={controlStyle}
              value={state}
              onChange={(event) => setState(event.target.value as '' | DraftStateFilter)}
            >
              <option value="">{t('draft_search.any')}</option>
              {STATE_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>{t(choice.key)}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {live.length === 0 ? null : (
        <p className="badge" style={countStyle} role={shown.length === 0 ? undefined : 'status'}>
          {t(live.length === 1 ? 'draft_search.count_one' : 'draft_search.count', { shown: shown.length, total: live.length })}
        </p>
      )}
      {body}
    </div>
  )
}
