// Wiring: the store, the sync and the writes of the case register. Contract: ../contractCaseRegister.ts.
import type { IsoDateTime, DraftRecord } from '@arzi/core/types';
import type { CaseRegisterDeps, CaseRegisterState } from '../contractCaseRegister';

/** deps undefined (the switch is off): opens nothing and answers record null. `deps` and `now` must be stable. */
export const useCaseRegister = (_i: { deps: CaseRegisterDeps | undefined; accountKey: string | null; email: string | null
  caseId: string | null; drafts: readonly DraftRecord[]; now(): IsoDateTime }): CaseRegisterState => { throw new Error('not built yet'); };
