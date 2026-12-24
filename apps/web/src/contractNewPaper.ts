// Web contract of "New paper from this case" (F1). Planner-owned: no piece edits this file.
import type { DocTypeId } from '@arzi/core/doctype';
import type { MatterBodyV1, Party, PartyRole } from '@arzi/core/matter';
import type { CarryOffer, CarryPicks, ConfirmedRoles } from '@arzi/core/newPaperTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { NewDraftFormProps } from './contract';
import type { T } from './contractNext';

/** What the advocate chose in the tick list. rolesConfirmed: the tick "The roles are right for this paper". */
export interface CarryChoice { picks: CarryPicks; roles: ConfirmedRoles; rolesConfirmed: boolean }

// features/newPaper/carryChoice.ts
/** The ticks the offers start with, no role changed and nothing confirmed. Used again when the document type changes. */
export type FirstCarryChoiceFn = (offers: readonly CarryOffer[]) => CarryChoice;
/** True when Create may go on: the parties are not ticked, or the roles are confirmed. */
export type CarryChoiceReadyFn = (choice: CarryChoice, parties?: CarryListProps['parties']) => boolean;

// features/newPaper/CarryList.tsx: shown inside NewDraftForm. Controlled, and it calls nothing but onChange.
export interface CarryListProps {
  t: T;
  offers: readonly CarryOffer[];
  /** The real parties of the open draft, never a hidden word. */
  parties: readonly Pick<Party, 'id' | 'name' | 'role' | 'roleChosen'>[];
  /** The roles the chosen document type names, in its order, then other_person. */
  roleOptions: readonly PartyRole[];
  value: CarryChoice;
  onChange(next: CarryChoice): void;
  /** True after a press of Create that carryChoiceReady refused: the reason is shown beside the confirmation. */
  showRolesRequired: boolean;
}

// features/drafts/NewDraftForm.tsx gets one optional prop of this shape. Absent: the form is exactly as it is today.
export interface NewDraftCarry {
  sourceTitle: string;
  offers: readonly CarryOffer[];
  parties: CarryListProps['parties'];
  rolesFor(docType: DocTypeId | undefined): readonly PartyRole[];
  busy: boolean;
  /** A sentence already in the interface language, or null. */
  error: string | null;
  onCreate(form: PaperForm, choice: CarryChoice): void;
}
/** What the form hands to its onCreate today. */
export type PaperForm = Parameters<NewDraftFormProps['onCreate']>[0];

// app/startPaper.ts
export interface StartPaperDeps {
  /** Writes the open draft's newest text; true only when it is stored. */
  flush(): Promise<boolean>;
  /** The stored record of the open draft, read after the flush. */
  read(): Promise<DraftRecord | null>;
  /** Writes the new draft under a new id and answers that id, or null when it was not written. */
  create(form: PaperForm, startBody: MatterBodyV1): Promise<string | null>;
  /** The id the source's case goes by when it is not the source's own (CaseHost.rootId). */
  rootId?: string;
}
export type StartPaperFailure = 'not_saved' | 'not_found' | 'not_readable' | 'not_created';
export type StartPaperResult = { ok: true; id: string } | { ok: false; reason: StartPaperFailure };
export type StartPaper = (form: PaperForm, choice: CarryChoice, deps: StartPaperDeps) => Promise<StartPaperResult>;
