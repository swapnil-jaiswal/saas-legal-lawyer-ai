// T9: one rendered no-result case for every tool, in English and Hindi.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi } from 'vitest'
import { emptyMatter } from '@arzi/core/matterOps'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { AT, entry, paper } from '@arzi/core/referencePapers/testPapers'
import type { DraftMeta, DraftStatus } from '@arzi/core/types'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { T } from '../contractNext'
import { UiLangContext } from '../i18n/language'
import { chequeDates } from '@arzi/core/cheque/rules'
import { dateFieldsView } from '@arzi/core/dateFields'
import { ChequeDatesBox } from '../features/chequeDates/ChequeDatesBox'
import { DateFieldsPanel } from '../features/doctype/DateFieldsPanel'
import { AuthoritiesPanel } from '../features/authorities/AuthoritiesPanel'
import { ReadingPanel } from '../features/reading/ReadingPanel'
import { ScansPanel } from '../features/scans/ScansPanel'
import { FinalWordPanel } from '../features/finalWord/FinalWordPanel'
import { ComparePanel } from '../features/compare/ComparePanel'
import { PageValuesForm } from '../features/pages/PageValuesForm'
import { MarginFields } from '../features/export/ExportChecks'
import { HearingSheetPanel } from '../features/hearingSheet/HearingSheetPanel'
import { ClientQuestionsPanel } from '../features/clientQuestions/ClientQuestionsPanel'
import { VakalatnamaPanel } from '../features/vakalatnama/VakalatnamaPanel'
import type { VakalatnamaCore } from '../features/vakalatnama/VakalatnamaPanel'
import { PdfJoinPanel } from '../features/export/PdfJoinPanel'
import { DraftsSearch } from '../features/drafts/DraftsSearch'
import { AnnexureCheckPanel } from '../features/export/AnnexureCheckPanel'
import { CaseDiaryPanel } from '../features/diary/CaseDiaryPanel'
import { PapersPanel } from '../features/referencePapers/PapersPanel'
import { CoveragePanel } from '../features/referencePapers/CoveragePanel'
import { CitationCheckPanel } from '../features/authorities/CitationCheckPanel'
import { CalendarFilePanel } from '../features/calendar/CalendarFilePanel'
import { PaperSheet } from '../features/sections/PaperSheet'
import { BackupPanel } from '../features/backup/BackupPanel'
import { DictationBarContext } from '../features/dictation/dictationBar'
import type { DictationBar } from '../features/dictation/dictationBar'
import { DictationReviewBar } from '../features/dictation/DictationReviewBar'
import { AnnexureWarningsPanel } from '../features/export/AnnexureWarningsPanel'
import { ImportPanel } from '../features/matter/ImportPanel'
import { WeekView } from '../features/drafts/WeekView'
import type { WeekView as Week } from '@arzi/core/signaturesNext'

export interface RenderCase {
  id: string
  /** Renders the tool with a no-result input; may await a read or a search. */
  render(t: T, lang: 'en' | 'hi'): Promise<void> | void
  /** A message the screen must show for that no-result input. */
  expected(t: T): string
}

const wrap = (lang: 'en' | 'hi', node: React.ReactNode) =>
  render(<UiLangContext.Provider value={lang}>{node}</UiLangContext.Provider>)

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const matter = emptyMatter() as MatterBodyV1

const draftMeta = (n: number): DraftMeta => ({
  id: `d${n}`, title: `Invented draft ${n}`, status: 'in_progress', dueDate: null, urgent: false,
  nextDate: null, orderNote: '', paperSize: 'A4', createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z', versions: { [`d${n}`]: 1 }, revision: 1, deleted: false,
})

const dictBar = (errorText: string): DictationBar => ({
  enabled: true, phase: 'error', target: null, elapsedMs: 0, level: 0, secondsLeftToday: 0,
  text: '', newest: null, gaps: [], canInsert: false, canUndo: false, language: 'en', errorText,
  start: vi.fn(), stop: vi.fn(), insert: vi.fn(), discard: vi.fn(), undo: vi.fn(), retry: vi.fn(),
  dropGap: vi.fn(), showTarget: vi.fn(), setText: vi.fn(), setLanguage: vi.fn(),
})

export const RENDER_CASES: readonly RenderCase[] = [
  {
    id: 'chequeDates',
    render: (t, lang) => {
      render(<ChequeDatesBox t={t} lang={lang} values={{}} today="2026-12-23" stamp="2026-12-23T08:00:00Z"
        draftId="d1" rules={chequeDates} onChange={vi.fn()} />)
    },
    expected: (t) => t('cheque.needs', { field: t('cheque.field.cheque_date') }),
  },
  {
    id: 'dateFields',
    render: (t) => {
      const fields = [{ key: 'notice_date', label: 'Date of the notice', required: true }]
      render(<DateFieldsPanel t={t} view={dateFieldsView(fields, {}, '2026-12-23', true)} onChange={vi.fn()} />)
    },
    expected: (t) => t('date.required'),
  },
  {
    id: 'judgmentSearch',
    render: (_t, lang) => {
      wrap(lang, <AuthoritiesPanel entries={[]} attribution={null}
        onSearch={vi.fn(async () => ({ ok: true as const, data: {
          attribution: { text: 'Test source', url: 'https://example.com' }, costMicroUsd: 0,
          permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [],
        } }))}
        onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
        onRemove={vi.fn()} onOpen={vi.fn()} />)
    },
    expected: (t) => t('authorities.empty'),
  },
  {
    id: 'reading',
    render: async (t, lang) => {
      wrap(lang, <ReadingPanel t={t} open onToggle={vi.fn()} maxPages={150} busy={false}
        readFile={vi.fn(async () => ({ ok: false as const, reason: 'damaged' as const }))}
        preview={vi.fn(() => ({ pages: [], unmaskedHits: [] }))} onRun={vi.fn()} />)
      fireEvent.change(screen.getByLabelText(t('reading.file')), { target: { files: [new File(['x'], 'invented.pdf', { type: 'application/pdf' })] } })
      await screen.findByText(t('reading.error.damaged'))
    },
    expected: (t) => t('reading.error.damaged'),
  },
  {
    id: 'scans',
    render: (t) => {
      render(<ScansPanel t={t} title="Invented writ" save={vi.fn()} onClose={vi.fn()} open={vi.fn() as never}
        build={vi.fn() as never} picture={vi.fn() as never} safeTotalMb={30} />)
    },
    expected: (t) => t('scans.not_kept'),
  },
  {
    id: 'finalWord',
    render: async (t, lang) => {
      const parts = new Map<string, Uint8Array | null>()
      wrap(lang, <FinalWordPanel readFile={vi.fn(async () => ({ refusal: 'not_read' as const }))}
        readDraft={vi.fn(async () => ({ parts }))}
        sinceDownload={vi.fn(async () => ({ kind: 'same' as const, at: '' }))}
        run={vi.fn(async () => ({ kind: 'could_not' as const }))} onClose={vi.fn()} />)
      fireEvent.change(screen.getByLabelText(t('final_word.file')), { target: { files: [new File(['x'], 'invented.docx')] } })
      await screen.findByText(t('final_word.not_read'))
    },
    expected: (t) => t('final_word.not_read'),
  },
  {
    id: 'compare',
    render: async (t, lang) => {
      const AT2 = '2026-12-13T10:00:00.000Z'
      const rev = { rev: 1, createdAt: AT2, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p0', text: 'The notice was served.', factIds: [], basis: null }] }
      const rev2 = { rev: 2, createdAt: AT2, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p0', text: 'The order was not obeyed.', factIds: [], basis: null }] }
      const m = { ...matter, kind: 'matter', version: 1, entryMode: 'interview',
        sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [rev, rev2] } } } as unknown as MatterBodyV1
      const rec = { schemaVersion: 1,
        meta: { id: 'd1', title: 'Invented writ', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
          orderNote: '', paperSize: 'A4', createdAt: AT2, updatedAt: AT2, versions: { d1: 1 }, revision: 1, deleted: false },
        body: m as unknown as Record<string, unknown> }
      const store = { list: async () => [rec.meta], get: async () => rec, put: async () => undefined,
        replaceIf: async () => true, remove: async () => true, all: async () => [rec] }
      wrap(lang, <ComparePanel t={t} store={store as never} draftId="d1" draftTitle="Invented writ" matter={m}
        catalogue={[{ id: 'grounds', document: 'petition', title: 'Grounds', source: 'model', requiresFacts: false, contextFrom: [] }] as never}
        onTakeParagraph={vi.fn()} />)
      await screen.findByText(t('compare.first_revision'))
    },
    expected: (t) => t('compare.first_revision'),
  },
  {
    id: 'numberChecks',
    render: (t) => {
      render(<PageValuesForm t={t} legend="Invented set" values={{}} standard={standard} paperSize="A4"
        onChange={vi.fn()} onReset={vi.fn()} />)
      fireEvent.change(screen.getByLabelText(t('pages_form.top')), { target: { value: 'abc' } })
    },
    expected: (t) => t('pages_check.not_a_number'),
  },
  {
    id: 'marginChecks',
    render: (t, lang) => {
      wrap(lang, <MarginFields value={null} defaults={{ topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 }}
        outOfRange={[3.5]} onMargins={vi.fn()} />)
    },
    expected: (t) => t('export_panel.margin_outside_range', { value: '3.5' }),
  },
  {
    id: 'hearingSheet',
    render: async (t) => {
      vi.stubGlobal('navigator', Object.assign(Object.create(navigator), {
        clipboard: { writeText: () => Promise.reject(new Error('refused')) },
      }))
      render(<HearingSheetPanel t={t} matter={matter} title="Invented petition" nextDate="2031-05-05"
        orderNote="Time granted." courtName="Invented High Court" labelOf={(n) => `Annexure ${n}`} onClose={vi.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: t('hearing_sheet.copy') }))
      await screen.findByText(t('hearing_sheet.copy_failed'))
      vi.unstubAllGlobals()
    },
    expected: (t) => t('hearing_sheet.copy_failed'),
  },
  {
    id: 'clientQuestions',
    render: (_t, lang) => {
      wrap(lang, <ClientQuestionsPanel questions={[]} onClose={vi.fn()} />)
    },
    expected: (t) => t('client_questions.none'),
  },
  {
    id: 'vakalatnama',
    render: (t) => {
      const core = {
        read: () => ({ clients: [], advocates: '', address: '', mobile: '', email: '', signatory: '',
          signatoryFor: '', place: '', date: '', settle: false, money: false, witness: false }),
        write: () => ({}), gaps: () => [], clients: () => [],
      } as unknown as VakalatnamaCore
      render(<VakalatnamaPanel t={t} matter={matter} core={core} onFields={vi.fn()}
        save={vi.fn(async () => 'saved' as const)} onClose={vi.fn()} />)
    },
    expected: (t) => t('vakalatnama.no_parties'),
  },
  {
    id: 'pdfJoin',
    render: async (t, lang) => {
      const settings = { kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false,
        bookmarks: true, pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true,
        checkPaper: true, sizeLimitMb: null }
      wrap(lang, <PdfJoinPanel t={t} annexures={[]} settings={settings as never} onChange={vi.fn()}
        draftTitle="Invented petition" save={vi.fn()} read={vi.fn(async () => ({ key: 'main', kind: 'pdf', pages: 1, bytes: 1,
          encrypted: false, damaged: false, signed: false, pageSizes: [], rotated: [], textPages: [], textChecked: true })) as never}
        join={vi.fn(async () => [])} device="laptop" />)
      fireEvent.click(screen.getByRole('button', { name: t('pdf_join.open') }))
      await waitFor(() => expect(document.body.textContent ?? '').toContain(t('pdf_join.check.no_files')))
    },
    expected: (t) => t('pdf_join.check.no_files'),
  },
  {
    id: 'draftSearch',
    render: (t, lang) => {
      const drafts = Array.from({ length: 8 }, (_, i) => draftMeta(i + 1))
      const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived']
      wrap(lang, <DraftsSearch drafts={drafts} today="2026-12-23" store={null} onOpen={vi.fn()}
        onUpdateMeta={vi.fn(async () => true)} statuses={statuses} t={t} />)
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzz no match' } })
    },
    expected: (t) => t('draft_search.none'),
  },
  {
    id: 'annexureCheck',
    render: (_t, lang) => {
      wrap(lang, <AnnexureCheckPanel report={{ complete: true, items: [] } as never} statusText={vi.fn(() => '')}
        defects={[]} onOpenAnnexures={vi.fn()} />)
    },
    expected: (t) => t('annexures.check.empty'),
  },
  {
    id: 'caseDiary',
    render: (t, lang) => {
      wrap(lang, <CaseDiaryPanel entries={[]} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
        onAdd={vi.fn()} onChange={vi.fn()} onRemove={vi.fn()} onUndo={vi.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: t('diary.summary') }))
    },
    expected: (t) => t('diary.empty'),
  },
  {
    id: 'referencePapers',
    render: (t) => {
      const view = { entries: [], loaded: new Set<string>(), reading: [], notices: [], add: vi.fn(async () => {}),
        remove: vi.fn(), move: vi.fn(), replace: vi.fn(async () => {}), chooseAgain: vi.fn(async () => {}),
        acceptNewReading: vi.fn(), change: vi.fn(() => null), clearNotices: vi.fn() }
      render(<PapersPanel t={t} view={view as never} />)
    },
    expected: (t) => t('reference_papers.empty'),
  },
  {
    id: 'coverage',
    render: async (t, lang) => {
      const p = paper()
      const props = { lang, t, entries: [entry(p)],
        onDecide: vi.fn(() => ({ ok: false as const, reason: 'empty_text' as const })),
        onUndecide: vi.fn(), onUseSetAside: vi.fn(() => null), onDeleteSetAside: vi.fn(), now: () => AT }
      render(<CoveragePanel {...props} />)
      const place = t('reading.place.page_one', { n: 12 })
      fireEvent.change(screen.getByLabelText(t('reference_papers.type_in', { place })), { target: { value: '   ' } })
      fireEvent.click(screen.getAllByRole('button', { name: t('reference_papers.typed_save') })[0]!)
      await screen.findByText(t('reference_papers.typed_empty'))
    },
    expected: (t) => t('reference_papers.typed_empty'),
  },
  {
    id: 'citationCheck',
    render: (_t, lang) => {
      wrap(lang, <CitationCheckPanel checks={[]} status={() => 'not_found'} states={new Map()} passageText={() => null}
        gate={{ allowed: true, blocking: [], unlisted: 0 }} hasLocatableText={() => false} onConfirm={vi.fn()}
        onRecheck={vi.fn()} busy={false} />)
    },
    expected: (t) => t('citations.none'),
  },
  {
    id: 'calendarFile',
    render: (t) => {
      render(<CalendarFilePanel cases={[]} items={[]} today="2026-12-23" stamp="2026-12-23T08:00:00Z" t={t} />)
    },
    expected: (t) => t('calendar.none'),
  },
  {
    id: 'paperDates',
    render: (_t, lang) => {
      wrap(lang, <PaperSheet catalogue={[{ id: 'list_of_dates', document: 'petition', title: 'List of dates', source: 'code', requiresFacts: false, contextFrom: [] }] as never}
        document="petition" sections={{}} labels={new Map()} render={(text) => text} wide
        onOpenParagraph={vi.fn()} onOpenSection={vi.fn()} chronology={[]} />)
    },
    expected: (t) => t('polish_paper.no_dates'),
  },
  {
    id: 'backup',
    render: (_t, lang) => {
      wrap(lang, <BackupPanel onExport={vi.fn(async () => new Blob(['{}']))} onImport={vi.fn(async () => ({ imported: 0, conflictCopies: 0 }))}
        persistence="unsupported" onRequestPersistence={vi.fn()} />)
    },
    expected: (t) => t('backup.storage_unsupported'),
  },
  {
    id: 'dictation',
    render: (t, lang) => {
      render(<UiLangContext.Provider value={lang}>
        <DictationBarContext.Provider value={dictBar(t('dictation.error.no_microphone'))}>
          <DictationReviewBar force />
        </DictationBarContext.Provider>
      </UiLangContext.Provider>)
    },
    expected: (t) => t('dictation.error.no_microphone'),
  },
  {
    id: 'annexureWarnings',
    render: (t) => {
      const props = { annexures: [], records: new Map(), warnings: [], dismissedKeys: [],
        settings: defaultAnnexureRuleSettings(), t, onDismiss: vi.fn(), onRestore: vi.fn(), onRecord: vi.fn(), onOpenSettings: vi.fn() }
      render(<AnnexureWarningsPanel {...props} />)
      fireEvent.click(screen.getByRole('button', { name: t('annexure_rules.panel.show') }))
    },
    expected: (t) => t('annexure_rules.panel.none'),
  },
  {
    id: 'importDraft',
    render: (_t, lang) => {
      const lastResult = { kind: 'pdf', text: 'Invented text.', paragraphCount: 1,
        annexure: { description: 'PDF attachment', scanned: false }, messageKey: 'imported', noTextPages: [3] }
      wrap(lang, <ImportPanel accept={['.pdf']} busy={false} error={null} lastResult={lastResult as never}
        resultText={vi.fn(() => 'Made-up result')} onPick={vi.fn()} onPaste={vi.fn()} pending
        onResolvePending={vi.fn()} />)
    },
    expected: (t) => t('annexures.import.no_text.one', { pages: '3' }),
  },
  {
    id: 'weekView',
    render: (t) => {
      const days = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']
      const week: Week = { monday: '2026-12-21', sunday: '2026-12-27', overdue: [], days: days.map((date) => ({ date, rows: [] })) }
      render(<WeekView t={t} week={week} onOpen={vi.fn()} />)
    },
    expected: (t) => t('design_e.week_empty'),
  },
]
