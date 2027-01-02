// The live Draft all controller of the open drafting hook, read by the Sections screen. The workspace hands the
// screen no draft-all props, so the screen reads this module store instead.
import type { DocumentId, ModelSectionId } from '@arzi/core/matter';

/** One request of the Draft all preview list: the words as built now, and the plain note of what is still missing. */
export interface DraftAllItem {
  sectionId: ModelSectionId;
  title: string;
  json: string;
  /** Null when nothing will be added to this body before it is sent. */
  note: string | null;
  /** True when this body has a warning that its own section sheet would show, so it needs a tick before sending. */
  check: boolean;
  /** Every warning the single section's sheet shows for this body, in full words. */
  warnings: readonly string[];
  /** True when this body's tick is set for its words as listed; a changed body asks for a new tick. */
  ticked: boolean;
}

export type DraftAllPhase = 'idle' | 'preview' | 'running' | 'paused' | 'stopped' | 'done';

export interface DraftAllNext {
  sectionId: ModelSectionId;
  title: string;
}

export interface DraftAllView {
  phase: DraftAllPhase;
  items: readonly DraftAllItem[];
  /** The section whose call is on the way, else null. */
  current: ModelSectionId | null;
  done: number;
  total: number;
  /** Plain words said beside the panel, e.g. why the run stopped. */
  message: string | null;
  /** True when a stopped or failed run can be resumed from where it stopped. */
  canGoOn: boolean;
  canStop: boolean;
  /** The next section to draft after a section was drafted in the run, else null. It is only offered, never sent. */
  next: DraftAllNext | null;
  /** True while the run waits for the answer about adding judgments before Grounds. */
  askJudgments: boolean;
  /** True when at least one listed body needs a check in its own sheet; Confirm and send all is then not offered. */
  blocked: boolean;
}

export const IDLE_DRAFT_ALL: DraftAllView = {
  phase: 'idle', items: [], current: null, done: 0, total: 0, message: null, canGoOn: false, canStop: false,
  next: null, askJudgments: false, blocked: false,
};

type Listener = () => void;
const listeners = new Set<Listener>();
let view: DraftAllView = IDLE_DRAFT_ALL;

export const getDraftAll = (): DraftAllView => view;

export const subscribeDraftAll = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const setDraftAll = (next: DraftAllView): void => {
  view = next;
  for (const listener of Array.from(listeners)) listener();
};

/** What the panel's buttons ask of the live hook. */
export interface DraftAllControl {
  /** Plans the sections of this document (the tab pressed on); none given plans the draft's own type. */
  start(document?: DocumentId): void;
  stop(): void;
  goOn(): void;
  cancel(): void;
  confirm(): void;
  addJudgments(): void;
  withoutJudgments(): void;
  previewSection(sectionId: ModelSectionId): boolean;
  setTicked(sectionId: ModelSectionId, ticked: boolean): void;
}

let control: DraftAllControl | null = null;

/**
 * Registers the live hook's control; the returned function unregisters it when the hook goes away and says whether
 * this registration was still the live one, so only the live hook resets the shared view.
 */
export const registerDraftAll = (next: DraftAllControl): (() => boolean) => {
  control = next;
  return () => {
    if (control !== next) return false;
    control = null;
    return true;
  };
};

export const draftAllActions = {
  start(document?: DocumentId): void { control?.start(document); },
  stop(): void { control?.stop(); },
  goOn(): void { control?.goOn(); },
  cancel(): void { control?.cancel(); },
  confirm(): void { control?.confirm(); },
  addJudgments(): void { control?.addJudgments(); },
  withoutJudgments(): void { control?.withoutJudgments(); },
  previewSection(sectionId: ModelSectionId): boolean {
    return control === null ? false : control.previewSection(sectionId);
  },
  setTicked(sectionId: ModelSectionId, ticked: boolean): void { control?.setTicked(sectionId, ticked); },
};

export const isDraftAllRegistered = (): boolean => control !== null;

/** Resets the store for a fresh test. */
export const resetDraftAllStore = (): void => {
  control = null;
  view = IDLE_DRAFT_ALL;
  for (const listener of Array.from(listeners)) listener();
};
