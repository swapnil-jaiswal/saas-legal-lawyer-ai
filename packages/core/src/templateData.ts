// The court-format data catalogue. Data only: adding or replacing a template or the defect checklist is a JSON
// change here, never a code change. Validated on load by loadCatalogue / parseDefectChecklist (P4-CORE-TEMPLATE,
// P4-CORE-GATE); nothing in this file reads a value.
import courtDefault from './templateData/court-default.v1.json';
import courtDelhi from './templateData/court-delhi-hc.v1.json';
import registryDefects from './templateData/registry-defects.v1.json';

export const DEFAULT_COURT_TEMPLATE_ID = 'default' as const;
export const DELHI_HC_COURT_TEMPLATE_ID = 'delhi-hc' as const;
/** Every court template id the shipped catalogue holds. */
export type CourtTemplateId = typeof DEFAULT_COURT_TEMPLATE_ID | typeof DELHI_HC_COURT_TEMPLATE_ID;
export const COURT_TEMPLATE_DATA: readonly unknown[] = [courtDefault, courtDelhi];
export const DEFECT_CHECKLIST_DATA: unknown = registryDefects;
