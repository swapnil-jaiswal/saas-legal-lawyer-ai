// S2-4: the owner setting for "I checked this citation myself", read at build time like config.ts. Default on; only
// the exact value 'off' (any case, spaces trimmed) turns it off. Anything else, missing included, leaves it on.
import { switchOn } from './trySwitch';

export interface SelfCheckSetting { enabled: boolean }

const OFF = 'off';

export const readSelfCheckSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): SelfCheckSetting => {
  const value = (env.VITE_SELF_CHECK_CITATIONS ?? '').trim().toLowerCase();
  if (value === OFF) return { enabled: false };
  if (value === 'try') return { enabled: switchOn(value) };
  return { enabled: true };
};
