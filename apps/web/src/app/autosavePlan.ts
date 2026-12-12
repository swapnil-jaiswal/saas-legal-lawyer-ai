// The decision a refused save needs, as a pure function. Three bodies go in:
//   base    the record this editor last loaded or last wrote itself,
//   fresh   the record read back after the refusal,
//   screen  the newest body on screen, which may hold a keystroke typed while the save waited.
// One plan comes out. Nothing here touches the store, the screen or the clock, so the rule of the contract can be
// read and tested without a store. A body typed while a save waited is never the older one: the caller rebases the
// newest body and writes it again.
import { sameBody } from './matterBody';

/** `newer`'s body with the keys this editor changed (newer against base) put back on top of `fresh`'s body. */
export const rebaseOnto = (fresh: Record<string, unknown>, base: Record<string, unknown>,
  newer: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = { ...fresh };
  for (const key of Object.keys(newer)) {
    if (sameBody(newer[key], base[key])) continue;
    out[key] = newer[key];
  }
  return out;
};

export type SavePlan =
  /** The body on screen is already in base or in fresh: take fresh, no copy. */
  | { action: 'adopt' }
  /** Only the meta or the versions moved: the body on screen is still current, so it is written on fresh's versions. */
  | { action: 'rebase' }
  /** A true difference: one conflict copy of the body on screen, then that body rebased onto fresh. */
  | { action: 'copy'; rebased: Record<string, unknown> };

/**
 * The three-body rule with the newest body as `edited`, so a keystroke typed while a save waited is not lost:
 * screen equal to base or to fresh  -> adopt fresh, no copy;
 * fresh body equal to base body     -> write screen onto fresh's versions, no copy;
 * otherwise                         -> exactly one conflict copy, continue on fresh with screen rebased onto it.
 */
export const planRefusedSave = (i: { base: { body: Record<string, unknown> }; fresh: { body: Record<string, unknown> };
  screen: Record<string, unknown> }): SavePlan => {
  if (sameBody(i.screen, i.base.body) || sameBody(i.screen, i.fresh.body)) return { action: 'adopt' };
  if (sameBody(i.fresh.body, i.base.body)) return { action: 'rebase' };
  return { action: 'copy', rebased: rebaseOnto(i.fresh.body, i.base.body, i.screen) };
};
