// The switch for the fixed Hindi lines (docs/hindi-translator-questions.md), read at build time like the other
// switches. Only the exact value 'on' turns it on, so a missing or misspelt value keeps today's papers unchanged.
export const readHindiLinesSetting = (
  env = import.meta.env as Record<string, string | undefined>,
) => ({ enabled: env.VITE_HINDI_LINES === 'on' });
