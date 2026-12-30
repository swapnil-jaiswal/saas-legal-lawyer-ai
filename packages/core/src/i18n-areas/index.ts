// Every area of the interface words. One file per area, so each has one owner.
import type { UiCatalogue } from '../signaturesNext'
import { screenDateWords } from './screen_date'
import { hearingSheetWords } from './hearing_sheet'
import { partiesWords } from './parties'
import { factsWords } from './facts'
import { interviewWords } from './interview'
import { annexuresWords } from './annexures'
import { maskingWords } from './masking'
import { sectionsWords } from './sections'
import { authoritiesWords } from './authorities'
import { citationsWords } from './citations'
import { exportPanelWords } from './export_panel'
import { backupWords } from './backup'
import { frameWords } from './frame'
import { workspaceWords } from './workspace'
import { filingWords } from './filing'
import { pagesCheckWords } from './pages_check'
import { pagesFormWords } from './pages_form'
import { pagesSetsWords } from './pages_sets'
import { pagesDraftWords } from './pages_draft'
import { hindiSoundWords } from './hindi_sound'
import { pdfJoinWords } from './pdf_join'
import { annexureRulesWords } from './annexure_rules'
import { s2CiteWords } from './s2cite'
import { readingWords } from './reading'
import { readingResultWords } from './reading_result'
import { referencePapersWords } from './reference_papers'
import { notesBeforeDownloadWords } from './notes_before_download'
import { factDetailsWords } from './fact_details'
import { paragraphEditWords } from './paragraph_edit'
import { compareWords } from './compare'
import { draftSearchWords } from './draft_search'
import { relayFaultWords } from './relay_faults'
import { calendarWords } from './calendar'
import { doctypeWords } from './doctypes'
import { caseApplicationWords } from './case_applications'
import { bailApplicationWords } from './bail_application'
import { writRejoinderWords } from './writ_rejoinder'
import { vakalatnamaWords } from './vakalatnama'
import { designUWords } from './design_u'
import { designNWords } from './design_n'
import { designAWords } from './design_a'
import { designWWords } from './design_w'
import { designDWords } from './design_d'
import { designEWords } from './design_e'
import { designMWords } from './design_m'
import { designPWords } from './design_p'
import { designXWords } from './design_x'
import { designYWords } from './design_y'
import { designVWords } from './design_v'
import { designQWords } from './design_q'
import { designHWords } from './design_h'
import { designGWords } from './design_g'
import { dictationWords } from './dictation'
import { dictationBoxesWords } from './dictationBoxes'
import { dictationWordsBoxWords } from './dictationWordsBox'
import { design6SWords } from './stagesix_header'
import { polishShellWords } from './polish_shell'
import { design6RWords } from './stagesix_brief'
import { design6EWords } from './stagesix_entry'
import { design6MWords } from './stagesix_parties'
import { polishEntryWords } from './polish_entry'
import { design6PWords } from './stagesix_paper'
import { polishPaperWords } from './polish_paper'
import { design6QWords } from './stagesix_questions'
import { design6KWords } from './stagesix_unsaved'
import { design6XWords } from './stagesix_sheet'
import { design6CWords } from './stagesix_check'
import { design6HWords } from './stagesix_home'
import { design6WWords } from './stagesix_wiring'
import { designFFWords } from './design_ff'
import { designK3Words } from './design_k3'
import { designG2Words } from './design_g2'
import { designG8Words } from './design_g8'
import { polishQ2Words } from './polish_q2'
import { polishQ5Words } from './polish_q5'
import { polishDueDraftsWords } from './polish_due_drafts'
import { polishQWords } from './polish_q'
import { adminWords } from './admin'
import { stayTitleWords } from './stay_title'
import { sampleCaseWords } from './sample_case'
import { defectChecksWords } from './defect_checks'
import { allowanceWords } from './allowance'
import { newPaperWords } from './new_paper'
import { caseRegisterWords } from './case_register'
import { caseNamesWords } from './case_names'
import { clientQuestionsWords } from './client_questions'
import { finalWordWords } from './final_word'
import { scansWords } from './scans'
import { chequeDatesWords } from './cheque_dates'
import { nextStepWords } from './next_step'

export const AREA_WORDS: Readonly<Record<string, UiCatalogue>> = {
  parties: partiesWords,
  facts: factsWords,
  interview: interviewWords,
  annexures: annexuresWords,
  masking: maskingWords,
  sections: sectionsWords,
  authorities: authoritiesWords,
  citations: citationsWords,
  export_panel: exportPanelWords,
  backup: backupWords,
  frame: frameWords,
  workspace: workspaceWords,
  filing: filingWords,
  pages_check: pagesCheckWords,
  pages_form: pagesFormWords,
  pages_sets: pagesSetsWords,
  pages_draft: pagesDraftWords,
  hindi: hindiSoundWords,
  pdf_join: pdfJoinWords,
  annexure_rules: annexureRulesWords,
  s2cite: s2CiteWords,
  reading: readingWords,
  reading_result: readingResultWords,
  notes_before_download: notesBeforeDownloadWords,
  fact_details: factDetailsWords,
  paragraph_edit: paragraphEditWords,
  compare: compareWords,
  draft_search: draftSearchWords,
  relay_fault: relayFaultWords,
  calendar: calendarWords,
  // The papers on trial keep their words in files of their own; every key still starts with "doctype.".
  doctype: { ...doctypeWords, ...caseApplicationWords, ...bailApplicationWords, ...writRejoinderWords },
  vakalatnama: vakalatnamaWords,
  design_u: designUWords,
  design_n: designNWords,
  design_a: designAWords,
  design_w: designWWords,
  design_d: designDWords,
  design_e: designEWords,
  design_m: designMWords,
  design_p: designPWords,
  design_x: designXWords,
  design_y: designYWords,
  design_v: designVWords,
  design_q: designQWords,
  design_h: designHWords,
  design_g: designGWords,
  dictation: dictationWords,
  dictation_box: dictationBoxesWords,
  dictation_words_box: dictationWordsBoxWords,
  stagesix_header: design6SWords,
  polish_shell: polishShellWords,
  stagesix_brief: design6RWords,
  stagesix_entry: design6EWords,
  stagesix_parties: design6MWords,
  polish_entry: polishEntryWords,
  stagesix_paper: design6PWords,
  polish_paper: polishPaperWords,
  stagesix_questions: design6QWords,
  stagesix_unsaved: design6KWords,
  stagesix_sheet: design6XWords,
  stagesix_check: design6CWords,
  stagesix_home: design6HWords,
  stagesix_wiring: design6WWords,
  design_ff: designFFWords,
  design_k3: designK3Words,
  design_g2: designG2Words,
  design_g8: designG8Words,
  polish_q2: polishQ2Words,
  polish_q5: polishQ5Words,
  polish_due_drafts: polishDueDraftsWords,
  polish_q: polishQWords,
  admin: adminWords,
  stay_title: stayTitleWords,
  sample_case: sampleCaseWords,
  defect_checks: defectChecksWords,
  allowance: allowanceWords,
  new_paper: newPaperWords,
  case_register: caseRegisterWords,
  case_names: caseNamesWords,
  client_questions: clientQuestionsWords,
  hearing_sheet: hearingSheetWords,
  final_word: finalWordWords,
  scans: scansWords,
  cheque: chequeDatesWords,
  reference_papers: referencePapersWords,
  screen_date: screenDateWords,
  next_step: nextStepWords,
}
