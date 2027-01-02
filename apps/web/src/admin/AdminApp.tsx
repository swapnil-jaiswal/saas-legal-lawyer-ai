// W2: the admin page frame: bar, last five actions, the three meters with their pause switches, the advocate
// section (W3's table, add form and drawer, given the rows through renderAdvocates) and the full audit list.
// Counts only, never content. Any 404 from the relay means the page is not available: the token is cleared.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FC } from 'react';
import type { AdminOverviewResponse, AdminService, AuditRow } from '@arzi/core/apiAdmin';
import type { AdminAnnouncementStored, ErrorDay } from '@arzi/core/apiAdminLater';
import type { AdminSetLimitRequest, SharedLimitName } from '@arzi/core/apiAdminLimits';
import type { AdminSpendResponse, PeriodView } from '@arzi/core/period';
import type { AdminAppLaterProps, AdminLaterClient } from '../contractAdminLater';
import type { AdminAppProps } from '../contractAdmin';
import { AdminReloadContext } from './AddAdvocate';
import { AlertBanner } from './AlertBanner';
import { AnnouncementForm } from './AnnouncementForm';
import { ErrorCounts } from './ErrorCounts';
import { LimitForm } from './LimitForm';
import { LimitHits, limitKindName } from './LimitHits';
import { ModelsCard, rowSwitchGroup } from './ModelsCard';
import { ModelsNews } from './ModelsNews';
import { ModelsSwitch, modelsSwitchOn, otherFamilyOf, switchGroupOf, togetherText } from './ModelsSwitch';
import type { ModelSwitchGroup, ModelSwitchLevel } from '../contractAdminLater';
import { modelsRowsOf, type ModelsRow } from './modelsRows';
import type { AdminModelsListAnswer } from '@arzi/core/limits';
import { MoreRequests, type MoreRequestRow as MoreRow } from './MoreRequests';
import { moneyText } from './PeriodCard';
import { shownHighest, shownLowest } from './limitText';
import { Meters, minutesText } from './Meters';
import { PauseAll } from './PauseAll';
import { PauseSwitches, type PauseResult } from './PauseSwitches';
import { AuditRows, AuditStrip, formatIst } from './AuditStrip';
import { dollars } from './adminAct';
import { translate } from '@arzi/core/i18n';
import { SpendChart } from './SpendChart';
import { SpendTable } from './SpendTable';
import {
  advocatePeriodOf, periodReached, spendChartData, spendIsEmpty, spendTableData, unreadableText
} from './spendRows';
import type { AdminModelsResponse, MoreRequestsResponse } from '@arzi/core/limits';
import {
  AdminPendingContext, createPendingStore, holdOpenRenewals, openRenewals, pauseKey, PENDING_CHANGE_TEXT,
  RENEWAL_CHECK_TEXT, RENEWAL_WENT_THROUGH_TEXT, renewKey, RETRY_GONE_TEXT, type PendingStore,
} from './adminPending';

/** Quiet meters for the banner before the overview arrives (always mounted, so the status region is in the page). */
const QUIET_METERS = {
  drafting: { used: 0, ceiling: 0 },
  ik: { used: 0, ceiling: 0 },
  dictation: { used: 0, ceiling: 0 },
};

/** A made-up v4 UUID for the idempotency key of one admin change, or null when the browser has no secure random
 *  source (decision AF3, Fable L4: no fixed-UUID fallback; the page refuses and shows an error instead). */
const newId = (): string | null => {
  const c = globalThis.crypto;
  if (c !== undefined && typeof c.randomUUID === 'function') return c.randomUUID();
  return null;
};

/** A new change id for a form that asks for a string; a throw tells the form the browser has no secure random source. */
const secureId = (): string => {
  const id = newId();
  if (id === null) throw new Error('no secure random id');
  return id;
};

const codeMessage = (code: string, status: number): string => {
  if (code === 'busy') return 'Another change for this advocate is still finishing. Try again in a minute.';
  if (code === 'rate_limited') return 'Too many changes in a short time. Try again later.';
  if (code === 'bonus_cap_reached') return 'That extra allowance is past the cap, or too many advocates have one this month.';
  if (code === 'service_paused') return 'That service is paused.';
  if (status >= 500) return 'The change did not go through. Try again.';
  return 'The change did not go through.';
};

const timeIst = (atMs: number): string => formatIst(atMs).split(', ')[1] ?? '';

/** The period line of each advocate that already has one: its place in the history (its number) and, only when
 *  the relay's answer carries them, how many periods came before and who renewed it. Older answers carry neither
 *  and show only the period number. Pure. */
export const periodNoteLines = (answer: AdminSpendResponse): string[] => {
  const lines: string[] = [];
  for (const entry of answer.periods) {
    const period = entry.period;
    if (period === null) continue;
    const extra = period as PeriodView & { renewedBy?: unknown };
    const parts: string[] = [];
    if (Number.isSafeInteger(period.n) && period.n >= 1) parts.push(`Period ${String(period.n)}.`);
    if (extra.renewedBy === 'admin' || extra.renewedBy === 'auto') parts.push(`Renewed by: ${extra.renewedBy}.`);
    if (parts.length === 0) continue;
    lines.push(`${entry.email}: ${parts.join(' ')}`);
  }
  return lines;
};

/** A shared limit as the page says it: dollars for the two money limits, minutes for dictation. */
const limitValueText = (name: SharedLimitName, value: number): string =>
  (name === 'dictation' ? `${minutesText(value)} minutes` : dollars(value));

/** A refused set-limit that is not one of the two known ranges: no company name, no settings key on screen. */
const limitRefusedText = (code: string, status: number): string => {
  if (code === 'rate_limited') return 'Too many changes in a short time. Try again later.';
  if (code === 'busy') return 'Another change is still finishing. Try again in a minute.';
  if (status >= 500) return 'The change did not finish. Try again.';
  return 'The change did not go through.';
};

// The props (AdminAppProps) are stated in ../contractAdmin.ts, shared with main.tsx, which renders AdminApp.

type View = 'overview' | 'audit';

type SpendRead = NonNullable<AdminLaterClient['spend']>;
const spendReadOf = (laterClient: AdminLaterClient | undefined): SpendRead | undefined => {
  const spend = laterClient?.spend;
  return spend === undefined ? undefined : () => spend.call(laterClient);
};
type ModelsRead = NonNullable<AdminLaterClient['models']>;
const modelsReadOf = (laterClient: AdminLaterClient | undefined): ModelsRead | undefined => {
  const models = laterClient?.models;
  return models === undefined ? undefined : () => models.call(laterClient);
};
type ModelsNewsRead = (check: boolean) => ReturnType<NonNullable<AdminLaterClient['modelsList']>>;
const modelsNewsReadOf = (laterClient: AdminLaterClient | undefined): ModelsNewsRead | undefined => {
  const news = laterClient?.modelsList;
  return news === undefined ? undefined : (check: boolean) => news.call(laterClient, { check });
};

/** The v1 props plus the optional later client; absent, no later section renders and no later request is made. */
export type AdminAppAllProps = AdminAppProps & AdminAppLaterProps;

/** The requests list rows: the requests themselves plus each advocate's spend figures when the spend read answered.
 *  `nowMs` is the clock: the days end of an allowance is judged at the clock, never by a day count. */
const moreRowsOf = (rows: MoreRequestsResponse['rows'], spend: AdminSpendResponse | null, nowMs: number): MoreRow[] =>
  rows.map((row) => {
    const entry = spend === null ? null : advocatePeriodOf(spend, row.email);
    const period = entry?.period ?? null;
    return {
      email: row.email,
      askedMs: row.askedMs,
      note: row.note,
      drafts: period === null ? '' : `${period.drafts} drafts`,
      spent: period === null ? '' : moneyText(period.spentMicroUsd),
      noFigures: period === null,
      named: row.limit === null ? null : limitKindName(row.limit),
      reached: entry === null ? null : periodReached(period, nowMs),
    };
  });

/** The emails the more-requests answer says could not be read (an optional field; older relays carry none). Read
 *  defensively: anything that is not an array of non-empty strings counts as none. */
const unreadableEmailsOf = (answer: unknown): string[] => {
  const raw = (answer as { unreadable?: unknown }).unreadable;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item !== '');
};

const MORE_UNAVAILABLE = 'This page is not available.';
const GONE_ACT_TEXT = 'This page is not available. Nothing was changed.';
/** A renewal with no number read: the figures must be read before a renewal can be sent. */
const FIGURES_FIRST_TEXT = 'The spending figures must be read first. Refresh and try again.';

export const AdminApp: FC<AdminAppAllProps> = ({ client, onSignOut, now = Date.now, renderAdvocates, laterClient }) => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [errorDays, setErrorDays] = useState<ErrorDay[] | null>(null);
  // The stored announcement the errors read carries (text and end instant), so a reload opens the editor with it.
  const [announcement, setAnnouncement] = useState<AdminAnnouncementStored | null>(null);
  // The editor opens only once that read has answered, so a Set can never drop an end date it has not seen (AG L1).
  const [announcementRead, setAnnouncementRead] = useState(false);
  const [errorsError, setErrorsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [view, setView] = useState<View>('overview');
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [auditNext, setAuditNext] = useState<string | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  // S8: which shared-limit card's "Change limit" form is open, and whether a set-limit call is in flight.
  const [limitOpen, setLimitOpen] = useState<SharedLimitName | null>(null);
  const [limitBusy, setLimitBusy] = useState(false);
  // Bumped only on the admin's own Refresh (the event that also drops the kept ids), so a reload after another
  // change never wipes a form's failure box and its Retry.
  const [reloadSeq, setReloadSeq] = useState(0);
  // PLAN3 A9: the Spending section is closed at first; its answer is read only when it is opened (and again on
  // Refresh while it is open) and kept while the section is closed. A failed read stays inside the section.
  const [spendOpen, setSpendOpen] = useState(false);
  const [spend, setSpend] = useState<AdminSpendResponse | null>(null);
  const [spendLoading, setSpendLoading] = useState(false);
  const [spendError, setSpendError] = useState<string | null>(null);
  const spendSeq = useRef(0);
  const spendRead = spendReadOf(laterClient);
  // Piece M1: the AI models card. Read on mount and on Refresh; a 404 (an older relay) hides the card without
  // ending the admin's session, and any other failure stays inside the card with Try again.
  const [models, setModels] = useState<AdminModelsResponse | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelsGone, setModelsGone] = useState(false);
  const modelsSeq = useRef(0);
  const modelsRead = modelsReadOf(laterClient);
  const modelsNewsRead = modelsNewsReadOf(laterClient);
  // M4c: the newest models-list answer, kept here so the switch part beside each row knows the offered version.
  const [switchNews, setSwitchNews] = useState<AdminModelsListAnswer | null>(null);
  const readNews = useCallback(async (check: boolean) => {
    if (modelsNewsRead === undefined) return { ok: false as const, kind: 'gone' as const };
    const answer = await modelsNewsRead(check);
    if (answer.ok) setSwitchNews(answer.value);
    return answer;
  }, [modelsNewsRead]);
  const switchCalls = (modelsSwitchOn() && laterClient?.modelsTest !== undefined
    && laterClient.modelsSwitch !== undefined && laterClient.modelsBack !== undefined)
    ? { test: laterClient.modelsTest.bind(laterClient), switchTo: laterClient.modelsSwitch.bind(laterClient), back: laterClient.modelsBack.bind(laterClient) }
    : null;
  const renderModelsSwitch = switchCalls === null ? undefined : (row: ModelsRow, group: ModelSwitchGroup, level: ModelSwitchLevel) => {
    // An older relay sends no switch facts: without the real rev every press would be refused, so nothing shows.
    if (models === null || models.switching === undefined) return null;
    const fact = models.switching[group];
    if (fact === undefined) return null;
    const allRows = modelsRowsOf(models);
    const first = allRows.find((r) => rowSwitchGroup(r.label === '-' ? '' : r.label) === group);
    // One switch part per group, on its first row, with the words naming the functions that change together.
    if (first === undefined || first.key !== row.key) return null;
    const together = togetherText(models.rows.filter((m) => switchGroupOf(m.fn) === group).map((m) => m.fn));
    const offeredNews = switchNews?.news.offered ?? [];
    const line = typeof row.family === 'string' ? row.family.toLowerCase() : '';
    const found = offeredNews.find((o) => o.line.toLowerCase() === line) ?? null;
    const offered = found === null ? null : { model: found.id, name: found.displayName };
    const other = otherFamilyOf(group, row.family, offeredNews);
    const model = row.version;
    const reloadModels = (): void => { void loadModels(); };
    return (
      <ModelsSwitch
        key={`${row.key}-${model}`}
        group={group}
        model={model}
        family={row.family}
        level={level}
        rev={fact.rev}
        offered={offered}
        other={other}
        prices={fact.prices}
        canGoBack={fact.hasPrevious}
        together={together}
        test={switchCalls.test}
        switchTo={switchCalls.switchTo}
        back={switchCalls.back}
        onChanged={reloadModels}
        onStale={reloadModels}
      />
    );
  };
  const goneRef = useRef(false);
  // Decision (SF3, SOLC PR 46; SG3, SFR-opus N2): ids of changes whose answer was lost live in this app's memory,
  // keyed by the change, and are dropped only when the admin presses Refresh and that overview read succeeds. A
  // reload after some other change (a pause, a drawer change, an add) leaves every kept id in place.
  const pendingRef = useRef<PendingStore | null>(null);
  if (pendingRef.current === null) pendingRef.current = createPendingStore();
  const pending = pendingRef.current;
  // Sign-out unmounts the app: a renewal answer that settles after that must not be remembered for the next sign-in.
  useEffect(() => holdOpenRenewals(pending), [pending]);

  const failClosed = useCallback((): void => {
    if (goneRef.current) return;
    goneRef.current = true;
    setGone(true);
    onSignOut();
  }, [onSignOut]);

  // Each overview read has a sequence number; an answer older than the newest applied one is ignored, so two
  // Refreshes answered out of order always leave the newer answer on screen. A failed answer does not count as
  // applied: an older good answer may still arrive if nothing newer was applied. The newest failed seq is kept so
  // an older good answer (sent before a change whose reload failed) never hides that failure notice.
  const loadSeq = useRef(0);
  const loadAppliedSeq = useRef(0);
  const loadFailedSeq = useRef(0);
  const overviewRef = useRef<AdminOverviewResponse | null>(null);
  // The newest Refresh whose duty to clear older kept ids is still owed. A later-sent read that succeeds settles it
  // even if the Refresh itself was overtaken and ignored.
  const pendingRefreshRef = useRef<{ seq: number; mark: number } | null>(null);

  const load = useCallback(async (clearPending = false): Promise<AdminOverviewResponse | null> => {
    loadSeq.current += 1;
    const seq = loadSeq.current;
    // Captured when the Refresh is sent: only ids kept before this moment are dropped when its answer is applied.
    const pendingMark = clearPending ? pending.mark() : null;
    if (pendingMark !== null) pendingRefreshRef.current = { seq, mark: pendingMark };
    setLoading(true);
    setLoadError(null);
    const answer = await client.overview();
    if (goneRef.current) return null;
    if (!answer.ok && answer.kind === 'gone') {
      failClosed();
      return null;
    }
    if (seq <= loadAppliedSeq.current) return overviewRef.current;
    if (answer.ok) {
      loadAppliedSeq.current = seq;
      overviewRef.current = answer.value;
      // Decision (SG3, SFR-opus N2): only an explicit Refresh drops kept ids, after the overview has been read.
      // Only Refresh also bumps reloadSeq, so a reload after a change (or a refusal's re-read) never wipes a
      // failure box and its Retry. A Refresh clears only the ids kept before it was sent: an id kept while it was
      // on its way is newer than the Refresh and stays. A newer read that succeeds also owes the Refresh's clear.
      const refresh = pendingRefreshRef.current;
      if (refresh !== null && seq >= refresh.seq) {
        pending.settleBefore(refresh.mark);
        pendingRefreshRef.current = null;
        setReloadSeq((n) => n + 1);
      }
      setOverview(answer.value);
      // Decision (scan5-31 review): an answer older than the newest failed read must not clear that read's failure
      // notice. A Refresh sent before a change can answer after the change's own reload failed; the error stays so
      // the stale figures are not shown as if the change had never happened.
      if (seq > loadFailedSeq.current) setLoadError(null);
      setLoading(false);
      return answer.value;
    }
    // Decision (scan5-31 review): an older failed answer must not set loading false or show its error while a newer
    // read is still in flight; the newer read alone decides both. It returns null: the old overview is not its own
    // answer, so a caller such as the refusal's re-read says the newest numbers could not be read.
    if (seq < loadSeq.current) return null;
    loadFailedSeq.current = Math.max(loadFailedSeq.current, seq);
    setLoading(false);
    setLoadError(answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
      : 'Could not reach the relay. Try again.');
    return null;
  }, [client, failClosed, pending]);

  useEffect(() => {
    void load();
  }, [load]);

  const errorsSeq = useRef(0);
  const loadErrors = useCallback(async (): Promise<void> => {
    if (laterClient === undefined) return;
    errorsSeq.current += 1;
    const seq = errorsSeq.current;
    setErrorsError(null);
    const answer = await laterClient.errors();
    if (seq !== errorsSeq.current || goneRef.current) return;
    if (answer.ok) {
      setErrorDays(answer.value.days);
      setAnnouncement(answer.value.announcement ?? null);
      setAnnouncementRead(true);
      return;
    }
    if (answer.kind === 'gone') {
      failClosed();
      return;
    }
    setErrorsError(answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
      : 'Could not reach the relay. Try again.');
  }, [failClosed, laterClient]);

  useEffect(() => {
    void loadErrors();
  }, [loadErrors]);

  const loadSpend = useCallback(async (): Promise<void> => {
    const read = spendReadOf(laterClient);
    if (read === undefined) return;
    spendSeq.current += 1;
    const seq = spendSeq.current;
    setSpendLoading(true);
    setSpendError(null);
    const answer = await read();
    if (seq !== spendSeq.current || goneRef.current) return;
    setSpendLoading(false);
    if (answer.ok) {
      setSpend(answer.value);
      return;
    }
    // A failed Spending read never closes the page and never hides the rest: the failure shows in this section
    // only, with Try again; the earlier figures (if any) stay on screen. It never says a change failed.
    setSpendError(answer.kind === 'network'
      ? 'Could not reach the relay. Try again.'
      : 'The spending figures could not be read. Try again.');
  }, [laterClient, goneRef]);

  const toggleSpend = useCallback((): void => {
    if (spendOpen) {
      setSpendOpen(false);
      return;
    }
    setSpendOpen(true);
    void loadSpend();
  }, [spendOpen, loadSpend]);

  const loadModels = useCallback(async (): Promise<void> => {
    const read = modelsReadOf(laterClient);
    if (read === undefined) return;
    modelsSeq.current += 1;
    const seq = modelsSeq.current;
    setModelsLoading(true);
    setModelsError(null);
    const answer = await read();
    if (seq !== modelsSeq.current || goneRef.current) return;
    setModelsLoading(false);
    if (answer.ok) {
      setModels(answer.value);
      setModelsGone(false);
      return;
    }
    // A relay without the path (404, gone without onGone): the card is not shown and the session stays.
    if (answer.kind === 'gone') {
      setModelsGone(true);
      setModels(null);
      return;
    }
    // Any other failure stays in the card: the rest of the page works on.
    setModelsError('The AI models could not be read.');
  }, [laterClient, goneRef]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  // PLAN3 3a: requests for more. Read with the spend figures when the later client has the path; a 404 hides the
  // part and never ends the admin's session. Every act re-reads the list.
  const [moreRows, setMoreRows] = useState<MoreRow[] | null>(null);
  // The emails whose stored request the relay could not read: one line each with Not now.
  const [moreUnreadable, setMoreUnreadable] = useState<string[]>([]);
  const [moreError, setMoreError] = useState<string | null>(null);
  // A repeat proves the earlier renewal went through: shown as a status notice, never inside the error alert or
  // with Try again, and kept beside a failed re-read of the list.
  const [moreNotice, setMoreNotice] = useState<string | null>(null);
  // The clock is read through a ref, so a parent that passes a new inline clock on every render does not make the
  // requests list read again (loadMore is the same function for the life of the page).
  const nowRef = useRef(now);
  nowRef.current = now;
  // The number n of the allowance the list showed for each advocate (0 when none): sent as seenN so one renewal
  // never happens twice even when the page sends two different ids.
  const moreSeenNRef = useRef(new Map<string, number>());
  // True only when the last spend read answered: a renewal with no number known waits for the figures to be read.
  const moreSpendKnownRef = useRef(false);
  const [moreBusyEmail, setMoreBusyEmail] = useState<string | null>(null);
  const [moreGone, setMoreGone] = useState(false);
  const moreSeq = useRef(0);
  // A failure stamp: a list read started before a failure must not clear its message, but the read still lands
  // (a failed act on another advocate must not discard the list refresh a success started).
  const moreFailSeq = useRef(0);
  const setMoreFailure = useCallback((msg: string): void => {
    moreFailSeq.current += 1;
    setMoreError(msg);
  }, []);
  // After the last request is renewed or declined, the section disappears: focus goes to this status line, never
  // back to the page top.
  const [moreCleared, setMoreCleared] = useState(false);
  const moreStatusRef = useRef<HTMLParagraphElement | null>(null);
  // The list's latest answer, readable at once in async handlers (state is not updated inside the same tick).
  const moreRowsRef = useRef<MoreRow[] | null>(null);
  const moreUnreadableRef = useRef<string[]>([]);

  // The spend figures are read only when at least one request is open, and only after the requests came: with none
  // open this list sends no spend request (the Spending section's Show sends its own). True only when the spend read
  // answered; a shown message is kept (the caller says what comes next).
  const loadMore = useCallback(async (): Promise<boolean> => {
    if (laterClient?.moreRequests === undefined) return false;
    moreSeq.current += 1;
    const seq = moreSeq.current;
    const failSeq = moreFailSeq.current;
    const reqAnswer = await laterClient.moreRequests();
    if (seq !== moreSeq.current || goneRef.current) return false;
    if (!reqAnswer.ok) {
      if (reqAnswer.kind === 'gone') {
        setMoreGone(true);
        return false;
      }
      setMoreError(reqAnswer.kind === 'refused' ? codeMessage(reqAnswer.code, reqAnswer.status)
        : 'Could not reach the relay. Try again.');
      return false;
    }
    setMoreGone(false);
    if (failSeq === moreFailSeq.current) setMoreError(null);
    const unreadableNow = unreadableEmailsOf(reqAnswer.value);
    moreUnreadableRef.current = unreadableNow;
    setMoreUnreadable(unreadableNow);
    if (reqAnswer.value.rows.length === 0) {
      moreRowsRef.current = [];
      setMoreRows([]);
      moreSpendKnownRef.current = false;
      return false;
    }
    const readSpend = spendReadOf(laterClient);
    const spendAnswer = readSpend === undefined ? null : await readSpend();
    if (seq !== moreSeq.current || goneRef.current) return false;
    const spendValue = spendAnswer !== null && spendAnswer.ok ? spendAnswer.value : null;
    moreSpendKnownRef.current = spendValue !== null;
    const seenN = new Map<string, number>();
    for (const entry of spendValue?.periods ?? []) seenN.set(entry.email, entry.period?.n ?? 0);
    moreSeenNRef.current = seenN;
    const mapped = moreRowsOf(reqAnswer.value.rows, spendValue, nowRef.current());
    moreRowsRef.current = mapped;
    setMoreCleared(false);
    setMoreRows(mapped);
    return spendValue !== null;
  }, [laterClient]);

  useEffect(() => {
    void loadMore();
  }, [loadMore]);

  // Renew or say not now for one request. The promise REJECTS on any failure, so MoreRequests keeps its question
  // open and the reason shows in its error prop. One id per request and act, kept only while the answer is unknown.
  const moreAct = useCallback(async (action: 'renew' | 'decline', email: string): Promise<void> => {
    const isRenew = action === 'renew';
    const renew = laterClient?.renewPeriod;
    const close = laterClient?.closeRequest;
    if (isRenew ? renew === undefined : close === undefined) throw new Error(MORE_UNAVAILABLE);
    // A renewal from here is the plain Renew of the drawer: the same key, so the two share one id for one change.
    const key = isRenew ? renewKey(email, null, false) : `close|${email}`;
    const open = openRenewals(pending);
    const earlier = isRenew ? open.get(email) ?? null : null;
    if (earlier !== null && earlier.key !== key) {
      // Another renewal of this advocate has another key: nothing is sent on top of it (the same as the drawer's
      // card). Still on its way: ask for a Refresh. Once it is no longer on its way, the list and the figures are
      // read again and shown; only when the spend read answered is the old one let go and the check text shown.
      // The next press is then a new renewal made with that in view.
      if (earlier.inFlight) {
        setMoreFailure(PENDING_CHANGE_TEXT);
        throw new Error(PENDING_CHANGE_TEXT);
      }
      const readAgain = await loadMore();
      if (readAgain && open.get(email) === earlier) {
        open.delete(email);
        pending.settle(earlier.key);
      }
      const msg = readAgain ? RENEWAL_CHECK_TEXT : PENDING_CHANGE_TEXT;
      setMoreFailure(msg);
      throw new Error(msg);
    }
    // The number of the allowance shown: a repeat keeps the number of its first try. With no number known (the
    // figures could not be read) nothing is sent and the page says the figures must be read first.
    let seenN = 0;
    if (isRenew) {
      if (earlier !== null && earlier.key === key) {
        seenN = earlier.seenN;
      } else if (moreSpendKnownRef.current) {
        seenN = moreSeenNRef.current.get(email) ?? 0;
      } else {
        setMoreFailure(FIGURES_FIRST_TEXT);
        throw new Error(FIGURES_FIRST_TEXT);
      }
    }
    // An id is kept only while its answer is unknown: trying again then sends the same id, so the relay applies the
    // change once. After a plain refusal there is no kept id, and a new try is a new change.
    let id = earlier !== null && earlier.key === key ? earlier.id : pending.get(key);
    if (id === null) {
      const fresh = newId();
      if (fresh === null) {
        const msg = 'This browser cannot generate a safe request id. Use a current browser and try again.';
        setMoreFailure(msg);
        throw new Error(msg);
      }
      id = fresh;
    }
    const sentId = id;
    pending.keep(key, sentId);
    if (isRenew) open.set(email, { key, id: sentId, seenN, inFlight: true });
    const settled = (): void => {
      pending.settle(key);
      if (isRenew && open.get(email)?.id === sentId) open.delete(email);
    };
    setMoreBusyEmail(email);
    setMoreError(null);
    setMoreNotice(null);
    const answer = isRenew
      ? await (renew as NonNullable<typeof renew>)({ email, idempotencyId: sentId, seenN })
      : await (close as NonNullable<typeof close>)({ email, idempotencyId: sentId });
    setMoreBusyEmail(null);
    if (goneRef.current) {
      settled();
      throw new Error(MORE_UNAVAILABLE);
    }
    if (answer.ok) {
      settled();
      await loadMore();
      void load();
      // A repeat proves the earlier renewal was applied; the list says so too and never shows it as a new renewal
      // this press made (the same decision as bug 58 in the drawer). It is a status notice: a failed re-read above
      // keeps its own error and Try again beside it.
      if (isRenew && answer.value.result === 'repeat') setMoreNotice(RENEWAL_WENT_THROUGH_TEXT);
      // The last request just went: focus moves to the status line where the section stood (never the page top).
      if ((moreRowsRef.current?.length ?? 0) === 0 && moreUnreadableRef.current.length === 0) {
        setMoreCleared(true);
      }
      return;
    }
    if (answer.kind === 'gone') {
      settled();
      // The part stays for this opening with the true words; a later read of the list hides it.
      setMoreFailure(GONE_ACT_TEXT);
      throw new Error(GONE_ACT_TEXT);
    }
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep) settled();
    else if (isRenew && open.get(email)?.id === sentId) open.set(email, { key, id: sentId, seenN, inFlight: false });
    // 409 on a renewal is the allowance having changed since the page was read (the relay's one conflict code).
    const changed = isRenew && answer.kind === 'refused' && answer.status === 409;
    // A renewal with an unknown outcome (no answer, or 503 including an unreadable 200) may have gone through: the id
    // is kept, so the words say a retry is safe and never that the renewal did not go through. A 429 keeps the id too,
    // but the relay turned that press away, so its own words are shown.
    const renewalUnknown = isRenew && (answer.kind === 'network'
      || (answer.kind === 'refused' && answer.status === 503));
    const msg = changed
      ? 'This allowance has changed since the page was read. Refresh and look again.'
      : renewalUnknown ? translate('en', 'admin.renew.list_unknown')
        : answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
          : 'Could not reach the relay. Try again.';
    setMoreFailure(msg);
    throw new Error(msg);
  }, [laterClient, load, loadMore, pending, setMoreFailure]);

  const moreRenew = useCallback((email: string): Promise<void> => moreAct('renew', email), [moreAct]);
  const moreDecline = useCallback((email: string): Promise<void> => moreAct('decline', email), [moreAct]);

  const openAudit = useCallback(async (cursor?: string): Promise<void> => {
    setAuditLoading(true);
    setAuditError(null);
    if (cursor === undefined) {
      setView('audit');
      setAuditRows([]);
      setAuditNext(null);
    }
    const answer = await client.audit(cursor === undefined ? {} : { cursor });
    if (goneRef.current) return;
    setAuditLoading(false);
    if (answer.ok) {
      setAuditRows((prev) => (cursor === undefined ? answer.value.rows : [...prev, ...answer.value.rows]));
      setAuditNext(answer.value.next);
      return;
    }
    if (answer.kind === 'gone') {
      failClosed();
      return;
    }
    setAuditError(answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
      : 'Could not reach the relay. Try again.');
  }, [client, failClosed]);

  const pause = useCallback(async (service: AdminService, value: boolean, retry = false): Promise<PauseResult> => {
    const key = pauseKey(service, value);
    // Only this failure's Retry (retry true) reuses the kept id. A new confirm for the same service and value while
    // its answer is unknown asks for a Refresh instead of minting a new id.
    if (!retry && pending.get(key) !== null) {
      return { ok: false, message: PENDING_CHANGE_TEXT, retry: true };
    }
    // Retry never mints a new id: with no kept id it sends nothing and asks for a Refresh.
    let id = pending.get(key);
    if (retry && id === null) return { ok: false, message: RETRY_GONE_TEXT, retry: false };
    if (id === null) {
      const fresh = newId();
      if (fresh === null) {
        return {
          ok: false, message: 'This browser cannot generate a safe request id. Use a current browser and try again.',
          retry: false,
        };
      }
      id = fresh;
    }
    // Every send, including a Retry of a kept id, takes a fresh stamp so a Refresh sent earlier does not drop it.
    pending.keep(key, id);
    const answer = await client.pause({ service, paused: value, idempotencyId: id });
    if (goneRef.current) return { ok: false, message: 'This page is not available.', retry: false };
    if (answer.ok) {
      pending.settle(key);
      await load();
      return { ok: true };
    }
    if (answer.kind === 'gone') {
      failClosed();
      pending.settle(key);
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    // Decision (AF3, Opus M6): keep the id on a network failure, a 503 and a 429, so a retry repeats the same change.
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep) pending.settle(key);
    return {
      ok: false,
      message: answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
        : 'Could not reach the relay. Try again.',
      // S-LOW (3): Retry is offered only while the store still holds the id at the moment the answer comes.
      retry: keep && pending.get(key) !== null,
    };
  }, [client, failClosed, load, pending]);

  // S8: set one shared limit (or back to the default). Like pause: one id per change, kept only while its answer is
  // unknown (a network failure, a 503 or a 429), so Retry repeats the same change and never applies it twice.
  const saveLimit = useCallback(async (
    name: SharedLimitName, value: number | null, aboveOwnerAmount: boolean, retry = false,
  ): Promise<{ ok: true } | { ok: false; message: string; retry: boolean }> => {
    if (laterClient === undefined || laterClient.setLimit === undefined) {
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    const key = `limit|${name}|${value === null ? 'default' : String(value)}|${aboveOwnerAmount ? 'above' : 'no'}`;
    if (!retry && pending.get(key) !== null) return { ok: false, message: PENDING_CHANGE_TEXT, retry: true };
    let id = pending.get(key);
    if (retry && id === null) return { ok: false, message: RETRY_GONE_TEXT, retry: false };
    if (id === null) {
      const fresh = newId();
      if (fresh === null) {
        return {
          ok: false, message: 'This browser cannot generate a safe request id. Use a current browser and try again.',
          retry: false,
        };
      }
      id = fresh;
    }
    pending.keep(key, id);
    setLimitBusy(true);
    const req: AdminSetLimitRequest = value !== null && aboveOwnerAmount && name === 'ik'
      ? { limit: name, value, aboveOwnerAmount: true, idempotencyId: id }
      : { limit: name, value, idempotencyId: id };
    const answer = await laterClient.setLimit(req);
    setLimitBusy(false);
    if (goneRef.current) return { ok: false, message: 'This page is not available.', retry: false };
    if (answer.ok) {
      pending.settle(key);
      await load();
      return { ok: true };
    }
    if (answer.kind === 'gone') {
      failClosed();
      pending.settle(key);
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep) pending.settle(key);
    const retryOk = keep && pending.get(key) !== null;
    if (answer.kind === 'network') return { ok: false, message: 'Could not reach the relay. Try again.', retry: retryOk };
    if (answer.code === 'bonus_cap_reached') {
      // The amounts may have moved since the page was read: read them again, so the text names the ones that ruled.
      const limit = (await load())?.meters[name].limit;
      if (limit === undefined) {
        return {
          ok: false,
          message: 'The change was refused and the newest numbers could not be read. Press Refresh and try again.',
          retry: false,
        };
      }
      const target = value === null ? limit.default : value;
      if (target < limit.min) {
        return {
          ok: false,
          message: `That is less than what is already used (${limitValueText(name, shownLowest(name, limit.min))}). Choose at least that.`,
          retry: false,
        };
      }
      if (target > limit.max) {
        return {
          ok: false,
          message: `That is above the highest allowed (${limitValueText(name, shownHighest(name, limit.max))}). The highest is a server setting.`,
          retry: false,
        };
      }
      return {
        ok: false, message: 'The amount used has just changed. Check the numbers and try again.', retry: false,
      };
    }
    return { ok: false, message: limitRefusedText(answer.code, answer.status), retry: retryOk };
  }, [laterClient, failClosed, load, pending]);

  // PR 2a: "Pause all AI" (true) and "Resume as before" (false). Like pause and saveLimit: one id per change, kept
  // only while its answer is unknown (a network failure, a 503 or a 429), so Retry repeats the same change.
  const pauseAll = useCallback(async (
    value: boolean, retry = false,
  ): Promise<{ ok: true } | { ok: false; message: string; retry: boolean }> => {
    if (laterClient === undefined || laterClient.pauseAll === undefined) {
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    const key = `pause-all|${String(value)}`;
    if (!retry && pending.get(key) !== null) return { ok: false, message: PENDING_CHANGE_TEXT, retry: true };
    let id = pending.get(key);
    if (retry && id === null) return { ok: false, message: RETRY_GONE_TEXT, retry: false };
    if (id === null) {
      const fresh = newId();
      if (fresh === null) {
        return {
          ok: false, message: 'This browser cannot generate a safe request id. Use a current browser and try again.',
          retry: false,
        };
      }
      id = fresh;
    }
    pending.keep(key, id);
    const answer = await laterClient.pauseAll({ paused: value, idempotencyId: id });
    if (goneRef.current) return { ok: false, message: 'This page is not available.', retry: false };
    if (answer.ok) {
      pending.settle(key);
      await load();
      return { ok: true };
    }
    if (answer.kind === 'gone') {
      failClosed();
      pending.settle(key);
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep) pending.settle(key);
    const retryOk = keep && pending.get(key) !== null;
    if (answer.kind === 'refused') {
      // After any refusal read the overview again, so the button shows the true state. This re-read does not bump
      // reloadSeq: it must not wipe the refusal's own message.
      await load();
      if (!value && answer.code === 'bad_request') {
        return { ok: false, message: 'Nothing to put back. Use the three switches one by one.', retry: false };
      }
    }
    return {
      ok: false,
      message: answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
        : 'Could not reach the relay. Try again.',
      retry: retryOk,
    };
  }, [laterClient, failClosed, load, pending]);

  const openLimit = useCallback((name: SharedLimitName): void => { setLimitOpen(name); }, []);
  const closeLimit = useCallback((): void => { setLimitOpen(null); }, []);
  // Requests for more sit directly under the alerts, and only while at least one request is open (or its read
  // failed and needs an answer on screen).
  const hasMoreRequests = moreGone === false
    && ((moreRows !== null && moreRows.length > 0) || moreUnreadable.length > 0 || moreError !== null
      || moreNotice !== null);
  useEffect(() => {
    if (moreCleared && !hasMoreRequests) moreStatusRef.current?.focus();
  }, [moreCleared, hasMoreRequests]);
  // A stable handler for the open form (a new function each render could restart a form effect that lists it).
  const limitFormSave = useMemo(() => {
    if (limitOpen === null) return undefined;
    const name = limitOpen;
    return (value: number | null, aboveOwnerAmount: boolean, retry?: boolean) =>
      saveLimit(name, value, aboveOwnerAmount, retry);
  }, [limitOpen, saveLimit]);

  if (gone) {
    return (
      <main className="admin-page">
        <div className="admin-gone" role="alert">This page is not available.</div>
      </main>
    );
  }

  return (
    <AdminPendingContext.Provider value={pending}>
    <div className="admin-shell">
      <header className="admin-bar">
        <h1 className="admin-bar__title">Arzi Admin</h1>
        <span className="admin-bar__refreshed" aria-live="polite">
          {overview !== null ? `refreshed ${timeIst(overview.refreshedAtMs)}` : `refreshed ${timeIst(now())}`}
        </span>
        <div className="admin-bar__actions">
          <button type="button" className="admin-btn" onClick={() => { setMoreNotice(null); void load(true); void loadErrors(); void loadMore(); void loadModels(); if (spendOpen) void loadSpend(); }} disabled={loading}>Refresh</button>
          <button type="button" className="admin-btn" onClick={() => { setView('overview'); void openAudit(); }}>Audit</button>
          <button type="button" className="admin-btn" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <main className="admin-main">
        {gone ? null : loading && overview === null ? (
          <p className="admin-quiet" role="status">Loading…</p>
        ) : null}
        {loadError !== null ? (
          <div className="admin-failure" role="alert">
            <p className="admin-failure__text">{loadError}</p>
            <button type="button" className="admin-btn" onClick={() => { void load(); }}>Try again</button>
          </div>
        ) : null}

        {overview !== null && view === 'overview' ? (
          <AuditStrip rows={overview.audit} onShowAll={() => { void openAudit(); }} />
        ) : null}
        <AlertBanner meters={overview === null || view !== 'overview' ? QUIET_METERS : overview.meters} />
        {overview !== null && view === 'overview' ? (
          <>
            {laterClient?.moreRequests !== undefined && hasMoreRequests ? (
              <section className="admin-section" aria-label="Requests for more">
                <MoreRequests
                  rows={moreRows ?? []}
                  unreadable={moreUnreadable}
                  busyEmail={moreBusyEmail}
                  error={moreError}
                  notice={moreNotice}
                  onRenew={moreRenew}
                  onDecline={moreDecline}
                  onRetry={() => { setMoreError(null); void loadMore(); }}
                />
              </section>
            ) : null}
            {laterClient?.moreRequests !== undefined && !hasMoreRequests && moreCleared ? (
              <p className="admin-quiet" role="status" tabIndex={-1} ref={moreStatusRef}>No requests for more.</p>
            ) : null}
            <section className="admin-section" aria-label="Meters and pauses">
              <Meters
                meters={overview.meters}
                onChangeLimit={laterClient?.setLimit !== undefined ? openLimit : undefined}
                readOnly={laterClient?.setLimit === undefined}
                busy={loading || limitBusy}
              />
              {limitOpen !== null && limitFormSave !== undefined && overview.meters[limitOpen].limit !== undefined ? (
                // The key starts a clean form for each card: an amount typed for one limit never carries to another.
                <LimitForm
                  key={limitOpen}
                  name={limitOpen}
                  meter={overview.meters[limitOpen]}
                  onSave={limitFormSave}
                  onClose={closeLimit}
                  reloadKey={reloadSeq}
                />
              ) : null}
              {laterClient?.pauseAll !== undefined ? (
                <PauseAll
                  paused={overview.paused}
                  pausedAll={overview.pausedAll === true}
                  onPauseAll={pauseAll}
                  reloadKey={reloadSeq}
                />
              ) : null}
              <PauseSwitches paused={overview.paused} onPause={pause} reloadKey={reloadSeq} />
            </section>
            {renderAdvocates !== undefined ? (
              <section className="admin-section" aria-label="Advocates">
                <AdminReloadContext.Provider value={reloadSeq}>
                  {renderAdvocates({ rows: overview.advocates, reload: () => { void load(); void loadMore(); } })}
                </AdminReloadContext.Provider>
              </section>
            ) : null}
            {spendRead !== undefined ? (
              <section className="admin-section admin-spend" aria-label="Spending">
                <div className="admin-section__head">
                  <h2 className="admin-section__title">Spending</h2>
                  <button type="button" className="admin-btn" aria-expanded={spendOpen} onClick={toggleSpend}>
                    {spendOpen ? 'Hide' : 'Show'}
                  </button>
                </div>
                {spendOpen ? (
                  <div className="admin-spend__body">
                    {spendError !== null ? (
                      <div className="admin-failure" role="alert">
                        <p className="admin-failure__text">{spendError}</p>
                        <button type="button" className="admin-btn" onClick={() => { void loadSpend(); }}>Try again</button>
                      </div>
                    ) : null}
                    {spendLoading && spend === null ? <p className="admin-quiet" role="status">Loading…</p> : null}
                    {spend !== null && unreadableText(spend) !== null ? (
                      <p className="admin-failure__text" role="status">{unreadableText(spend)}</p>
                    ) : null}
                    {spend !== null ? (
                      <>
                        {spendIsEmpty(spend) ? (
                          <p className="admin-quiet">No spending recorded this month.</p>
                        ) : (
                          <>
                            {(() => {
                              const data = spendTableData(spend, now());
                              return data.rows.length > 0 || data.papers.length > 0 ? (
                                <div className="admin-spend__table">
                                  <SpendTable {...data} heading={false} />
                                </div>
                              ) : null;
                            })()}
                            <div className="admin-spend__chart">
                              <SpendChart {...spendChartData(spend)} />
                            </div>
                          </>
                        )}
                        {periodNoteLines(spend).map((line, index) => (
                          <p key={`${line}-${String(index)}`} className="admin-quiet">{line}</p>
                        ))}
                        <LimitHits rows={spend.limitHits ?? []} ruleOn={spend.ruleOn === true} />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : null}
            {modelsRead !== undefined && !modelsGone ? (
              <section className="admin-section admin-models-section" aria-label="AI models">
                <div className="admin-section__head">
                  <h2 className="admin-section__title">AI models</h2>
                </div>
                {modelsError !== null ? (
                  <div className="admin-failure" role="alert">
                    <p className="admin-failure__text">{modelsError}</p>
                    <button type="button" className="admin-btn" onClick={() => { void loadModels(); }}>Try again</button>
                  </div>
                ) : null}
                {modelsLoading && models === null ? <p className="admin-quiet" role="status">Loading…</p> : null}
                {models !== null ? <ModelsCard answer={models} renderSwitch={renderModelsSwitch} /> : null}
                {modelsNewsRead !== undefined ? <ModelsNews read={readNews} /> : null}
              </section>
            ) : null}
            {laterClient !== undefined ? (
              <>
                <section className="admin-section" aria-label="Announcement">
                  <div className="admin-section__head">
                    <h2 className="admin-section__title">Announcement</h2>
                  </div>
                  {announcementRead ? (
                    <AnnouncementForm
                      current={announcement?.text ?? ''}
                      currentUntil={announcement?.until}
                      onAnnounce={async (req) => {
                        const answer = await laterClient.announce(req);
                        // A Set or Clear updates what the editor reopens with after Audit and Back (AH L1). A repeat
                        // answer carries the first call's text, which may since have changed, so the stored one is read
                        // again instead (RV L3).
                        if (answer.ok && answer.value.result === 'repeat') {
                          void loadErrors();
                        } else if (answer.ok) {
                          setAnnouncement(answer.value.after === ''
                            ? null
                            : { text: answer.value.after, ...(req.until === undefined ? {} : { until: req.until }) });
                        }
                        return answer;
                      }}
                      newId={secureId}
                      now={now}
                    />
                  ) : (
                    <p role="status">
                      {errorsError !== null
                        ? 'The current announcement could not be read. Use Try again under Errors, then change it.'
                        : 'Reading the current announcement…'}
                    </p>
                  )}
                </section>
                <section className="admin-section" aria-label="Errors">
                  <div className="admin-section__head">
                    <h2 className="admin-section__title">Errors</h2>
                  </div>
                  {errorsError !== null ? (
                    <div className="admin-failure" role="alert">
                      <p className="admin-failure__text">{errorsError}</p>
                      <button type="button" className="admin-btn" onClick={() => { void loadErrors(); }}>Try again</button>
                    </div>
                  ) : errorDays === null ? (
                    <p className="admin-quiet" role="status">Loading…</p>
                  ) : (
                    <ErrorCounts days={errorDays} />
                  )}
                </section>
              </>
            ) : null}
          </>
        ) : null}

        {view === 'audit' ? (
          <section className="admin-section" aria-label="Audit">
            <div className="admin-section__head">
              <h2 className="admin-section__title">Audit</h2>
              <button type="button" className="admin-btn" onClick={() => { setView('overview'); }}>Back</button>
            </div>
            {auditError !== null ? (
              <div className="admin-failure" role="alert">
                <p className="admin-failure__text">{auditError}</p>
                <button type="button" className="admin-btn" onClick={() => { void openAudit(); }}>Try again</button>
              </div>
            ) : null}
            <AuditRows rows={auditRows} full />
            {auditLoading ? <p className="admin-quiet" role="status">Loading…</p> : null}
            {!auditLoading && auditNext !== null ? (
              <button type="button" className="admin-btn" onClick={() => { void openAudit(auditNext); }}>Older</button>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
    </AdminPendingContext.Provider>
  );
};

