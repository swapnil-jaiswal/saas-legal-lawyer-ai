// The side-label choice on the screen and the open matter: one small store between the control in the document type
// labels and the autosave hook that saves it into the matter's own paperChoices. It lives outside the workspace so
// the choice saves through the same autosave, undo and Drive path as every other edit of the draft.
//
// The store is keyed by the draft id and holds only the mounted draft's choice. Unmount (closing the draft, opening
// another draft, or signing out) clears its writer and its choice, so nothing carries over to the next draft or
// account. A choice shows on screen only after the writer accepted the write into the matter.
import { useSyncExternalStore } from 'react';
import type { PartyLabelsChoice } from '@arzi/core/paperChoices';

/** Writes one choice into the open matter and answers whether the write was accepted. */
export type PartyLabelsWriter = (choice: PartyLabelsChoice) => boolean;

let activeDraftId: string | null = null;
let writer: PartyLabelsWriter | null = null;
const choices = new Map<string, PartyLabelsChoice>();
const listeners = new Set<() => void>();

const notify = (): void => { for (const listener of [...listeners]) listener(); };

/** The autosave hook registers how one choice is written into its open draft, and clears it on unmount. */
export const registerPartyLabelsWriter = (draftId: string, fn: PartyLabelsWriter | null): void => {
  if (fn === null) {
    choices.delete(draftId);
    if (activeDraftId === draftId) {
      activeDraftId = null;
      writer = null;
      notify();
    }
    return;
  }
  activeDraftId = draftId;
  writer = fn;
  notify();
};

/** The matter on screen holds this choice (after a save, a reload or opening another draft). Never calls the writer. */
export const syncPartyLabelsChoice = (draftId: string, choice: PartyLabelsChoice): void => {
  const next = choice ?? 'automatic';
  if (next === 'automatic') choices.delete(draftId);
  else choices.set(draftId, next);
  if (activeDraftId === draftId) notify();
};

/**
 * The advocate chose a pair (or Automatic): write it into the matter first, and show it only when the write was
 * accepted. A missing or refusing writer answers false, so the control keeps the matter's value and says so.
 */
export const choosePartyLabels = (choice: PartyLabelsChoice): boolean => {
  if (writer === null || activeDraftId === null) return false;
  try {
    if (!writer(choice)) return false;
  } catch {
    return false;
  }
  syncPartyLabelsChoice(activeDraftId, choice);
  return true;
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = (): PartyLabelsChoice =>
  (activeDraftId === null ? 'automatic' : choices.get(activeDraftId) ?? 'automatic');

/** The choice the open matter holds, as React reads it. */
export const usePartyLabelsChoice = (): PartyLabelsChoice => useSyncExternalStore(subscribe, read, read);
