// Contract of the wiring between the app and the screens of the case register. Lead-owned: no piece edits this file.
// Nothing here is drawn, opened or written while the switch is off, because the app then builds no CaseHost.
import type { ReactNode } from 'react';
import type { CaseMatter, CaseStamp } from '@arzi/core/caseTypes';
import type { DraftRecord, IsoDate } from '@arzi/core/types';
import type { CaseRegisterState, CaseStore } from '../../contractCaseRegister';
import type { T } from '../../contractNext';

/** The open paper, through its own editor: every write goes through the autosave of the workspace. */
export interface HostPaper {
  draftId: string;
  title: string;
  /** The tracker says the paper is filed. */
  filed: boolean;
  matter: CaseMatter;
  /** False when the draft can't be read and so can't be changed. */
  edit(change: (current: CaseMatter) => CaseMatter): boolean;
  /** Writes what is pending; true only when the newest text is stored. */
  flush(): Promise<boolean>;
}

export interface CaseHost {
  t: T;
  today: IsoDate;
  deviceId: string;
  now(): string;
  newId(): string;
  /** The case of the open paper (openCaseId), or null when it is in none. */
  caseId: string | null;
  /** The id the open paper's case goes by when that is not the paper's own id: it took the place of a deleted one. */
  rootId?: string;
  /** The id the open paper's case goes by now, whatever its own words say (rootOfPaper). */
  caseRoot?: string;
  /** useCaseRegister for caseId. */
  state: CaseRegisterState;
  /** Reads the record and the drafts again after a write that did not go through state.change. */
  reload(): void;
  /** Opens the case store of the signed-in account, runs, and closes it. Rejects when it can't be opened. */
  withStore<R>(run: (store: CaseStore) => Promise<R>): Promise<R>;
  /** Every stored draft of the account. */
  readDrafts(): Promise<readonly DraftRecord[]>;
  /** Changes the stored body of a draft that is NOT open. False when it was not stored. */
  writeDraft(draftId: string, change: (body: CaseMatter) => CaseMatter): Promise<boolean>;
  openPaper(draftId: string): void;
}
export const stampFrom = (host: Pick<CaseHost, 'now' | 'deviceId' | 'newId'>): CaseStamp =>
  ({ at: host.now(), device: host.deviceId, newId: () => host.newId() });

interface ViewProps {
  host: CaseHost;
  paper: HostPaper;
  /** The unsaved-words guard of the workspace: runs the action, or asks about typed words first. */
  guard(action: () => void): void;
}
/** JoinView.tsx: "Add to a case", or "Start a new case" for a paper whose case has no register yet. */
export interface JoinViewProps extends ViewProps { onJoined(): void; onClose(): void }
/** GiveView.tsx: "Add to case register", the confirmed items of the open paper that are not in the register. */
export interface GiveViewProps extends ViewProps { onClose(): void }
/** RegisterView.tsx: the case page with the papers, the entries, the forms and "Delete this case". */
export interface RegisterViewProps extends ViewProps {
  /** The case is deleted. notFreed: how many papers could not be changed and still name it. */
  onDeleted(notFreed: number): void;
}
/** PaperView.tsx: "Changed in the case register" and "From the case register" for the open paper. */
export interface PaperViewProps extends ViewProps { onOpenRegister(entryId: string): void }

/** useStartTakes.tsx: the register on the start screen of "New paper from this case". */
export interface StartTakes {
  /** Drawn inside the form under the tick list, or null when the case has no register. */
  slot: ReactNode;
  /** True: the plain ticks for facts, dates, the order and the bare facts are not offered. */
  replacesPlainTicks: boolean;
  /** Puts the ticked entries into the new body. Reads the register again first. null: something changed or could not be
   *  read; `error` then says so and nothing may be created. */
  apply(startBody: CaseMatter): Promise<CaseMatter | null>;
  /** A sentence already in the interface language, or null. */
  error: string | null;
}
