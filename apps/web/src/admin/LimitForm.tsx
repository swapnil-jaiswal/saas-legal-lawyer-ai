// Admin page: the form that changes one of the three limits all advocates share. Facts, the field, a confirm that
// lists the change, Retry with the same idempotency id (the parent keeps it; `retry` tells it to reuse), and a busy
// state. Money is dollars (the page's shared `dollars` format), entered with at most two decimals and turned into
// micro-USD by digit, never by a floating product. Dictation is entered in whole minutes and sent as seconds.
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import type { AdminMeter } from '@arzi/core/apiAdmin';
import type { SharedLimitName } from '@arzi/core/apiAdminLimits';
import { IK_OWNER_RUPEES } from '@arzi/core/apiAdminLimits';
import { limitValueText, rupees, shownHighest, shownLowest } from './limitText';
import { trapConfirmTab } from './confirmTrap';

/** retry true only while the caller still keeps an idempotency id for this change. */
export type LimitSaveResult = { ok: true } | { ok: false; message: string; retry: boolean };

export interface LimitFormProps {
  name: SharedLimitName;
  meter: AdminMeter;
  /** value null: back to the default. aboveOwnerAmount: only true for Indian Kanoon above the owner's amount,
   *  after the second confirmation. retry true asks the caller to reuse the id it kept for this same change. */
  onSave(value: number | null, aboveOwnerAmount: boolean, retry?: boolean): Promise<LimitSaveResult>;
  onClose(): void;
  /** Bumped on every successful overview read; clears an old failure box unless a send is in flight. */
  reloadKey?: number;
}

const NAME: Readonly<Record<SharedLimitName, string>> = {
  drafting: 'Drafting',
  ik: 'Indian Kanoon',
  dictation: 'Dictation',
};

const TITLE: Readonly<Record<SharedLimitName, string>> = {
  drafting: 'Drafting limit for everyone together, per month',
  ik: 'Indian Kanoon limit for everyone together, per month',
  dictation: 'Dictation limit for everyone together, per day',
};

const FIELD_LABEL: Readonly<Record<SharedLimitName, string>> = {
  drafting: 'New limit in dollars',
  ik: 'New limit in dollars',
  dictation: 'New limit in minutes',
};

const DRAFTING_NOTE = 'The usage limit in your AI provider\'s own console must be at least this high too, or drafting stops there first.';
const DICTATION_RESET = 'It starts again every day at 05:30 IST (midnight UTC).';
const IK_PER_ACCOUNT_ZERO = 'Each advocate\'s own Indian Kanoon limit is 0, so lookups stay off.';

const MICRO_PER_DOLLAR = 1_000_000n;
const MICRO_PER_CENT = 10_000n;

/** Dollars text with at most two decimals to micro-USD, exact by digits (never 0.29 * 1e6 in floating point). */
const parseDollars = (text: string): number | null => {
  const found = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (found === null) return null;
  const whole = found[1] ?? '0';
  const cents = (found[2] ?? '').padEnd(2, '0');
  const micro = Number(BigInt(whole) * MICRO_PER_DOLLAR + BigInt(cents) * MICRO_PER_CENT);
  return Number.isSafeInteger(micro) ? micro : null;
};

/** Whole minutes to seconds. */
const parseMinutes = (text: string): number | null => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const mins = Number(trimmed);
  const seconds = mins * 60;
  return Number.isSafeInteger(mins) && Number.isSafeInteger(seconds) ? seconds : null;
};

type Confirm = { kind: 'change'; value: number; above: boolean } | { kind: 'default' };
interface Failure {
  message: string;
  value: number | null;
  above: boolean;
  retry: boolean;
}

export const LimitForm: FC<LimitFormProps> = ({ name, meter, onSave, onClose, reloadKey }) => {
  const info = meter.limit;
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const cancelToOpener = useRef(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const hadConfirm = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // A successful overview read clears an old failure box (and its Retry), except the failure of a send in flight.
  useEffect(() => {
    if (!busyRef.current) setFailure(null);
  }, [reloadKey]);

  // Focus follows the act: to the confirm button, and once the answer is in (the buttons are enabled again) to Retry
  // after a failure, else to "Change limit", or to the field when that button is disabled.
  useEffect(() => {
    if (confirm !== null) {
      hadConfirm.current = true;
      confirmRef.current?.focus();
      return;
    }
    if (busy || !hadConfirm.current) return;
    hadConfirm.current = false;
    if (cancelToOpener.current) {
      // Cancel or Escape on the confirm box: the keyboard goes back to the button that opened it ("Change limit"
      // or "Back to the default"), never to the page body.
      cancelToOpener.current = false;
      openerRef.current?.focus();
      return;
    }
    if (retryRef.current !== null) retryRef.current.focus();
    else if (changeRef.current !== null && !changeRef.current.disabled) changeRef.current.focus();
    else inputRef.current?.focus();
  }, [confirm, busy]);

  const typed = useMemo(() => (name === 'dictation' ? parseMinutes(text) : parseDollars(text)), [name, text]);

  if (info === undefined) return null;

  // The stored value may sit above a later-lowered highest: the meter's ceiling (the effective, clamped value) is
  // the current one then.
  const now = Math.min(Math.max(0, meter.ceiling), info.max);
  const rate = info.microUsdPerRupee;
  const aboveOwner = name === 'ik' && typed !== null && info.ownerAmount !== null && typed > info.ownerAmount;
  const belowMin = typed !== null && typed < info.min;
  const aboveMax = typed !== null && typed > info.max;
  const malformed = text.trim() !== '' && typed === null;
  const canChange = typed !== null && !belowMin && !aboveMax && (!aboveOwner || ticked) && !busy;
  const canReset = !busy && info.stored !== null && info.default >= info.min;

  const inputId = `lim-input-${name}`;
  const factsId = `lim-facts-${name}`;
  const source = info.stored !== null ? 'Set here on the admin page.' : 'This is the default.';
  const lowest = shownLowest(name, info.min);
  const highest = shownHighest(name, info.max);
  const facts = `Now ${limitValueText(name, now)}. Default: ${limitValueText(name, info.default)}. Used so far: `
    + `${limitValueText(name, meter.used)}. Lowest allowed: ${limitValueText(name, lowest)}. Highest allowed: `
    + `${limitValueText(name, highest)}.`;
  const rupeeLine = name === 'ik' && rate !== null
    ? `About ₹${rupees(typed ?? now, rate)} at the rate in your settings.`
    : null;
  const ownerWarning = aboveOwner && info.ownerAmount !== null
    ? (rate !== null
      ? `This is above your own limit of ₹${rupees(info.ownerAmount, rate)} a month. Indian Kanoon will charge you more than you planned.`
      : `This is above the default (${limitValueText('ik', info.ownerAmount)}).`)
    : null;
  const tickLabel = rate !== null
    ? `Yes, I want to go above ₹${IK_OWNER_RUPEES} a month.`
    : 'Yes, I want to go above the default.';

  const send = async (value: number | null, above: boolean, retry: boolean): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    // Retry goes away while it runs: the focus effect brings the keyboard back when the answer is in.
    hadConfirm.current = true;
    setBusy(true);
    setConfirm(null);
    setFailure(null);
    setResult(null);
    let answer: LimitSaveResult;
    try {
      answer = await onSave(value, above, retry);
    } catch {
      answer = { ok: false, message: 'The change did not finish. Retry is safe; it is not applied twice.', retry: true };
    }
    busyRef.current = false;
    setBusy(false);
    if (answer.ok) {
      setResult('Limit changed.');
      return;
    }
    setFailure({ message: answer.message, value, above, retry: answer.retry });
  };

  const openChange = (): void => {
    if (typed === null || !canChange) return;
    setFailure(null);
    setResult(null);
    openerRef.current = changeRef.current;
    cancelToOpener.current = false;
    setConfirm({ kind: 'change', value: typed, above: aboveOwner });
  };

  const openReset = (): void => {
    if (!canReset) return;
    setFailure(null);
    setResult(null);
    openerRef.current = resetRef.current;
    cancelToOpener.current = false;
    setConfirm({ kind: 'default' });
  };

  // Closing the confirm box without sending: the focus effect brings the keyboard back to the opener.
  const cancelConfirm = (): void => {
    cancelToOpener.current = true;
    setConfirm(null);
  };

  return (
    <div className="lim-form" aria-busy={busy}>
      <h3>{TITLE[name]}</h3>
      <p id={factsId} className="lim-facts">{facts}</p>
      <p className="lim-note">{source}</p>
      {name === 'drafting' ? <p className="lim-note">{DRAFTING_NOTE}</p> : null}
      {name === 'dictation' ? <p className="lim-note">{DICTATION_RESET}</p> : null}
      {rupeeLine !== null ? <p className="lim-note">{rupeeLine}</p> : null}
      {name === 'ik' && info.perAccount === 0 ? <p className="lim-warn">{IK_PER_ACCOUNT_ZERO}</p> : null}
      {ownerWarning !== null ? <p className="lim-warn" role="status">{ownerWarning}</p> : null}

      <label htmlFor={inputId}>{FIELD_LABEL[name]}</label>
      <input
        id={inputId}
        ref={inputRef}
        type="text"
        inputMode={name === 'dictation' ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={text}
        aria-describedby={factsId}
        aria-invalid={malformed || belowMin || aboveMax}
        onChange={(event) => {
          // Typing closes an open confirmation: the keyboard stays in the field.
          hadConfirm.current = false;
          setText(event.target.value);
          setTicked(false);
          setConfirm(null);
          setFailure(null);
          setResult(null);
        }}
      />
      {name === 'dictation' ? (
        <p className="lim-note">{`= ${limitValueText('dictation', typed ?? now)}`}</p>
      ) : null}
      {malformed ? (
        <p className="lim-warn" role="alert">
          {name === 'dictation' ? 'Enter whole minutes.' : 'Enter dollars with at most two decimals, for example 12.50.'}
        </p>
      ) : null}
      {belowMin ? (
        <p className="lim-warn" role="alert">
          {`That is less than what is already used (${limitValueText(name, lowest)}). Choose at least that.`}
        </p>
      ) : null}
      {aboveMax ? (
        <p className="lim-warn" role="alert">
          {`That is above the highest allowed (${limitValueText(name, highest)}). The highest is a server setting.`}
        </p>
      ) : null}
      {aboveOwner ? (
        <label className="lim-warn lim-tick">
          <input
            type="checkbox"
            checked={ticked}
            onChange={(event) => { hadConfirm.current = false; setTicked(event.target.checked); setConfirm(null); setFailure(null); setResult(null); }}
          />
          <span>{tickLabel}</span>
        </label>
      ) : null}

      <div className="lim-actions">
        <button
          ref={changeRef}
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={!canChange}
          onClick={openChange}
        >
          Change limit
        </button>
        <button
          ref={resetRef}
          type="button"
          className="admin-btn"
          disabled={!canReset}
          onClick={openReset}
        >
          Back to the default
        </button>
        <button type="button" className="admin-btn" disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>

      {confirm !== null ? (
        <div
          className="admin-confirm"
          role="dialog"
          aria-modal="true"
          aria-label={`Confirm ${NAME[name]} limit`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              if (!busy) cancelConfirm();
              return;
            }
            if (event.key === 'Tab') trapConfirmTab(event.currentTarget, event);
          }}
        >
          <p className="admin-confirm__text">
            {confirm.kind === 'default'
              ? `Set the ${NAME[name]} limit back to the default, ${limitValueText(name, info.default)}?`
              : `Change the ${NAME[name]} limit from ${limitValueText(name, now)} to ${limitValueText(name, confirm.value)}?`}
          </p>
          <div className="admin-confirm__actions">
            <button type="button" className="admin-btn" disabled={busy} onClick={cancelConfirm}>
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={busy}
              onClick={() => {
                if (confirm.kind === 'default') void send(null, false, false);
                else void send(confirm.value, confirm.above, false);
              }}
            >
              Change limit
            </button>
          </div>
        </div>
      ) : null}

      {failure !== null ? (
        <div className="lim-warn" role="alert">
          <p>{failure.message}</p>
          {failure.retry ? (
            <button
              ref={retryRef}
              type="button"
              className="admin-btn"
              disabled={busy}
              onClick={() => { void send(failure.value, failure.above, true); }}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {result !== null ? <p className="lim-note" role="status">{result}</p> : null}
    </div>
  );
};
