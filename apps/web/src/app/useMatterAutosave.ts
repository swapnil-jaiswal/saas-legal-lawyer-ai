// Autosave for one open draft. Edits are debounced (about one second of quiet, at
// most about five seconds between writes) and written with replaceIf against the
// versions of `base`, the record this editor last loaded or last wrote itself. On a
// refused save the three-body rule of the contract decides what happens:
//   edited equals base or fresh  -> adopt the fresh record, no copy
//   fresh body equals base body  -> write edited onto the fresh versions, no copy
//   otherwise                    -> exactly one conflict copy of edited, continue on fresh
// So a divergence makes at most one copy, never one per keystroke, and typed text is
// never dropped. Flush runs on blur, on tab hide, on unload and when the workspace
// leaves.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceId, DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { bumpVersion } from '@arzi/core/drafts';
import type { DraftStore } from '../contract';
import { bodyOf, matterOf, sameBody } from './matterBody';

/** Fresh's body with the keys that this editor changed (edited against base) put back on top. */
const rebaseOnto = (fresh: Record<string, unknown>, base: Record<string, unknown>,
  edited: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = { ...fresh };
  for (const key of Object.keys(edited)) {
    if (sameBody(edited[key], base[key])) continue;
    out[key] = edited[key];
  }
  return out;
};

const IDLE_MS = 1000;
const MAX_MS = 5000;

export const AUTOSAVE_FAILED = 'Your change was not saved. Your draft is as it was before. Try again.';
const DRAFT_GONE = 'This draft is no longer on this device. It may have been deleted elsewhere.';

export interface AutosaveOptions {
  store: DraftStore;
  deviceId: DeviceId;
  draftId: string;
  /** The record as the store returned it when the workspace opened. */
  initial: DraftRecord;
  now(): IsoDateTime;
  newId(): string;
  /** Called after every successful write with the record now stored. */
  onSaved?(record: DraftRecord): void;
}

export interface Autosave {
  matter: MatterBodyV1;
  /** True while a write is queued or running. */
  saving: boolean;
  /** Why the last write did not work, else null. */
  notice: string | null;
  /** The id of a conflict copy this session made, else null. */
  conflictCopyId: string | null;
  edit(next: MatterBodyV1): void;
  editWith(change: (current: MatterBodyV1) => MatterBodyV1): void;
  /** Writes any pending change now and resolves when it is written. */
  flush(): Promise<void>;
  /** Reads the stored record again and takes it as the new base. */
  reload(): Promise<void>;
  dismissNotice(): void;
}

export const useMatterAutosave = (o: AutosaveOptions): Autosave => {
  const { store, deviceId, draftId, initial, now, newId, onSaved } = o;

  const [matter, setMatter] = useState<MatterBodyV1>(() => matterOf(initial.body));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictCopyId, setConflictCopyId] = useState<string | null>(null);

  const baseRef = useRef<DraftRecord>(initial);
  const matterRef = useRef<MatterBodyV1>(matter);
  const pendingRef = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Writes run one after another: a flush never overlaps the write before it.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const clearTimers = useCallback((): void => {
    if (idleTimer.current !== null) {
      clearTimeout(idleTimer.current);
      idleTimer.current = null;
    }
    if (maxTimer.current !== null) {
      clearTimeout(maxTimer.current);
      maxTimer.current = null;
    }
  }, []);

  const adopt = useCallback((record: DraftRecord): void => {
    baseRef.current = record;
    const next = matterOf(record.body);
    matterRef.current = next;
    setMatter(next);
    onSaved?.(record);
  }, [onSaved]);

  const write = useCallback(async (): Promise<void> => {
    if (!pendingRef.current) return;
    pendingRef.current = false;
    setSaving(true);

    const edited = matterRef.current;
    const editedBody = bodyOf(edited);
    const base = baseRef.current;
    // A change back to what is already stored needs no write.
    if (sameBody(editedBody, base.body)) {
      setSaving(false);
      return;
    }

    const next: DraftRecord = { ...base, meta: bumpVersion(base.meta, deviceId, now()), body: editedBody };
    let written: boolean;
    try {
      written = await store.replaceIf(draftId, { ...base.meta.versions }, next);
    } catch {
      setNotice(AUTOSAVE_FAILED);
      setSaving(false);
      return;
    }

    if (written) {
      // The written record is the new base, so this editor's own later saves never refuse each other.
      baseRef.current = next;
      setNotice(null);
      setSaving(false);
      onSaved?.(baseRef.current);
      return;
    }

    // Refused: someone else wrote first. Read the fresh record and apply the three-body rule.
    let fresh: DraftRecord | null;
    try {
      fresh = await store.get(draftId);
    } catch {
      setNotice(AUTOSAVE_FAILED);
      setSaving(false);
      return;
    }
    if (fresh === null) {
      setNotice(DRAFT_GONE);
      setSaving(false);
      return;
    }

    if (sameBody(editedBody, base.body) || sameBody(editedBody, fresh.body)) {
      adopt(fresh);
      pendingRef.current = false;
      setNotice(null);
      setSaving(false);
      return;
    }

    if (sameBody(fresh.body, base.body)) {
      // Only the meta or the versions moved: the edit is still current, so it is rebased, no copy.
      const rebased = { ...fresh, meta: bumpVersion(fresh.meta, deviceId, now()), body: editedBody };
      let rebasedWritten = false;
      try {
        rebasedWritten = await store.replaceIf(draftId, { ...fresh.meta.versions }, rebased);
      } catch {
        // Treated like a refusal: the copy below keeps the typed text either way.
      }
      if (rebasedWritten) {
        adopt(rebased);
        setNotice(null);
        setSaving(false);
        return;
      }
      // Fresh moved again in between: read it once more before deciding.
      try {
        const again = await store.get(draftId);
        if (again !== null && sameBody(editedBody, again.body)) {
          adopt(again);
          setNotice(null);
          setSaving(false);
          return;
        }
        if (again !== null) fresh = again;
      } catch {
        // The copy below keeps the typed text either way.
      }
    }

    // A true difference: exactly one conflict copy of edited, and the editor goes on with fresh.
    const at = now();
    const copyId = newId();
    const copy: DraftRecord = {
      schemaVersion: 1,
      meta: {
        ...fresh.meta,
        id: copyId,
        title: `${fresh.meta.title} (conflict copy)`,
        versions: { [copyId]: 1 },
        revision: 1,
        createdAt: at,
        updatedAt: at,
        deleted: false,
      },
      body: editedBody,
    };
    try {
      await store.put(copy);
    } catch {
      setNotice(AUTOSAVE_FAILED);
      setSaving(false);
      return;
    }

    // The editor goes on with fresh: its body, plus the keys this editor changed, so the typed
    // text is kept and fresh's own changes are not written over.
    const kept = rebaseOnto(fresh.body, base.body, editedBody);
    const nextMatter = matterOf(kept);
    matterRef.current = nextMatter;
    setMatter(nextMatter);
    baseRef.current = fresh;
    onSaved?.(fresh);
    setConflictCopyId(copyId);
    setNotice(null);
    setSaving(false);
  }, [store, draftId, deviceId, now, newId, onSaved, adopt]);

  const flush = useCallback((): Promise<void> => {
    clearTimers();
    queue.current = queue.current.then(write, write);
    return queue.current;
  }, [clearTimers, write]);

  const schedule = useCallback((): void => {
    if (idleTimer.current !== null) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      idleTimer.current = null;
      void flush();
    }, IDLE_MS);
    if (maxTimer.current === null) {
      maxTimer.current = setTimeout(() => {
        maxTimer.current = null;
        void flush();
      }, MAX_MS);
    }
  }, [flush]);

  const edit = useCallback((next: MatterBodyV1): void => {
    matterRef.current = next;
    setMatter(next);
    pendingRef.current = true;
    schedule();
  }, [schedule]);

  const editWith = useCallback((change: (current: MatterBodyV1) => MatterBodyV1): void => {
    edit(change(matterRef.current));
  }, [edit]);

  const reload = useCallback(async (): Promise<void> => {
    // Pending text is written first, so a reload never drops it.
    await flush();
    try {
      const record = await store.get(draftId);
      if (record !== null) adopt(record);
    } catch {
      setNotice(AUTOSAVE_FAILED);
    }
  }, [flush, store, draftId, adopt]);

  // Flush on blur, on tab hide, on unload and when the workspace leaves.
  useEffect(() => {
    const writeNow = (): void => {
      void flush();
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') writeNow();
    };
    // Capture, because a field's blur does not bubble: leaving any edited field flushes.
    window.addEventListener('blur', writeNow, true);
    window.addEventListener('beforeunload', writeNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', writeNow, true);
      window.removeEventListener('beforeunload', writeNow);
      document.removeEventListener('visibilitychange', onVisibility);
      void flush();
    };
  }, [flush]);

  useEffect(() => clearTimers, [clearTimers]);

  const dismissNotice = useCallback((): void => setNotice(null), []);

  return { matter, saving, notice, conflictCopyId, edit, editWith, flush, reload, dismissNotice };
};
