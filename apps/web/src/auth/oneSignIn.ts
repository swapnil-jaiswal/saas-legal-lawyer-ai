// One sign-in, site side: one Google button in redirect mode, the older GoogleAuth in button mode.
// docs/ONE_SIGN_IN.md holds the rules this file keeps, including the order of init and the renewal rules.
import { RENEWAL_LIFETIME_MS } from '@arzi/core/apiAuth';
import type { AuthRenewAnswer, DriveAnswer } from '@arzi/core/apiAuth';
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
const SIGNOUT_KEY = 'arzi.signout';
const BROWSER_KEY = 'arzi.browser';
const BROWSER_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;
const RENEW_BEFORE_MS = 5 * 60_000;
const DRIVE_REUSE_MS = 60_000;
const RETRY_FIRST_MS = 30_000;
const RETRY_SECOND_MS = 60_000;
const RETRY_LATER_MS = 2 * 60_000;
/** A renewal is never asked sooner than this after a successful renewal, so a short-lived token cannot loop. */
const RENEW_MIN_WAIT_MS = 30_000;
/** The longest wait a browser timer holds: 31 bits. A longer wait is cut here and armed again when it fires. */
const MAX_TIMER_MS = 2_147_483_647;
const timerDelay = (ms: number, minMs = 0): number => Math.min(Math.max(ms, minMs), MAX_TIMER_MS);
/** Google's codes do not live longer than this: an older one is not sent any more. */
const CODE_LIFETIME_MS = 10 * 60_000;

type RememberedSignIn =
  | { kind: 'account'; sub: string; drive: boolean }
  | { kind: 'choose' };

interface ParsedCodeAnswer {
  idToken: string | null;
  drive: DriveAnswer;
  renewKey: string | null;
  needsConsent: boolean;
}

interface ParsedRenewAnswer {
  idToken: string | null;
  drive: DriveAnswer;
}

interface RenewOutcome {
  result: AuthResult<ParsedRenewAnswer>;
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

const readReason = (value: unknown): 'refused' | 'not_allowed' | 'unavailable' | 'changed' | null =>
  value === 'refused' || value === 'not_allowed' || value === 'unavailable' || value === 'changed'
    ? value
    : null;

// A missing or damaged field falls back to the safe reading: no renewal key and no consent loop.
const readCodeAnswer = (value: unknown): ParsedCodeAnswer | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const a = value as Record<string, unknown>;
  const idToken = typeof a.idToken === 'string' && a.idToken !== '' ? a.idToken : null;
  const renewKey = typeof a.renewKey === 'string' && a.renewKey !== '' ? a.renewKey : null;
  return {
    idToken,
    drive: readDriveAnswer(a.drive),
    renewKey,
    needsConsent: a.needsConsent === true,
  };
};

const readRenewAnswer = (value: unknown): ParsedRenewAnswer | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const a = value as Record<string, unknown>;
  const idToken = typeof a.idToken === 'string' && a.idToken !== '' ? a.idToken : null;
  return { idToken, drive: readDriveAnswer(a.drive) };
};

const readResult = <T>(raw: unknown, readData: (value: unknown) => T | null): AuthResult<T> => {
  if (typeof raw === 'object' && raw !== null) {
    const r = raw as Record<string, unknown>;
    if (r.ok === true) {
      const data = readData(r.data);
      if (data !== null) return { ok: true, data };
    } else if (r.ok === false) {
      const reason = readReason(r.reason);
      if (reason !== null) return { ok: false, reason };
    }
  }
  return { ok: false, reason: 'unavailable' };
};

const readDisconnectResult = (raw: unknown): AuthResult<boolean> => {
  if (typeof raw === 'object' && raw !== null) {
    const r = raw as Record<string, unknown>;
    if (r.ok === true && typeof r.data === 'boolean') return { ok: true, data: r.data };
    if (r.ok === false) {
      const reason = readReason(r.reason);
      if (reason !== null) return { ok: false, reason };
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
    const mark = typeof r.mark === 'string' && r.mark !== '' ? r.mark : undefined;
    return {
      kind: 'code',
      code: r.code,
      codeVerifier: r.codeVerifier,
      drive: r.drive === true,
      asked: safeAsked,
      ...(mark !== undefined ? { mark } : {}),
    };
  }
  return null;
};

export const createOneSignIn: CreateOneSignIn = (deps) => {
  const { older, redirect, client, storage, nowMs, setTimer, clearTimer, onWake, isOnline, reload } = deps;

  // 'redirect' until a clear oneSignIn: false chooses the older button. A relay that did not answer never does.
  let modeState: 'redirect' | 'button' = 'redirect';
  let noticeState: SignInNotice = null;
  // The last sign-in or renewal named an account that is not approved. Kept apart from the notice, which a later
  // failed start overwrites, until a sign-in succeeds or another account is chosen, so the account list is offered
  // again without a hint of the refused account.
  let refusedAccount = false;

  // All tokens and the renewal key live in this closure only. Nothing secret touches storage.
  let session: GoogleSession | null = null;
  let driveGrantedState = false;
  let driveChosen = false;
  let driveToken: { accessToken: string; expiresAtMs: number } | null = null;
  let pendingConsent = false;
  let renewKey: string | null = null;
  let renewEndsAtMs: number | null = null;
  let needsSignInState = false;
  // A confirmed Disconnect ends Drive for this page, whatever renewal answers afterwards.
  let driveEnded = false;
  // The relay has lost one sign-in (404 or 503 not_configured): Sign in again reloads the page.
  let relayChanged = false;
  // The random id of this browser, kept in memory when localStorage refuses.
  let browserId: string | null = null;

  // bumped whenever the session ends or changes, so late answers from an earlier one are dropped
  let epoch = 0;
  // bumped when the cached Drive token is revoked, so a renewal already on its way cannot put it back
  let driveGeneration = 0;

  let renewFailures = 0;
  let renewCycle: Promise<RenewOutcome> | null = null;

  let renewHandle: unknown = null;
  let renewTimerActive = false;
  let expiryHandle: unknown = null;
  let expiryTimerActive = false;
  let lifeHandle: unknown = null;
  let lifeTimerActive = false;

  let driveInFlight: Promise<string> | null = null;

  let capturedReturn: RedirectReturn | null = null;
  let capturedAtMs = 0;
  let initPromise: Promise<void> | null = null;
  // /code failed for the moment: the next init runs the whole start again, and the spent code is never sent twice.
  let exchangeFailed = false;

  const listeners = new Set<(s: GoogleSession | null) => void>();
  const stateListeners = new Set<() => void>();
  const olderUnsubscribers = new Map<(s: GoogleSession | null) => void, () => void>();

  const notifyLocal = (value: GoogleSession | null): void => {
    for (const listener of [...listeners]) listener(value);
  };

  const notifyState = (): void => {
    if (modeState !== 'redirect') return;
    for (const run of [...stateListeners]) {
      try {
        run();
      } catch {
        // A listener is only told that state may have changed; its failure must not break the page.
      }
    }
  };

  const updateNotice = (value: SignInNotice): void => {
    if (noticeState === value) return;
    noticeState = value;
    notifyState();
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

  const clearLifeTimer = (): void => {
    if (!lifeTimerActive) return;
    lifeTimerActive = false;
    const handle = lifeHandle;
    lifeHandle = null;
    clearTimer(handle);
  };

  const clearSessionTimers = (): void => {
    clearRenewTimer();
    clearExpiryTimer();
    clearLifeTimer();
  };

  // A browser that refuses storage still shows Google's account list after a sign-out, as long as this page lives.
  let signedOutHere = false;
  // arzi.signin holds what this tab wrote. Only then does a different value mean that another tab changed it.
  let rememberedHere = false;
  // The arzi.signout mark this tab's session began with; a wake that finds another one signs this tab out.
  let sessionMark: string | null = null;

  // No mark on both sides is no difference: storage that refuses gives null here and the request kept none.
  const readPresentMark = (): string | null => {
    let raw: string | null;
    try {
      raw = storage.getItem(SIGNOUT_KEY);
    } catch {
      return null;
    }
    return typeof raw === 'string' && raw !== '' ? raw : null;
  };

  const writeSignOutMark = (): void => {
    try {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const mark = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      storage.setItem(SIGNOUT_KEY, mark);
    } catch {
      // Storage is only a hint for other tabs; sign-out does not fail because it refused.
    }
  };

  // The request keeps the sign-out mark it left with, so a sign-out done meanwhile can be seen on return.
  const withMark = (request: RedirectRequest): RedirectRequest => {
    const mark = readPresentMark();
    return mark === null ? request : { ...request, mark };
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
    if (keys.length === 1 && o.choose === true) return { kind: 'choose' };
    if (keys.length !== 2 || !keys.includes('sub') || !keys.includes('drive')) return null;
    if (typeof o.sub !== 'string' || o.sub === '') return null;
    if (typeof o.drive !== 'boolean') return null;
    return { kind: 'account', sub: o.sub, drive: o.drive };
  };

  const rememberSignIn = (): void => {
    if (!session) return;
    rememberedHere = false;
    try {
      storage.setItem(SIGNIN_KEY, JSON.stringify({ sub: session.sub, drive: driveGrantedState }));
    } catch {
      // Storage is only a hint for the next load; sign-in does not fail because it is full or blocked.
    }
    const kept = readRemembered();
    rememberedHere = kept !== null && kept.kind === 'account' && kept.sub === session.sub;
  };

  // A sign-out in one tab ends the others too: on a shared computer the next person must not find a tab that is
  // still signed in. The same holds when another tab was signed in as somebody else since, or wrote a new sign-out mark.
  const leaveIfSignedOutElsewhere = (): boolean => {
    if (modeState !== 'redirect' || session === null) return false;
    if (sessionMark !== readPresentMark()) {
      endSession();
      return true;
    }
    if (!rememberedHere) return false;
    const now = readRemembered();
    if (now === null || (now.kind === 'account' && now.sub === session.sub)) return false;
    endSession();
    return true;
  };

  const freshBrowserId = (): string => {
    let made: string;
    try {
      made = deps.newBrowserId();
    } catch {
      made = '';
    }
    if (typeof made !== 'string' || !BROWSER_PATTERN.test(made)) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      made = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    return made;
  };

  const getBrowserId = (): string => {
    if (browserId !== null) return browserId;
    let stored: string | null;
    try {
      stored = storage.getItem(BROWSER_KEY);
    } catch {
      stored = null;
    }
    if (typeof stored === 'string' && BROWSER_PATTERN.test(stored)) {
      browserId = stored;
      return stored;
    }
    const made = freshBrowserId();
    try {
      storage.setItem(BROWSER_KEY, made);
    } catch {
      // Kept in memory only; the next load makes a new one.
    }
    browserId = made;
    return made;
  };

  const rememberChoose = (): void => {
    try {
      storage.setItem(SIGNIN_KEY, JSON.stringify({ choose: true }));
    } catch {
      // Nothing more can be done when storage refuses the write.
    }
  };

  const removeRemembered = (): void => {
    try {
      storage.removeItem(SIGNIN_KEY);
    } catch {
      // A refusal to remove leaves only a hint that a later load may ignore.
    }
  };

  const applyDriveAnswer = (answer: DriveAnswer, chosen: boolean): void => {
    if (!driveEnded && chosen && answer.state === 'granted') {
      driveGrantedState = true;
      driveToken = { accessToken: answer.accessToken, expiresAtMs: nowMs() + answer.expiresInSeconds * 1000 };
    } else {
      driveGrantedState = false;
      driveToken = null;
    }
  };

  const clearDriveGrant = (): void => {
    driveGeneration += 1;
    driveGrantedState = false;
    driveToken = null;
    driveInFlight = null;
  };

  const markNeedsSignIn = (): void => {
    if (needsSignInState) return;
    needsSignInState = true;
    clearSessionTimers();
    notifyState();
  };

  // Local deadlines: the 7 days of renewal, or the token's end when there is no renewal key.
  const expireIfDue = (): void => {
    if (modeState !== 'redirect' || needsSignInState || !session) return;
    const now = nowMs();
    if (renewKey === null) {
      if (now >= session.expiresAtMs) markNeedsSignIn();
      return;
    }
    if (renewEndsAtMs !== null && now >= renewEndsAtMs) markNeedsSignIn();
  };

  const onExpiryTimer = (): void => {
    expiryTimerActive = false;
    expiryHandle = null;
    const current = session;
    if (!current || needsSignInState) return;
    const now = nowMs();
    if (now < current.expiresAtMs) {
      // The clock moved back, or a wait longer than a browser timer holds was cut: keep the end where it says.
      expiryTimerActive = true;
      expiryHandle = setTimer(onExpiryTimer, timerDelay(current.expiresAtMs - now));
      return;
    }
    if (renewKey === null) {
      markNeedsSignIn();
      return;
    }
    if (renewEndsAtMs !== null && now >= renewEndsAtMs) markNeedsSignIn();
  };

  const onLifeTimer = (): void => {
    lifeTimerActive = false;
    lifeHandle = null;
    if (!session || needsSignInState || renewEndsAtMs === null) return;
    const now = nowMs();
    if (now < renewEndsAtMs) {
      lifeTimerActive = true;
      lifeHandle = setTimer(onLifeTimer, timerDelay(renewEndsAtMs - now));
      return;
    }
    markNeedsSignIn();
  };

  const armSessionTimers = (): void => {
    clearSessionTimers();
    const current = session;
    if (!current || modeState !== 'redirect' || needsSignInState) return;
    const now = nowMs();
    if (renewKey === null) {
      // No renewal key: the session simply runs to the end of its token.
      expiryTimerActive = true;
      expiryHandle = setTimer(onExpiryTimer, timerDelay(current.expiresAtMs - now));
      return;
    }
    const renewAt = current.expiresAtMs - RENEW_BEFORE_MS;
    renewTimerActive = true;
    // At least 30 seconds after a successful renewal, whatever the new token's length says.
    renewHandle = setTimer(onRenewTimer, timerDelay(renewAt - now, RENEW_MIN_WAIT_MS));
    if (renewEndsAtMs !== null) {
      lifeTimerActive = true;
      lifeHandle = setTimer(onLifeTimer, timerDelay(renewEndsAtMs - now));
    }
  };

  const scheduleRenewRetry = (): void => {
    const current = session;
    if (!current || needsSignInState) return;
    if (renewKey === null) {
      if (nowMs() >= current.expiresAtMs) markNeedsSignIn();
      return;
    }
    const now = nowMs();
    if (renewEndsAtMs !== null && now >= renewEndsAtMs) {
      markNeedsSignIn();
      return;
    }
    const wait = renewFailures === 0 ? RETRY_FIRST_MS : renewFailures === 1 ? RETRY_SECOND_MS : RETRY_LATER_MS;
    renewFailures += 1;
    clearRenewTimer();
    // Retries go on after the ID token has ended, until the renewal key's 7 days are over.
    const delay = renewEndsAtMs === null ? wait : Math.min(wait, Math.max(0, renewEndsAtMs - now));
    renewTimerActive = true;
    renewHandle = setTimer(onRenewTimer, timerDelay(delay));
  };

  const applyRenewResult = (
    raw: unknown,
    startedEpoch: number,
    startedSession: GoogleSession,
    startedKey: string,
  ): RenewOutcome => {
    const result = readResult(raw, readRenewAnswer);
    if (
      needsSignInState ||
      startedEpoch !== epoch ||
      session !== startedSession ||
      renewKey !== startedKey
    ) {
      return { result, sessionUpdated: false, dropped: true, applied: false };
    }
    if (leaveIfSignedOutElsewhere()) return { result, sessionUpdated: false, dropped: true, applied: false };
    if (!result.ok) {
      if (result.reason === 'unavailable') {
        scheduleRenewRetry();
        return { result, sessionUpdated: false, dropped: false, applied: false };
      }
      if (result.reason === 'changed') {
        relayChanged = true;
        markNeedsSignIn();
        return { result, sessionUpdated: false, dropped: false, applied: false };
      }
      if (result.reason === 'refused') {
        pendingConsent = true;
        noticeState = 'refused';
      } else {
        clearDriveGrant();
        removeRemembered();
        noticeState = 'not_allowed';
        refusedAccount = true;
      }
      markNeedsSignIn();
      return { result, sessionUpdated: false, dropped: false, applied: false };
    }
    const data = result.data;
    const token = data.idToken;
    if (token === null) {
      // A damaged renewed token is dropped whole and counts as refused.
      pendingConsent = true;
      noticeState = 'refused';
      markNeedsSignIn();
      return { result, sessionUpdated: false, dropped: true, applied: false };
    }
    const parsed = sessionFromIdToken(token, nowMs());
    if (!parsed || parsed.sub !== startedSession.sub || parsed.expiresAtMs <= nowMs()) {
      // Another account's renewed token (or a damaged one) is dropped whole, its Drive token too.
      pendingConsent = true;
      noticeState = 'refused';
      markNeedsSignIn();
      return { result, sessionUpdated: false, dropped: true, applied: false };
    }
    session = { idToken: token, email: parsed.email, sub: parsed.sub, expiresAtMs: parsed.expiresAtMs };
    renewFailures = 0;
    pendingConsent = false;
    applyDriveAnswer(data.drive, driveChosen);
    rememberSignIn();
    armSessionTimers();
    notifyLocal(session);
    notifyState();
    return { result, sessionUpdated: true, dropped: false, applied: true };
  };

  // One renewal at a time: the timer, wake and driveTokens all share the promise already on its way.
  const renewNow = (): Promise<RenewOutcome> => {
    if (renewCycle) return renewCycle;
    leaveIfSignedOutElsewhere();
    const current = session;
    const startedEpoch = epoch;
    const startedKey = renewKey;
    if (
      modeState !== 'redirect' ||
      !current ||
      startedKey === null ||
      needsSignInState ||
      (renewEndsAtMs !== null && nowMs() >= renewEndsAtMs)
    ) {
      expireIfDue();
      return Promise.resolve({
        result: { ok: false, reason: 'unavailable' },
        sessionUpdated: false,
        dropped: true,
        applied: false,
      });
    }
    clearRenewTimer();
    let raw: Promise<AuthResult<AuthRenewAnswer>>;
    try {
      raw = Promise.resolve(client.renew({ sub: current.sub, renewKey: startedKey }));
    } catch {
      raw = Promise.resolve({ ok: false, reason: 'unavailable' });
    }
    const p = raw.then(
      (result) => applyRenewResult(result, startedEpoch, current, startedKey),
      () => applyRenewResult({ ok: false, reason: 'unavailable' }, startedEpoch, current, startedKey),
    );
    renewCycle = p;
    void p.then(() => {
      if (renewCycle === p) renewCycle = null;
    });
    return p;
  };

  const attemptScheduledRenew = (): void => {
    if (modeState !== 'redirect') return;
    expireIfDue();
    const current = session;
    if (!current || needsSignInState) return;
    const now = nowMs();
    if (now >= current.expiresAtMs && renewKey === null) {
      markNeedsSignIn();
      return;
    }
    if (renewCycle) return;
    const renewAt = current.expiresAtMs - RENEW_BEFORE_MS;
    if (renewKey !== null && renewFailures === 0 && now < renewAt) {
      // A scheduled renewal whose wait was cut at the longest browser timer: the renew point is still ahead.
      renewTimerActive = true;
      renewHandle = setTimer(onRenewTimer, timerDelay(renewAt - now, RENEW_MIN_WAIT_MS));
      return;
    }
    void renewNow();
  };

  const onRenewTimer = (): void => {
    renewTimerActive = false;
    renewHandle = null;
    attemptScheduledRenew();
  };

  const handleWake = (): void => {
    if (modeState !== 'redirect' || leaveIfSignedOutElsewhere()) return;
    expireIfDue();
    const current = session;
    if (!current || needsSignInState) return;
    if (renewKey === null) return;
    if (!isOnline()) return;
    const now = nowMs();
    if (renewEndsAtMs !== null && now >= renewEndsAtMs) {
      markNeedsSignIn();
      return;
    }
    const ended = now >= current.expiresAtMs;
    const close = current.expiresAtMs - now < RENEW_BEFORE_MS;
    if (!ended && !close) return;
    if (renewCycle) return;
    clearRenewTimer();
    void renewNow();
  };

  onWake(handleWake);

  const noticeForStartError = (err: unknown): SignInNotice => {
    if (err instanceof Error && err.message === 'storage_blocked') return 'storage_blocked';
    const name =
      typeof err === 'object' && err !== null && 'name' in err ? (err as { name?: unknown }).name : undefined;
    if (name === 'QuotaExceededError' || name === 'SecurityError') return 'storage_blocked';
    return 'unavailable';
  };

  const startAutoRedirect = (request: RedirectRequest): Promise<void> => {
    const failed = (err: unknown): void => {
      updateNotice(noticeForStartError(err));
    };
    let started: Promise<void>;
    try {
      started = Promise.resolve(redirect.start(withMark(request)));
    } catch (err) {
      failed(err);
      return Promise.resolve();
    }
    // On success the promise stays pending: the browser is leaving, so the screen keeps saying it is loading.
    return new Promise<void>((resolve) => {
      started.then(
        () => undefined,
        (err: unknown) => {
          failed(err);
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
    mark?: string;
  }): Promise<void> => {
    const startedEpoch = epoch;
    const browser = getBrowserId();
    let raw: unknown;
    try {
      raw = await client.code({
        code: ret.code,
        codeVerifier: ret.codeVerifier,
        drive: ret.drive === true,
        browser,
      });
    } catch {
      raw = null;
    }
    const answeredAt = nowMs();
    const result = readResult(raw, readCodeAnswer);
    // A return whose sign-out mark is not the present one is dropped, whatever kind of request it was and even when
    // somebody has signed in since. The session it just made is ended at the relay.
    const presentMark = readPresentMark();
    const retMark = typeof ret.mark === 'string' && ret.mark !== '' ? ret.mark : null;
    if (presentMark !== retMark) {
      if (result.ok && result.data.idToken !== null && result.data.renewKey !== null) {
        const dropped = sessionFromIdToken(result.data.idToken, answeredAt);
        if (dropped) {
          try {
            void Promise.resolve(client.signOut({ sub: dropped.sub, renewKey: result.data.renewKey })).catch(
              () => undefined,
            );
          } catch {
            // Best effort: the page is already signed out.
          }
        }
      }
      updateNotice(null);
      return;
    }
    // A late answer after a sign-out is dropped.
    if (startedEpoch !== epoch) return;
    if (!result.ok) {
      if (result.reason === 'unavailable' || result.reason === 'changed') exchangeFailed = true;
      if (result.reason === 'changed') relayChanged = true;
      if (result.reason === 'not_allowed') {
        removeRemembered();
        refusedAccount = true;
      }
      updateNotice(
        result.reason === 'refused' ? 'refused' : result.reason === 'not_allowed' ? 'not_allowed' : 'unavailable',
      );
      return;
    }
    const data = result.data;
    if (data.idToken === null) {
      updateNotice('unavailable');
      return;
    }
    const parsed = sessionFromIdToken(data.idToken, answeredAt);
    if (!parsed || parsed.expiresAtMs <= nowMs()) {
      updateNotice('unavailable');
      return;
    }
    epoch += 1;
    driveGeneration += 1;
    driveEnded = false;
    const established: GoogleSession = {
      idToken: data.idToken,
      email: parsed.email,
      sub: parsed.sub,
      expiresAtMs: parsed.expiresAtMs,
    };
    session = established;
    sessionMark = presentMark;
    driveChosen = ret.drive === true;
    driveGrantedState = false;
    driveToken = null;
    driveInFlight = null;
    renewCycle = null;
    renewFailures = 0;
    needsSignInState = false;
    renewKey = data.renewKey;
    renewEndsAtMs = renewKey === null ? null : answeredAt + RENEWAL_LIFETIME_MS;
    pendingConsent = data.needsConsent;
    refusedAccount = false;
    applyDriveAnswer(data.drive, driveChosen);
    rememberSignIn();
    armSessionTimers();
    notifyLocal(established);
    notifyState();
    if (session !== established) return;
    // needsConsent starts one consent redirect after any request but consent itself, so there is no loop.
    if (data.needsConsent && ret.asked !== 'consent') {
      await startAutoRedirect({ drive: ret.drive === true, kind: 'consent', accountHint: established.sub });
    }
  };

  const runInit = async (clientId: string): Promise<void> => {
    // The address is cleaned first, on every kind of return. A retry after an unanswered /config reuses it.
    if (capturedReturn === null) {
      try {
        capturedReturn = readReturn(redirect.finish()) ?? { kind: 'mismatch' };
      } catch {
        capturedReturn = { kind: 'mismatch' };
      }
      capturedAtMs = nowMs();
    } else if (capturedReturn.kind === 'code' && nowMs() - capturedAtMs >= CODE_LIFETIME_MS) {
      // Kept for this next try, but too old by now: the load goes on as one without a return.
      capturedReturn = { kind: 'none' };
    }
    updateNotice(null);
    let offered: boolean | null;
    try {
      const answer = await client.oneSignIn();
      offered = answer === true ? true : answer === false ? false : null;
    } catch {
      offered = null;
    }
    if (offered === null) {
      updateNotice('unavailable');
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
    // The relay answers /config again: it is the one it was, so a reload is no longer needed for it.
    relayChanged = false;
    const ret = capturedReturn ?? { kind: 'none' };
    capturedReturn = null;
    if (ret.kind === 'mismatch') {
      updateNotice('mismatch');
      return;
    }
    if (ret.kind === 'refused') {
      updateNotice('refused');
      return;
    }
    if (ret.kind === 'quiet') {
      // A silent try that came back quiet is not repeated on this load and shows no error.
      updateNotice(null);
      return;
    }
    if (ret.kind === 'none') {
      if (!isOnline()) return;
      const remembered = readRemembered();
      if (remembered === null || remembered.kind !== 'account') return;
      await startAutoRedirect({ drive: remembered.drive, kind: 'silent', accountHint: remembered.sub });
      return;
    }
    await handleCode(ret);
  };

  const init = (clientId: string): Promise<void> => {
    if (initPromise !== null) return initPromise;
    const p: Promise<void> = runInit(clientId).then(
      () => {
        if (initPromise === p && exchangeFailed) {
          exchangeFailed = false;
          initPromise = null;
        }
      },
      (err: unknown) => {
        if (initPromise === p) initPromise = null;
        throw err;
      },
    );
    initPromise = p;
    return p;
  };

  const current = (): GoogleSession | null => {
    if (modeState === 'button') return older.current();
    expireIfDue();
    // A token found ended when it is used is renewed, in case no timer and no wake came after a sleep. A renewal that
    // failed has its own next try.
    if (
      session !== null && renewKey !== null && !needsSignInState && renewCycle === null && renewFailures === 0 &&
      nowMs() >= session.expiresAtMs && isOnline()
    ) {
      void renewNow();
    }
    // In redirect mode the session stays after its token has ended, so an open draft stays on the screen.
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

  const onState = (run: () => void): (() => void) => {
    if (modeState === 'button') return () => undefined;
    stateListeners.add(run);
    return () => {
      stateListeners.delete(run);
    };
  };

  const needsSignIn = (): boolean => {
    if (modeState === 'button') return false;
    expireIfDue();
    return needsSignInState;
  };

  const tellSignOut = (sub: string, key: string): void => {
    try {
      void Promise.resolve(client.signOut({ sub, renewKey: key })).catch(() => undefined);
    } catch {
      // Best effort: sign-out here never fails because the relay could not be told.
    }
  };

  /** Clears everything this tab holds and tells the relay to forget its renewal key. Writes nothing to storage. */
  const endSession = (): void => {
    const leaving = session;
    const leavingKey = renewKey;
    epoch += 1;
    driveGeneration += 1;
    session = null;
    driveGrantedState = false;
    driveChosen = false;
    driveEnded = false;
    driveToken = null;
    pendingConsent = false;
    renewKey = null;
    renewEndsAtMs = null;
    needsSignInState = false;
    renewFailures = 0;
    renewCycle = null;
    driveInFlight = null;
    capturedReturn = null;
    noticeState = null;
    refusedAccount = false;
    sessionMark = null;
    clearSessionTimers();
    signedOutHere = true;
    rememberedHere = false;
    if (leaving !== null && leavingKey !== null) tellSignOut(leaving.sub, leavingKey);
    notifyLocal(null);
    notifyState();
  };

  const signOut = (): void => {
    // Every sign-out writes a new random mark; no sign-in ever changes it.
    writeSignOutMark();
    if (modeState === 'button') {
      older.signOut();
      return;
    }
    rememberChoose();
    endSession();
  };

  const begin = (o: { drive: boolean; choose?: boolean }): void => {
    if (modeState !== 'redirect') return;
    if (relayChanged) {
      reload();
      return;
    }
    if (o.choose === true) refusedAccount = false;
    const remembered = readRemembered();
    const wantChoose =
      o.choose === true || signedOutHere || refusedAccount
      || (remembered !== null && remembered.kind === 'choose');
    const kind: RedirectKind = wantChoose ? 'choose' : pendingConsent ? 'consent' : 'normal';
    // login_hint carries the account id (sub), never the email. A choose request needs Google's account list.
    const hint =
      kind === 'choose'
        ? undefined
        : session?.sub ?? (remembered !== null && remembered.kind === 'account' ? remembered.sub : undefined);
    const request: RedirectRequest = { drive: o.drive === true, kind };
    if (hint !== undefined) request.accountHint = hint;
    const marked = withMark(request);
    const failed = (err: unknown): void => {
      updateNotice(noticeForStartError(err));
    };
    try {
      const started = redirect.start(marked);
      if (started && typeof started.then === 'function') {
        void started.catch(failed);
      }
    } catch (err) {
      failed(err);
    }
  };

  const driveGranted = (): boolean => {
    if (modeState === 'button') return false;
    return session !== null && driveGrantedState;
  };

  const getAccessToken = (): Promise<string> => {
    if (modeState !== 'redirect') return Promise.reject(new Error('Drive is not available'));
    expireIfDue();
    const currentSession = session;
    if (!currentSession || !driveGrantedState) return Promise.reject(new Error('Not signed in'));
    if (needsSignInState) {
      // No renewal runs any more; the token in hand may still be used until it ends.
      if (driveToken !== null && nowMs() < driveToken.expiresAtMs) return Promise.resolve(driveToken.accessToken);
      return Promise.reject(new Error('Sign-in has ended'));
    }
    if (driveToken !== null && nowMs() < driveToken.expiresAtMs - DRIVE_REUSE_MS) {
      return Promise.resolve(driveToken.accessToken);
    }
    if (driveInFlight) return driveInFlight;
    if (renewKey === null) return Promise.reject(new Error('Drive token could not be renewed'));
    const startedEpoch = epoch;
    const startedDriveGeneration = driveGeneration;
    const p: Promise<string> = renewNow().then(
      (outcome) => {
        if (driveInFlight === p) driveInFlight = null;
        if (startedEpoch !== epoch || startedDriveGeneration !== driveGeneration) {
          throw new Error('Signed out');
        }
        if (!outcome.applied || !driveGrantedState || driveToken === null) {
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
    // false means only the relay's own "nothing to withdraw". Everything that went wrong rejects, so the page never
    // says that nothing was found when the question was not answered.
    const failed = (): Error => new Error('Google Drive could not be disconnected');
    if (session !== null && nowMs() >= session.expiresAtMs) await renewNow();
    const currentSession = session;
    if (!currentSession || nowMs() >= currentSession.expiresAtMs) throw failed();
    let raw: unknown;
    try {
      raw = await client.disconnect(currentSession.idToken, driveToken === null ? null : driveToken.accessToken);
    } catch {
      throw failed();
    }
    const result = readDisconnectResult(raw);
    if (!result.ok) throw failed();
    if (result.data !== true) return false;
    // Google confirmed: Drive ends for this page whatever renewal runs or answers, and no late answer puts it back.
    driveEnded = true;
    driveChosen = false;
    clearDriveGrant();
    pendingConsent = true;
    if (session !== null && session.sub === currentSession.sub) rememberSignIn();
    notifyState();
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
    needsSignIn,
    onState,
    begin,
    driveGranted,
    driveTokens: () => driveTokenSource,
    disconnectDrive,
  };
};
