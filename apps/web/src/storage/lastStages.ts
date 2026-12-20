// The stage each draft was last on, kept on this device only: under the account key and the draft id, in
// localStorage. It is never part of the draft's saved meta, so moving between stages never writes the draft, never
// moves its version count and never uploads anything to Drive; two devices each keep their own. Only a stage id is
// stored, never a word of the draft.
import type { GuardedStorage } from '../auth/safeStorage';
import { STAGES, type Stage } from '../app/stages';

/** Every kept stage lives under this prefix, then the account key and the draft id. */
export const LAST_STAGE_PREFIX = 'arzi.lastStage.';

export const lastStageKey = (accountKey: string, draftId: string): string =>
  `${LAST_STAGE_PREFIX}${encodeURIComponent(accountKey)}.${encodeURIComponent(draftId)}`;

/**
 * A stored value read as a stage: only the four stage ids count. Anything else (none, an old tab id such as
 * 'sections', a prototype key such as 'constructor', a hand-edited value) reads as Brief, never as an error.
 */
export const readStoredStage = (value: unknown): Stage =>
  typeof value === 'string' && STAGES.some((entry) => entry.id === value) ? (value as Stage) : 'brief';

export interface LastStageStore {
  /** The stage the draft was last on in this browser; Brief when none (or nothing readable) is kept. */
  load(draftId: string): Stage;
  /** Keeps the stage for the draft (Brief keeps nothing). Best effort: a browser that refuses is not an error. */
  save(draftId: string, stage: Stage): void;
  /** Drops the stage kept for the draft (a deleted draft keeps nothing behind). Best effort, as save is. */
  forget(draftId: string): void;
}

/** The kept stages of one account in the given storage (localStorage in the browser). */
export const createLastStageStore = (accountKey: string, storage: GuardedStorage): LastStageStore => ({
  load: (draftId) => {
    try {
      return readStoredStage(storage.getItem(lastStageKey(accountKey, draftId)));
    } catch {
      return 'brief';
    }
  },
  save: (draftId, stage) => {
    try {
      // The key is made inside the try, as load and forget do: an id the address encoder refuses (an imported id
      // holding a lone UTF-16 surrogate throws URIError) keeps no stage, and the draft still opens (review 25).
      const key = lastStageKey(accountKey, draftId);
      if (readStoredStage(stage) === 'brief') storage.removeItem(key);
      else storage.setItem(key, stage);
    } catch {
      // A browser that blocks site data keeps no stage: the draft opens on Brief, as an old draft does.
    }
  },
  forget: (draftId) => {
    try {
      storage.removeItem(lastStageKey(accountKey, draftId));
    } catch {
      // Nothing could be kept in a browser that refuses, so nothing is left behind.
    }
  },
});
