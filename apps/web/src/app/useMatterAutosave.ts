// Autosave for one open draft. Edits are debounced (about one second of quiet, at most about five seconds between
// writes) and written with replaceIf against the versions of `base`, the record this editor last loaded or last
// wrote itself. On a refused save the three-body rule of the contract decides what happens, with the body ON SCREEN
// at the moment of the decision as `edited`:
//   screen equals base or fresh  -> adopt the fresh record, no copy
//   fresh body equals base body  -> write screen on the fresh versions, no copy
//   otherwise                    -> exactly one conflict copy of screen, then screen rebased onto fresh is written
// So a divergence makes at most one copy per divergence, never one per keystroke, and typed text is never dropped.
//
// Every wait inside a save (replaceIf, the re-read, the copy's put, the re-read of a reload) is followed by a check
// of the edit generation: when the advocate typed meanwhile, the body on screen is newer than the one being saved,
// so the older body is never written to the screen; the newer one is rebased onto what was stored and stays pending,
// and the save loop writes it before it returns.
//
// flush() answers true only when the newest text is stored and false when it is not. A rejected or refused write
// stays pending and is tried again at the next edit, at the next flush and after a short wait.
//
// An unreadable stored body (a newer version, a wrong shape) is never opened as a blank form and never written over:
// the hook reports `unreadable`, edit() does nothing, and the stored record is left byte for byte as it is.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceId, DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { bumpVersion } from '@arzi/core/drafts';
import type { DraftStore } from '../contract';
import { bodyOf, matterOf, readMatter, sameBody, sortedJson } from './matterBody';
import { planRefusedSave, rebaseOnto } from './autosavePlan';

const IDLE_MS = 1000;
const MAX_MS = 5000;
const RETRY_MS = 2000;
// A save that keeps being refused makes at most one copy per divergence, so it settles in a round or two. The
// bound is only a stop for a store that answers nonsense; the text stays pending and the next flush tries again.
const MAX_ROUNDS = 6;

export const AUTOSAVE_FAILED = 'Your change was not saved. Your draft is as it was before. Try again.';
export const AUTOSAVE_UNREADABLE = 'This draft was saved by a newer version of the app, so it cannot be opened here. '
  + 'It has not been changed.';
const DRAFT_GONE = 'This draft is no longer on this device. It may have been deleted elsewhere.';

export interface AutosaveOptions {
  store: DraftStore;
  deviceId: DeviceId;
  draftId: string;
  /** The record as the store returned it when the workspace opened. */
  initial: DraftRecord;
  now(): IsoDateTime;
  newId(): string;
  /** How long to wait before a rejected or refused write is tried again by itself. */
  retryMs?: number;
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
  /** True when the stored body cannot be read here: nothing may be edited and nothing may be written over it. */
  unreadable: boolean;
  edit(next: MatterBodyV1): void;
  editWith(change: (current: MatterBodyV1) => MatterBodyV1): void;
  /**
   * Writes any pending change now. Resolves true only when the newest text is stored, false when it is not; a false
   * answer leaves the text pending, so the workspace can keep itself open and offer another try.
   */
  flush(): Promise<boolean>;
  /** Reads the stored record again and takes it as the new base. */
  reload(): Promise<void>;
  dismissNotice(): void;
}

export const useMatterAutosave = (o: AutosaveOptions): Autosave => {
  const { store, deviceId, draftId, initial, now, newId, onSaved, retryMs = RETRY_MS } = o;

  // The stored body is read once, as the workspace opens. An unreadable one is reported, never opened blank.
  const [opened] = useState(() => readMatter(initial.body));
  const [matter, setMatter] = useState<MatterBodyV1>(() => (opened.ok ? opened.matter : emptyMatter()));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictCopyId, setConflictCopyId] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(!opened.ok);

  const baseRef = useRef<DraftRecord>(initial);
  const matterRef = useRef<MatterBodyV1>(matter);
  /** Advances on every edit, so a save that waited can tell whether the body on screen moved on. */
  const genRef = useRef(0);
  const pendingRef = useRef(false);
  const unreadableRef = useRef(!opened.ok);
  /** The body already written as a conflict copy, so one divergence never makes two copies. */
  const copiedRef = useRef<string | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Writes run one after another: a flush never overlaps the write before it.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const clearTimers = useCallback((): void => {
    for (const timer of [idleTimer, maxTimer, retryTimer]) {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    }
  }, []);

  const adopt = useCallback((record: DraftRecord): void => {
    baseRef.current = record;
    const next = matterOf(record.body);
    matterRef.current = next;
    setMatter(next);
    onSaved?.(record);
  }, [onSaved]);

  const write = useCallback(async (): Promise<boolean> => {
    // An unreadable draft cannot be typed into, so there is nothing to store. Nothing is ever written over it.
    if (unreadableRef.current) return !pendingRef.current;
    setSaving(true);
    let rounds = 0;
    try {
      while (pendingRef.current) {
        if (unreadableRef.current) return false;
        if (rounds >= MAX_ROUNDS) {
          setNotice(AUTOSAVE_FAILED);
          return false;
        }
        rounds += 1;

        const gen = genRef.current;
        const snapshot = bodyOf(matterRef.current);
        const base = baseRef.current;
        pendingRef.current = false;
        // A change back to what is already stored needs no write.
        if (sameBody(snapshot, base.body)) continue;

        const next: DraftRecord = { ...base, meta: bumpVersion(base.meta, deviceId, now()), body: snapshot };
        let written: boolean;
        try {
          written = await store.replaceIf(draftId, { ...base.meta.versions }, next);
        } catch {
          setNotice(AUTOSAVE_FAILED);
          pendingRef.current = true;
          return false;
        }

        if (written) {
          // The written record is the new base, so this editor's own later saves never refuse each other.
          baseRef.current = next;
          setNotice(null);
          onSaved?.(next);
          // Typed while the write waited: that text is newer than what was stored. It stays on screen and the
          // loop writes it next, so the older snapshot never reaches the screen.
          if (genRef.current !== gen) pendingRef.current = true;
          continue;
        }

        // Refused: someone else wrote first. Read the fresh record and apply the three-body rule to the newest body.
        let fresh: DraftRecord | null;
        try {
          fresh = await store.get(draftId);
        } catch {
          setNotice(AUTOSAVE_FAILED);
          pendingRef.current = true;
          return false;
        }
        if (fresh === null) {
          setNotice(DRAFT_GONE);
          return false;
        }
        if (!readMatter(fresh.body).ok) {
          // A body this build cannot read was stored elsewhere. It is left exactly as it is and the form closes
          // to editing, rather than being replaced by this editor's older body.
          unreadableRef.current = true;
          setUnreadable(true);
          setNotice(AUTOSAVE_UNREADABLE);
          return false;
        }

        const plan = planRefusedSave({ base, fresh, screen: bodyOf(matterRef.current) });
        if (plan.action === 'adopt') {
          adopt(fresh);
          setNotice(null);
          pendingRef.current = false;
          continue;
        }
        if (plan.action === 'rebase') {
          // Only the meta or the versions moved: the body on screen is still current, so it is written again on
          // fresh's versions. One more round, no copy.
          baseRef.current = fresh;
          pendingRef.current = true;
          continue;
        }

        // A true difference: exactly one conflict copy of the body on screen, and the editor goes on with fresh.
        const copyBody = bodyOf(matterRef.current);
        const copyJson = sortedJson(copyBody);
        if (copiedRef.current !== copyJson) {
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
            body: copyBody,
          };
          try {
            await store.put(copy);
          } catch {
            setNotice(AUTOSAVE_FAILED);
            pendingRef.current = true;
            return false;
          }
          copiedRef.current = copyJson;
          setConflictCopyId(copyId);
        }

        // The editor goes on with fresh: its body, plus the keys this editor changed, so the typed text is kept and
        // fresh's own changes are not written over. That body is stored on the next round, so the rebased text
        // reaches the main record without another keystroke.
        baseRef.current = fresh;
        const rebased = rebaseOnto(fresh.body, base.body, bodyOf(matterRef.current));
        const nextMatter = matterOf(rebased);
        matterRef.current = nextMatter;
        setMatter(nextMatter);
        setNotice(null);
        onSaved?.(fresh);
        pendingRef.current = true;
      }
      return !pendingRef.current;
    } finally {
      setSaving(false);
    }
  }, [store, draftId, deviceId, now, newId, onSaved, adopt]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimers();
    const run = queue.current.then(() => write());
    queue.current = run.then(() => undefined, () => undefined);
    return run.then((stored) => {
      // A rejected or refused write stays pending, and is tried again by itself after a short wait. An unreadable
      // draft has nothing to retry.
      if (!stored && !unreadableRef.current && pendingRef.current && retryTimer.current === null) {
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          void flush();
        }, retryMs);
      }
      return stored;
    });
  }, [clearTimers, write, retryMs]);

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
    // An unreadable draft is not changed, so it is never written over.
    if (unreadableRef.current) return;
    matterRef.current = next;
    genRef.current += 1;
    setMatter(next);
    pendingRef.current = true;
    schedule();
  }, [schedule]);

  const editWith = useCallback((change: (current: MatterBodyV1) => MatterBodyV1): void => {
    edit(change(matterRef.current));
  }, [edit]);

  const reload = useCallback(async (): Promise<void> => {
    // Pending text is written first, so a reload never drops it.
    const gen = genRef.current;
    const before = baseRef.current;
    await flush();
    let record: DraftRecord | null;
    try {
      record = await store.get(draftId);
    } catch {
      setNotice(AUTOSAVE_FAILED);
      return;
    }
    if (record === null) return;
    if (!readMatter(record.body).ok) {
      unreadableRef.current = true;
      setUnreadable(true);
      setNotice(AUTOSAVE_UNREADABLE);
      return;
    }
    if (genRef.current !== gen) {
      // Typed while the re-read waited: the newer body stays on screen, rebased onto the record just read.
      baseRef.current = record;
      matterRef.current = matterOf(rebaseOnto(record.body, before.body, bodyOf(matterRef.current)));
      setMatter(matterRef.current);
      pendingRef.current = true;
      schedule();
      return;
    }
    adopt(record);
  }, [flush, store, draftId, adopt, schedule]);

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

  return { matter, saving, notice, conflictCopyId, unreadable, edit, editWith, flush, reload, dismissNotice };
};
