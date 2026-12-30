// The place a draft was left on, kept on this device only: the Brief step and the scroll target (the element id at
// the top of the screen and the scroll offset). Only ids, a step name and a number are kept, never a word of the draft.
import { ENTRY_STEPS, type EntryStep } from '../app/stages';

export const LAST_PLACE_PREFIX = 'arzi.place.';

export interface LastPlace {
  step?: EntryStep;
  scrollTarget?: string;
  scrollY?: number;
}

const isStep = (value: unknown): value is EntryStep =>
  typeof value === 'string' && ENTRY_STEPS.some((entry) => entry.id === value);

// Element ids on the screen: step-facts, section-<id>, panel-draft and the like.
const SAFE_ANCHOR = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;

/** The draft id in the page address, or null when no draft is in front. */
export const draftIdFromHash = (hash: string): string | null => {
  const match = /^#\/draft\/([A-Za-z0-9_-]{1,64})\/[A-Za-z0-9_-]{1,64}$/.exec(hash);
  return match === null ? null : (match[1] ?? null);
};

export const lastPlaceKey = (draftId: string): string => `${LAST_PLACE_PREFIX}${encodeURIComponent(draftId)}`;

export const readLastPlace = (draftId: string): LastPlace => {
  try {
    const raw = window.localStorage.getItem(lastPlaceKey(draftId));
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const data = parsed as Record<string, unknown>;
    const place: LastPlace = {};
    if (isStep(data.step)) place.step = data.step;
    if (typeof data.scrollTarget === 'string' && SAFE_ANCHOR.test(data.scrollTarget)) {
      place.scrollTarget = data.scrollTarget;
    }
    if (typeof data.scrollY === 'number' && Number.isFinite(data.scrollY) && data.scrollY >= 0) {
      place.scrollY = Math.round(data.scrollY);
    }
    return place;
  } catch {
    return {};
  }
};

export const saveLastPlace = (draftId: string, place: LastPlace): void => {
  try {
    const kept: LastPlace = {};
    if (place.step !== undefined && isStep(place.step)) kept.step = place.step;
    if (place.scrollTarget !== undefined && SAFE_ANCHOR.test(place.scrollTarget)) {
      kept.scrollTarget = place.scrollTarget;
    }
    if (place.scrollY !== undefined && Number.isFinite(place.scrollY) && place.scrollY >= 0) {
      kept.scrollY = Math.round(place.scrollY);
    }
    const key = lastPlaceKey(draftId);
    if (kept.step === undefined && kept.scrollTarget === undefined && kept.scrollY === undefined) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(kept));
  } catch {
    // A browser that refuses site data keeps no place: the draft opens as before.
  }
};

export const forgetLastPlace = (draftId: string): void => {
  try {
    window.localStorage.removeItem(lastPlaceKey(draftId));
  } catch {
    // Nothing was kept where nothing can be written.
  }
};
