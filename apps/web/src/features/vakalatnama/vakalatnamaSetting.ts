// The switch for the new papers, read at build time like scansSetting.ts. Only the exact value 'on' (any case, spaces
// trimmed) turns it on, so a missing switch keeps the vakalatnama hidden.
import { switchOn, trialOn } from '../../app/trySwitch';

export interface NewPapersSetting { enabled: boolean }

export const readNewPapersSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): NewPapersSetting => ({ enabled: switchOn(env.VITE_NEW_PAPERS) });

// The four trial papers that can be offered on their own, without turning on the vakalatnama or any other new paper.
// VITE_READY_PAPERS names them, comma or space separated; 'on' names all four. A missing switch names none.
export const READY_PAPER_IDS = [
  'other_party_application',
  'interim_order_application',
  'writ_rejoinder_affidavit',
  'criminal_application',
] as const;
export interface ReadyPapersSetting { enabled: ReadonlySet<string> }
const PAPER_NAMES: ReadonlySet<string> = new Set<string>([...READY_PAPER_IDS, 'vakalatnama']);
const namedPapers = (value: string): Set<string> =>
  new Set<string>(value.split(/[\s,]+/).filter((id) => PAPER_NAMES.has(id)));

export const readReadyPapersSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ReadyPapersSetting => {
  const value = (env.VITE_READY_PAPERS ?? '').trim().toLowerCase();
  if (value === 'on' || value === 'try') {
    return { enabled: switchOn(value) ? new Set<string>(READY_PAPER_IDS) : new Set<string>() };
  }
  return { enabled: namedPapers(value) };
};

// The same list form for a trial browser only: VITE_TRY_PAPERS adds its papers only while the trial mark is set.
// The vakalatnama may stand in either list, and brings no other new paper with it.
export const readTryPapersSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ReadyPapersSetting => {
  const value = (env.VITE_TRY_PAPERS ?? '').trim().toLowerCase();
  if (value === 'on' || value === 'try') {
    return { enabled: trialOn() ? new Set<string>(READY_PAPER_IDS) : new Set<string>() };
  }
  if (!trialOn()) return { enabled: new Set<string>() };
  return { enabled: namedPapers(value) };
};
