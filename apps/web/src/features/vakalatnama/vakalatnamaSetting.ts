// The switch for the new papers, read at build time like scansSetting.ts. Only the exact value 'on' (any case, spaces
// trimmed) turns it on, so a missing switch keeps the vakalatnama hidden.
export interface NewPapersSetting { enabled: boolean }

export const readNewPapersSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): NewPapersSetting => {
  const value = env.VITE_NEW_PAPERS ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};
