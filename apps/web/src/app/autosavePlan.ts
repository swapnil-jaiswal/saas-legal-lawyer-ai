// The decision a refused save needs, as a pure function. Three bodies go in:
//   base    the record this editor last loaded or last wrote itself,
//   fresh   the record read back after the refusal,
//   screen  the newest body on screen, which may hold a keystroke typed while the save waited.
// One plan comes out. Nothing here touches the store, the screen or the clock, so the rule of the contract can be
// read and tested without a store.
//
// The plan never rebases the editor's body onto fresh. A rebase keeps the editor's text and drops fresh's text for
// every field both sides changed, which is exactly the loss the rule forbids: the record that is already saved
// stays as it is, and the editor's version becomes the conflict copy.
import { sameBody } from './matterBody';

export type SavePlan =
  /** The body on screen is already in base or in fresh: take fresh, no copy. */
  | { action: 'adopt' }
  /** Only the meta or the versions moved: the body on screen is still current, so it is written on fresh's versions. */
  | { action: 'rebase' }
  /** A true difference: fresh stays as it is, the body on screen becomes the one conflict copy, the editor goes on
   *  with fresh. */
  | { action: 'copy' };

/**
 * The three-body rule, with the newest body on screen as `edited`, so a keystroke typed while a save waited is not
 * lost: screen equal to base or to fresh  -> adopt fresh, no copy;
 * fresh body equal to base body         -> write screen onto fresh's versions, no copy;
 * otherwise                             -> exactly one conflict copy of screen; fresh is not written at all.
 */
export const planRefusedSave = (i: { base: { body: Record<string, unknown> }; fresh: { body: Record<string, unknown> };
  screen: Record<string, unknown> }): SavePlan => {
  if (sameBody(i.screen, i.base.body) || sameBody(i.screen, i.fresh.body)) return { action: 'adopt' };
  if (sameBody(i.fresh.body, i.base.body)) return { action: 'rebase' };
  return { action: 'copy' };
};
