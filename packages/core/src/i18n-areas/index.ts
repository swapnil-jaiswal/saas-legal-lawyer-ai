// Every area of the interface words. One file per area, so each has one owner.
import type { UiCatalogue } from '../signaturesNext'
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
import { notesBeforeDownloadWords } from './notes_before_download'
import { factDetailsWords } from './fact_details'
import { paragraphEditWords } from './paragraph_edit'
import { compareWords } from './compare'
import { draftSearchWords } from './draft_search'
import { relayFaultWords } from './relay_faults'
import { calendarWords } from './calendar'
import { doctypeWords } from './doctypes'
import { designUWords } from './design_u'
import { designNWords } from './design_n'
import { designAWords } from './design_a'
import { designWWords } from './design_w'
import { designDWords } from './design_d'
import { designEWords } from './design_e'
import { designMWords } from './design_m'
import { designXWords } from './design_x'
import { designQWords } from './design_q'
import { designHWords } from './design_h'
import { dictationWords } from './dictation'
import { dictationBoxesWords } from './dictationBoxes'
import { dictationMeterWords } from './dictationMeter'
import { dictationWordsBoxWords } from './dictationWordsBox'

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
  doctype: doctypeWords,
  design_u: designUWords,
  design_n: designNWords,
  design_a: designAWords,
  design_w: designWWords,
  design_d: designDWords,
  design_e: designEWords,
  design_m: designMWords,
  design_x: designXWords,
  design_q: designQWords,
  design_h: designHWords,
  dictation: dictationWords,
  dictation_box: dictationBoxesWords,
  dictation_meter: dictationMeterWords,
  dictation_words_box: dictationWordsBoxWords,
}
