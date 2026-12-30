// The switch for the petition verification built by rule (C1), read at build time like selfCheckSetting.ts. Only
// the exact value 'on' (any case, spaces trimmed) turns it on, so a missing switch keeps the model as before.
import { switchOn } from '../../app/trySwitch';

export interface VerificationRuleSetting { enabled: boolean }

export const readVerificationRuleSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): VerificationRuleSetting => ({ enabled: switchOn(env.VITE_VERIFICATION_RULE) });
