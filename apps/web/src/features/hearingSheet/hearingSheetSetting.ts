// The switch for the hearing sheet, read at build time like selfCheckSetting.ts. Only the exact value 'on' (any case,
// spaces trimmed) turns it on, so a missing switch keeps the sheet hidden.
import { switchOn } from '../../app/trySwitch';

export interface HearingSheetSetting { enabled: boolean }

export const readHearingSheetSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): HearingSheetSetting => ({ enabled: switchOn(env.VITE_HEARING_SHEET) });
