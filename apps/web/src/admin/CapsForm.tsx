// The safety limits of one advocate, or the defaults for all advocates: dollars for one document, one hour and one
// day (India time), drafts in one day (India time), and the tick box that renews the allowance by itself. Everything
// comes in as props; no fetch, no storage, no clock. Money is whole micro-USD (1 dollar = 1 000 000), typed with at
// most two decimals and turned into micro-USD by digits, never by a floating product. Only changed values are sent,
// after one question that lists each change. A document limit above the hour limit, or an hour limit above the day
// limit, warns but may still be saved. When the relay sends the largest reserve of one call, a dollar limit above 0
// but below it warns that even one long call can be refused, and may still be saved. The figure is three-state:
// undefined while the Spending answer is not loaded or failed (nothing is shown; the Spending section shows its own
// load error), null when a loaded Spending answer carries no largest-call figure (the relay omits it when it cannot
// work it out, and a plain note says the low-limit check could not be made), and a number otherwise.
import { useEffect, useId, useLayoutEffect, useRef, useState, type FC, type ReactNode } from 'react';
import './CapsForm.css';
import { focusIsFree } from './focusIsFree';
import { useT } from '../i18n/language';

export interface CapsValues {
  perDocumentMicroUsd: number;
  perHourMicroUsd: number;
  perDayMicroUsd: number;
  draftsPerDay: number;
  autoRenew: boolean;
}

export type CapsKey = keyof CapsValues;

/** The monthly limit facts the honest line and raise button need; null/absent when the later read is missing. */
export interface MonthlyLimit {
  base: number;
  factor: number;
  override?: number;
  bonus: number;
  bound: boolean;
}

/** The outcome of the one set-override raise: null when the shared sender was busy. */
export type RaiseOutcome = { ok: true } | { ok: false; retry: boolean; text: string; stale?: boolean } | null;

export interface CapsFormProps {
  /** null = the defaults for all advocates; otherwise the advocate whose limits these are. */
  who: string | null;
  values: CapsValues;
  /** The relay's defaults (settings over built-in), or null when the relay did not send them (older relay): then the
   *  form claims nothing about defaults. */
  defaults: CapsValues | null;
  /** Which limits are set for this advocate (not the default). */
  own: CapsKey[];
  /** The largest possible reserve of one call in micro-USD. Three-state: undefined while the Spending answer is not
   *  loaded or failed (nothing is shown; the Spending section shows its own load error), null when a Spending answer
   *  was read successfully and carries no largest-call figure (the relay omits it when it cannot work it out, so a
   *  plain note says the low-limit warning could not be checked), and a number otherwise. A damaged value is
   *  ignored. A dollar limit above 0 but below a real figure warns that even one long call can be refused. */
  largestCallMicroUsd?: number | null;
  busy: boolean;
  error: string | null;
  /** Returns false when the parent answered at once without sending anything (it did not go busy). */
  onSave(changed: Partial<CapsValues>): boolean | void;
  onBackToDefault(keys: CapsKey[]): boolean | void;
  /** ruleOn from the Spending answer: undefined when that read is not loaded, failed or absent (older relay). */
  ruleOn?: boolean;
  /** The monthly limit facts, or null when the refusals read is not loaded or failed. */
  monthly?: MonthlyLimit | null;
  /** Sends ONE set-override with draftsPerMonth = d; never saves the daily box. retry repeats the exact failed
   *  attempt and is refused when the stored limits changed since it failed. */
  onRaiseMonthly?(d: number, retry?: boolean): Promise<RaiseOutcome>;
  /** True while another question in the drawer is open: this form is inert until it closes. */
  locked?: boolean;
  /** Tells the drawer while one of this form's confirmations is open. */
  onModalChange?(open: boolean): void;
}

const MICRO_PER_DOLLAR = 1_000_000n;
const MICRO_PER_CENT = 10_000n;
const DASH = '—';

const MONEY_ERROR = 'Enter dollars with at most two decimals, for example 12.50.';
const DRAFTS_ERROR = 'Enter a whole number of drafts.';
const NO_LIMIT = 'No limit';
const WARN_DOC_ABOVE_HOUR = 'Dollars for one document is above dollars in one hour. You can still save.';
const WARN_HOUR_ABOVE_DAY = 'Dollars in one hour is above dollars in one day (India time). You can still save.';
const WARN_BELOW_LARGEST_CALL = 'At this limit even one long call can be refused. You can still save.';

/** The plain words asked once before saving a 0, each naming its limit. */
const ZERO_ASKS: Readonly<Record<FieldText, string>> = {
  perDocumentMicroUsd: 'Dollars for one document will have no limit.',
  perHourMicroUsd: 'Dollars in one hour will have no limit.',
  perDayMicroUsd: 'Dollars in one day (India time) will have no limit.',
  draftsPerDay: 'Drafts in one day (India time) will have no limit.',
};

type FieldText = 'perDocumentMicroUsd' | 'perHourMicroUsd' | 'perDayMicroUsd' | 'draftsPerDay';

interface FieldSpec {
  name: CapsKey;
  label: string;
  kind: 'money' | 'drafts' | 'tick';
}

const FIELDS: readonly FieldSpec[] = [
  { name: 'perDocumentMicroUsd', label: 'Dollars for one document', kind: 'money' },
  { name: 'perHourMicroUsd', label: 'Dollars in one hour', kind: 'money' },
  { name: 'perDayMicroUsd', label: 'Dollars in one day (India time)', kind: 'money' },
  { name: 'draftsPerDay', label: 'Drafts in one day (India time)', kind: 'drafts' },
  { name: 'autoRenew', label: 'Renew the allowance by itself when it ends', kind: 'tick' },
];

/** Micro-USD as dollars with two decimals, or a dash for a value that cannot be shown (never NaN or a minus sign). */
const formatMicro = (micro: number): string => {
  if (!Number.isFinite(micro) || micro < 0) return DASH;
  const whole = BigInt(Math.round(micro));
  let dollars = whole / MICRO_PER_DOLLAR;
  const rest = whole % MICRO_PER_DOLLAR;
  let cents = (rest + 5_000n) / MICRO_PER_CENT;
  if (cents === 100n) {
    dollars += 1n;
    cents = 0n;
  }
  return `$${dollars.toString()}.${cents.toString().padStart(2, '0')}`;
};

/** The editable text for a money field: dollars with two decimals, without the dollar sign, `0` for a stored
 *  no-limit value, or a dash. */
const moneyInput = (micro: number): string => {
  if (micro === 0) return '0';
  const text = formatMicro(micro);
  return text === DASH ? DASH : text.slice(1);
};

/** Dollars text with at most two decimals, 0 or more (0 = no limit), to whole micro-USD by digits. */
const parseDollars = (text: string): number | null => {
  const found = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (found === null) return null;
  const whole = found[1] ?? '0';
  const cents = (found[2] ?? '').padEnd(2, '0');
  const micro = BigInt(whole) * MICRO_PER_DOLLAR + BigInt(cents) * MICRO_PER_CENT;
  if (micro < 0n) return null;
  const value = Number(micro);
  return Number.isSafeInteger(value) ? value : null;
};

/** Whole drafts from 0 (0 = no limit). */
const parseDrafts = (text: string): number | null => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

/** A value as the screen says it: dollars with two decimals, a draft count, or On/Off for the tick box. */
const valueText = (key: CapsKey, value: number | boolean): string => {
  if (key === 'autoRenew') return value === true ? 'On' : 'Off';
  const num = typeof value === 'number' ? value : Number.NaN;
  if (key === 'draftsPerDay') {
    if (!Number.isFinite(num) || num < 0) return DASH;
    return num === 0 ? `0 (${NO_LIMIT})` : String(num);
  }
  if (num === 0) return `0 (${NO_LIMIT})`;
  return formatMicro(num);
};

const textsFrom = (values: CapsValues): Record<FieldText, string> => ({
  perDocumentMicroUsd: moneyInput(values.perDocumentMicroUsd),
  perHourMicroUsd: moneyInput(values.perHourMicroUsd),
  perDayMicroUsd: moneyInput(values.perDayMicroUsd),
  draftsPerDay: Number.isFinite(values.draftsPerDay) && values.draftsPerDay >= 0 ? String(values.draftsPerDay) : DASH,
});

interface Change {
  line: string;
  /** Plain words naming a limit being set to 0 (no limit), asked once in the same question. */
  zero?: string;
}

export const CapsForm: FC<CapsFormProps> = ({
  who, values, defaults, own, largestCallMicroUsd, busy, error, onSave, onBackToDefault,
  ruleOn, monthly = null, onRaiseMonthly, locked = false, onModalChange,
}) => {
  const formId = useId();
  const t = useT();
  const [texts, setTexts] = useState<Record<FieldText, string>>(() => textsFrom(values));
  const [renew, setRenew] = useState<boolean>(values.autoRenew);
  const [asking, setAsking] = useState<Change[] | null>(null);
  // The open raise confirm: the daily value and the monthly limit N at the moment it opened. Any change to either
  // closes it, so a confirmation can never outlive the facts it showed.
  const [raiseAsk, setRaiseAsk] = useState<{ d: number; n: number } | null>(null);
  const [raisePending, setRaisePending] = useState(false);
  const [raiseFailure, setRaiseFailure] = useState<{ d: number; retry: boolean; text: string } | null>(null);
  const raiseConfirmRef = useRef<HTMLButtonElement>(null);
  const hadRaiseRef = useRef(false);
  const formLocked = raiseAsk !== null || locked;
  // Keys just set back to the default: their real default shows at once, before the relay's answer comes back.
  const [reverted, setReverted] = useState<CapsKey[]>([]);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const sendingRef = useRef(false);
  const revertPendingRef = useRef(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const hadDialog = useRef(false);
  // Set when Yes asks for the save, so focus does not go back to the Save button that a save leaves disabled.
  const savedRef = useRef(false);
  const formRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  // Fields the admin has typed into since this advocate was last shown: a late load never changes them.
  const editedRef = useRef<Set<CapsKey>>(new Set());
  const whoRef = useRef(who);

  // Another advocate starts from the stored values again. For the same advocate, values that arrive later (a load or
  // a save answer) fill only the fields the admin has not edited: what was typed is kept. The key is a plain string,
  // so a parent making a new object with the same values never resets what is being typed.
  const syncKey = `${who}\n${JSON.stringify(values)}\n${JSON.stringify(defaults)}\n${own.join(',')}`;
  useEffect(() => {
    const fresh = valuesRef.current;
    const freshTexts = textsFrom(fresh);
    if (whoRef.current !== who) {
      whoRef.current = who;
      editedRef.current.clear();
      setTexts(freshTexts);
      setRenew(fresh.autoRenew);
    } else {
      const edited = editedRef.current;
      setTexts((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(freshTexts) as FieldText[]) {
          if (!edited.has(key)) next[key] = freshTexts[key];
        }
        return next;
      });
      if (!edited.has('autoRenew')) setRenew(fresh.autoRenew);
    }
    setAsking(null);
    setRaiseAsk(null);
    setRaiseFailure(null);
    setReverted([]);
    sendingRef.current = false;
    revertPendingRef.current = false;
  }, [syncKey, who]);

  // A failed Back to the default puts the saved value back on screen with the error.
  useEffect(() => {
    if (!revertPendingRef.current || busy) return;
    if (error === null || error === '') return;
    const saved = textsFrom(valuesRef.current);
    const back = new Set(reverted);
    if (back.size === 0) return;
    setTexts((prev) => {
      const next = { ...prev };
      for (const key of back) {
        if (key !== 'autoRenew') next[key as FieldText] = saved[key as FieldText];
      }
      return next;
    });
    if (back.has('autoRenew')) setRenew(valuesRef.current.autoRenew);
    setReverted([]);
    revertPendingRef.current = false;
  }, [busy, error, reverted]);

  const typed: Record<FieldText, number | null> = {
    perDocumentMicroUsd: parseDollars(texts.perDocumentMicroUsd),
    perHourMicroUsd: parseDollars(texts.perHourMicroUsd),
    perDayMicroUsd: parseDollars(texts.perDayMicroUsd),
    draftsPerDay: parseDrafts(texts.draftsPerDay),
  };

  // A field nobody touched is never a change, even when its stored amount holds a part of a cent.
  // A key just set back to the default reads as the real default at once.
  const effValues: CapsValues = defaults === null ? values : {
    perDocumentMicroUsd: reverted.includes('perDocumentMicroUsd') ? defaults.perDocumentMicroUsd : values.perDocumentMicroUsd,
    perHourMicroUsd: reverted.includes('perHourMicroUsd') ? defaults.perHourMicroUsd : values.perHourMicroUsd,
    perDayMicroUsd: reverted.includes('perDayMicroUsd') ? defaults.perDayMicroUsd : values.perDayMicroUsd,
    draftsPerDay: reverted.includes('draftsPerDay') ? defaults.draftsPerDay : values.draftsPerDay,
    autoRenew: reverted.includes('autoRenew') ? defaults.autoRenew : values.autoRenew,
  };
  const shownTexts = textsFrom(effValues);
  const changes: Change[] = [];
  const changed: Partial<CapsValues> = {};
  let allValid = true;
  for (const field of FIELDS) {
    if (field.kind === 'tick') {
      if (renew !== effValues.autoRenew) {
        changes.push({
          line: `${field.label}: from ${valueText(field.name, effValues.autoRenew)} to ${valueText(field.name, renew)}`,
        });
        changed.autoRenew = renew;
      }
      continue;
    }
    const value = typed[field.name as FieldText];
    if (value === null) {
      allValid = false;
      continue;
    }
    if (value !== effValues[field.name] && texts[field.name as FieldText] !== shownTexts[field.name as FieldText]) {
      changes.push({
        line: `${field.label}: from ${valueText(field.name, effValues[field.name])} to ${valueText(field.name, value)}`,
        ...(value === 0 ? { zero: ZERO_ASKS[field.name as FieldText] } : {}),
      });
      if (field.name === 'draftsPerDay') changed.draftsPerDay = value;
      else if (field.name === 'perDocumentMicroUsd') changed.perDocumentMicroUsd = value;
      else if (field.name === 'perHourMicroUsd') changed.perHourMicroUsd = value;
      else changed.perDayMicroUsd = value;
    }
  }

  const docChanged = texts.perDocumentMicroUsd !== shownTexts.perDocumentMicroUsd;
  const hourChanged = texts.perHourMicroUsd !== shownTexts.perHourMicroUsd;
  const dayChanged = texts.perDayMicroUsd !== shownTexts.perDayMicroUsd;
  const docMicro = typed.perDocumentMicroUsd ?? effValues.perDocumentMicroUsd;
  const hourMicro = typed.perHourMicroUsd ?? effValues.perHourMicroUsd;
  const dayMicro = typed.perDayMicroUsd ?? effValues.perDayMicroUsd;
  // A cap of 0 is no limit, so it is never "above" another cap. A warning shows only once the admin has changed
  // one of its two fields, never from the stored or default values alone.
  const docAboveHour = docMicro > 0 && hourMicro > 0 && docMicro > hourMicro && (docChanged || hourChanged);
  const hourAboveDay = hourMicro > 0 && dayMicro > 0 && hourMicro > dayMicro && (hourChanged || dayChanged);
  // Three-state: undefined means the Spending answer is not loaded or failed, so nothing is shown; an explicit null
  // means a Spending answer was read successfully and carries no largest-call figure (the relay omits it when it
  // cannot work it out), so the low-limit warning cannot be checked either way. A damaged value is ignored.
  const largestCallUnknown = largestCallMicroUsd === null;
  const largestCall = typeof largestCallMicroUsd === 'number' && Number.isFinite(largestCallMicroUsd)
    && largestCallMicroUsd > 0 ? largestCallMicroUsd : null;

  const canSave = !busy && !locked && allValid && changes.length > 0;

  // The monthly limit in force N and the most it can be raised to M = base x factor. The line and the raise button
  // show only while ruleOn is false and the monthly facts are present (both reads loaded); ruleOn true, missing or
  // an unread monthly read shows neither.
  const mf: MonthlyLimit | null = ruleOn === false && monthly !== null
    && Number.isFinite(monthly.base) && monthly.base >= 0 && Number.isFinite(monthly.factor)
    && Number.isFinite(monthly.bonus) && monthly.bonus >= 0 ? monthly : null;
  const M = mf === null ? 0 : mf.base * mf.factor;
  const N = mf === null ? 0 : Math.min(mf.override ?? mf.base, M) + mf.bonus;
  const D = typed.draftsPerDay;
  const raiseOverMax = mf !== null && D !== null && D > M;
  const canRaise = mf !== null && D !== null && D > 0 && D > N && D <= M && mf.bound
    && !busy && !raisePending && !locked;

  const openRaise = (): void => {
    if (!canRaise || D === null) return;
    setAsking(null);
    setRaiseFailure(null);
    setRaiseAsk({ d: D, n: N });
  };

  const stillRaiseable = (d: number): boolean => mf !== null && mf.bound && D === d && d > 0 && d > N && d <= M;

  const sendRaise = async (d: number, retry = false): Promise<void> => {
    if (raisePending || busyRef.current || locked || onRaiseMonthly === undefined) return;
    // Recheck against the facts shown now: a stored limit or typed value that moved invalidates the confirmation.
    if (!retry && (raiseAsk === null || raiseAsk.d !== d || raiseAsk.n !== N || !stillRaiseable(d))) {
      setRaiseAsk(null);
      return;
    }
    if (retry && !stillRaiseable(d)) {
      setRaiseFailure(null);
      return;
    }
    setRaisePending(true);
    setRaiseFailure(null);
    let outcome: RaiseOutcome;
    try {
      outcome = retry ? await onRaiseMonthly(d, true) : await onRaiseMonthly(d);
    } catch {
      outcome = { ok: false, retry: true, text: 'The connection failed. Retry is safe; the change is not applied twice.' };
    }
    setRaisePending(false);
    setRaiseAsk(null);
    if (outcome === null || outcome.ok) return;
    if (outcome.stale === true) {
      // The failed request was replaced by another change: a fresh confirmation is needed before anything is sent.
      setRaiseFailure(null);
      if (stillRaiseable(D ?? -1)) setRaiseAsk({ d: D as number, n: N });
      return;
    }
    setRaiseFailure({ d, retry: outcome.retry, text: outcome.text });
  };

  // Any change to the monthly facts or the daily value closes an open raise confirmation.
  useEffect(() => {
    if (raiseAsk === null) return;
    if (mf === null || !mf.bound || D === null || D !== raiseAsk.d || N !== raiseAsk.n || D <= N || D > M) {
      setRaiseAsk(null);
    }
  }, [raiseAsk, mf, D, N, M]);

  // Focus follows the raise confirm: into Confirm when it opens, back to the Raise button when it closes (or the
  // next safe control if Raise has gone, as after a successful raise).
  useEffect(() => {
    if (raiseAsk !== null) {
      hadRaiseRef.current = true;
      raiseConfirmRef.current?.focus();
      return;
    }
    if (!hadRaiseRef.current || raisePending || busy) return;
    hadRaiseRef.current = false;
    const raiseBtn = formRef.current?.querySelector<HTMLButtonElement>('button[data-raise]');
    if (raiseBtn !== null && raiseBtn !== undefined && !raiseBtn.disabled) {
      raiseBtn.focus();
      return;
    }
    const next = formRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled):not([data-raise])');
    if (next !== null && next !== undefined) next.focus();
    else titleRef.current?.focus();
  }, [raiseAsk, raisePending, busy]);

  // Tell the drawer while a question of this form is open, so the other form in it is inert. Layout effect so the
  // drawer unlocks in the same commit that closes the question.
  useLayoutEffect(() => {
    onModalChange?.(raiseAsk !== null || asking !== null);
    return () => { onModalChange?.(false); };
  }, [raiseAsk, asking, onModalChange]);

  // Focus follows the question: into the confirm button when it opens, and back to Save (or the next enabled
  // button, then the heading) once it closes and the busy save has settled.
  useEffect(() => {
    if (asking !== null) {
      hadDialog.current = true;
      savedRef.current = false;
      confirmRef.current?.focus();
      return;
    }
    if (!hadDialog.current || busy) return;
    hadDialog.current = false;
    const afterSave = savedRef.current;
    savedRef.current = false;
    // The admin may have moved on while the save ran (into the note, say): never take the keyboard back from them.
    if (!focusIsFree(formRef.current)) return;
    if (!afterSave && saveRef.current !== null && !saveRef.current.disabled) {
      saveRef.current.focus();
      return;
    }
    const next = formRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled):not([data-raise])');
    if (next !== null && next !== undefined) next.focus();
    else titleRef.current?.focus();
  }, [asking, busy, canSave]);

  const openAsk = (): void => {
    if (!canSave) return;
    sendingRef.current = false;
    setAsking(changes);
  };

  const confirmSave = (): void => {
    if (sendingRef.current || busyRef.current || asking === null || locked) return;
    sendingRef.current = true;
    savedRef.current = true;
    const toSend = changed;
    setAsking(null);
    // The parent returns false when it answered at once without sending anything and never went busy: free the form.
    if (onSave(toSend) === false) sendingRef.current = false;
  };

  const question = who === null ? 'Save these changes for all advocates?' : `Save these changes for ${who}?`;

  const errorTextFor = (key: CapsKey): string | null => {
    const spec = FIELDS.find((field) => field.name === key);
    if (spec === undefined || spec.kind === 'tick') return null;
    if (typed[spec.name as FieldText] !== null) return null;
    return spec.kind === 'money' ? MONEY_ERROR : DRAFTS_ERROR;
  };

  const sourceBlock = (key: CapsKey): ReactNode => {
    // Without the relay's defaults the form claims nothing about defaults.
    if (defaults === null) return null;
    const isOwn = own.includes(key) && !reverted.includes(key);
    const defaultText = valueText(key, defaults[key]);
    // Compare amounts as numbers, not text: "3", "3.00" and "03" are the same saved amount. Untouched text is
    // never a change, even when the stored amount holds a part of a cent.
    const shownText = key === 'autoRenew' ? '' : shownTexts[key as FieldText];
    const typedText = key === 'autoRenew' ? '' : texts[key as FieldText];
    const dirty = key === 'autoRenew'
      ? renew !== effValues.autoRenew
      : typedText === shownText
        ? false
        : typed[key as FieldText] === null
          ? true
          : typed[key as FieldText] !== effValues[key];
    // What the admin typed is not stored yet: say that in place of where the shown value comes from.
    const sourceLine = dirty
      ? 'Not saved yet.'
      : isOwn ? `Set for this advocate. The default is ${defaultText}.` : 'This is the default.';
    return (
      <div className="caps-source">
        <p className="caps-source__text">{sourceLine}</p>
        {isOwn ? (
          <button
            type="button"
            className="admin-btn caps-default-btn"
            disabled={busy || formLocked}
            onClick={() => {
              if (busyRef.current || locked) return;
              if (defaults !== null) {
                const nextTexts: Partial<Record<FieldText, string>> = {};
                for (const back of [key]) {
                  if (back === 'autoRenew') setRenew(defaults.autoRenew);
                  else if (back === 'draftsPerDay') nextTexts.draftsPerDay = String(defaults.draftsPerDay);
                  else nextTexts[back] = moneyInput(defaults[back]);
                }
                if (Object.keys(nextTexts).length > 0) setTexts((prev) => ({ ...prev, ...nextTexts }));
                setReverted((prev) => (prev.includes(key) ? prev : [...prev, key]));
                setAsking(null);
                revertPendingRef.current = true;
              }
              onBackToDefault([key]);
            }}
          >
            Back to the default
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="caps-form" ref={formRef} aria-busy={busy}>
      <h3 className="caps-title" ref={titleRef} tabIndex={-1}>Safety limits</h3>
      {error !== null && error !== '' ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{error}</p>
        </div>
      ) : null}
      <div className="caps-fields">
        {FIELDS.map((field) => {
          const inputId = `${formId}-${field.name}`;
          if (field.kind === 'tick') {
            return (
              <div key={field.name} className="caps-field caps-field--tick">
                <label className="caps-tick" htmlFor={inputId}>
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={renew}
                    disabled={busy || formLocked}
                    onChange={(event) => {
                      if (locked) return;
                      sendingRef.current = false;
                      hadDialog.current = false;
                      editedRef.current.add('autoRenew');
                      setRenew(event.target.checked);
                      setAsking(null);
                    }}
                  />
                  <span>{field.label}</span>
                </label>
                {sourceBlock(field.name)}
              </div>
            );
          }
          const textKey = field.name as FieldText;
          const fieldError = errorTextFor(field.name);
          const limitMicro = field.kind !== 'money' ? Number.NaN
            : textKey === 'perDocumentMicroUsd' ? docMicro
              : textKey === 'perHourMicroUsd' ? hourMicro : dayMicro;
          const belowLargestCall = largestCall !== null && Number.isFinite(limitMicro)
            && limitMicro > 0 && limitMicro < largestCall;
          return (
            <div key={field.name} className="caps-field">
              <label htmlFor={inputId}>{field.label}</label>
              <input
                id={inputId}
                type="text"
                inputMode={field.kind === 'money' ? 'decimal' : 'numeric'}
                autoComplete="off"
                value={texts[textKey]}
                disabled={busy || formLocked}
                aria-invalid={fieldError !== null}
                aria-describedby={fieldError !== null ? `${inputId}-error` : undefined}
                onChange={(event) => {
                  if (locked) return;
                  sendingRef.current = false;
                  hadDialog.current = false;
                  const next = event.target.value;
                  editedRef.current.add(textKey);
                  setTexts((prev) => ({ ...prev, [textKey]: next }));
                  setAsking(null);
                }}
              />
              {fieldError !== null ? (
                <p id={`${inputId}-error`} className="caps-error" role="alert">{fieldError}</p>
              ) : null}
              {typed[textKey] === 0 ? <p className="caps-nolimit">{NO_LIMIT}</p> : null}
              {sourceBlock(field.name)}
              {belowLargestCall ? <p className="caps-warn" role="status">{WARN_BELOW_LARGEST_CALL}</p> : null}
              {textKey === 'draftsPerDay' && mf !== null ? (
                <div className="caps-monthly">
                  <p className="caps-note">{t('admin.caps.rule_off', { n: N })}</p>
                  {mf.bonus > 0 ? <p className="caps-note">{t('admin.caps.rule_off_bonus', { b: mf.bonus })}</p> : null}
                  {raiseOverMax ? (
                    <p className="caps-warn" role="status">{t('admin.caps.raise_max', { m: M })}</p>
                  ) : null}
                  {canRaise ? (
                    <button
                      type="button"
                      className="admin-btn"
                      data-raise="monthly"
                      disabled={busy || raisePending || formLocked}
                      onClick={openRaise}
                    >
                      {t('admin.caps.raise_button', { d: D ?? 0 })}
                    </button>
                  ) : null}
                  {raiseFailure !== null ? (
                    <div className="admin-failure" role="alert">
                      <p className="admin-failure__text">{raiseFailure.text}</p>
                      {raiseFailure.retry ? (
                        <button
                          type="button"
                          className="admin-btn"
                          disabled={raisePending || formLocked}
                          onClick={() => { void sendRaise(raiseFailure.d, true); }}
                        >
                          Retry
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {largestCallUnknown ? (
        <p className="caps-unknown">{t('admin.caps.largest_call_unknown')}</p>
      ) : null}
      {docAboveHour ? <p className="caps-warn" role="status">{WARN_DOC_ABOVE_HOUR}</p> : null}
      {hourAboveDay ? <p className="caps-warn" role="status">{WARN_HOUR_ABOVE_DAY}</p> : null}
      <div className="caps-actions">
        <button
          ref={saveRef}
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={!canSave || formLocked}
          onClick={openAsk}
        >
          Save
        </button>
      </div>
      {asking !== null ? (
        <div className="admin-confirm" role="dialog" aria-modal="true" aria-label="Confirm safety limits">
          <p className="admin-confirm__text">{question}</p>
          <ul className="admin-confirm__lines">
            {asking.map((change) => (
              <li key={change.line}>{change.line}</li>
            ))}
            {asking.filter((change) => change.zero !== undefined).map((change) => (
              <li key={change.zero}>{change.zero}</li>
            ))}
          </ul>
          <div className="admin-confirm__actions">
            <button
              type="button"
              className="admin-btn"
              data-role="cancel"
              disabled={busy}
              onClick={() => { setAsking(null); }}
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={busy}
              onClick={confirmSave}
            >
              Yes, save these changes
            </button>
          </div>
        </div>
      ) : null}
      {raiseAsk !== null && mf !== null ? (
        <div className="admin-confirm" role="dialog" aria-modal="true" aria-label={t('admin.caps.raise_dialog')}>
          <p className="admin-confirm__text">{t('admin.caps.raise_confirm_line', { n: raiseAsk.n, d: raiseAsk.d })}</p>
          <p className="admin-confirm__text">{t('admin.caps.raise_confirm_stays', { d: raiseAsk.d })}</p>
          {mf.bonus > 0 ? (
            <p className="admin-confirm__text">
              {t('admin.caps.raise_confirm_bonus', { total: raiseAsk.d + mf.bonus, b: mf.bonus })}
            </p>
          ) : null}
          <div className="admin-confirm__actions">
            <button
              type="button"
              className="admin-btn"
              data-role="cancel"
              disabled={raisePending}
              onClick={() => { setRaiseAsk(null); }}
            >
              Cancel
            </button>
            <button
              ref={raiseConfirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={raisePending}
              onClick={() => { void sendRaise(raiseAsk.d); }}
            >
              {t('admin.caps.raise_yes')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
