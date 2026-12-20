// Per-document margin writes to DraftMeta.margins, serialized so two quick keystrokes never race each other or the
// autosave. Each write flushes the pending body edit first, then replaces the record against the versions it just
// read; a refused replaceIf is retried on the newest record, and a write that still cannot be stored answers false
// so the screen can say so instead of silently losing the typed margins.
import { bumpVersion } from '@arzi/core/drafts';
import type { DeviceId, DraftMeta, DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { MarginOverride } from '@arzi/core/margins';
import type { DraftStore } from '../contract';

export interface MarginWriterDeps {
  store: DraftStore;
  recordId(): string;
  flush(): Promise<boolean>;
  deviceId: DeviceId;
  now(): IsoDateTime;
}

export interface MarginWriter {
  /** Resolves true when the margins are stored (or the draft is gone), false when they could not be saved. */
  write(next: MarginOverride | null): Promise<boolean>;
}

const ATTEMPTS = 3;

export const createMarginWriter = (deps: MarginWriterDeps): MarginWriter => {
  let chain: Promise<void> = Promise.resolve();
  const writeOnce = async (next: MarginOverride | null): Promise<boolean> => {
    try {
      if (!(await deps.flush())) return false;
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        try {
          const id = deps.recordId();
          const fresh = await deps.store.get(id);
          // A deleted or missing draft is not a failed save: there is nothing left to write the margins to.
          if (fresh === null || fresh.meta.deleted) return true;
          const meta: DraftMeta = { ...fresh.meta };
          if (next === null) delete meta.margins;
          else meta.margins = { ...next };
          const nextRecord: DraftRecord = { ...fresh, meta: bumpVersion(meta, deps.deviceId, deps.now()) };
          if (await deps.store.replaceIf(id, { ...fresh.meta.versions }, nextRecord)) return true;
        } catch {
          // Try again on a fresh read; only a write that still fails after every attempt is reported.
        }
      }
      return false;
    } catch {
      return false;
    }
  };
  return {
    write(next) {
      const run = chain.then(() => writeOnce(next));
      chain = run.then(() => undefined, () => undefined);
      return run;
    },
  };
};
