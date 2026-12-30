// Piece C2: the switch for change-only revisions, read at build time like the other switches. Only the exact value
// 'on' (or 'try' in a browser that asked for the trial) turns it on, so a missing switch keeps the old whole-section
// revision. A draft without paperLayout 2 is an OLD draft and keeps the old request whatever the switch says.
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { switchOn } from './trySwitch';

export interface SectionChangesSetting { enabled: boolean }

export const readSectionChangesSetting = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): SectionChangesSetting => ({ enabled: switchOn(env.VITE_SECTION_CHANGES) });

/** True only in a NEW draft (paperLayout 2) while the switch is on. */
export const usesSectionChanges = (
  matter: { paperLayout?: unknown },
  env?: Record<string, string | undefined>,
): boolean => readSectionChangesSetting(env).enabled && isNewPaperLayout(matter);

/** Marks a revision of a NEW draft for version 2 after either request builder; any other request is as it was. */
export const applySectionChangeVersion = <T extends { task: string }>(
  request: T,
  matter: { paperLayout?: unknown },
  env?: Record<string, string | undefined>,
): T & { reviseVersion?: 2 } =>
  request.task === 'revise_section' && usesSectionChanges(matter, env)
    ? { ...request, reviseVersion: 2 as const }
    : request;
