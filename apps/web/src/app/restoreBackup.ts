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
import { DEFAULT_RESTORE_PAPER_SIZE, badStoredDate, duplicateDraftRefusal, duplicateDraftTitles, normalizeDraftForRestore, wasRestoredWithClearedDate, wasRestoredWithDefaultPaper } from '@arzi/core/backup';
import { bumpVersion, clearBadDraftDates } from '@arzi/core/drafts';
import type { MergeDraftsFn } from '@arzi/core/signatures';
import type { DraftStore } from '../contract';
import { editedKey, withoutRestoredAt } from '../sync/sync';

export interface RestoreOutcome {
  /** Drafts written to this device. */
  imported: number;
  /** Local edits kept as their own draft. */
  conflictCopies: number;
  /** Drafts left untouched because a write was refused or failed. */
  failed: number;
  /** Titles of the drafts written with the A4 default because the file had no paperSize for them. */
  defaultPaperTitles?: string[];
  /** Titles of the drafts whose dueDate or nextDate was cleared because the file held no real date there. */
  clearedDateTitles?: string[];
  /** Titles of the live drafts on this device that a later deletion in the backup removed. One entry per draft. */
  removedTitles?: string[];
  /** Deleted drafts in the backup that were written to this device as tombstones. Not shown on screen. */
  deletedStored?: number;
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
  a.meta.paperSize === b.meta.paperSize &&
  JSON.stringify(a.body) === JSON.stringify(b.body);

interface OneDraft {
  written: number;
  copies: number;
  failed: boolean;
  /** The written record got the A4 default because neither side had a paper size. */
  defaultedPaper: boolean;
  /** The draft came in with a bad date that was cleared on the way in. */
  clearedDate: boolean;
  /** The written record deletes a draft that was live on this device when it was read. */
  removedTitle?: string;
  /** The written record is a deletion tombstone stored on a device that did not have that draft. */
  tombstone?: boolean;
}

// A copy of a draft with the A4 default, used only when neither the backup nor the device has a size.
const withDefaultPaper = (draft: DraftRecord): DraftRecord => ({
  ...draft,
  meta: { ...draft.meta, paperSize: DEFAULT_RESTORE_PAPER_SIZE },
});

const restoreOne = async (remote: DraftRecord, restoreAt: IsoDateTime, d: RestoreDeps): Promise<OneDraft> => {
  // Copies already kept for this draft, so a refused write is not retried into a
  // pile of identical copies. The key covers the body and every editable field (the
  // list sync.ts shares): a later save that changes only the note is a different copy
  // and is kept.
  const kept = new Set<string>();
  // The backup said nothing about the paper size: decrypt or normalising filled the A4 default, but the device's
  // own size must win when it has one.
  const remoteDefaulted = wasRestoredWithDefaultPaper(remote);
  const remoteClearedDate = wasRestoredWithClearedDate(remote);

  const giveUp = (): OneDraft => ({ written: 0, copies: kept.size, failed: true, defaultedPaper: false, clearedDate: false });
  const done = (written: number, defaultedPaper: boolean, localBadDate: boolean): OneDraft => ({
    written, copies: kept.size, failed: false, defaultedPaper: defaultedPaper && written > 0,
    clearedDate: (remoteClearedDate || localBadDate) && written > 0,
  });

  for (let attempt = 0; attempt < MAX_WRITES; attempt += 1) {
    if (!d.isCurrent()) return giveUp();

    let storedLocal: DraftRecord | null;
    try {
      storedLocal = await d.store.get(remote.meta.id);
    } catch {
      return giveUp();
    }
    if (!d.isCurrent()) return giveUp();
    // A restore marker already on the device is local-only: the merge sees the ordinary record and keeps the marker
    // only when it writes the draft again, so importing the same file twice changes nothing.
    const stored = storedLocal === null ? null : withoutRestoredAt(storedLocal);
    const localMark = storedLocal === null ? undefined : storedLocal.meta.restoredAt;
    // A saved date that is not a stored date is cleared on both sides before the merge: a bad date already on this
    // device is repaired with the rest, never kept as the winner or copied into a conflict copy.
    const localBadDate = stored !== null && (badStoredDate(stored.meta.dueDate) || badStoredDate(stored.meta.nextDate));
    const local = stored === null ? null : clearBadDraftDates(stored);

    // Fill a missing size from the copy that has one, before merging. The device size wins when the backup says
    // nothing; a size the backup states keeps its usual merge rule. Only neither side having one gets A4.
    let localForMerge = local;
    let remoteForMerge = remote;
    let defaultedPaper = false;
    const localSize = local?.meta.paperSize;
    if (remoteDefaulted) {
      if (local !== null && localSize !== undefined) {
        remoteForMerge = { ...remote, meta: { ...remote.meta, paperSize: localSize } };
      } else {
        defaultedPaper = true;
        if (local !== null) localForMerge = withDefaultPaper(local);
      }
    } else if (local !== null && localSize === undefined) {
      localForMerge = { ...local, meta: { ...local.meta, paperSize: remote.meta.paperSize } };
    }

    const merged = d.merge(localForMerge, remoteForMerge, d.now(), d.newId);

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
    if (record === null) return done(0, false, false);
    // The draft was deleted after the backup was made. The advocate asks for it back, so the draft of the file is
    // written as a new save on top of the deletion, which every other device then follows.
    if (local !== null && local.meta.deleted && record.meta.deleted && !remote.meta.deleted && d.deviceId !== undefined) {
      record = { ...remoteForMerge, meta: bumpVersion({ ...remoteForMerge.meta, versions: record.meta.versions }, d.deviceId, d.now()) };
    }
    if (stored !== null && !localBadDate && sameRecord(stored, record)) return done(0, false, false);

    // A draft brought back where the device had no record must survive the first sync against a deletion on Drive
    // made before the restore. The sync reads this mark once and then removes it.
    const mark = record.meta.deleted ? undefined : local === null ? restoreAt : localMark;
    const toWrite = mark === undefined ? record : { ...record, meta: { ...record.meta, restoredAt: mark } };

    let written: boolean;
    try {
      written = await d.store.replaceIf(remote.meta.id, local === null ? null : { ...local.meta.versions }, toWrite);
    } catch {
      return giveUp();
    }
    if (!d.isCurrent()) return giveUp();
    // A tombstone is written so the deletion carries over, but nothing on screen shows it: it is not counted as
    // imported and the A4 note names only drafts the advocate can see.
    // A deletion that replaces a live draft on screen is reported by its title, so the advocate knows it went away.
    if (written) {
      const removedTitle = record.meta.deleted && local !== null && !local.meta.deleted ? local.meta.title : undefined;
      return { ...done(record.meta.deleted ? 0 : 1, defaultedPaper, localBadDate), removedTitle,
        ...(record.meta.deleted ? { tombstone: true } : {}) };
    }
    // Another tab saved first: read the draft again and merge onto that copy.
  }

  return giveUp();
};

export const restoreBackup = async (drafts: DraftRecord[], d: RestoreDeps): Promise<RestoreOutcome> => {
  const outcome: RestoreOutcome = { imported: 0, conflictCopies: 0, failed: 0 };
  // A draft saved before paperSize was kept is restored on the workspace's A4 default. Copies are made before
  // validation and merging, so the records the caller handed in are never changed. A restore marker that travelled
  // in an older file is dropped: only a restore on this device starts a new one.
  const records = drafts.map((draft) => normalizeDraftForRestore(withoutRestoredAt(draft)));

  // The file is checked for a repeated id on the way in, and a caller that hands records over already read gets the
  // same refusal here: nothing is written before it, so no half restore is left on the device.
  const duplicated = duplicateDraftTitles(records);
  if (duplicated !== null) throw duplicateDraftRefusal(duplicated);

  // One restore time for every draft brought back by this call.
  const restoreAt = d.now();
  const defaultPaperTitles: string[] = [];
  const clearedDateTitles: string[] = [];
  const removedTitles: string[] = [];
  let deletedStored = 0;
  for (const remote of records) {
    if (!d.isCurrent()) break;
    const one = await restoreOne(remote, restoreAt, d);
    outcome.imported += one.written;
    outcome.conflictCopies += one.copies;
    if (one.failed) outcome.failed += 1;
    if (one.defaultedPaper && !defaultPaperTitles.includes(remote.meta.title)) {
      defaultPaperTitles.push(remote.meta.title);
    }
    if (one.clearedDate && !clearedDateTitles.includes(remote.meta.title)) {
      clearedDateTitles.push(remote.meta.title);
    }
    // Two drafts with the same title are two removals, so this list is not de-duplicated.
    if (one.removedTitle !== undefined) removedTitles.push(one.removedTitle);
    if (one.tombstone) deletedStored += 1;
  }
  if (defaultPaperTitles.length > 0) outcome.defaultPaperTitles = defaultPaperTitles;
  if (clearedDateTitles.length > 0) outcome.clearedDateTitles = clearedDateTitles;
  if (removedTitles.length > 0) outcome.removedTitles = removedTitles;
  // Reported only where the screen would otherwise say nothing was changed: deleted drafts are not on screen, so
  // they are named only when they are the whole of what the restore did.
  if (deletedStored > 0 && outcome.imported === 0 && outcome.conflictCopies === 0 && outcome.failed === 0
    && removedTitles.length === 0) outcome.deletedStored = deletedStored;

  return outcome;
};
