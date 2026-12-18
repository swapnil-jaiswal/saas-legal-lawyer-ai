// Back and Forward of the browser inside the app. The address holds only the view, the tab and the draft's own random
// id, never a title, a name or any text of the draft. Contract written first; piece N builds it and its tests. The
// exported names and types must not change; piece A wires them into App.tsx.
export interface NavPlace {
  view: string;
  /** The open draft's id, or null when no draft is in front. */
  draft: string | null;
  /** The workspace tab, only when a draft is in front. */
  tab: string | null;
}

/** The hash for a place, e.g. "#/drafts" or "#/draft/<id>/sections". */
export const placeToHash = (_place: NavPlace): string => {
  throw new Error('not built yet');
};

/** The place in a hash, or null when the hash is not one of ours or names an unknown view or tab. */
export const hashToPlace = (_hash: string, _views: readonly string[], _tabs: readonly string[]): NavPlace | null => {
  throw new Error('not built yet');
};

/**
 * Keeps the address in step with the place shown: a new place pushes one history entry (the first one replaces), and
 * Back or Forward calls onPlace with the place of that entry. Same place twice pushes nothing.
 */
export const useNavHistory = (_place: NavPlace, _onPlace: (place: NavPlace) => void,
  _views: readonly string[], _tabs: readonly string[]): void => {
  // not built yet: piece N
};
