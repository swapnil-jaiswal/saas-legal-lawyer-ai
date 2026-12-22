// The switch for the check of the final Word file, read at build time like selfCheckSetting.ts. Only the exact value 'on' (any case,
// spaces trimmed) turns it on, so a missing switch keeps the check hidden.
export interface FinalWordSetting { enabled: boolean }

export const readFinalWordSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): FinalWordSetting => {
  const value = env.VITE_FINAL_WORD_CHECK ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};
