// Stage 6: the four stages of an open draft and the steps of its Brief. Written by the lead before wave 1; every
// piece imports it. Only the wiring piece may add to it. Labels are keys, so the stepper is drawn in either language.

/** The four stages of an open draft, in order (decision 6.7). */
export type Stage = 'brief' | 'draft' | 'authorities' | 'check';

export const STAGES: readonly { id: Stage; labelKey: string }[] = [
  { id: 'brief', labelKey: 'stagesix_header.stage.brief' },
  { id: 'draft', labelKey: 'stagesix_header.stage.draft' },
  { id: 'authorities', labelKey: 'stagesix_header.stage.authorities' },
  { id: 'check', labelKey: 'stagesix_header.stage.check' },
];

/** The steps of the Brief stage, in order (decision 6.1). Overview is always the first one a draft opens on. */
export type EntryStep = 'overview' | 'order' | 'parties' | 'questions' | 'court' | 'annexures' | 'facts' | 'diary';

export const ENTRY_STEPS: readonly { id: EntryStep; labelKey: string }[] = [
  { id: 'overview', labelKey: 'stagesix_brief.step.overview' },
  { id: 'order', labelKey: 'stagesix_brief.step.order' },
  { id: 'parties', labelKey: 'stagesix_brief.step.parties' },
  { id: 'questions', labelKey: 'stagesix_brief.step.questions' },
  { id: 'court', labelKey: 'stagesix_brief.step.court' },
  { id: 'annexures', labelKey: 'stagesix_brief.step.annexures' },
  { id: 'facts', labelKey: 'stagesix_brief.step.facts' },
  { id: 'diary', labelKey: 'stagesix_brief.step.diary' },
];

/** What the rail says of a step: icon plus word, never a number. `messageKey` replaces the word when set. */
export interface StepStatus {
  kind: 'done' | 'started' | 'not_started' | 'attention';
  messageKey?: string;
}

/** The six tab ids of stages 3 to 5. Old addresses and old tests name them; they map onto a stage. */
export type LegacyTab = 'entry' | 'preview' | 'sections' | 'questions' | 'authorities' | 'export';

const STAGE_OF: Readonly<Record<string, Stage>> = {
  brief: 'brief', draft: 'draft', authorities: 'authorities', check: 'check',
  entry: 'brief', preview: 'brief', sections: 'draft', questions: 'draft', export: 'check',
};

/** The stage a stage id or an old tab id names; null for anything else. */
export const stageOfTab = (id: string): Stage | null =>
  Object.prototype.hasOwnProperty.call(STAGE_OF, id) ? (STAGE_OF[id] ?? null) : null;

/** Every id an address may carry for an open draft: the four stages first, then the old tab ids. */
export const ADDRESS_TABS: readonly string[] = ['brief', 'draft', 'authorities', 'check',
  'entry', 'preview', 'sections', 'questions', 'export'];

export const nextStage = (stage: Stage): Stage | null => {
  const at = STAGES.findIndex((entry) => entry.id === stage);
  return STAGES[at + 1]?.id ?? null;
};

export const nextStep = (step: EntryStep): EntryStep | null => {
  const at = ENTRY_STEPS.findIndex((entry) => entry.id === step);
  return ENTRY_STEPS[at + 1]?.id ?? null;
};

export const previousStep = (step: EntryStep): EntryStep | null => {
  const at = ENTRY_STEPS.findIndex((entry) => entry.id === step);
  return at <= 0 ? null : ENTRY_STEPS[at - 1]?.id ?? null;
};

/** A request to show one step, and inside it one element (a fact id), once per press. */
export interface StepTarget { step: EntryStep; focusId?: string; nonce: number }

/** What the Draft stage shows: the paper sheet (default) or the section cards that edit it. */
export type DraftView = 'sheet' | 'cards';
