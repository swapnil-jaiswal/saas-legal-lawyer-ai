// S-1 LEDGER STEP: the reference papers switch of one advocate. Contract: signaturesAdminLater.ts. Not built yet.
import { notBuilt } from '@arzi/core/referencePapers/contract'
import type { AccountId } from './signatures'
import type { ApplySetPapers, PapersActKeys, ReadPapersOn } from './signaturesAdminLater'

export const papersOnKey = (account: AccountId): string => `papersOn:${account}`
export const readPapersOn: ReadPapersOn = () => notBuilt('S-1')
export const papersActKeys: PapersActKeys = () => notBuilt('S-1')
export const applySetPapers: ApplySetPapers = () => notBuilt('S-1')
