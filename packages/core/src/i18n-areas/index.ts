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
}
