// S-7 THE ADVOCATE'S SWITCH. Contract: ../contractReferencePapers.ts.
import type { PapersSwitchFromMe, PapersSwitchOn } from '../contractReferencePapers'

/** The last finished /v1/me answer for this account. On only for an ok answer whose referencePapers is exactly true. */
export const papersSwitchFromMe: PapersSwitchFromMe = (sub, result) => ({
  sub,
  on: result.ok && result.data.referencePapers === true,
})

/** True only while the known answer is for the signed-in account and said exactly true. */
export const papersSwitchOn: PapersSwitchOn = (known, sub) =>
  known !== null && sub !== null && known.sub === sub && known.on === true
