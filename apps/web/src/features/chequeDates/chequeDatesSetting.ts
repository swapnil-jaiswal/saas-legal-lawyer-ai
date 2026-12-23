// The switch for "Dates under section 138", read at build time like scansSetting.ts. Only the exact value 'on'
// (any case, spaces trimmed) turns it on, so a missing switch keeps the box hidden.
export interface ChequeDatesSetting { enabled: boolean }

export const readChequeDatesSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ChequeDatesSetting => {
  const value = env.VITE_CHEQUE_DATES ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};
