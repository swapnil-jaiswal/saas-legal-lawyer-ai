// The switch for the new papers, read at build time like scansSetting.ts. Only the exact value 'on' (any case, spaces
// trimmed) turns it on, so a missing switch keeps the vakalatnama hidden.
export interface NewPapersSetting { enabled: boolean }

export const readNewPapersSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): NewPapersSetting => {
  const value = env.VITE_NEW_PAPERS ?? '';
  return { enabled: value.trim().toLowerCase() === 'on' };
};

// The four trial papers that can be offered on their own, without turning on the vakalatnama or any other new paper.
// VITE_READY_PAPERS names them, comma or space separated; 'on' names all four. A missing switch names none.
export const READY_PAPER_IDS = [
  'other_party_application',
  'interim_order_application',
  'writ_rejoinder_affidavit',
  'criminal_application',
] as const;
export interface ReadyPapersSetting { enabled: ReadonlySet<string> }

export const readReadyPapersSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ReadyPapersSetting => {
  const value = (env.VITE_READY_PAPERS ?? '').trim().toLowerCase();
  if (value === 'on') return { enabled: new Set<string>(READY_PAPER_IDS) };
  const known: ReadonlySet<string> = new Set<string>(READY_PAPER_IDS);
  const named = value.split(/[\s,]+/).filter((id) => known.has(id));
  return { enabled: new Set<string>(named) };
};
