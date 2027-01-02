// T9: every tool that can give no result, the source place it lives at, and the messages that say why.
// The keys are read in English and Hindi by the test beside this file, and each tool is rendered with a
// no-result input in noResultRenders.test.tsx. The list is hand-kept from the code; the file:line
// entries point at the tool component or the core rule that decides the no-result, never at a comment.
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
      'cheque.date_problem', 'cheque.missing_earlier', 'cheque.late', 'cheque.not_shown', 'cheque.maybe_late',
      'cheque.needs', 'cheque.status.held', 'cheque.status.held_date_problem', 'cheque.status.held_maybe_late',
      'cheque.status.held_not_shown', 'cheque.status.held_missing', 'cheque.status.held_dates_order',
      'cheque.warning.receipt_dates_order',
    ],
  },
  {
    id: 'dateFields',
    at: ['apps/web/src/features/doctype/DateFieldsPanel.tsx:42', 'packages/core/src/dateFields.ts:15'],
    ways: ['date.required', 'date.not_a_date', 'date.after_today', 'doctype.limitation_notice'],
  },
  {
    id: 'judgmentSearch',
    at: ['apps/web/src/features/authorities/AuthoritiesPanel.tsx:192'],
    ways: [
      'authorities.search.no_results', 'authorities.search.no_results_first', 'authorities.search.not_cached',
      'authorities.search.failed', 'authorities.empty', 'authorities.link.empty', 'authorities.link.failed',
      'authorities.identity.not_found', 'authorities.identity.lookup_failed', 'authorities.viewer.not_found',
      'authorities.manual.problem.failed', 'authorities.manual.problem.ik_listed',
    ],
  },
  {
    id: 'reading',
    at: ['apps/web/src/features/reading/ReadingPanel.tsx:274'],
    ways: [
      'reading.error.empty', 'reading.error.nothing_readable', 'reading.error.too_many_pages',
      'reading.error.too_many_pages_no_count', 'reading.error.too_large', 'reading.error.reader_missing',
      'reading.error.damaged', 'reading.error.unsupported', 'reading.error.password', 'reading.preview_empty',
      'reading.run_failed', 'reading.over_limit', 'reading.not_previewed', 'reading.reference_failed_block',
      'reading.error.reference_too_long', 'reading.error.focus_too_long', 'reading.month_used_up_no_date',
    ],
  },
  {
    id: 'scans',
    at: ['apps/web/src/features/scans/ScansPanel.tsx:43'],
    ways: [
      'scans.refused.unsupported', 'scans.refused.damaged', 'scans.refused.no_reader', 'scans.refused.password',
      'scans.refused.too_many_pages', 'scans.refused.too_large', 'scans.failed', 'scans.failed_whole',
      'scans.limit_bad', 'scans.not_loaded', 'scans.not_kept', 'scans.not_met',
    ],
  },
  {
    id: 'finalWord',
    at: ['apps/web/src/features/finalWord/FinalWordPanel.tsx:115', 'apps/web/src/features/finalWord/FullCheckResult.tsx:136'],
    ways: [
      'final_word.not_read', 'final_word.too_large', 'final_word.locked', 'final_word.old_doc', 'final_word.no_template',
      'final_word.no_draft', 'final_word.full.pdf', 'final_word.full.damaged', 'final_word.full.no_document',
      'final_word.full.empty', 'final_word.full.hidden_name', 'final_word.full.too_long', 'final_word.full.stopped',
      'final_word.full.could_not', 'final_word.full.unlike', 'final_word.full.none',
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
    at: ['apps/web/src/features/pages/PageValuesForm.tsx:110', 'packages/core/src/i18n-areas/pages_check.ts:5'],
    ways: [
      'pages_check.not_a_number', 'pages_check.too_small', 'pages_check.too_large', 'pages_check.unknown_choice',
      'pages_check.font_name', 'pages_check.text_too_narrow', 'pages_check.text_too_short',
    ],
  },
  {
    id: 'marginChecks',
    at: ['apps/web/src/features/export/ExportChecks.tsx:1448', 'apps/web/src/features/export/ExportChecks.tsx:1517'],
    ways: ['export_panel.margin_range', 'export_panel.margin_outside_range'],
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
    at: ['apps/web/src/features/drafts/DraftsSearch.tsx:147', 'apps/web/src/features/drafts/DraftsSearch.tsx:311'],
    ways: ['draft_search.none', 'draft_search.next.none'],
  },
  {
    id: 'annexureCheck',
    at: ['apps/web/src/features/export/AnnexureCheckPanel.tsx:74'],
    ways: ['annexures.check.empty'],
  },
  {
    id: 'caseDiary',
    at: ['apps/web/src/features/diary/CaseDiaryPanel.tsx:295', 'apps/web/src/features/diary/CaseDiaryPanel.tsx:445'],
    ways: ['diary.empty', 'diary.no_limitation'],
  },
  {
    id: 'referencePapers',
    at: [
      'apps/web/src/features/referencePapers/PapersPanel.tsx:19',
      'apps/web/src/features/referencePapers/PapersPanel.tsx:49',
      'apps/web/src/features/referencePapers/PapersPanel.tsx:231',
    ],
    ways: [
      'reference_papers.no_pages', 'reading.error.password', 'reading.error.damaged', 'reading.error.too_large',
      'reference_papers.too_many_pages', 'reading.error.too_many_pages_no_count', 'reading.error.unsupported',
      'reading.error.empty', 'reading.error.nothing_readable', 'reading.error.reader_missing',
      'reference_papers.not_added', 'reference_papers.same_file', 'reference_papers.other_file',
      'reference_papers.read_differently', 'reference_papers.switched_off_not_added',
      'reference_papers.paper_removed_not_added', 'reference_papers.empty',
    ],
  },
  {
    id: 'coverage',
    at: ['apps/web/src/features/referencePapers/CoveragePanel.tsx:46', 'apps/web/src/features/referencePapers/CoveragePanel.tsx:213'],
    ways: [
      'reference_papers.refusal_unknown_unit', 'reference_papers.refusal_unit_was_read',
      'reference_papers.refusal_unit_not_read', 'reference_papers.typed_empty',
      'reference_papers.refusal_already_decided', 'reference_papers.refusal_switched_off',
      'reference_papers.refusal_earlier_file',
    ],
  },
  {
    id: 'citationCheck',
    at: [
      'apps/web/src/features/authorities/CitationCheckPanel.tsx:263',
      'apps/web/src/features/authorities/CitationCheckPanel.tsx:267',
      'apps/web/src/features/authorities/CitationCheckPanel.tsx:392',
      'apps/web/src/features/authorities/CitationCheckPanel.tsx:630',
    ],
    ways: ['citations.none', 'citations.gate_nothing', 'citations.attention.none', 'citations.unlisted.none'],
  },
  {
    id: 'calendarFile',
    at: [
      'apps/web/src/features/calendar/CalendarFilePanel.tsx:116',
      'apps/web/src/features/calendar/CalendarFilePanel.tsx:202',
      'apps/web/src/features/calendar/CalendarFilePanel.tsx:240',
    ],
    ways: ['calendar.none', 'calendar.choose_one'],
  },
  {
    id: 'paperDates',
    at: ['apps/web/src/features/sections/PaperSheet.tsx:527'],
    ways: ['polish_paper.no_dates'],
  },
  {
    id: 'backup',
    at: [
      'apps/web/src/features/backup/BackupPanel.tsx:151',
      'apps/web/src/features/backup/BackupPanel.tsx:331',
      'apps/web/src/features/backup/BackupPanel.tsx:335',
      'apps/web/src/features/backup/BackupPanel.tsx:429',
    ],
    ways: [
      'backup.error_no_file', 'backup.error_no_password', 'backup.storage_unsupported',
      'backup.unreadable_named', 'backup.unreadable_unknown', 'backup.nothing_changed',
    ],
  },
  {
    id: 'dictation',
    at: [
      'apps/web/src/features/dictation/dictationBarProvider.tsx:1405',
      'apps/web/src/features/dictation/dictationBarProvider.tsx:1411',
      'apps/web/src/features/dictation/DictationReviewBar.tsx:251',
    ],
    ways: [
      'dictation.error.no_microphone', 'dictation.error.no_speech', 'dictation.error.unsupported',
      'dictation.error.mic_denied',
    ],
  },
  {
    id: 'annexureWarnings',
    at: ['apps/web/src/features/export/AnnexureWarningsPanel.tsx:38'],
    ways: [
      'annexure_rules.panel.none', 'annexure_rules.not_recorded.pages',
      'annexure_rules.not_recorded.translation', 'annexure_rules.not_recorded.true_copy',
      'annexure_rules.warn.pages_missing', 'annexure_rules.warn.translation_missing',
      'annexure_rules.warn.true_copy_missing',
    ],
  },
  {
    id: 'importDraft',
    at: [
      'apps/web/src/features/matter/ImportPanel.tsx:243',
      'apps/web/src/features/matter/ImportPanel.tsx:247',
      'apps/web/src/features/matter/ImportPanel.tsx:261',
    ],
    ways: [
      'annexures.import.no_text.one', 'annexures.import.no_text.many', 'annexures.import.pdf_not_stored',
      'annexures.import.pdf_scanned', 'annexures.import.too_large',
    ],
  },
  {
    id: 'weekView',
    at: ['apps/web/src/features/drafts/WeekView.tsx:81', 'apps/web/src/features/drafts/WeekView.tsx:100'],
    ways: ['design_e.week_empty', 'tracker.nothing_this_day'],
  },
]

/** The exact English and Hindi text of a no-result message, checked by the test to say why. */
export interface NoResultWords {
  en: string
  hi: string
}
