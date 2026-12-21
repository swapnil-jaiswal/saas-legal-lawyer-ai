// The side-label choice on the screen and the open matter: one small store between the control in the document type
// labels and the autosave hook that saves it into the matter's own paperChoices. It lives outside the workspace so
// the choice saves through the same autosave, undo and Drive path as every other edit of the draft.
import { useSyncExternalStore } from 'react';
import type { PartyLabelsChoice } from '@arzi/core/paperChoices';

let current: PartyLabelsChoice = 'automatic';
let writer: ((choice: PartyLabelsChoice) => void) | null = null;
const listeners = new Set<() => void>();

const notify = (): void => { for (const listener of [...listeners]) listener(); };

/** The autosave hook registers how one choice is written into the open matter, and clears it on unmount. */
export const registerPartyLabelsWriter = (fn: ((choice: PartyLabelsChoice) => void) | null): void => {
  writer = fn;
};

/** The matter on screen holds this choice (after a save, a reload or opening another draft). Never calls the writer. */
export const syncPartyLabelsChoice = (choice: PartyLabelsChoice): void => {
  const next = choice ?? 'automatic';
  if (next === current) return;
  current = next;
  notify();
};

/** The advocate chose a pair (or Automatic): show it at once and write it into the matter. */
export const choosePartyLabels = (choice: PartyLabelsChoice): void => {
  syncPartyLabelsChoice(choice);
  writer?.(choice);
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = (): PartyLabelsChoice => current;

/** The choice the open matter holds, as React reads it. */
export const usePartyLabelsChoice = (): PartyLabelsChoice => useSyncExternalStore(subscribe, read, read);
