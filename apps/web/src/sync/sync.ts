// Two-way sync between the local store and the hidden app folder. A run merges and uploads in
// passes: the drafts changed on this device first, then the rest. Each pass merges its drafts with
// the files Drive holds and uploads what Drive is missing. Then, once every upload of every pass
// succeeded, the run removes the files it downloaded. Every remote file of a draft is folded into one record with the merge function
// and merged with the local one. Drive files never change: every upload creates a new file and only
// files downloaded in this run are removed, so a sync can never overwrite or delete an edit made on
// another device.
import type { DraftRecord } from '@arzi/core/types';
import { clearBadDraftDates, isIsoDateTime } from '@arzi/core/drafts';
import { courtOf, docTypeOf } from '@arzi/core/tracker';
import { repairDraft } from '@arzi/core/draftRepair';
import { CONFLICT_COPY_SUFFIX } from '@arzi/core/conflictCopies';
import type { MergeDraftsFn } from '@arzi/core/signatures';
import { DriveAccountError, UnreadableDraftError, type RemoteDraftFile, type SyncDrafts, type SyncReport } from '../contract';

/** A Drive file and the record it held when this run downloaded it. */
interface DownloadedFile {
  /** createdAt, where Drive's listing gives it, is when Drive received the file, by Drive's own clock. */
  file: RemoteDraftFile & { createdAt?: string };
  record: DraftRecord;
}

/** A draft phase 1 finished: what both sides must hold, and the files that went into it. */
interface PlannedDraft {
  id: string;
  merged: DraftRecord;
  downloaded: DownloadedFile[];
  copies: DraftRecord[];
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// JSON with every object's keys sorted, so two records holding the same data compare equal whatever
// order their keys were written in.
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const pairs = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => byText(a, b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
    return `{${pairs.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

/** Same versions and same content, which is what "a file already holds this record" means. */
const sameRecord = (a: DraftRecord | null, b: DraftRecord | null): boolean =>
  a === b || (a !== null && b !== null && canonicalJson(a) === canonicalJson(b));

/** The local-only restore marker on a record, when it is a real instant; else null. */
const restoredAtOf = (record: DraftRecord | null): string | null => {
  if (record === null) return null;
  const value = record.meta.restoredAt;
  return typeof value === 'string' && isIsoDateTime(value) ? value : null;
};

/**
 * A copy of the record without the local-only restore marker. Records without one are returned as they are.
 * The marker is never part of a merge, a comparison, a stored ordinary draft or an upload, so an older client
 * reads a restored draft exactly like any other save.
 */
export const withoutRestoredAt = (record: DraftRecord): DraftRecord => {
  if (!Object.prototype.hasOwnProperty.call(record.meta, 'restoredAt')) return record;
  const { restoredAt: _dropped, ...meta } = record.meta;
  return { ...record, meta };
};

const versionsOf = (record: DraftRecord | null): Record<string, number> | null =>
  record === null ? null : { ...record.meta.versions };

const sumOf = (versions: Record<string, number>): number =>
  Object.values(versions).reduce((total, count) => total + count, 0);

const withVersions = (record: DraftRecord, versions: Record<string, number>): DraftRecord => ({
  ...record,
  meta: { ...record.meta, versions, revision: sumOf(versions) },
  body: record.body,
});

/** The version vector as one stable text, to spot records that hold the same versions. */
const vectorKey = (record: DraftRecord): string =>
  Object.keys(record.meta.versions).sort().map((device) => `${device}:${record.meta.versions[device]}`).join(',');

/** The same versions, so neither side holds a save the other has not seen. */
const sameVersions = (a: Record<string, number>, b: Record<string, number>): boolean =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((device) => (a[device] ?? 0) === (b[device] ?? 0));

/** One vector holds every save of the other and one more: the other is really behind it. */
const aheadOf = (a: Record<string, number>, b: Record<string, number>): boolean => {
  let ahead = false;
  for (const device of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const left = a[device] ?? 0;
    const right = b[device] ?? 0;
    if (left < right) return false;
    if (left > right) ahead = true;
  }
  return ahead;
};

const recordAheadOf = (a: DraftRecord, b: DraftRecord): boolean => aheadOf(a.meta.versions, b.meta.versions);

/** The highest count of every device of both vectors. */
const highestCounts = (a: Record<string, number>, b: Record<string, number>): Record<string, number> => {
  const counts: Record<string, number> = { ...a };
  for (const [device, count] of Object.entries(b)) counts[device] = Math.max(counts[device] ?? 0, count);
  return counts;
};

/**
 * Merges an ordered list of records into one. Each record meets the winner so far carrying the winner's OWN
 * versions as read, never the counts an earlier step added, so no member is hidden behind a merge that is
 * already ahead of it. The winner takes the highest count of every device of all these records, and the
 * entries the merges added ("m:"), at the end.
 */
const fold = (
  records: DraftRecord[],
  merge: MergeDraftsFn,
  now: () => string,
  newId: () => string,
): { record: DraftRecord; copies: DraftRecord[] } => {
  const first = records[0];
  if (first === undefined) throw new Error('nothing to fold');
  const copies: DraftRecord[] = [];
  const counts: Record<string, number> = { ...first.meta.versions };
  let winner = first;
  // The winner's own counts, kept apart from the counts the fold accumulates.
  let winnerVersions: Record<string, number> = { ...first.meta.versions };
  for (const next of records.slice(1)) {
    const compared = sameVersions(winnerVersions, winner.meta.versions) ? winner : withVersions(winner, winnerVersions);
    const step = merge(compared, next, now(), newId);
    if (step.conflictCopy !== null) copies.push(step.conflictCopy);
    winner = step.record ?? compared;
    // The side this step chose goes on with its own counts, not with the counts the step added.
    if (step.winner === 'remote') winnerVersions = { ...next.meta.versions };
    for (const [device, count] of Object.entries(winner.meta.versions)) counts[device] = Math.max(counts[device] ?? 0, count);
    for (const [device, count] of Object.entries(next.meta.versions)) counts[device] = Math.max(counts[device] ?? 0, count);
  }
  const record = sameVersions(counts, winner.meta.versions) ? winner : withVersions(winner, counts);
  return { record, copies };
};

/**
 * Phase 1 step 1: the local record and every downloaded one folded into one. A record is dropped only when another
 * record of this set, as read (never a merge result), holds the same record or is really ahead of it; every other
 * record survives, as the winner or as a conflict copy. Records with equal versions meet each other first, because an
 * equal pair has to meet before either side meets one that is ahead. A record whose counts equal those of a record
 * with a different text is never dropped for a third record being ahead: a higher count does not mean that record saw
 * the branch this one comes from, so the pair stays, meets first and survives as the winner or as a copy.
 * `contestedLocal`: the local record counts as contested too (its own device's count in Drive is ahead of it), so it is
 * never dropped for another record being ahead: it survives as the winner or as a copy, also against a tombstone.
 */
const foldAll = (
  records: DraftRecord[],
  merge: MergeDraftsFn,
  now: () => string,
  newId: () => string,
  contestedLocal: DraftRecord | null = null,
): { record: DraftRecord | null; copies: DraftRecord[] } => {
  if (records.length === 0) return { record: null, copies: [] };

  // Equal counts and a different text: the same saves written twice, so a possible double copy, never a loss.
  const contested = (record: DraftRecord): boolean =>
    records.some(
      (other) => other !== record && sameVersions(other.meta.versions, record.meta.versions) && !sameRecord(other, record),
    );

  const originals: DraftRecord[] = [];
  for (const record of records) {
    if (originals.some((earlier) => sameRecord(earlier, record))) continue;
    // A contested local record is never dropped for another record being ahead of it: it is contested itself.
    if (record !== contestedLocal && !contested(record) && records.some((other) => recordAheadOf(other, record))) continue;
    originals.push(record);
  }

  const clusters = new Map<string, DraftRecord[]>();
  for (const record of originals) {
    const key = vectorKey(record);
    const cluster = clusters.get(key);
    if (cluster) cluster.push(record);
    else clusters.set(key, [record]);
  }
  // Each cluster of two or more folds as one unit, at the place its first member holds.
  const units: DraftRecord[][] = [];
  const folded = new Set<string>();
  for (const record of originals) {
    const key = vectorKey(record);
    const cluster = clusters.get(key) ?? [record];
    if (cluster.length === 1) units.push([record]);
    else if (!folded.has(key)) {
      folded.add(key);
      units.push(cluster);
    }
  }

  const copies: DraftRecord[] = [];
  const results = units.map((unit) => {
    const step = fold(unit, merge, now, newId);
    copies.push(...step.copies);
    return step.record;
  });
  const settled = fold(results, merge, now, newId);
  const allCopies = [...copies, ...settled.copies];
  let record = settled.record;

  // The local record may still have met a record that is ahead of it and been dropped there. It is then met with the
  // result once more as an equal pair: both sides carry the highest count of every device, so the merge cannot tell
  // which is ahead and keeps the losing text as a conflict copy (and an edit still beats a deletion it has not seen).
  if (contestedLocal !== null && record !== null) {
    const kept = sameEdit(record, contestedLocal) || allCopies.some((copy) => sameEdit(copy, contestedLocal));
    if (!kept) {
      const versions = highestCounts(record.meta.versions, contestedLocal.meta.versions);
      const step = merge(withVersions(contestedLocal, versions), withVersions(record, versions), now(), newId);
      if (step.conflictCopy !== null) allCopies.push(step.conflictCopy);
      record = step.record ?? record;
    }
  }
  return { record, copies: allCopies };
};

/**
 * Every field of a draft the advocate can edit, in one list: sync and backup restore both key a losing edit on it, so
 * a text that differs in any of them is a different edit and is kept as its own copy.
 */
export const EDITABLE_FIELDS = ['title', 'status', 'dueDate', 'urgent', 'nextDate', 'nextDateFrom', 'orderNote', 'paperSize', 'margins', 'marginsByDoc', 'court', 'docType'] as const;

/** "The same losing text": body and every field the advocate can edit. */
export const editedKey = (record: DraftRecord): string => {
  const fields: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) fields[field] = record.meta[field];
  // Court and type are read the way the tracker and the workspace read them: a missing or blank type is the
  // version 1 petition, and a missing, blank or untrimmed court is the same trimmed court.
  fields.docType = docTypeOf(record.meta);
  fields.court = courtOf(record.meta) ?? '';
  return canonicalJson({ ...fields, body: record.body });
};

/** The same losing text, and the same deletion state: two records the advocate cannot tell apart. */
const sameEdit = (a: DraftRecord, b: DraftRecord): boolean =>
  a.meta.deleted === b.meta.deleted && editedKey(a) === editedKey(b);

// A draft can have several files after a retried upload or two devices creating it at once.
// Sorting by file id keeps the fold order the same on every device, and so the file kept in phase 3.
const groupByDraft = (files: RemoteDraftFile[]): Map<string, RemoteDraftFile[]> => {
  const groups = new Map<string, RemoteDraftFile[]>();
  for (const file of files) {
    const group = groups.get(file.draftId);
    if (group) group.push(file);
    else groups.set(file.draftId, [file]);
  }
  for (const group of groups.values()) group.sort((a, b) => byText(a.fileId, b.fileId));
  return groups;
};

// Fields the app fills in by itself: a string under one of them is not the advocate's words.
const APP_FIELD = /^(kind|version|entryMode|status|source|role|docType|language|draftLanguage|draftNumerals|id|ids)$|(Id|Ids|At)$/;
// Whole containers the app fills in itself: a paper's link back to its case and its register state, holding ids and
// links rather than typed words (caseTypes.ts decision 1), and the settings a draft carries: the page values and
// their set's name or font, the paper order and date style, and the "Before filing" ticks. Choices, never words.
const APP_TREE = /^(caseLink|caseRegister|links|link|pageSettings|paperChoices|filingChecks|stayFilingChecks)$/;

const holdsText = (value: unknown, field = ''): boolean => {
  if (APP_TREE.test(field)) return false;
  if (typeof value === 'string') return !APP_FIELD.test(field) && value.trim() !== '';
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(([key, inner]) => holdsText(inner, Array.isArray(value) ? field : key));
};

/** A Drive copy good enough to stand in for a damaged record here: live, nothing to repair and holding typed words.
 *  A title alone does not count, since a repair or a new draft gives one too. */
const canStandIn = (record: DraftRecord, id: string): boolean => record.schemaVersion === 1 && record.meta?.id === id
  && record.meta.deleted === false && repairDraft(record) === record && clearBadDraftDates(record) === record
  && (holdsText(record.body) || holdsText(record.meta.orderNote));

/** The damaged record, as far as it can still be read, says that it is newer than the Drive copy or holds saves that
 *  copy never saw. With no usable versions and no usable date it says nothing, and it stays named either way. */
const seemsNewer = (damaged: unknown, copy: DraftRecord): boolean => {
  const meta = (damaged as { meta?: { versions?: unknown; updatedAt?: unknown; deleted?: unknown } | null } | null)?.meta;
  const versions = meta?.versions;
  const counts = typeof versions === 'object' && versions !== null && !Array.isArray(versions) ? Object.entries(versions) : [];
  const sound = counts.filter((entry): entry is [string, number] => Number.isSafeInteger(entry[1]) && (entry[1] as number) >= 0);
  if (sound.some(([device, count]) => count > (copy.meta.versions[device] ?? 0))) return true;
  // Every save the damaged record names is in the copy: a clock that ran ahead changes nothing.
  if (counts.length > 0 && sound.length === counts.length) return false;
  // A damaged deletion mark whose saves the copy may not have seen: the copy would bring the draft back.
  if (meta?.deleted === true) return true;
  const saved = typeof meta?.updatedAt === 'string' ? Date.parse(meta.updatedAt) : NaN;
  return Number.isFinite(saved) && saved > Date.parse(copy.meta.updatedAt);
};

/** A record that is not a deletion mark and whose body is missing or is not an object is damaged. It never takes part
 *  in a merge, so it can neither empty words nor delete. */
const isDamagedBody = (record: DraftRecord, body: unknown): boolean =>
  record.meta.deleted !== true && (typeof body !== 'object' || body === null || Array.isArray(body));

/** Anything at all in a body: text, a number, or a list or object that is not empty. */
const hasContent = (body: unknown): boolean =>
  body !== undefined && body !== null && body !== '' && (typeof body !== 'object' || Object.keys(body).length > 0);

/** The damaged record has no content and no editable field the sound record lacks. */
const holdsNothingMore = (damaged: DraftRecord, sound: DraftRecord): boolean =>
  !hasContent(damaged.body)
  && editedKey(clearBadDraftDates(repairDraft({ ...damaged, body: sound.body }))) === editedKey(sound);

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Two tabs of one browser sync the same store, and both run when the connection returns. Settling a draft reads it,
// writes the conflict copies under new ids and then the merged record, so two tabs doing that together kept one copy
// each of the same words. One tab settles a draft at a time; the next one reads the merged record and finds nothing to
// copy. Only the store is worked on inside the lock, never Drive. A browser without locks settles as before, and so
// does a tab that waited too long: a second copy is better than a sync that a frozen tab holds up.
const LOCK_WAIT_MS = 5_000;
const oneTabAtATime = async <T>(id: string, work: () => Promise<T>): Promise<T> => {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks === undefined) return work();
  const wait = new AbortController();
  const timer = setTimeout(() => { wait.abort(); }, LOCK_WAIT_MS);
  let begun = false;
  try {
    return (await locks.request(`arzi-sync-draft:${id}`, { signal: wait.signal }, () => {
      begun = true;
      clearTimeout(timer);
      return work();
    })) as T;
  } catch (error) {
    if (begun) throw error;
    return await work();
  } finally {
    clearTimeout(timer);
  }
};

export const syncDrafts: SyncDrafts = async (store, drive, merge, now, newId, opts) => {
  const report: SyncReport = { uploaded: 0, downloaded: 0, conflictCopies: [] };
  // This browser's own device id, so a local record its own counter in Drive is ahead of can be told apart.
  const deviceId = opts?.deviceId;
  const aborted = (): boolean => opts?.signal?.aborted === true;
  const failures: string[] = [];
  // Drafts this run had to leave for the next sync (a save won the compare-and-set or a copy id was taken).
  const skipped: string[] = [];
  // Drafts whose Drive files could not be read in this run, so the screen can say how many did not arrive.
  let unfetched = 0;

  // Records every upload of this run has tried, across all passes: a record is never uploaded twice.
  const triedIds = new Set<string>();

  const remoteGroups = groupByDraft(await drive.listRemote());
  const localRecords = await store.all();
  const localIds = localRecords.map((record) => record.meta.id);
  const draftIds = [...new Set([...localIds, ...remoteGroups.keys()])];
  // A local draft is changed when Drive lists no file for it, or when its save is later than every file Drive lists
  // for it. Those are the drafts edited here, so they go first, latest edit first.
  const changedIds = [
    ...new Set(
      localRecords
        .filter((record) => (remoteGroups.get(record.meta.id) ?? []).every((file) => byText(record.meta.updatedAt, file.updatedAt) > 0))
        .sort((a, b) => byText(b.meta.updatedAt, a.meta.updatedAt))
        .map((record) => record.meta.id),
    ),
  ];
  const changedSet = new Set(changedIds);
  // Two passes when a draft changed here: the changed drafts, then the rest in today's order. One pass otherwise.
  const passes = changedIds.length > 0 ? [changedIds, draftIds.filter((id) => !changedSet.has(id))] : [draftIds];

  /** Every listed file of one draft, in file id order. A file that is gone (null) is skipped. */
  const downloadFiles = async (files: RemoteDraftFile[]): Promise<DownloadedFile[]> => {
    const downloaded: DownloadedFile[] = [];
    for (const file of files) {
      if (aborted()) return downloaded;
      // A null answer means another device removed the file meanwhile: it holds nothing to keep.
      const record = await drive.download(file.fileId);
      if (record !== null) downloaded.push({ file, record: withoutRestoredAt(record) });
    }
    return downloaded;
  };

  /**
   * Phase 1, one draft: merge its downloaded files with the local record and store the result. The local record as
   * read here is the one the checks run on, so a retry after a refused replaceIf judges the fresh record.
   * A conflict copy is stored before the merged record can replace the local one, so the losing
   * edit is durable first. When the store changed under us (replaceIf false) the merge is done
   * once more from a fresh read; a second false leaves the draft for the next sync.
   */
  const settleOne = async (id: string, files: DownloadedFile[]): Promise<PlannedDraft | null> => {
    const damagedFiles = files.filter(({ record }) => isDamagedBody(record, record.body));
    const downloaded = files.filter((file) => !damagedFiles.includes(file));
    // The damaged files this run may remove go to the clean-up with the others; none equals the merged record.
    const planOf = (merged: DraftRecord, copies: DraftRecord[]): PlannedDraft => ({
      id, merged, copies,
      downloaded: [...downloaded, ...damagedFiles.filter(({ record }) => holdsNothingMore(record, merged))],
    });
    // The copies this run already stored for this draft: the retry must not store one of them again.
    const stored: DraftRecord[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let rawLocal: DraftRecord | null;
      try {
        rawLocal = await store.get(id);
      } catch (err) {
        if (!(err instanceof UnreadableDraftError)) throw err;
        if (aborted()) return null;
        // The record on this device cannot be read and may hold the newest words. It is set aside, unchanged and still
        // named, only when a Drive copy can stand in for it. A deletion mark, or an older, damaged or empty copy, cannot: then
        // nothing is moved, stored or uploaded for this draft and the other drafts sync as usual.
        const damaged = (await store.unreadable?.())?.find((one) => one.key === id)?.record;
        if (aborted()) return null;
        // Every listed file is merged, so each one has to be sound: an old sound file must not let a deletion mark in.
        if (downloaded.length > 0 && downloaded.every(({ record }) => canStandIn(record, id))
          && downloaded.some(({ record }) => !seemsNewer(damaged, record)) && store.setAsideUnreadable
          && (await store.setAsideUnreadable(id))) {
          rawLocal = null;
        } else {
          skipped.push(id);
          return null;
        }
      }
      const expected = versionsOf(rawLocal);
      // The restore marker is local-only: merge and comparison see the ordinary record, and a write stores it
      // without the marker, so one sync uses it and the draft is ordinary again.
      const restoredAt = restoredAtOf(rawLocal);
      const savedLocal = rawLocal === null ? null : withoutRestoredAt(rawLocal);
      // A date that is not a stored date is repaired on the way in, on both sides: a bad date on Drive or already on
      // this device never lands in a merged draft or its conflict copy, and the Drive file holding it is replaced.
      // A damaged detail (repairDraft) is repaired the same way on both sides before any check reads the record.
      const held = savedLocal === null ? null : clearBadDraftDates(repairDraft(savedLocal));
      // A damaged record here takes no part in the merge and is never uploaded: the sound words come from Drive. A
      // body missing with no Drive file at all holds nothing and goes up empty, as ever.
      let body: unknown = held?.body;
      try {
        if (held !== null && store.storedBody) body = await store.storedBody(id);
      } catch (error) {
        triedIds.add(id);
        throw error;
      }
      const missing = files.length === 0 && (body === undefined || body === null);
      const broken = held !== null && !missing && isDamagedBody(held, body) ? held : null;
      const sound = downloaded.map(({ record }) => clearBadDraftDates(repairDraft(record)));
      // An empty body never silently beats words: it takes them before the merge, unless it is simply behind them.
      // No editor writes {} over words, so such a body comes from damage.
      const all = [...(held === null || broken !== null ? [] : [held]), ...sound];
      const deletions = all.filter((record) => record.meta.deleted);
      // Words a deletion had seen are deleted words: they never fill an empty body.
      const live = all.filter((record) => !record.meta.deleted && !deletions.some((one) => recordAheadOf(one, record)));
      const written = live.filter((record) => hasContent(record.body));
      const words = written.length === 0 || written.length === live.length ? null : foldAll(written, merge, now, newId);
      let filled = false;
      const fill = (record: DraftRecord): DraftRecord => {
        const best = words?.record ?? null;
        if (best === null || record.meta.deleted || hasContent(record.body)
          || written.some((one) => recordAheadOf(one, record))) return record;
        filled = true;
        return { ...record, body: best.body };
      };
      const local = held === null || broken !== null ? null : fill(held);
      const fresh = sound.map(fill);
      const records = [...(local === null ? [] : [local]), ...fresh];
      // A device's own counter in Drive is never ahead of its own local record, unless the profile exists twice or
      // was rolled back. Then the local record is contested: it may survive as the winner or as a conflict copy.
      const behind = local !== null && deviceId !== undefined && fresh.some(
        (record) => (record.meta.versions[deviceId] ?? 0) > (local.meta.versions[deviceId] ?? 0),
      );
      // A draft brought back by a restore wins once over a deletion on Drive that was made before the restore.
      // A deletion made after the restore still wins, as for any other draft.
      let restoredWin = false;
      if (local !== null && restoredAt !== null) {
        const restoreMs = Date.parse(restoredAt);
        // A deletion cannot be later than the moment Drive received its file, so a deleting device whose clock runs
        // ahead does not make an earlier deletion look like one made after the restore.
        const deletedAt = fresh.flatMap((record, index) => {
          if (!record.meta.deleted) return [];
          const stamped = Date.parse(record.meta.updatedAt);
          const received = Date.parse(downloaded[index]?.file.createdAt ?? '');
          return [Number.isFinite(received) && !(stamped <= received) ? received : stamped];
        });
        const beforeRestore = deletedAt.some((at) => Number.isFinite(at) && at <= restoreMs);
        const afterRestore = deletedAt.some((at) => !Number.isFinite(at) || at > restoreMs);
        restoredWin = beforeRestore && !afterRestore;
      }
      // A Drive file with the same text is no reason to let go of it: that file may itself be behind and be removed by
      // this run (an upload whose clean-up was cut off leaves it there). foldAll looks at what survives the merge.
      const contestedLocal = behind || restoredWin ? local : null;
      const result = foldAll(records, merge, now, newId, contestedLocal);
      let merged = result.record;
      const copies = filled && merged !== null && !merged.meta.deleted ? [...(words?.copies ?? []), ...result.copies] : result.copies;
      // The healed record is one save ahead of everything it was made from, so it is uploaded and every device takes it.
      if (filled && merged !== null && !merged.meta.deleted) {
        merged = withVersions(merged, { ...merged.meta.versions, 'm:body': (merged.meta.versions['m:body'] ?? 0) + 1 });
      }
      if (merged === null) {
        // Only damaged files and nothing here: no empty draft is made, and the draft is named as still waiting.
        if (damagedFiles.length > 0 || broken !== null) {
          triedIds.add(id);
          skipped.push(id);
        }
        return null; // neither side holds the draft: nothing to keep
      }

      // What the damaged record here holds beyond the sound one is kept as a conflict copy before it is written over.
      // A deletion that had seen this save deletes it too.
      if (broken !== null && !(merged.meta.deleted && recordAheadOf(merged, broken))
        && (hasContent(body) || (!recordAheadOf(merged, broken) && !holdsNothingMore({ ...broken, body: {} }, merged)))) {
        const meta = { ...broken.meta, id: newId(), title: `${broken.meta.title}${CONFLICT_COPY_SUFFIX}`, conflictOf: id };
        copies.push({ ...broken, meta, body: hasContent(body) ? { damagedBody: body } : {} });
      }

      for (const copy of copies) {
        if (aborted()) return null;
        // The same losing text (title, body and every editable field): this run copied it already.
        if (stored.some((earlier) => editedKey(earlier) === editedKey(copy))) continue;
        if (!(await store.replaceIf(copy.meta.id, null, copy))) {
          // The id is taken: either a retry of this very copy or a collision. Anything but the same
          // record means nothing may be written for this draft, so that no edit is lost.
          if (!sameRecord(await store.get(copy.meta.id), copy)) {
            if (!aborted()) skipped.push(id);
            return null;
          }
          stored.push(copy);
          continue;
        }
        stored.push(copy);
        report.conflictCopies.push(copy.meta.id);
      }

      if (sameRecord(merged, rawLocal)) return planOf(merged, stored);

      if (aborted()) return null;
      if (await store.replaceIf(id, expected, merged)) {
        // The only change can be dropping the local restore marker or clearing a bad date; that is not a download.
        if (!(local !== null && sameRecord(merged, local))) report.downloaded += 1;
        return planOf(merged, stored);
      }
    }
    // Edited during the sync twice: no upload or removal of its files in this run.
    if (!aborted()) skipped.push(id);
    return null;
  };

  /** Phase 1, one pass: merge each of its drafts with its Drive files and store locally what both sides must hold. */
  const phase1MergeAndStore = async (ids: string[]): Promise<PlannedDraft[]> => {
    const planned: PlannedDraft[] = [];
    for (const id of ids) {
      if (aborted()) break;
      try {
        const downloaded = await downloadFiles(remoteGroups.get(id) ?? []).catch((error: unknown) => {
          if (!(error instanceof DriveAccountError)) unfetched += 1;
          throw error;
        });
        if (aborted()) break;
        const plan = await oneTabAtATime(id, () => settleOne(id, downloaded));
        if (plan !== null) planned.push(plan);
      } catch (error) {
        // A token of another account stops the whole run, not just this draft: the session revokes it.
        if (error instanceof DriveAccountError) throw error;
        // The draft stays as it was locally and on Drive; the next run retries it.
        failures.push(`${id}: ${messageOf(error)}`);
      }
    }
    return planned;
  };

  /**
   * Phase 2, uploads, one pass: first every record no Drive file holds (the conflict copies of this pass, and on the
   * last pass any record an interrupted earlier run stored locally but never uploaded), then each merged record of
   * this pass unless a downloaded file already holds exactly it. A record an earlier pass tried is not tried again.
   * Returns false when the run was stopped or an upload failed, so phase 3 does not run then.
   */
  const phase2Upload = async (planned: PlannedDraft[], lastPass: boolean): Promise<boolean> => {
    let everyUploadSucceeded = true;

    const uploadOne = async (record: DraftRecord): Promise<void> => {
      // One record per run: an id that was already tried is not tried again, failed or not.
      if (triedIds.has(record.meta.id)) return;
      triedIds.add(record.meta.id);
      try {
        await drive.upload(withoutRestoredAt(clearBadDraftDates(repairDraft(record))));
        report.uploaded += 1;
      } catch (error) {
        if (error instanceof DriveAccountError) throw error;
        everyUploadSucceeded = false;
        failures.push(`${record.meta.id}: ${messageOf(error)}`);
      }
    };

    const orphans = new Map<string, DraftRecord>();
    for (const plan of planned) for (const copy of plan.copies) orphans.set(copy.meta.id, copy);
    // Anything else stored locally with no file on Drive: a local-only draft, a tombstone not yet
    // on Drive, or a copy whose upload an interrupted run never reached. Looked for once, on the last pass,
    // so every draft has been merged by then.
    if (lastPass) {
      for (const record of await store.all()) {
        if (!remoteGroups.has(record.meta.id)) orphans.set(record.meta.id, record);
      }
    }

    for (const record of orphans.values()) {
      if (aborted()) return false;
      await uploadOne(record);
    }

    for (const plan of planned) {
      if (aborted()) return false;
      if (triedIds.has(plan.id)) continue;
      if (plan.downloaded.some(({ record }) => sameRecord(record, plan.merged))) continue;
      await uploadOne(plan.merged);
    }

    return everyUploadSucceeded;
  };

  /**
   * Phase 3, clean-up, once over the drafts of every pass and last of all: a downloaded file is removed only once the
   * record it held is stored locally and every upload of every pass has succeeded. If the run dies before this phase,
   * each edit still exists in some file or in the local store, so nothing can be lost by cleaning up early.
   */
  const phase3CleanUp = async (planned: PlannedDraft[]): Promise<void> => {
    for (const plan of planned) {
      // Keep one file that already holds the merged record: the smallest file id among such files,
      // so every device keeps the same one.
      let kept: string | null = null;
      for (const { file, record } of plan.downloaded) {
        if (!sameRecord(record, plan.merged)) continue;
        if (kept === null || file.fileId < kept) kept = file.fileId;
      }
      // Exactly the files this run downloaded: never a file listed or created later.
      for (const { file } of plan.downloaded) {
        if (file.fileId === kept) continue;
        if (aborted()) return;
        try {
          await drive.remove(file.fileId);
        } catch (error) {
          if (error instanceof DriveAccountError) throw error;
          // The file stays; removing it again is harmless in the next run.
          failures.push(`${plan.id}: ${messageOf(error)}`);
        }
      }
    }
  };

  // Each pass runs phase 1 and then phase 2 for its drafts. A pass that failed to upload does not stop the next one,
  // but then phase 3 does not run at all.
  const planned: PlannedDraft[] = [];
  let everyUploadSucceeded = true;
  for (const [index, ids] of passes.entries()) {
    const passPlanned = await phase1MergeAndStore(ids);
    planned.push(...passPlanned);
    if (aborted()) return report;
    const passSucceeded = await phase2Upload(passPlanned, index === passes.length - 1);
    everyUploadSucceeded = everyUploadSucceeded && passSucceeded;
    if (aborted()) return report;
  }
  if (everyUploadSucceeded) await phase3CleanUp(planned);

  // Succeeding silently while some draft was skipped or failed would report a sync that did not
  // happen: a skipped draft is still waiting, so the caller keeps it pending and retries with backoff.
  const problems: string[] = [];
  if (failures.length > 0) problems.push(`${failures.length} failed draft(s): ${failures.join('; ')}`);
  if (skipped.length > 0) problems.push(`${skipped.length} skipped draft(s): ${skipped.join('; ')}`);
  if (problems.length > 0) throw Object.assign(new Error(`sync finished with ${problems.join('; ')}`), { unfetched });

  return report;
};
