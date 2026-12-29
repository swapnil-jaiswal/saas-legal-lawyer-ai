// The switch for "Dates under section 138", read at build time like scansSetting.ts. Only the exact value 'on'
// (any case, spaces trimmed) turns it on, so a missing switch keeps the box hidden.
import { switchOn } from '../../app/trySwitch';

export interface ChequeDatesSetting { enabled: boolean }

export const readChequeDatesSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ChequeDatesSetting => ({ enabled: switchOn(env.VITE_CHEQUE_DATES) });
