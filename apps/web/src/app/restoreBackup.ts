// Restoring a backup, draft by draft. Another tab or a sync can write between the
// read and the write, so a refused write is read again and merged onto the fresh
// record. A draft whose conflict copy cannot be kept is left exactly as it was:
// half a restore must never cost the advocate the copy already on this device.
//
// A list that names one id twice with two different drafts is refused whole before a record is written, by the same
// rule and with the same error the file gets on the way in (duplicateDraftTitles in the core's backup.ts). The
// second draft would otherwise be read as an older save of the first and its text would never be written. Restoring
// a later save of the same draft listed twice is not that case: the merge brings the draft up to date.
import type { DeviceId, DraftRecord, IsoDateTime } from '@arzi/core/types';
import { duplicateDraftRefusal, duplicateDraftTitles, normalizeDraftForRestore, wasRestoredWithDefaultPaper } from '@arzi/core/backup';
import { bumpVersion } from '@arzi/core/drafts';
import type { MergeDraftsFn } from '@arzi/core/signatures';
import type { DraftStore } from '../contract';
import { editedKey } from '../sync/sync';

export interface RestoreOutcome {
  /** Drafts written to this device. */
  imported: number;
  /** Local edits kept as their own draft. */
  conflictCopies: number;
  /** Drafts left untouched because a write was refused or failed. */
  failed: number;
  /** Titles of the drafts written with the A4 default because the file had no paperSize for them. */
  defaultPaperTitles?: string[];
}

export interface RestoreDeps {
  store: DraftStore;
  merge: MergeDraftsFn;
  now(): IsoDateTime;
  newId(): string;
  /** This device, which records the save that brings a deleted draft back. */
  deviceId?: DeviceId;
  /** False once the screen has moved on to another account. */
  isCurrent(): boolean;
}

/** How often one draft is read again and merged before it waits for a later try. */
const MAX_WRITES = 3;

const versionKey = (versions: Record<string, number>): string =>
  Object.keys(versions)
    .sort()
    .map((device) => `${device}:${versions[device]}`)
    .join(',');

/** The two records hold the same saves and the same text: nothing to write. */
const sameRecord = (a: DraftRecord, b: DraftRecord): boolean =>
  versionKey(a.meta.versions) === versionKey(b.meta.versions) &&
  a.meta.title === b.meta.title &&
  a.meta.deleted === b.meta.deleted &&
  JSON.stringify(a.body) === JSON.stringify(b.body);

interface OneDraft {
  written: number;
  copies: number;
  failed: boolean;
}

const restoreOne = async (remote: DraftRecord, d: RestoreDeps): Promise<OneDraft> => {
  // Copies already kept for this draft, so a refused write is not retried into a
  // pile of identical copies. The key covers the body and every editable field (the
  // list sync.ts shares): a later save that changes only the note is a different copy
  // and is kept.
  const kept = new Set<string>();

  const giveUp = (): OneDraft => ({ written: 0, copies: kept.size, failed: true });
  const done = (written: number): OneDraft => ({ written, copies: kept.size, failed: false });

  for (let attempt = 0; attempt < MAX_WRITES; attempt += 1) {
    if (!d.isCurrent()) return giveUp();

    let local: DraftRecord | null;
    try {
      local = await d.store.get(remote.meta.id);
    } catch {
      return giveUp();
    }
    if (!d.isCurrent()) return giveUp();

    const merged = d.merge(local, remote, d.now(), d.newId);

    // The copy is stored first: if it cannot be kept, the local draft stays untouched.
    const copy = merged.conflictCopy;
    const key = copy === null ? null : editedKey(copy);
    if (copy !== null && key !== null && !kept.has(key)) {
      let stored: boolean;
      try {
        stored = await d.store.replaceIf(copy.meta.id, null, copy);
      } catch {
        return giveUp();
      }
      if (!stored) return giveUp();
      kept.add(key);
      // The copy is stored, but the account may have been left while it was written: the
      // merged record is not written to a store that is no longer the open account's.
      if (!d.isCurrent()) return giveUp();
    }

    let record = merged.record;
    if (record === null) return done(0);
    // The draft was deleted after the backup was made. The advocate asks for it back, so the draft of the file is
    // written as a new save on top of the deletion, which every other device then follows.
    if (local !== null && local.meta.deleted && record.meta.deleted && !remote.meta.deleted && d.deviceId !== undefined) {
      record = { ...remote, meta: bumpVersion({ ...remote.meta, versions: record.meta.versions }, d.deviceId, d.now()) };
    }
    if (local !== null && sameRecord(local, record)) return done(0);

    let written: boolean;
    try {
      written = await d.store.replaceIf(remote.meta.id, local === null ? null : { ...local.meta.versions }, record);
    } catch {
      return giveUp();
    }
    if (!d.isCurrent()) return giveUp();
    if (written) return done(1);
    // Another tab saved first: read the draft again and merge onto that copy.
  }

  return giveUp();
};

export const restoreBackup = async (drafts: DraftRecord[], d: RestoreDeps): Promise<RestoreOutcome> => {
  const outcome: RestoreOutcome = { imported: 0, conflictCopies: 0, failed: 0 };
  // A draft saved before paperSize was kept is restored on the workspace's A4 default. Copies are made before
  // validation and merging, so the records the caller handed in are never changed.
  const records = drafts.map((draft) => normalizeDraftForRestore(draft));

  // The file is checked for a repeated id on the way in, and a caller that hands records over already read gets the
  // same refusal here: nothing is written before it, so no half restore is left on the device.
  const duplicated = duplicateDraftTitles(records);
  if (duplicated !== null) throw duplicateDraftRefusal(duplicated);

  const defaultPaperTitles: string[] = [];
  for (const remote of records) {
    if (!d.isCurrent()) break;
    const gotDefaultPaper = wasRestoredWithDefaultPaper(remote);
    const one = await restoreOne(remote, d);
    outcome.imported += one.written;
    outcome.conflictCopies += one.copies;
    if (one.failed) outcome.failed += 1;
    if (gotDefaultPaper && one.written > 0 && !defaultPaperTitles.includes(remote.meta.title)) {
      defaultPaperTitles.push(remote.meta.title);
    }
  }
  if (defaultPaperTitles.length > 0) outcome.defaultPaperTitles = defaultPaperTitles;

  return outcome;
};
