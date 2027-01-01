// The switch for "Draft all", read at build time like chequeDatesSetting.ts. Only the exact value 'on' (any case,
// spaces trimmed) turns it on, so a missing switch keeps the button and its panel hidden.
import { switchOn } from '../../app/trySwitch';

export interface DraftAllSetting { enabled: boolean }

export const readDraftAllSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): DraftAllSetting => ({ enabled: switchOn(env.VITE_DRAFT_ALL) });
