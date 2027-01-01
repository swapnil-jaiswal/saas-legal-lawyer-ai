// The Brief step a draft was last left on, kept on this device only: one value per draft under localStorage
// 'arzi.place.<draftId>', the step id only, never a word of the draft. A missing, unknown or broken value and a
// storage that refuses never throw; they read as no stored place, so the draft opens on the step it would have
// without one.
import { ENTRY_STEPS, type EntryStep } from '../app/stages';

export const LAST_PLACE_PREFIX = 'arzi.place.';

export type LastPlaceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const lastPlaceKey = (draftId: string): string => `${LAST_PLACE_PREFIX}${encodeURIComponent(draftId)}`;

const isStep = (value: unknown): value is EntryStep =>
  typeof value === 'string' && ENTRY_STEPS.some((entry) => entry.id === value);

/** The draft id in the page address ("#/draft/<id>/<tab>"), or null when no draft is in front. */
export const draftIdFromHash = (hash: string): string | null => {
  const match = /^#\/draft\/([A-Za-z0-9_-]{1,64})\/[A-Za-z0-9_-]{1,64}$/.exec(hash);
  return match === null ? null : (match[1] ?? null);
};

const storeOf = (storage?: LastPlaceStorage): LastPlaceStorage | null => {
  if (storage !== undefined) return storage;
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // A browser that blocks site data keeps no place: the draft opens as before.
    return null;
  }
};

/** The stored step id for the draft, or null when none (or nothing readable) is kept. */
export const readLastPlace = (draftId: string, storage?: LastPlaceStorage): EntryStep | null => {
  try {
    const store = storeOf(storage);
    if (store === null) return null;
    const raw = store.getItem(lastPlaceKey(draftId));
    if (raw === null) return null;
    if (isStep(raw)) return raw;
    // Tolerant of JSON around the step id, and of broken JSON, which reads as no stored place.
    const parsed: unknown = JSON.parse(raw);
    return isStep(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/** Keeps the step id for the draft. Best effort: a browser that refuses is not an error. */
export const saveLastPlace = (draftId: string, step: EntryStep, storage?: LastPlaceStorage): void => {
  if (!isStep(step)) return;
  try {
    const store = storeOf(storage);
    if (store === null) return;
    store.setItem(lastPlaceKey(draftId), step);
  } catch {
    // Nothing could be kept where nothing can be written.
  }
};
