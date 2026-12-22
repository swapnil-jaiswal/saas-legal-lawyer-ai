// C4-3: the guard before each request of a paper that holds register links. Waits for PR 98. Built on withCaseNames.
import type { CasePerson } from '@arzi/core/caseTypes';
import type { MatterBodyV1 } from '@arzi/core/matter';

/** Builds the request, looks for the case's names in every text of it, and builds it again from the matter that hides
 *  them when one was missing. people null (no register, or the switch is off): exactly build(matter). */
export const guardRequest = <R>(_i: { matter: MatterBodyV1; people: readonly CasePerson[] | null; build(matter: MatterBodyV1): R
  newId(): string }): { matter: MatterBodyV1; request: R; added: string[] } => { throw new Error('not built yet'); };
