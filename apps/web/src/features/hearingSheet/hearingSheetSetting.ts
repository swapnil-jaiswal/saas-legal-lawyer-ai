// The switch for the hearing sheet, read at build time like selfCheckSetting.ts. Only the exact value 'on' (any case,
// spaces trimmed) turns it on, so a missing switch keeps the sheet hidden.
export interface HearingSheetSetting { enabled: boolean }

export const readHearingSheetSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): HearingSheetSetting => {
  const value = env.VITE_HEARING_SHEET ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};
