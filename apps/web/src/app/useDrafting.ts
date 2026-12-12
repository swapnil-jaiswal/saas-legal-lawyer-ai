// Drafting and extraction for one open draft: the model calls of the Sections and
// Questions tabs. Every call goes through the injected core functions; the workspace
// only supplies the inputs, holds the busy flag and the error, and writes the matter
// each result returns through the same autosave path as a typed change. /v1/me is
// refreshed after every call, because the relay counts drafts and spend.
import { useCallback, useRef, useState } from 'react';
import type { IsoDateTime } from '@arzi/core/types';
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import type {
  DraftingCore,
  DraftingDeps,
  ModelClient,
  RunExtract,
  RunSection,
} from '../contract';

const SECTION_FAILED = 'That section could not be drafted. Try again.';
const EXTRACT_FAILED = 'The facts could not be read out of the order and facts you entered. Try again.';

export interface DraftingOptions {
  matterId: string;
  matter: MatterBodyV1;
  template: CourtTemplate;
  runSectionFn: RunSection;
  runExtractFn: RunExtract;
  core: DraftingCore;
  client: ModelClient;
  deps: Pick<DraftingDeps, 'build' | 'now' | 'newId'>;
  /** The text of a stored passage, from the memory-only judgment cache. */
  passageText(authorityId: string, passageId: string): string | null;
  onMatter(next: MatterBodyV1): void;
  /** Runs after every call that reached the relay, so the usage meter is current. */
  refreshMe?(): void;
}

export interface Drafting {
  /** The section being drafted or revised, else null. */
  busy: ModelSectionId | null;
  extracting: boolean;
  error: string | null;
  generate(sectionId: ModelSectionId): Promise<void>;
  revise(sectionId: ModelSectionId, instruction: string): Promise<void>;
  extract(): Promise<void>;
  clearError(): void;
}

export const useDrafting = (o: DraftingOptions): Drafting => {
  const { matterId, matter, template, runSectionFn, runExtractFn, core, client, deps, passageText, onMatter, refreshMe } = o;

  const [busy, setBusy] = useState<ModelSectionId | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  // The matter the call reads is the newest one: a second call never drafts from a stale body.
  const latest = useRef(matter);
  latest.current = matter;

  const depsOf = useCallback(() => ({ client, core, build: deps.build, now: deps.now, newId: deps.newId }),
    [client, core, deps.build, deps.now, deps.newId]);

  const runSection = useCallback(
    async (sectionId: ModelSectionId, instruction: string | null): Promise<void> => {
      if (running.current) return;
      running.current = true;
      setBusy(sectionId);
      setError(null);
      let result;
      try {
        result = await runSectionFn(
          {
            matterId,
            matter: latest.current,
            sectionId,
            instruction,
            template,
            passageText,
          },
          depsOf(),
        );
      } catch {
        setError(SECTION_FAILED);
        setBusy(null);
        running.current = false;
        return;
      }
      refreshMe?.();
      if (result.ok) {
        latest.current = result.matter;
        onMatter(result.matter);
      } else {
        setError(result.message === '' ? SECTION_FAILED : result.message);
      }
      setBusy(null);
      running.current = false;
    },
    [runSectionFn, matterId, template, passageText, depsOf, onMatter, refreshMe],
  );

  const generate = useCallback((sectionId: ModelSectionId): Promise<void> => runSection(sectionId, null),
    [runSection]);

  const revise = useCallback((sectionId: ModelSectionId, instruction: string): Promise<void> =>
    runSection(sectionId, instruction), [runSection]);

  const extract = useCallback(async (): Promise<void> => {
    if (running.current) return;
    running.current = true;
    setExtracting(true);
    setError(null);
    let result;
    try {
      result = await runExtractFn({ matterId, matter: latest.current }, depsOf());
    } catch {
      setError(EXTRACT_FAILED);
      setExtracting(false);
      running.current = false;
      return;
    }
    refreshMe?.();
    if (result.ok) {
      latest.current = result.matter;
      onMatter(result.matter);
    } else {
      setError(result.message === '' ? EXTRACT_FAILED : result.message);
    }
    setExtracting(false);
    running.current = false;
  }, [runExtractFn, matterId, depsOf, onMatter, refreshMe]);

  const clearError = useCallback((): void => setError(null), []);

  return { busy, extracting, error, generate, revise, extract, clearError };
};

export type { IsoDateTime };
