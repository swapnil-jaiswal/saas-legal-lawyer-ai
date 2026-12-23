// The switch for "Prepare scans for filing", read at build time like hearingSheetSetting.ts. Only the exact value 'on'
// (any case, spaces trimmed) turns it on, so a missing switch keeps the tool hidden.
export interface ScansSetting { enabled: boolean }

export const readScansSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ScansSetting => {
  const value = env.VITE_COURT_SCANS ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};
