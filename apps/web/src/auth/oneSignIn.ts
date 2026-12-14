// One sign-in, site side: one Google button in redirect mode, the older GoogleAuth in button mode.
// docs/ONE_SIGN_IN.md holds the rules this file keeps, including the order of init and the renewal rules.
import type { AuthAnswer, DriveAnswer } from '@arzi/core/apiAuth';
import type { DriveTokenSource, GoogleSession } from '../contract';
import type {
  AuthResult,
  CreateOneSignIn,
  RedirectKind,
  RedirectRequest,
  RedirectReturn,
  SignInNotice,
} from '../contractAuth';
import { sessionFromIdToken } from './tokenPayload';

const SIGNIN_KEY = 'arzi.signin';
const RENEW_BEFORE_MS = 5 * 60_000;
const DRIVE_REUSE_MS = 60_000;
const RETRY_FIRST_MS = 30_000;
const RETRY_SECOND_MS = 60_000;
const RETRY_LATER_MS = 2 * 60_000;

interface RememberedSignIn {
  sub: string;
  drive: boolean;
}

interface RenewOutcome {
  result: AuthResult<AuthAnswer>;
  /** The renewed ID token was taken and listeners were told. */
  sessionUpdated: boolean;
  /** The answer belonged to another load or another account and was not used. */
  dropped: boolean;
  /** The answer was an accepted renew for the session still in hand. */
  applied: boolean;
}

const readDriveAnswer = (value: unknown): DriveAnswer => {
  if (typeof value === 'object' && value !== null) {
    const d = value as Record<string, unknown>;
    if (
      d.state === 'granted' &&
      typeof d.accessToken === 'string' &&
      d.accessToken !== '' &&
      typeof d.expiresInSeconds === 'number' &&
      Number.isFinite(d.expiresInSeconds) &&
      d.expiresInSeconds > 0
    ) {
      return { state: 'granted', accessToken: d.accessToken, expiresInSeconds: d.expiresInSeconds };
    }
  }
  return { state: 'off' };
};

// A missing or damaged field falls back to the safe reading: no Drive token and no consent loop.
const readAuthAnswer = (value: unknown): AuthAnswer | null => {
  if (typeof value !== 'object' || value === null) return null;
  const a = value as Record<string, unknown>;
  const idToken = typeof a.idToken === 'string' ? a.idToken : null;
  return { idToken, drive: readDriveAnswer(a.drive), needsConsent: a.needsConsent === true };
};

const readResult = <T>(raw: unknown, readData: (value: unknown) => T | null): AuthResult<T> => {
  if (typeof raw === 'object' && raw !== null) {
    const r = raw as Record<string, unknown>;
    if (r.ok === true) {
      const data = readData(r.data);
      if (data !== null) return { ok: true, data };
    } else if (r.ok === false) {
      const reason = r.reason;
      if (reason === 'refused' || reason === 'not_allowed' || reason === 'unavailable') {
        return { ok: false, reason };
      }
    }
  }
  return { ok: false, reason: 'unavailable' };
};

const readDisconnectResult = (raw: unknown): AuthResult<null> => {
  if (typeof raw === 'object' && raw !== null) {
    const r = raw as Record<string, unknown>;
    if (r.ok === true) return { ok: true, data: null };
    if (r.ok === false) {
      const reason = r.reason;
      if (reason === 'refused' || reason === 'not_allowed' || reason === 'unavailable') {
        return { ok: false, reason };
      }
    }
  }
  return { ok: false, reason: 'unavailable' };
};

// A damaged return is read as a mismatch, which never calls the relay.
const readReturn = (value: unknown): RedirectReturn | null => {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (r.kind === 'none' || r.kind === 'quiet' || r.kind === 'refused' || r.kind === 'mismatch') {
    return { kind: r.kind };
  }
  if (r.kind === 'code') {
    if (typeof r.code !== 'string' || r.code === '') return null;
    if (typeof r.codeVerifier !== 'string' || r.codeVerifier === '') return null;
    const asked = r.asked;
    const safeAsked: RedirectKind =
      asked === 'normal' || asked === 'choose' || asked === 'consent' || asked === 'silent' ? asked : 'choose';
    return { kind: 'code', code: r.code, codeVerifier: r.codeVerifier, drive: r.drive === true, asked: safeAsked };
  }
  return null;
};

export const createOneSignIn: CreateOneSignIn = (deps) => {
  const { older, redirect, client, storage, nowMs, setTimer, clearTimer, onWake, isOnline } = deps;

  // 'redirect' until a clear oneSignIn: false chooses the older button. A relay that did not answer never does.
  let modeState: 'redirect' | 'button' = 'redirect';
  let noticeState: SignInNotice = null;

  // All tokens live in this closure only. The ID token and Drive token never touch storage.
  let session: GoogleSession | null = null;
  let driveGrantedState = false;
  let driveToken: { accessToken: string; expiresAtMs: number } | null = null;
  let pendingConsent = false;

  // bumped whenever the session ends or changes, so late answers from an earlier one are dropped
  let epoch = 0;
  // bumped when the cached Drive token is revoked, so a renewal already on its way cannot put it back
  let driveGeneration = 0;

  let renewFailures = 0;
  let renewExhausted = false;
  let renewCycle: Promise<RenewOutcome> | null = null;

  let renewHandle: unknown = null;
  let renewTimerActive = false;
  let expiryHandle: unknown = null;
  let expiryTimerActive = false;

  let driveInFlight: Promise<string> | null = null;

  let capturedReturn: RedirectReturn | null = null;
  let initPromise: Promise<void> | null = null;

  const listeners = new Set<(s: GoogleSession | null) => void>();
  const olderUnsubscribers = new Map<(s: GoogleSession | null) => void, () => void>();

  const notifyLocal = (value: GoogleSession | null): void => {
    for (const listener of [...listeners]) listener(value);
  };

  const clearRenewTimer = (): void => {
    if (!renewTimerActive) return;
    renewTimerActive = false;
    const handle = renewHandle;
    renewHandle = null;
    clearTimer(handle);
  };

  const clearExpiryTimer = (): void => {
    if (!expiryTimerActive) return;
    expiryTimerActive = false;
    const handle = expiryHandle;
    expiryHandle = null;
    clearTimer(handle);
  };

  const readRemembered = (): RememberedSignIn | null => {
    let raw: string | null;
    try {
      raw = storage.getItem(SIGNIN_KEY);
    } catch {
      return null;
    }
    if (typeof raw !== 'string' || raw === '') return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const o = parsed as Record<string, unknown>;
    const keys = Object.keys(o);
    if (keys.length !== 2 || !keys.includes('sub') || !keys.includes('drive')) return null;
    if (typeof o.sub !== 'string' || o.sub === '') return null;
    if (typeof o.drive !== 'boolean') return null;
    return { sub: o.sub, drive: o.drive };
  };

  const persistRemembered = (): void => {
    if (!session) return;
    try {
      storage.setItem(SIGNIN_KEY, JSON.stringify({ sub: session.sub, drive: driveGrantedState }));
    } catch {
      // Storage is only a hint for the next load; sign-in does not fail because it is full or blocked.
    }
  };

  const applyDriveAnswer = (answer: DriveAnswer): void => {
    if (answer.state === 'granted') {
      driveGrantedState = true;
      driveToken = { accessToken: answer.accessToken, expiresAtMs: nowMs() + answer.expiresInSeconds * 1000 };
    } else {
      driveGrantedState = false;
      driveToken = null;
    }
  };

  const endSession = (): void => {
    if (!session) return;
    epoch += 1;
    driveGeneration += 1;
    session = null;
    driveGrantedState = false;
    driveToken = null;
    renewCycle = null;
    driveInFlight = null;
    renewFailures = 0;
    renewExhausted = false;
    clearRenewTimer();
    clearExpiryTimer();
    notifyLocal(null);
  };

  const onExpiryTimer = (): void => {
    expiryTimerActive = false;
    expiryHandle = null;
    const current = session;
    if (!current) return;
    if (nowMs() < current.expiresAtMs) {
      // The clock moved back; keep the end of the session where the token says it is.
      expiryTimerActive = true;
      expiryHandle = setTimer(onExpiryTimer, current.expiresAtMs - nowMs());
      return;
    }
    endSession();
  };

  const armSessionTimers = (): void => {
    clearRenewTimer();
    clearExpiryTimer();
    const current = session;
    if (!current) return;
    const now = nowMs();
    expiryTimerActive = true;
    expiryHandle = setTimer(onExpiryTimer, Math.max(0, current.expiresAtMs - now));
    const renewAt = current.expiresAtMs - RENEW_BEFORE_MS;
    renewTimerActive = true;
    renewHandle = setTimer(onRenewTimer, Math.max(0, renewAt - now));
  };

  const scheduleRenewRetry = (): void => {
    const current = session;
    if (!current) return;
    const now = nowMs();
    if (now >= current.expiresAtMs) {
      endSession();
      return;
    }
    const wait = renewFailures === 0 ? RETRY_FIRST_MS : renewFailures === 1 ? RETRY_SECOND_MS : RETRY_LATER_MS;
    renewFailures += 1;
    clearRenewTimer();
    const delay = Math.min(wait, current.expiresAtMs - now);
    renewTimerActive = true;
    renewHandle = setTimer(onRenewTimer, delay);
  };

  const applyRenewResult = (
    raw: unknown,
    startedEpoch: number,
    startedSession: GoogleSession,
  ): RenewOutcome => {
    const result = readResult(raw, readAuthAnswer);
    if (startedEpoch !== epoch || session !== startedSession) {
      return { result, sessionUpdated: false, dropped: true, applied: false };
    }
    if (!result.ok) {
      scheduleRenewRetry();
      return { result, sessionUpdated: false, dropped: false, applied: false };
    }
    const data = result.data;
    if (data.idToken === null) {
      // No new ID token came: the session in hand simply runs to its end.
      clearRenewTimer();
      renewExhausted = true;
      pendingConsent = data.needsConsent;
      applyDriveAnswer(data.drive);
      persistRemembered();
      return { result, sessionUpdated: false, dropped: false, applied: true };
    }
    const parsed = sessionFromIdToken(data.idToken);
    if (!parsed || parsed.sub !== startedSession.sub || parsed.expiresAtMs <= nowMs()) {
      // A renewed token of another account (or a damaged one) is dropped and counts as a failed renewal.
      scheduleRenewRetry();
      return { result, sessionUpdated: false, dropped: true, applied: false };
    }
    session = { idToken: data.idToken, email: parsed.email, sub: parsed.sub, expiresAtMs: parsed.expiresAtMs };
    renewFailures = 0;
    renewExhausted = false;
    pendingConsent = data.needsConsent;
    applyDriveAnswer(data.drive);
    persistRemembered();
    armSessionTimers();
    notifyLocal(session);
    return { result, sessionUpdated: true, dropped: false, applied: true };
  };

  // One renewal at a time: the timer, wake and driveTokens all share the promise already on its way.
  const renewNow = (): Promise<RenewOutcome> => {
    if (renewCycle) return renewCycle;
    const current = session;
    const startedEpoch = epoch;
    if (!current || nowMs() >= current.expiresAtMs) {
      return Promise.resolve({
        result: { ok: false, reason: 'unavailable' },
        sessionUpdated: false,
        dropped: true,
        applied: false,
      });
    }
    clearRenewTimer();
    let raw: Promise<AuthResult<AuthAnswer>>;
    try {
      raw = Promise.resolve(client.renew(current.idToken));
    } catch {
      raw = Promise.resolve({ ok: false, reason: 'unavailable' });
    }
    const p = raw.then(
      (result) => applyRenewResult(result, startedEpoch, current),
      () => applyRenewResult({ ok: false, reason: 'unavailable' }, startedEpoch, current),
    );
    renewCycle = p;
    void p.then(() => {
      if (renewCycle === p) renewCycle = null;
    });
    return p;
  };

  const attemptScheduledRenew = (): void => {
    const current = session;
    if (!current || renewExhausted) return;
    if (nowMs() >= current.expiresAtMs) {
      endSession();
      return;
    }
    if (renewCycle) return;
    void renewNow();
  };

  const onRenewTimer = (): void => {
    renewTimerActive = false;
    renewHandle = null;
    attemptScheduledRenew();
  };

  const handleWake = (): void => {
    if (modeState !== 'redirect') return;
    const current = session;
    if (!current) return;
    const now = nowMs();
    if (now >= current.expiresAtMs) {
      endSession();
      return;
    }
    if (renewExhausted) return;
    if (current.expiresAtMs - now < RENEW_BEFORE_MS && !renewCycle) {
      clearRenewTimer();
      attemptScheduledRenew();
    }
  };

  onWake(handleWake);

  const startAutoRedirect = (request: RedirectRequest): Promise<void> => {
    let started: Promise<void>;
    try {
      started = Promise.resolve(redirect.start(request));
    } catch {
      noticeState = 'unavailable';
      return Promise.resolve();
    }
    // On success the promise stays pending: the browser is leaving, so the screen keeps saying it is loading.
    return new Promise<void>((resolve) => {
      started.then(
        () => undefined,
        () => {
          noticeState = 'unavailable';
          resolve();
        },
      );
    });
  };

  const handleCode = async (ret: {
    kind: 'code';
    code: string;
    codeVerifier: string;
    drive: boolean;
    asked: RedirectKind;
  }): Promise<void> => {
    const startedEpoch = epoch;
    let raw: unknown;
    try {
      raw = await client.code(ret.code, ret.codeVerifier);
    } catch {
      raw = null;
    }
    // A late answer after a sign-out is dropped.
    if (startedEpoch !== epoch) return;
    const result = readResult(raw, readAuthAnswer);
    if (!result.ok) {
      noticeState =
        result.reason === 'refused' ? 'refused' : result.reason === 'not_allowed' ? 'not_allowed' : 'unavailable';
      return;
    }
    const data = result.data;
    if (data.idToken === null) {
      noticeState = 'unavailable';
      return;
    }
    const parsed = sessionFromIdToken(data.idToken);
    if (!parsed || parsed.expiresAtMs <= nowMs()) {
      noticeState = 'unavailable';
      return;
    }
    epoch += 1;
    driveGeneration += 1;
    const established: GoogleSession = {
      idToken: data.idToken,
      email: parsed.email,
      sub: parsed.sub,
      expiresAtMs: parsed.expiresAtMs,
    };
    session = established;
    driveGrantedState = false;
    driveToken = null;
    driveInFlight = null;
    renewCycle = null;
    renewFailures = 0;
    renewExhausted = false;
    pendingConsent = data.needsConsent;
    applyDriveAnswer(data.drive);
    persistRemembered();
    armSessionTimers();
    notifyLocal(established);
    if (session !== established) return;
    // needsConsent after a normal or silent request starts one consent redirect; never after consent itself.
    if (data.needsConsent && (ret.asked === 'normal' || ret.asked === 'silent')) {
      await startAutoRedirect({ drive: ret.drive === true, kind: 'consent', accountHint: established.sub });
    }
  };

  const runInit = async (clientId: string): Promise<void> => {
    noticeState = null;
    // The address is cleaned first, on every kind of return. A retry after an unanswered /config reuses it.
    if (capturedReturn === null) {
      try {
        capturedReturn = readReturn(redirect.finish()) ?? { kind: 'mismatch' };
      } catch {
        capturedReturn = { kind: 'mismatch' };
      }
    }
    let offered: boolean | null;
    try {
      const answer = await client.oneSignIn();
      offered = answer === true ? true : answer === false ? false : null;
    } catch {
      offered = null;
    }
    if (offered === null) {
      noticeState = 'unavailable';
      throw new Error('The sign-in service could not be reached');
    }
    if (!offered) {
      modeState = 'button';
      // Listeners added before init ran live here too, so each one now hears the older object directly.
      for (const cb of [...listeners]) {
        olderUnsubscribers.set(cb, older.onChange(cb));
      }
      await older.init(clientId);
      return;
    }
    const ret = capturedReturn ?? { kind: 'none' };
    capturedReturn = null;
    if (ret.kind === 'mismatch') {
      noticeState = 'mismatch';
      return;
    }
    if (ret.kind === 'refused') {
      noticeState = 'refused';
      return;
    }
    if (ret.kind === 'quiet') {
      // A silent try that came back quiet is not repeated on this load and shows no error.
      noticeState = null;
      return;
    }
    if (ret.kind === 'none') {
      if (!isOnline()) return;
      const remembered = readRemembered();
      if (!remembered) return;
      await startAutoRedirect({ drive: remembered.drive, kind: 'silent', accountHint: remembered.sub });
      return;
    }
    await handleCode(ret);
  };

  const init = (clientId: string): Promise<void> => {
    if (initPromise !== null) return initPromise;
    let p: Promise<void> = runInit(clientId);
    p = p.catch((err: unknown) => {
      if (initPromise === p) initPromise = null;
      throw err;
    });
    initPromise = p;
    return p;
  };

  const activeSession = (): GoogleSession | null => {
    if (!session) return null;
    if (nowMs() >= session.expiresAtMs) return null;
    return session;
  };

  const current = (): GoogleSession | null => {
    if (modeState === 'button') return older.current();
    if (session && nowMs() >= session.expiresAtMs) endSession();
    return session;
  };

  const renderButton = (el: HTMLElement): void => {
    if (modeState === 'button') older.renderButton(el);
  };

  const onChange = (cb: (s: GoogleSession | null) => void): (() => void) => {
    if (modeState === 'button') return older.onChange(cb);
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
      const unsubscribeOlder = olderUnsubscribers.get(cb);
      if (unsubscribeOlder) {
        olderUnsubscribers.delete(cb);
        unsubscribeOlder();
      }
    };
  };

  const signOut = (): void => {
    if (modeState === 'button') {
      older.signOut();
      return;
    }
    epoch += 1;
    driveGeneration += 1;
    session = null;
    driveGrantedState = false;
    driveToken = null;
    pendingConsent = false;
    renewFailures = 0;
    renewExhausted = false;
    renewCycle = null;
    driveInFlight = null;
    capturedReturn = null;
    noticeState = null;
    clearRenewTimer();
    clearExpiryTimer();
    try {
      storage.removeItem(SIGNIN_KEY);
    } catch {
      // Nothing more can be done when storage refuses the removal.
    }
    notifyLocal(null);
  };

  const begin = (o: { drive: boolean; choose?: boolean }): void => {
    if (modeState !== 'redirect') return;
    const remembered = readRemembered();
    const kind: RedirectKind = o.choose ? 'choose' : pendingConsent ? 'consent' : 'normal';
    // login_hint carries the account id (sub), never the email. A choose request needs Google's account list.
    const hint = o.choose ? undefined : session?.sub ?? remembered?.sub;
    const request: RedirectRequest = { drive: o.drive === true, kind };
    if (hint !== undefined) request.accountHint = hint;
    try {
      const started = redirect.start(request);
      if (started && typeof started.catch === 'function') {
        void started.catch(() => {
          noticeState = 'unavailable';
        });
      }
    } catch {
      noticeState = 'unavailable';
    }
  };

  const driveGranted = (): boolean => {
    if (modeState === 'button') return false;
    if (!driveGrantedState || !activeSession()) return false;
    return true;
  };

  const getAccessToken = (): Promise<string> => {
    if (modeState !== 'redirect') return Promise.reject(new Error('Drive is not available'));
    const currentSession = session;
    if (!currentSession || nowMs() >= currentSession.expiresAtMs) return Promise.reject(new Error('Not signed in'));
    if (!driveGrantedState) return Promise.reject(new Error('Drive is not allowed'));
    if (driveToken && nowMs() < driveToken.expiresAtMs - DRIVE_REUSE_MS) {
      return Promise.resolve(driveToken.accessToken);
    }
    if (driveInFlight) return driveInFlight;
    const startedEpoch = epoch;
    const startedDriveGeneration = driveGeneration;
    const p: Promise<string> = renewNow().then(
      (outcome) => {
        if (driveInFlight === p) driveInFlight = null;
        if (startedEpoch !== epoch || startedDriveGeneration !== driveGeneration) {
          throw new Error('Signed out');
        }
        if (!outcome.applied || !driveGrantedState || !driveToken) {
          throw new Error('Drive token could not be renewed');
        }
        return driveToken.accessToken;
      },
      () => {
        if (driveInFlight === p) driveInFlight = null;
        throw new Error('Drive token could not be renewed');
      },
    );
    driveInFlight = p;
    return p;
  };

  const revokeDriveToken = (): void => {
    driveGeneration += 1;
    driveToken = null;
    driveInFlight = null;
  };

  const driveTokenSource: DriveTokenSource = { getAccessToken, revoke: revokeDriveToken };

  const disconnectDrive = async (): Promise<boolean> => {
    if (modeState === 'button') return false;
    const currentSession = session;
    if (!currentSession || nowMs() >= currentSession.expiresAtMs) return false;
    const startedEpoch = epoch;
    let raw: unknown;
    try {
      raw = await client.disconnect(currentSession.idToken);
    } catch {
      return false;
    }
    const result = readDisconnectResult(raw);
    if (!result.ok) return false;
    if (startedEpoch === epoch && session === currentSession) {
      driveGrantedState = false;
      driveToken = null;
      driveGeneration += 1;
      driveInFlight = null;
      pendingConsent = true;
      persistRemembered();
    }
    return true;
  };

  return {
    init,
    renderButton,
    current,
    onChange,
    signOut,
    mode: () => modeState,
    notice: () => noticeState,
    begin,
    driveGranted,
    driveTokens: () => driveTokenSource,
    disconnectDrive,
  };
};
