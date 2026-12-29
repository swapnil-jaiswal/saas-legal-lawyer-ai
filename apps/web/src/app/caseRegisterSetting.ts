// The switch of the case register, read at build time like selfCheckSetting.ts. Default off: only the exact value 'on'
// (any case, spaces trimmed) turns it on. Anything else, missing included, leaves it off.
import type { CaseRegisterSetting } from '../contractCaseRegister';
import { switchOn } from './trySwitch';

export const readCaseRegisterSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): CaseRegisterSetting => ({ enabled: switchOn(env.VITE_CASE_REGISTER) });
