// The switch for the client question list, read at build time like selfCheckSetting.ts. Only the exact value 'on' (any case,
// spaces trimmed) turns it on, so a missing switch keeps the list hidden.
export interface ClientQuestionsSetting { enabled: boolean }

export const readClientQuestionsSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ClientQuestionsSetting => {
  const value = env.VITE_CLIENT_QUESTIONS ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};
