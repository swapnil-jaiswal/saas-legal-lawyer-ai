// Drive sync for one signed-in account. The token source is opened only from the
// advocate's click, the sync runs one at a time and stop() silences everything.
// After every successful local write the app marks a waiting change: a run starts
// 20 seconds after the last change and at the latest 2 minutes after the first,
// again when the connection returns and at once when the page is hidden. A tab the
// advocate comes back to takes in Drive's drafts, at most once in five minutes, so
// that work does not start on an old copy; the first thing typed drops that run, so
// no words are changed under the cursor. A failed
// run tries again after 1, 2 and then every 5 minutes. A first account check that
// fails for the moment is tried again by itself on the connection and with the
// same backoff; a confirmed different account is never tried again by itself.
// The token is forgotten only when it was refused (another account or a 401):
// after a check that could not run, it is kept for the next try, and a refused
// token is not retried by itself. Held revoke handles are called only on forget
// or stop, never by a fresh connect, which may reopen the same shared source.
import { DriveAccountError, DrivePermissionError, type CreateSyncSession, type DriveApi, type DraftStore, type SyncSession, type SyncSessionDeps, type SyncSnapshot } from '../contract';
import { answerOnWayUntil, papersWithAnswerOnWay, subscribeAnswersOnWay } from './useMatterAutosave';
import { isSampleMatter } from '@arzi/core/sampleCase';

const NOT_CONNECTED: SyncSnapshot = { state: 'not_connected', lastSyncedAt: null, message: null };

const DIFFERENT_ACCOUNT = 'Google Drive is signed in with a different account.';
const CHECK_FAILED = 'Google Drive could not be checked for this account. Try connecting again.';
const DRIVE_UNREACHABLE = 'Google Drive could not be reached. Nothing on this device was changed.';
export const SYNC_FAILED = 'Sync failed. Your drafts are safe on this device.';

const PENDING_IDLE_MS = 20_000;
const PENDING_MAX_MS = 120_000;
const RETRY_DELAYS_MS = [60_000, 120_000, 300_000] as const;
const RETURN_GAP_MS = 300_000;

/** The snapshot with the extra flag the quiet line reads: true while a local change waits for Drive. */
export interface SyncSnapshotPending extends SyncSnapshot {
  pending?: boolean;
  /** After a failed run: how many drafts on Drive could not be read. */
  unfetched?: number;
  /** Not connected because Google says the Drive permission is missing: connecting again must ask for it. */
  needsPermission?: boolean;
}

/** The sync session the app talks to: a SyncSession that also takes the mark of every successful local write. */
export interface SyncSessionWithChange extends SyncSession {
  noteLocalChange(): void;
  /** Turns automatic runs on once Drive permission comes while this session is already open. */
  setAutoDrive(): void;
}

const sameEmail = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The message for a token minted for another account, or for a check that could not run. */
const accountMessage = (error: unknown): string | null =>
  error instanceof DriveAccountError ? (error.reason === 'mismatch' ? DIFFERENT_ACCOUNT : CHECK_FAILED) : null;

/** True only when the token itself was refused: it belongs to another account, or Google answered 401. */
const tokenRefused = (error: unknown): boolean =>
  error instanceof DriveAccountError && (error.reason === 'mismatch' || error.reason === 'unauthorized');

export const createSyncSession: CreateSyncSession = (d) => {
  // Automatic runs belong to a redirect session that already holds the Drive grant. A button-mode session (or a
  // device-only one) keeps the older behaviour: nothing runs by itself, so no pop-up is ever opened.
  let autoDrive = (d as SyncSessionDeps & { autoDrive?: boolean }).autoDrive !== false;
  let snapshot: SyncSnapshotPending = { ...NOT_CONNECTED, pending: false };
  let drive: DriveApi | null = null;
  // Every revoke handle opened by a check whose source has not been forgotten yet. A check that could
  // not run keeps its token and a new check opens a new handle over it: the older handle stays held so
  // forgetToken() and stop() revoke every token source the session opened. A fresh connect may reopen the
  // same shared source (redirect mode), so it does not revoke anything first.
  const heldRevokes = new Set<() => void>();
  let running: Promise<void> | null = null;
  // The account check is a step of its own: until it answers, a second click and
  // syncNow must wait for it rather than start anything.
  let checking: Promise<void> | null = null;
  let controller: AbortController | null = null;
  let stopped = false;
  // True only once the account check of the open Drive passed; no run starts before that.
  let verified = false;
  // A check that failed for the moment waits for another try; a confirmed different account never does.
  let checkRetrying = false;
  let checkRetryCount = 0;
  let checkRetryTimer: ReturnType<typeof setTimeout> | null = null;

  // Automatic runs: a local change is waiting, the timer that starts the next run, and the retry count of a
  // series of failed runs.
  let pending = false;
  let firstPendingAt: number | null = null;
  let lastChangeAt = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryCount = 0;
  let listening = false;
  // When the last run started, by this device's clock.
  let lastRunAt = 0;
  // A run that left a paper alone because an answer for it is on its way: the paper is read again once the last
  // answer for it has landed or failed, or at the latest when a request's own time limit runs out.
  let answerReadWanted = false;
  let answerReadTimer: ReturnType<typeof setTimeout> | null = null;
  let stopAnswerWatch: (() => void) | null = null;

  const clearAnswerReadTimer = (): void => {
    if (answerReadTimer !== null) {
      clearTimeout(answerReadTimer);
      answerReadTimer = null;
    }
  };

  // After stop() the snapshot still answers, but nothing is reported outwards.
  const publish = (next: SyncSnapshotPending): void => {
    snapshot = next;
    if (!stopped) d.onChange(next);
  };

  // Revokes every handle still held: a refused token ends all of them, and stop() revokes them all.
  const revokeAllHeld = (): void => {
    const held = [...heldRevokes];
    heldRevokes.clear();
    for (const revoke of held) revoke();
  };

  // Forgets the token in hand and closes the Drive client: only for a token that was refused
  // (another account, or a 401 from Google) and for stop(). Without a renewal key, forgetting a
  // good token after a network fault would end Drive saving until the next sign-in.
  const forgetToken = (): void => {
    drive = null;
    revokeAllHeld();
  };

  // Drops the Drive client of one check but keeps its revoke handle, so stop() still revokes the
  // token source it was opened with; the next check opens a new client.
  const dropClient = (): void => {
    drive = null;
  };

  const clearPendingTimer = (): void => {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  };

  const clearRetryTimer = (): void => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const clearCheckRetryTimer = (): void => {
    if (checkRetryTimer !== null) {
      clearTimeout(checkRetryTimer);
      checkRetryTimer = null;
    }
  };

  let autoRun = (): void => undefined;

  const onOnline = (): void => {
    if (stopped || !autoDrive) return;
    if (checking !== null) return;
    if (!verified) {
      if (checkRetrying && drive === null) {
        clearCheckRetryTimer();
        void startCheck(true);
      }
      return;
    }
    if (drive === null) return;
    if (pending && running === null) {
      clearPendingTimer();
      clearRetryTimer();
      autoRun();
    } else if (!pending && snapshot.state === 'error' && running === null) {
      // A failed initial or manual run has nothing marked as waiting; the connection returning tries it again now.
      clearRetryTimer();
      void runSync();
    }
  };

  // The advocate is back at this tab: Drive is read before work goes on with what was left here.
  const onReturn = (): void => {
    if (stopped || !autoDrive || document.visibilityState === 'hidden') return;
    if (checking !== null || running !== null || !verified || drive === null) return;
    // With no connection there is nothing to read, and no failure worth telling.
    if (navigator.onLine === false) return;
    if (Date.now() - lastRunAt >= RETURN_GAP_MS) void runSync(true);
  };

  const onVisibility = (): void => {
    if (stopped || !autoDrive) return;
    if (checking !== null || !verified || drive === null) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      if (!pending) return;
      clearPendingTimer();
      clearRetryTimer();
      autoRun();
      return;
    }
    onReturn();
  };

  const listen = (): void => {
    if (listening || typeof window === 'undefined') return;
    listening = true;
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onVisibility);
    // An answer for the open paper has landed or failed: the paper left alone for it is read now.
    if (stopAnswerWatch === null) stopAnswerWatch = subscribeAnswersOnWay(() => { maybeAnswerRead(); });
  };

  const stopListening = (): void => {
    if (!listening) return;
    listening = false;
    window.removeEventListener('online', onOnline);
    window.removeEventListener('focus', onReturn);
    document.removeEventListener('visibilitychange', onVisibility);
    stopAnswerWatch?.();
    stopAnswerWatch = null;
  };

  const schedulePending = (): void => {
    if (stopped || !pending) return;
    clearPendingTimer();
    const now = Date.now();
    const first = firstPendingAt ?? now;
    const last = lastChangeAt === 0 ? now : lastChangeAt;
    const due = Math.min(last + PENDING_IDLE_MS, first + PENDING_MAX_MS);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      autoRun();
    }, Math.max(0, due - now));
  };

  const scheduleRetry = (): void => {
    if (stopped || !autoDrive) return;
    clearRetryTimer();
    retryCount += 1;
    const delay = RETRY_DELAYS_MS[Math.min(retryCount - 1, RETRY_DELAYS_MS.length - 1)] ?? RETRY_DELAYS_MS[2];
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (stopped || running !== null || drive === null || checking !== null || !verified) return;
      void runSync();
    }, delay);
  };

  const scheduleCheckRetry = (): void => {
    if (stopped || !autoDrive) return;
    clearCheckRetryTimer();
    checkRetryCount += 1;
    const delay = RETRY_DELAYS_MS[Math.min(checkRetryCount - 1, RETRY_DELAYS_MS.length - 1)] ?? RETRY_DELAYS_MS[2];
    checkRetryTimer = setTimeout(() => {
      checkRetryTimer = null;
      if (stopped || !autoDrive || checking !== null || verified || drive !== null) return;
      void startCheck(true);
    }, delay);
  };

  const runSync = (onComingBack = false): Promise<void> => {
    const active = drive;
    if (stopped || active === null) return Promise.resolve();
    if (running !== null) return running;

    clearPendingTimer();
    clearRetryTimer();
    const hadChanges = pending;
    pending = false;
    firstPendingAt = null;
    lastChangeAt = 0;

    const runController = new AbortController();
    controller = runController;
    const before = snapshot;
    const ranAt = lastRunAt;
    lastRunAt = Date.now();
    // A run made on coming back is dropped by the first thing typed, and the screen takes up each draft as soon as
    // it is stored, so that nothing is typed on the old words in between.
    let typed = false;
    const onTyping = (): void => {
      typed = true;
      runController.abort();
    };
    const store = !onComingBack ? d.store : {
      ...d.store,
      replaceIf: async (...args: Parameters<typeof d.store.replaceIf>) => {
        const written = await d.store.replaceIf(...args);
        if (written && args[1] !== null && !stopped) d.onSynced();
        return written;
      },
    };
    // A paper with an answer on its way is left alone by this run: its remote body is not taken up under the
    // answer and nothing of it is uploaded over the other laptop's words. The other papers sync as ever. The paper
    // is read once the last answer has landed or failed.
    const heldAtRun = new Set(papersWithAnswerOnWay(Date.now()));
    if (heldAtRun.size > 0 && autoDrive) answerReadWanted = true;
    // The same papers for both lists: a hold that starts or ends midway must not leave a paper in only one of them.
    const activeDrive: DriveApi = heldAtRun.size === 0 ? active : {
      ...active,
      listRemote: async () => (await active.listRemote()).filter((file) => !heldAtRun.has(file.draftId)),
    };
    const runStore: DraftStore = {
      ...store,
      all: async () => (await store.all()).filter((record) => !heldAtRun.has(record.meta.id)
        && !isSampleMatter(record.meta) && !isSampleMatter(record.body)),
    };
    if (onComingBack) document.addEventListener('input', onTyping, true);
    publish({ state: 'syncing', lastSyncedAt: snapshot.lastSyncedAt, message: null, pending: false });

    const run = (async () => {
      let failed = false;
      let unfetched = 0;
      let accountFailure: { message: string; mismatch: boolean; refused: boolean; needsPermission: boolean } | null = null;
      try {
        await d.syncDrafts(runStore, activeDrive, d.merge, d.now, d.newId, {
          signal: runController.signal,
          deviceId: d.deviceId,
        });
      } catch (error) {
        // A failed run may still have written some drafts, so the list is reloaded below.
        failed = true;
        unfetched = (error as { unfetched?: number } | null)?.unfetched ?? 0;
        if (error instanceof DriveAccountError) {
          accountFailure = {
            message: error.reason === 'mismatch' ? DIFFERENT_ACCOUNT : CHECK_FAILED,
            mismatch: error.reason === 'mismatch',
            refused: tokenRefused(error),
            needsPermission: error instanceof DrivePermissionError,
          };
          // A token of another account, or one Google refused (401), is no longer usable: forget it.
          // A check that could not run keeps it: the token may still be good.
          if (tokenRefused(error)) forgetToken();
          else dropClient();
        }
      }

      running = null;
      controller = null;
      if (onComingBack) document.removeEventListener('input', onTyping, true);
      if (stopped) return;

      // Dropped for typing: nothing is claimed for it, and what waited before still waits.
      if (typed && accountFailure === null) {
        lastRunAt = ranAt;
        if (hadChanges || pending) {
          pending = true;
          if (firstPendingAt === null) firstPendingAt = Date.now();
        }
        publish({ ...before, pending });
        d.onSynced();
        if (before.state === 'error') scheduleRetry();
        else schedulePending();
        return;
      }

      if (accountFailure !== null) {
        verified = false;
        if (accountFailure.mismatch) {
          pending = false;
          firstPendingAt = null;
          lastChangeAt = 0;
          retryCount = 0;
          checkRetryCount = 0;
          checkRetrying = false;
          clearPendingTimer();
          clearRetryTimer();
          clearCheckRetryTimer();
          publish({ state: 'not_connected', lastSyncedAt: snapshot.lastSyncedAt, message: accountFailure.message, pending: false });
        } else if (accountFailure.refused) {
          // A 401 refuses the token for good, so with no renewal it cannot come back: stop retrying
          // by itself and keep the existing reconnect message.
          if (hadChanges || pending) {
            pending = true;
            if (firstPendingAt === null) firstPendingAt = Date.now();
          }
          checkRetrying = false;
          clearPendingTimer();
          clearRetryTimer();
          clearCheckRetryTimer();
          const { message, needsPermission } = accountFailure;
          publish({ state: 'not_connected', lastSyncedAt: snapshot.lastSyncedAt, message, pending, needsPermission });
        } else {
          if (hadChanges || pending) {
            pending = true;
            if (firstPendingAt === null) firstPendingAt = Date.now();
          }
          clearPendingTimer();
          clearRetryTimer();
          publish({ state: 'not_connected', lastSyncedAt: snapshot.lastSyncedAt, message: accountFailure.message, pending });
          if (autoDrive) {
            checkRetrying = true;
            scheduleCheckRetry();
          }
        }
        d.onSynced();
        return;
      }

      if (failed) {
        // A change that waited, or one that came during the run, is still waiting after a failed run.
        if (hadChanges || pending) {
          pending = true;
          if (firstPendingAt === null) firstPendingAt = Date.now();
          clearPendingTimer();
        }
        publish({ state: 'error', lastSyncedAt: snapshot.lastSyncedAt, message: SYNC_FAILED, pending, unfetched });
        d.onSynced();
        scheduleRetry();
        return;
      }

      retryCount = 0;
      clearRetryTimer();
      publish({ state: 'idle', lastSyncedAt: d.now(), message: null, pending });
      d.onSynced();
      if (pending) schedulePending();
      maybeAnswerRead();
    })();

    running = run;
    return run;
  };

  // Reads again the papers a run left alone because an answer for them was on its way, once the last answer has
  // landed or failed. A request that never ends holds nothing for good: the read goes ahead at its time limit.
  const maybeAnswerRead = (): void => {
    if (stopped || !autoDrive || !answerReadWanted) return;
    const now = Date.now();
    const held = papersWithAnswerOnWay(now);
    if (held.length > 0) {
      let wait = Infinity;
      for (const id of held) {
        const until = answerOnWayUntil(id);
        if (until !== null) wait = Math.min(wait, Math.max(0, until - now));
      }
      clearAnswerReadTimer();
      if (Number.isFinite(wait)) {
        answerReadTimer = setTimeout(() => {
          answerReadTimer = null;
          maybeAnswerRead();
        }, wait);
      }
      return;
    }
    if (running !== null || checking !== null || !verified || drive === null) return;
    clearAnswerReadTimer();
    answerReadWanted = false;
    void runSync();
  };

  autoRun = (): void => {
    if (stopped || !autoDrive || !pending) return;
    if (running !== null || checking !== null || !verified || drive === null) return;
    void runSync();
  };

  const noteLocalChange = (): void => {
    if (stopped || !autoDrive) return;
    listen();
    pending = true;
    retryCount = 0;
    const at = Date.now();
    if (firstPendingAt === null) firstPendingAt = at;
    lastChangeAt = at;
    publish({ ...snapshot, pending: true });
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      clearPendingTimer();
      clearRetryTimer();
      autoRun();
      return;
    }
    clearRetryTimer();
    schedulePending();
  };

  const setAutoDrive = (): void => {
    if (stopped || autoDrive) return;
    autoDrive = true;
    listen();
  };

  const handleCheckFailure = (message: string | null, forget: boolean, needsPermission = false): void => {
    verified = false;
    if (forget) forgetToken();
    else dropClient();
    if (message === DIFFERENT_ACCOUNT) {
      pending = false;
      firstPendingAt = null;
      lastChangeAt = 0;
      retryCount = 0;
      checkRetryCount = 0;
      checkRetrying = false;
      clearPendingTimer();
      clearRetryTimer();
      clearCheckRetryTimer();
      publish({ state: 'not_connected', lastSyncedAt: snapshot.lastSyncedAt, message: DIFFERENT_ACCOUNT, pending: false });
      return;
    }
    publish({
      state: 'not_connected',
      lastSyncedAt: snapshot.lastSyncedAt,
      message: message ?? DRIVE_UNREACHABLE,
      pending,
      needsPermission,
    });
    // A token that was refused (a 401 with no renewal) cannot come back, so the check is not retried
    // by itself: the advocate connects again with the message already shown.
    if (autoDrive && !forget) {
      checkRetrying = true;
      clearPendingTimer();
      clearRetryTimer();
      listen();
      scheduleCheckRetry();
    }
  };

  // Runs the account check, then the first sync. Everything before the first await
  // happens inside the advocate's click, so Google's pop-up opens there.
  const startCheck = (retry: boolean): Promise<void> => {
    if (stopped) return Promise.resolve();
    if (running !== null) return running;
    if (checking !== null) return checking;
    if (drive !== null) return verified ? runSync() : Promise.resolve();
    if (!retry) {
      clearCheckRetryTimer();
      checkRetryCount = 0;
    }
    verified = false;
    checkRetrying = false;
    if (autoDrive) listen();

    // A fresh connect may hand back the same shared token source (redirect mode), so held handles
    // stay until forgetToken() or stop(): revoking one here would forget the kept token before it is
    // reopened. A source replaced by a new one keeps its handle too, so stop() revokes every source.
    const opened = d.openDrive(d.email);
    const emailCheck = opened.drive.accountEmail();
    drive = opened.drive;
    heldRevokes.add(opened.revoke);

    const check = (async (): Promise<void> => {
      try {
        let accountEmail: string;
        try {
          accountEmail = await emailCheck;
        } catch (error) {
          if (stopped) return;
          // Drive is dropped either way, so the screen must offer Connect again: 'error' is
          // kept for a sync that failed while Drive was still live and Sync now can retry.
          handleCheckFailure(accountMessage(error), tokenRefused(error), error instanceof DrivePermissionError);
          return;
        }

        if (stopped) {
          forgetToken();
          return;
        }

        if (!sameEmail(accountEmail, d.email)) {
          handleCheckFailure(DIFFERENT_ACCOUNT, true);
          return;
        }

        verified = true;
        checkRetrying = false;
        checkRetryCount = 0;
        clearCheckRetryTimer();
        await runSync();
      } finally {
        checking = null;
        // An answer that ended while this check was open found it open and read nothing: the paper is read now.
        maybeAnswerRead();
      }
    })();

    checking = check;
    return check;
  };

  const connect = (): Promise<void> => startCheck(false);

  const syncNow = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    // Before the check has passed there is nothing to sync and nothing new to start.
    if (checking !== null) return checking;
    if (drive === null || !verified) return Promise.resolve();
    return runSync();
  };

  const stop = (): void => {
    stopped = true;
    clearPendingTimer();
    clearRetryTimer();
    clearCheckRetryTimer();
    clearAnswerReadTimer();
    answerReadWanted = false;
    stopListening();
    pending = false;
    firstPendingAt = null;
    lastChangeAt = 0;
    verified = false;
    checkRetrying = false;
    controller?.abort();
    controller = null;
    forgetToken();
  };

  const session: SyncSessionWithChange = { connect, syncNow, stop, snapshot: () => snapshot, noteLocalChange, setAutoDrive };
  return session;
};
