// P1-3 SWITCH. Contract: ../contractReferencePapers.ts. Read at build time, like the other owner settings. Only the exact
// value 'on' (any case, spaces trimmed) turns it on, so a missing or misspelt value keeps today's behaviour.
import type { ReadReferencePapersSetting } from '../contractReferencePapers'
import { switchOn } from './trySwitch'

export const readReferencePapersSetting: ReadReferencePapersSetting = (
  env = import.meta.env as Record<string, string | undefined>,
) => ({ enabled: switchOn(env.VITE_REFERENCE_PAPERS) })
