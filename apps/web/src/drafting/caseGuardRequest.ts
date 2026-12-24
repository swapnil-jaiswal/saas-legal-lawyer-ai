// The guard's input matter for a paper linked to a case: a new paper of a case holds caseLink but may hold no
// caseRegister state yet, and the register's name guard needs one to act. The empty default is given here, in the
// guard's caller, and never written back to the draft unless a name was added.
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { CasePerson } from '@arzi/core/caseTypes';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import type { OpenNameWord, PaperLeaves } from '@arzi/core/caseNameDecisions';
import type { MaskMap } from '@arzi/core/masking';
import { paperStateOf, withPaperState } from '@arzi/core/caseMembership';
import { readCaseLink } from '@arzi/core/newPaperCase';
import { guardRequest } from './caseNameGuard';

/** The map with the guard's left-out words on its skip list: masking leaves them as typed and the last check
 *  does not report them. */
export const withLeaveSkip = (map: MaskMap, leave: readonly string[]): MaskMap => {
  const words = [...new Set([...(Array.isArray(map.skip) ? map.skip : []), ...leave.filter((word) => word !== '')])];
  return words.length === 0 ? map : { ...map, skip: words };
};

const EMPTY_STATE = { version: 1 as const, state: 'in' as const, links: [] };

/** The matter as given, or with an empty caseRegister state when it is linked to a case (caseLink) and holds none. */
export const guardMatterOf = (matter: MatterBodyV1): MatterBodyV1 => {
  const body = matter as unknown as Record<string, unknown>;
  if (readCaseLink(body.caseLink) === null) return matter;
  if (paperStateOf(body) !== null) return matter;
  // A caseRegister that is present but unreadable or newer than this app reads as no state, and replacing it with the
  // empty default would lose its links. Only a matter that truly holds none gets the default.
  if (body.caseRegister !== undefined && body.caseRegister !== null) return matter;
  return withPaperState(matter as never, { ...EMPTY_STATE, links: [] }) as unknown as MatterBodyV1;
};

/** guardRequest over the linked paper with its empty state defaulted. With no name added, the matter given comes back
 *  unchanged, so a preview keeps comparing equal to the draft and the default state never reaches it. */
export const guardLinkedRequest = <R>(i: {
  matter: MatterBodyV1; people: readonly CasePerson[] | null; build(matter: MatterBodyV1): R; newId(): string;
  names?: { choices: CaseNameChoices | null; leaves: PaperLeaves; hideWords?: readonly string[] };
}): { matter: MatterBodyV1; request: R; added: string[]; open: OpenNameWord[]; leave: string[] } => {
  const held = guardMatterOf(i.matter);
  if (held !== i.matter) {
    const guarded = guardRequest({ ...i, matter: held });
    return guarded.added.length === 0 ? { ...guarded, matter: i.matter } : guarded;
  }
  const body = i.matter as unknown as Record<string, unknown>;
  if (readCaseLink(body.caseLink) === null || paperStateOf(body) !== null) return guardRequest(i);
  // A linked paper whose stored register is unreadable or newer keeps that register exactly as it is. The guard runs
  // over a working copy holding the empty default state, and only the parties it changed come back, so the case's
  // hidden people are still hidden while the stored links stay as stored.
  const working = withPaperState(i.matter as never, { ...EMPTY_STATE, links: [] }) as unknown as MatterBodyV1;
  const guarded = guardRequest({ ...i, matter: working });
  if (guarded.added.length === 0) {
    return { matter: i.matter, request: i.build(i.matter), added: [], open: guarded.open, leave: guarded.leave };
  }
  const matter = {
    ...(i.matter as unknown as Record<string, unknown>),
    parties: (guarded.matter as unknown as Record<string, unknown>).parties,
  } as unknown as MatterBodyV1;
  return { matter, request: i.build(matter), added: guarded.added, open: guarded.open, leave: guarded.leave };
};
