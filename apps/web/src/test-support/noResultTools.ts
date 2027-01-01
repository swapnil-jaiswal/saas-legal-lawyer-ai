// T9: every tool that can give no result, the source place it lives at, and the messages that say why.
// The keys are read in English and Hindi by the test beside this file. A tool added to the app without its
// no-result messages fails the list length and the message checks below.
export interface NoResultTool {
  id: string
  /** The file:line of the tool (screen and, where it has one, the core function that decides the no-result). */
  at: readonly string[]
  /** Every message key a no-result of this tool shows to say why, in English and Hindi. */
  ways: readonly string[]
}

export const NO_RESULT_TOOLS: readonly NoResultTool[] = [
  {
    id: 'chequeDates',
    at: ['apps/web/src/features/chequeDates/ChequeDatesBox.tsx:137', 'packages/core/src/cheque/rules.ts:96'],
    ways: [
      'cheque.problem.not_a_date', 'cheque.problem.after_today', 'cheque.problem.before_earlier_step',
      'cheque.date_problem', 'cheque.missing_earlier', 'cheque.late', 'cheque.not_shown',
      'cheque.needs', 'cheque.status.held_date_problem', 'cheque.warning.receipt_dates_order',
    ],
  },
  {
    id: 'dateFields',
    at: ['apps/web/src/features/doctype/DateFieldsPanel.tsx:40', 'packages/core/src/dateFields.ts:15'],
    ways: ['date.required', 'date.not_a_date', 'date.after_today', 'doctype.limitation_notice'],
  },
  {
    id: 'judgmentSearch',
    at: ['apps/web/src/features/authorities/AuthoritiesPanel.tsx:192'],
    ways: [
      'authorities.search.no_results', 'authorities.search.no_results_first',
      'authorities.search.failed', 'authorities.empty', 'authorities.link.empty', 'authorities.link.failed',
      'authorities.identity.not_found', 'authorities.viewer.not_found',
    ],
  },
  {
    id: 'reading',
    at: ['apps/web/src/features/reading/ReadingPanel.tsx:274'],
    ways: [
      'reading.error.empty', 'reading.error.nothing_readable', 'reading.error.too_many_pages',
      'reading.error.too_many_pages_no_count', 'reading.error.reader_missing', 'reading.error.damaged',
      'reading.error.unsupported', 'reading.error.password', 'reading.preview_empty', 'reading.run_failed',
    ],
  },
  {
    id: 'scans',
    at: ['apps/web/src/features/scans/ScansPanel.tsx:43'],
    ways: [
      'scans.refused.unsupported', 'scans.refused.damaged', 'scans.refused.no_reader', 'scans.refused.password',
      'scans.refused.too_many_pages', 'scans.refused.too_large', 'scans.failed', 'scans.failed_whole',
      'scans.limit_bad', 'scans.not_loaded',
    ],
  },
  {
    id: 'finalWord',
    at: ['apps/web/src/features/finalWord/FinalWordPanel.tsx:90'],
    ways: [
      'final_word.not_docx', 'final_word.not_read', 'final_word.too_long', 'final_word.too_large',
      'final_word.locked', 'final_word.old_doc', 'final_word.no_template', 'final_word.no_draft',
      'final_word.none', 'final_word.references_unchecked', 'final_word.unlike',
    ],
  },
  {
    id: 'compare',
    at: ['apps/web/src/features/compare/ComparePanel.tsx:120'],
    ways: [
      'compare.no_sections', 'compare.first_revision', 'compare.no_copies', 'compare.no_change',
      'compare.no_paragraphs', 'compare.load_failed',
    ],
  },
  {
    id: 'numberChecks',
    at: ['apps/web/src/features/pages/PageValuesForm.tsx:110', 'packages/core/src/i18n-areas/pages_check.ts:6'],
    ways: [
      'pages_check.not_a_number', 'pages_check.too_small', 'pages_check.too_large', 'pages_check.unknown_choice',
      'pages_check.font_name', 'pages_check.text_too_narrow', 'pages_check.text_too_short',
    ],
  },
  {
    id: 'hearingSheet',
    at: ['apps/web/src/features/hearingSheet/HearingSheetPanel.tsx:40'],
    ways: ['hearing_sheet.citation_not_found', 'hearing_sheet.citation_not_checked', 'hearing_sheet.copy_failed'],
  },
  {
    id: 'clientQuestions',
    at: ['apps/web/src/features/clientQuestions/ClientQuestionsPanel.tsx:25'],
    ways: ['client_questions.none', 'client_questions.tick_one', 'client_questions.copy_failed'],
  },
  {
    id: 'vakalatnama',
    at: ['apps/web/src/features/vakalatnama/VakalatnamaPanel.tsx:70'],
    ways: ['vakalatnama.no_parties', 'vakalatnama.no_template', 'vakalatnama.failed'],
  },
  {
    id: 'pdfJoin',
    at: ['apps/web/src/features/export/PdfJoinPanel.tsx:280', 'packages/core/src/pdfJoinChecks.ts:124'],
    ways: [
      'pdf_join.check.no_files', 'pdf_join.check.no_principal_paper', 'pdf_join.check.no_text',
      'pdf_join.check.encrypted', 'pdf_join.check.damaged', 'pdf_join.check.over_limit',
      'pdf_join.check.text_unknown',
    ],
  },
  {
    id: 'draftSearch',
    at: ['apps/web/src/features/drafts/DraftsSearch.tsx:1'],
    ways: ['draft_search.none', 'draft_search.next.none'],
  },
  {
    id: 'annexureCheck',
    at: ['apps/web/src/features/export/AnnexureCheckPanel.tsx:74'],
    ways: ['annexures.check.empty'],
  },
  {
    id: 'caseDiary',
    at: ['apps/web/src/features/diary/CaseDiaryPanel.tsx:1'],
    ways: ['diary.empty', 'diary.no_limitation'],
  },
]

/** The exact English and Hindi text of a no-result message, checked by the test to say why. */
export interface NoResultWords {
  en: string
  hi: string
}
