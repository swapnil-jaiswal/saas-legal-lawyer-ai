// The switch of the case register, read at build time like selfCheckSetting.ts. Default off: 'on' turns it on for
// everybody, 'try' only in a trial browser, anything else stays off. Every part of the register reads this one answer.
import type { CaseRegisterSetting } from '../contractCaseRegister';
import { switchOn } from './trySwitch';

export const readCaseRegisterSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): CaseRegisterSetting => ({ enabled: switchOn(env.VITE_CASE_REGISTER) });
