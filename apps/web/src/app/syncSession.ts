// Drive sync for one signed-in account. The token source is opened only from the
// advocate's click, the sync runs one at a time and stop() silences everything.
import { DriveAccountError, type CreateSyncSession, type DriveApi, type SyncSnapshot } from '../contract';

const NOT_CONNECTED: SyncSnapshot = { state: 'not_connected', lastSyncedAt: null, message: null };

const DIFFERENT_ACCOUNT = 'Google Drive is signed in with a different account.';
const CHECK_FAILED = 'Google Drive could not be checked for this account. Try connecting again.';
const DRIVE_UNREACHABLE = 'Google Drive could not be reached. Nothing on this device was changed.';
const SYNC_FAILED = 'Sync failed. Your drafts are safe on this device.';

const sameEmail = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The message for a token minted for another account, or for a check that could not run. */
const accountMessage = (error: unknown): string | null =>
  error instanceof DriveAccountError ? (error.reason === 'mismatch' ? DIFFERENT_ACCOUNT : CHECK_FAILED) : null;

export const createSyncSession: CreateSyncSession = (d) => {
  let snapshot: SyncSnapshot = NOT_CONNECTED;
  let drive: DriveApi | null = null;
  let revokeDrive: (() => void) | null = null;
  let running: Promise<void> | null = null;
  // The account check is a step of its own: until it answers, a second click and
  // syncNow must wait for it rather than start anything.
  let checking: Promise<void> | null = null;
  let controller: AbortController | null = null;
  let stopped = false;

  // After stop() the snapshot still answers, but nothing is reported outwards.
  const publish = (next: SyncSnapshot): void => {
    snapshot = next;
    if (!stopped) d.onChange(next);
  };

  const dropDrive = (): void => {
    revokeDrive?.();
    revokeDrive = null;
    drive = null;
  };

  const runSync = (): Promise<void> => {
    const active = drive;
    if (stopped || active === null) return Promise.resolve();
    if (running !== null) return running;

    const runController = new AbortController();
    controller = runController;
    publish({ state: 'syncing', lastSyncedAt: snapshot.lastSyncedAt, message: null });

    const run = (async () => {
      let failed = false;
      let accountFailure: string | null = null;
      try {
        await d.syncDrafts(d.store, active, d.merge, d.now, d.newId, {
          signal: runController.signal,
          deviceId: d.deviceId,
        });
      } catch (error) {
        // A failed run may still have written some drafts, so the list is reloaded below.
        failed = true;
        accountFailure = accountMessage(error);
        // A token of another account is no longer usable: revoke it and stop here.
        if (accountFailure !== null) dropDrive();
      }

      if (!stopped) {
        publish(
          accountFailure !== null
            ? { state: 'not_connected', lastSyncedAt: snapshot.lastSyncedAt, message: accountFailure }
            : failed
              ? { state: 'error', lastSyncedAt: snapshot.lastSyncedAt, message: SYNC_FAILED }
              : { state: 'idle', lastSyncedAt: d.now(), message: null },
        );
        d.onSynced();
      }

      // Only one run exists at a time, so the shared slots are cleared unconditionally.
      running = null;
      controller = null;
    })();

    running = run;
    return run;
  };

  // Runs the account check, then the first sync. Everything before the first await
  // happens inside the advocate's click, so Google's pop-up opens there.
  const connect = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    if (running !== null) return running;
    if (checking !== null) return checking;
    if (drive !== null) return runSync();

    const opened = d.openDrive(d.email);
    const emailCheck = opened.drive.accountEmail();
    drive = opened.drive;
    revokeDrive = opened.revoke;

    const check = (async (): Promise<void> => {
      try {
        let accountEmail: string;
        try {
          accountEmail = await emailCheck;
        } catch (error) {
          if (stopped) return;
          const message = accountMessage(error);
          dropDrive();
          // Drive is dropped either way, so the screen must offer Connect again: 'error' is
          // kept for a sync that failed while Drive was still live and Sync now can retry.
          publish({
            state: 'not_connected',
            lastSyncedAt: snapshot.lastSyncedAt,
            message: message ?? DRIVE_UNREACHABLE,
          });
          return;
        }

        if (stopped) {
          dropDrive();
          return;
        }

        if (!sameEmail(accountEmail, d.email)) {
          dropDrive();
          publish({ state: 'not_connected', lastSyncedAt: snapshot.lastSyncedAt, message: DIFFERENT_ACCOUNT });
          return;
        }

        await runSync();
      } finally {
        checking = null;
      }
    })();

    checking = check;
    return check;
  };

  const syncNow = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    // Before the check has passed there is nothing to sync and nothing new to start.
    if (checking !== null) return checking;
    if (drive === null) return Promise.resolve();
    return runSync();
  };

  const stop = (): void => {
    stopped = true;
    controller?.abort();
    controller = null;
    dropDrive();
  };

  return { connect, syncNow, stop, snapshot: () => snapshot };
};
