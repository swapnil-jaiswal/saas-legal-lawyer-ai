// Per-document margin writes to DraftMeta.marginsByDoc (one entry per document id, the old shared DraftMeta.margins
// stays as it is), serialized so two quick keystrokes never race each other or the
// autosave. Each write flushes the pending body edit first, then replaces the record against the versions it just
// read; a refused replaceIf is retried on the newest record, and a write that still cannot be stored answers false
// so the screen can say so instead of silently losing the typed margins.
import { bumpVersion } from '@arzi/core/drafts';
import type { DeviceId, DraftMeta, DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { MarginOverride } from '@arzi/core/margins';
import { withDocumentMargins } from '@arzi/core/margins';
import type { DraftStore } from '../contract';

export interface MarginWriterDeps {
  store: DraftStore;
  recordId(): string;
  flush(): Promise<boolean>;
  deviceId: DeviceId;
  now(): IsoDateTime;
  /** Called after a write lands, with the record as stored, so the tab's own save is known to the delete check. */
  onSaved?(record: DraftRecord): void;
}

export interface MarginWriteResult {
  /** True when the margins are stored (or the draft is gone), false when they could not be saved. */
  saved: boolean;
  /** The record as stored, so the screen can republish what landed; null when nothing was written. */
  record: DraftRecord | null;
}

export interface MarginWriter {
  /**
   * Resolves with `saved` true when the margins are stored (or the draft is gone) and the record that was written,
   * or `saved` false when they could not be saved. The record lets the caller republish the stored margins and put
   * the read raced by the flush's own version bump behind the write.
   */
  write(documentId: string, next: MarginOverride | null): Promise<MarginWriteResult>;
}

const ATTEMPTS = 3;
const FAILED: MarginWriteResult = { saved: false, record: null };
const GONE: MarginWriteResult = { saved: true, record: null };

export const createMarginWriter = (deps: MarginWriterDeps): MarginWriter => {
  let chain: Promise<void> = Promise.resolve();
  const writeOnce = async (documentId: string, next: MarginOverride | null): Promise<MarginWriteResult> => {
    try {
      if (!(await deps.flush())) return FAILED;
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        try {
          const id = deps.recordId();
          const fresh = await deps.store.get(id);
          // A deleted or missing draft is not a failed save: there is nothing left to write the margins to.
          if (fresh === null || fresh.meta.deleted) return GONE;
          // Only the margins of this document change; the other document keeps what it read before.
          const { margins: _margins, marginsByDoc: _byDoc, ...rest } = fresh.meta;
          const stored = withDocumentMargins({ margins: fresh.meta.margins, marginsByDoc: fresh.meta.marginsByDoc },
            documentId, next);
          const meta: DraftMeta = { ...rest, ...(stored.margins === undefined ? {} : { margins: stored.margins }),
            ...(stored.marginsByDoc === undefined ? {} : { marginsByDoc: stored.marginsByDoc }) };
          const nextRecord: DraftRecord = { ...fresh, meta: bumpVersion(meta, deps.deviceId, deps.now()) };
          if (await deps.store.replaceIf(id, { ...fresh.meta.versions }, nextRecord)) {
            deps.onSaved?.(nextRecord);
            return { saved: true, record: nextRecord };
          }
        } catch {
          // Try again on a fresh read; only a write that still fails after every attempt is reported.
        }
      }
      return FAILED;
    } catch {
      return FAILED;
    }
  };
  return {
    write(documentId, next) {
      const run = chain.then(() => writeOnce(documentId, next));
      chain = run.then(() => undefined, () => undefined);
      return run;
    },
  };
};
