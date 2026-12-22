// Admin page: one advocate's drafting allowance card. Presentational: the period, plan, autoRenew, busy and error all
// come in as props; nothing here fetches, stores or reads a clock. Renew asks first; Renew with changes opens three
// fields, names bad input beside its field and sends nothing until all three are valid. Dates are India dates.
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { toIndiaTime } from '@arzi/core/indiaTime';
import { useT } from '../i18n/language';
import './PeriodCard.css';

export type PeriodEnded = 'dollars' | 'drafts' | 'days';

export interface PeriodInfo {
  startMs: number;
  spentMicroUsd: number;
  drafts: number;
  day: number;
  activeDays: number;
  ended: null | PeriodEnded;
  endedMs: number | null;
  /** True when the running allowance has reached one of its caps (dollars, drafts or days). */
  usedUp?: boolean;
}

export interface PeriodPlan {
  microUsd: number;
  drafts: number;
  days: number;
}

/** Values a parent hands the changes form to open with, after a plan was refused and the allowance read again. */
export interface PeriodCardReopen {
  plan: PeriodPlan;
  keep: boolean;
  /** Changes for each hand-over, so a second hand-over opens the form again. */
  token: number;
}

export interface PeriodCardProps {
  email: string;
  period: PeriodInfo | null;
  plan: PeriodPlan;
  /** Whether the allowance renews by itself. Not shown here, and never read as "keep these values". */
  autoRenew: boolean;
  busy: boolean;
  error: string | null;
  /** True while the figures this card was built from failed to refresh: Renew is off and the reason is shown. */
  stale?: boolean;
  /** An informational answer (a repeat that proves the earlier renewal went through), announced as a status. */
  notice?: string | null;
  /** null = plain Renew: the relay applies the stored own values, settings and defaults without an explicit plan.
   *  Returns false when the parent answered at once without sending anything (it did not go busy). */
  onRenew(plan: PeriodPlan | null, keep: boolean): boolean | void;
  /** While the parent has a separate confirm up, the card's Renew actions are off and this says why. */
  disabledReason?: string | null;
  /** True while a plan the admin typed or chose is still held by the parent, so the form stays open after an answer
   *  with no error instead of closing as if the renewal had succeeded. */
  holdChangesOpen?: boolean;
  /** Opens Renew with changes with these values once per token, and sends nothing by itself. */
  reopen?: PeriodCardReopen | null;
  /** A new token once a renewal for this advocate was applied: the changes form closes and its values clear. */
  closeChanges?: number | null;
}

const TITLE = 'Drafting allowance';
const NO_PERIOD = 'The allowance starts with the first draft.';
const CONFIRM_LABEL = 'Confirm renewal';
const KEEP_LABEL = 'Keep these values for this advocate';
const BAD_DOLLARS = 'Enter dollars with at most two decimals, for example 12.50.';
const BAD_DRAFTS = 'Enter a whole number of drafts.';
const BAD_DAYS = 'Enter a whole number of days.';
const ALL_ZERO = 'Set at least one of dollars, drafts or days.';
const HINT = '0 means no limit of this kind.';
const NO_LIMIT = 'No limit';
const NO_LIMIT_LOWER = 'no limit';
const DASH = '—';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const MICRO_PER_DOLLAR = 1_000_000n;
const MICRO_PER_CENT = 10_000n;

/** An instant as its Indian calendar day, `21 Dec 2026`, or a dash for a damaged time. */
export const indiaDateText = (ms: number): string => {
  if (!Number.isFinite(ms)) return DASH;
  const day = toIndiaTime(ms);
  const month = MONTHS[day.getUTCMonth()];
  if (month === undefined) return DASH;
  return `${day.getUTCDate()} ${month} ${day.getUTCFullYear()}`;
};

/** Whole micro-dollars with two decimals, or a dash for a damaged or negative amount. */
export const moneyText = (micro: number): string => {
  if (!Number.isFinite(micro) || micro < 0) return DASH;
  return `$${(micro / 1_000_000).toFixed(2)}`;
};

/** A count as plain digits, or a dash for a damaged or negative count. */
const countText = (value: number): string => {
  if (!Number.isFinite(value) || value < 0) return DASH;
  return String(Math.trunc(value));
};

/** Dollars text with at most two decimals to micro-USD, exact by digits (never 0.29 * 1e6 in floating point). */
const parseDollars = (text: string): number | null => {
  const found = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (found === null) return null;
  const whole = found[1] ?? '0';
  const cents = (found[2] ?? '').padEnd(2, '0');
  const micro = Number(BigInt(whole) * MICRO_PER_DOLLAR + BigInt(cents) * MICRO_PER_CENT);
  return Number.isSafeInteger(micro) && micro >= 0 ? micro : null;
};

/** Whole number text (drafts or days) to a safe integer from 0. */
const parseCount = (text: string): number | null => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

/** Micro-USD as the dollars field's starting text, e.g. `50.00` (`0` for a stored no-limit value), or '' for a
 *  damaged amount. */
const dollarsFieldText = (micro: number): string => {
  if (!Number.isFinite(micro) || micro < 0) return '';
  if (micro === 0) return '0';
  return (micro / 1_000_000).toFixed(2);
};

const endedReason = (ended: PeriodEnded, days: number): string => {
  if (ended === 'dollars') return 'the dollar allowance is used up';
  if (ended === 'drafts') return 'the draft allowance is used up';
  return `${countText(days)} days have passed`;
};

export const PeriodCard: FC<PeriodCardProps> = ({
  email, period, plan, busy, error, stale = false, notice = null, onRenew, disabledReason = null, holdChangesOpen = false,
  reopen = null, closeChanges = null,
}) => {
  const t = useT();
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const dollarsId = `${baseId}-dollars`;
  const draftsId = `${baseId}-drafts`;
  const daysId = `${baseId}-days`;
  const dollarsErrId = `${baseId}-dollars-err`;
  const draftsErrId = `${baseId}-drafts-err`;
  const daysErrId = `${baseId}-days-err`;
  const hintId = `${baseId}-hint`;
  const allZeroId = `${baseId}-all-zero`;
  const lockedId = `${baseId}-locked`;

  const [asking, setAsking] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [dollarsText, setDollarsText] = useState('');
  const [draftsText, setDraftsText] = useState('');
  const [daysText, setDaysText] = useState('');
  const [keep, setKeep] = useState(false);
  const [attempted, setAttempted] = useState(false);
  // The values a parent handed back after a refused plan, kept until another renewal is attempted, so Cancel does
  // not silently drop them and a fresh Renew with changes offers them again.
  const [heldReopen, setHeldReopen] = useState<PeriodCardReopen | null>(null);
  // Set at the click so a second click before the parent's busy prop arrives sends nothing.
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const hadSent = useRef(false);
  // Set when Cancel closes the question, so the effect focuses Renew once it is no longer disabled.
  const cancelFocus = useRef(false);
  // Set when the answer to a renewal arrives, so focus returns once the buttons are enabled again.
  const returnFocus = useRef(false);
  const reopenedToken = useRef<number | null>(null);
  // A close token issued before this card mounted was already acted on by the previous card instance: starting
  // from the prop value stops it from closing a form that a later reopen token filled on this mount.
  const closedToken = useRef<number | null>(closeChanges);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const renewRef = useRef<HTMLButtonElement>(null);
  const changesRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dollarsRef = useRef<HTMLInputElement>(null);

  const locked = busy || sending || stale;

  // The parent owns the call: once its busy flag is clear (or it reports an answer), the card may send again.
  useEffect(() => {
    if (busy) return;
    sendingRef.current = false;
    setSending((was) => (was ? false : was));
    if (!hadSent.current) return;
    hadSent.current = false;
    // The renewal went through: the fields close. After a failure they stay, with what was typed. While the parent
    // still holds a chosen plan for a moved confirm, the form stays open with the values the admin chose.
    if (error === null && !holdChangesOpen) setChangesOpen(false);
    // Focus cannot go to a button while it is still disabled: hand it to the effect below, which waits for `locked`.
    returnFocus.current = true;
  }, [busy, error, holdChangesOpen]);

  // A parent that kept a refused plan hands it back once: the form opens with those values and sends nothing.
  useEffect(() => {
    if (reopen === null) return;
    if (reopenedToken.current === reopen.token) return;
    reopenedToken.current = reopen.token;
    setAsking(false);
    setDollarsText(dollarsFieldText(reopen.plan.microUsd));
    setDraftsText(countText(reopen.plan.drafts) === DASH ? '' : countText(reopen.plan.drafts));
    setDaysText(countText(reopen.plan.days) === DASH ? '' : countText(reopen.plan.days));
    setKeep(reopen.keep);
    setAttempted(false);
    setChangesOpen(true);
    setHeldReopen(reopen);
  }, [reopen]);

  // Any renewal applied for this advocate closes the changes form and clears its values, so a stale enabled form
  // cannot send a second renewal.
  useEffect(() => {
    if (closeChanges === null || closeChanges === undefined) return;
    if (closedToken.current === closeChanges) return;
    closedToken.current = closeChanges;
    setChangesOpen(false);
    setDollarsText('');
    setDraftsText('');
    setDaysText('');
    setKeep(false);
    setAttempted(false);
    setHeldReopen(null);
  }, [closeChanges]);

  useEffect(() => {
    if (locked || !returnFocus.current) return;
    returnFocus.current = false;
    if (renewRef.current !== null && !renewRef.current.disabled) renewRef.current.focus();
    else if (changesRef.current !== null && !changesRef.current.disabled) changesRef.current.focus();
    else titleRef.current?.focus();
  }, [locked]);

  useEffect(() => {
    if (asking) {
      confirmRef.current?.focus();
      return;
    }
    if (!cancelFocus.current) return;
    cancelFocus.current = false;
    if (renewRef.current !== null && !renewRef.current.disabled) renewRef.current.focus();
  }, [asking]);

  useEffect(() => {
    if (changesOpen) dollarsRef.current?.focus();
  }, [changesOpen]);

  const send = (next: PeriodPlan | null, keepValues: boolean): void => {
    if (busy || sendingRef.current || stale) return;
    sendingRef.current = true;
    hadSent.current = true;
    setSending(true);
    setAsking(false);
    // The parent returns false when it answered at once without sending anything and never went busy: free the card
    // here, or nothing would change and both Renew buttons would stay off for good.
    if (onRenew(next, keepValues) === false) {
      sendingRef.current = false;
      hadSent.current = false;
      setSending(false);
    } else {
      // Another renewal is on its way: the values handed back for the refused plan are no longer held.
      setHeldReopen(null);
    }
  };

  const openConfirm = (): void => {
    if (locked) return;
    setChangesOpen(false);
    setAttempted(false);
    setAsking(true);
  };

  const openChanges = (): void => {
    if (locked) return;
    setAsking(false);
    // A refused plan handed back by the parent is offered again until another renewal is attempted.
    const shown = heldReopen === null ? plan : heldReopen.plan;
    setDollarsText(dollarsFieldText(shown.microUsd));
    setDraftsText(countText(shown.drafts) === DASH ? '' : countText(shown.drafts));
    setDaysText(countText(shown.days) === DASH ? '' : countText(shown.days));
    setKeep(heldReopen !== null && heldReopen.keep);
    setAttempted(false);
    setChangesOpen(true);
  };

  const dollarsValue = parseDollars(dollarsText);
  const draftsValue = parseCount(draftsText);
  const daysValue = parseCount(daysText);
  const dollarsBad = dollarsValue === null && (dollarsText.trim() !== '' || attempted);
  const draftsBad = draftsValue === null && (draftsText.trim() !== '' || attempted);
  const daysBad = daysValue === null && (daysText.trim() !== '' || attempted);

  const allZero = dollarsValue === 0 && draftsValue === 0 && daysValue === 0;

  const submitChanges = (): void => {
    if (locked) return;
    setAttempted(true);
    if (dollarsValue === null || draftsValue === null || daysValue === null) return;
    if (allZero) return;
    // A field whose text was not touched keeps its exact value from the form's base, even when it has a part of a
    // cent. A handed-back refused plan is that base while it is held.
    const basis = heldReopen === null ? plan : heldReopen.plan;
    const microUsd = dollarsText === dollarsFieldText(basis.microUsd) ? basis.microUsd : dollarsValue;
    const drafts = draftsText === countText(basis.drafts) ? basis.drafts : draftsValue;
    const days = daysText === countText(basis.days) ? basis.days : daysValue;
    send({ microUsd, drafts, days }, keep);
  };

  // A limit of 0 is no limit: "7 drafts (No limit)" in place of "7 of 0 drafts".
  const draftsFact = plan.drafts === 0 ? `${countText(period?.drafts ?? 0)} drafts (${NO_LIMIT})`
    : `${countText(period?.drafts ?? 0)} of ${countText(plan.drafts)} drafts`;
  const moneyFact = plan.microUsd === 0 ? `${moneyText(period?.spentMicroUsd ?? 0)} (${NO_LIMIT})`
    : `${moneyText(period?.spentMicroUsd ?? 0)} of ${moneyText(plan.microUsd)}`;
  const dayFact = plan.days === 0 ? `day ${countText(period?.day ?? 0)} (${NO_LIMIT})`
    : `day ${countText(period?.day ?? 0)} of ${countText(plan.days)}`;
  const questionDrafts = plan.drafts === 0 ? `${NO_LIMIT_LOWER} on drafts` : `${countText(plan.drafts)} drafts`;
  const questionMoney = plan.microUsd === 0 ? `${NO_LIMIT_LOWER} on dollars` : moneyText(plan.microUsd);
  const questionDays = plan.days === 0 ? `${NO_LIMIT_LOWER} on days` : `${countText(plan.days)} days`;
  const facts = period === null
    ? null
    : `Began ${indiaDateText(period.startMs)}. ${draftsFact}, ${moneyFact}, ${dayFact}. `
      + `Used on ${countText(period.activeDays)} days.`;
  const endedLine = period === null || period.ended === null
    ? null
    : period.endedMs === null || !Number.isFinite(period.endedMs)
      ? `${endedReason(period.ended, period.day)}.`
      : `Ended on ${indiaDateText(period.endedMs)}: ${endedReason(period.ended, period.day)}.`;
  // A plain renewal sends no figures: the relay applies the limits saved for this advocate, which may differ from the
  // period in force. The question says that, and gives the current figures as the current ones.
  const question = period === null
    ? `Start a new allowance for ${email} with their saved limits, or the defaults if none are saved?`
    : `Start a new allowance for ${email} with their saved limits? The current one has ${questionDrafts}, `
      + `${questionMoney} and ${questionDays}. It ends now.`;

  return (
    <section className="period-card" aria-labelledby={titleId} aria-busy={busy || sending}>
      <h3 id={titleId} ref={titleRef} tabIndex={-1} className="period-card__title">{TITLE}</h3>
      {period === null ? (
        <p className="period-card__empty">{NO_PERIOD}</p>
      ) : (
        <>
          <p className="period-card__facts">{facts}</p>
          {endedLine !== null ? <p className="period-card__ended">{endedLine}</p> : null}
          {period.ended === null && period.usedUp === true ? (
            <p className="period-card__used-up" role="status">{t('admin.allowance.used_up')}</p>
          ) : null}
        </>
      )}

      {stale ? (
        <p className="admin-failure__text" role="status">{t('admin.stale_figures.reason')}</p>
      ) : null}
      <div className="period-card__actions">
        <button
          ref={renewRef}
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={locked || asking || disabledReason !== null}
          aria-describedby={disabledReason !== null ? lockedId : undefined}
          onClick={openConfirm}
        >
          Renew
        </button>
        <button
          ref={changesRef}
          type="button"
          className="admin-btn"
          disabled={locked || asking || disabledReason !== null}
          aria-describedby={disabledReason !== null ? lockedId : undefined}
          onClick={openChanges}
        >
          Renew with changes
        </button>
      </div>
      {disabledReason !== null ? (
        <p id={lockedId} className="period-card__hint">{disabledReason}</p>
      ) : null}

      {asking ? (
        <div
          className="admin-confirm period-card__confirm"
          role="dialog"
          aria-modal="true"
          aria-label={CONFIRM_LABEL}
        >
          <p className="admin-confirm__text">{question}</p>
          <div className="admin-confirm__actions">
            <button
              type="button"
              className="admin-btn"
              data-role="cancel"
              disabled={locked}
              onClick={() => { cancelFocus.current = true; setAsking(false); }}
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={locked}
              onClick={() => { send(null, false); }}
            >
              Renew
            </button>
          </div>
        </div>
      ) : null}

      {changesOpen ? (
        <div className="period-card__changes" role="group" aria-label="Renew with changes">
          <div className="period-card__field">
            <label htmlFor={dollarsId}>Dollars</label>
            <input
              id={dollarsId}
              ref={dollarsRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={dollarsText}
              disabled={disabledReason !== null}
              aria-invalid={dollarsBad}
              aria-describedby={dollarsBad ? dollarsErrId : hintId}
              onChange={(event) => { setDollarsText(event.target.value); }}
            />
            {dollarsBad ? (
              <p id={dollarsErrId} className="period-card__field-error" role="alert">{BAD_DOLLARS}</p>
            ) : null}
            {dollarsValue === 0 ? <p className="period-card__nolimit">{NO_LIMIT}</p> : null}
          </div>
          <div className="period-card__field">
            <label htmlFor={draftsId}>Drafts</label>
            <input
              id={draftsId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={draftsText}
              disabled={disabledReason !== null}
              aria-invalid={draftsBad}
              aria-describedby={draftsBad ? draftsErrId : hintId}
              onChange={(event) => { setDraftsText(event.target.value); }}
            />
            {draftsBad ? (
              <p id={draftsErrId} className="period-card__field-error" role="alert">{BAD_DRAFTS}</p>
            ) : null}
            {draftsValue === 0 ? <p className="period-card__nolimit">{NO_LIMIT}</p> : null}
          </div>
          <div className="period-card__field">
            <label htmlFor={daysId}>Days</label>
            <input
              id={daysId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={daysText}
              disabled={disabledReason !== null}
              aria-invalid={daysBad}
              aria-describedby={daysBad ? daysErrId : hintId}
              onChange={(event) => { setDaysText(event.target.value); }}
            />
            {daysBad ? (
              <p id={daysErrId} className="period-card__field-error" role="alert">{BAD_DAYS}</p>
            ) : null}
            {daysValue === 0 ? <p className="period-card__nolimit">{NO_LIMIT}</p> : null}
          </div>
          <p id={hintId} className="period-card__hint">{HINT}</p>
          {attempted && allZero ? (
            <p id={allZeroId} className="period-card__field-error" role="alert">{ALL_ZERO}</p>
          ) : null}
          <label className="period-card__tick">
            <input
              type="checkbox"
              checked={keep}
              disabled={disabledReason !== null}
              onChange={(event) => { setKeep(event.target.checked); }}
            />
            <span>{KEEP_LABEL}</span>
          </label>
          <div className="period-card__actions">
            <button
              type="button"
              className="admin-btn"
              disabled={locked}
              onClick={() => { setChangesOpen(false); changesRef.current?.focus(); }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={locked || disabledReason !== null}
              aria-describedby={disabledReason !== null ? lockedId : undefined}
              onClick={submitChanges}
            >
              Renew with these values
            </button>
          </div>
        </div>
      ) : null}

      {notice !== null ? (
        <p className="period-card__notice" role="status">{notice}</p>
      ) : null}

      {error !== null ? (
        <div className="admin-failure period-card__failure" role="alert">
          <p className="admin-failure__text">{error}</p>
        </div>
      ) : null}
    </section>
  );
};