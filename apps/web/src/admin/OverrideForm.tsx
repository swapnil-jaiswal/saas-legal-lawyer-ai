// Admin page LATER item (3): an advocate's persistent limit override. Four number fields (blank = base limit),
// Save after a confirm that lists the changes, Clear all, one idempotency id per confirmed change kept for its Retry.
import { useEffect, useRef, useState, type FC } from 'react';
import type { AdminSetOverrideResponse, LimitOverride, OverrideField } from '@arzi/core/apiAdminLater';
import { translate } from '@arzi/core/i18n';
import type { AdminCall } from '../contractAdmin';
import type { OverrideFormProps } from '../contractAdminLater';
import { newIdempotencyId } from './adminAct';
import { focusIsFree } from './focusIsFree';
import { useT } from '../i18n/language';

interface FieldSpec {
  name: OverrideField;
  label: string;
}

const FIELDS: readonly FieldSpec[] = [
  { name: 'draftsPerMonth', label: 'Drafts a month' },
  { name: 'summaryReviewPerMonth', label: 'Reviews a month' },
  { name: 'ikSpendCapMicroUsdPerAccount', label: 'Indian Kanoon spend a month (micro-USD)' },
  { name: 'secondsPerDayPerAccount', label: 'Dictation seconds a day' },
];

const fieldId = (key: OverrideField): string => `admin-override-${key}`;

const emptyValues = (): Record<OverrideField, string> => ({
  draftsPerMonth: '',
  summaryReviewPerMonth: '',
  ikSpendCapMicroUsdPerAccount: '',
  secondsPerDayPerAccount: '',
});

const valuesFrom = (override: LimitOverride): Record<OverrideField, string> => {
  const values = emptyValues();
  for (const field of FIELDS) {
    const value = override[field.name];
    if (value !== undefined) values[field.name] = String(value);
  }
  return values;
};

const showValue = (value: number | undefined): string => (value === undefined ? 'base' : String(value));

/** A field's text: undefined = blank (the base limit), null = not a non-negative whole number. */
const parseField = (text: string): number | null | undefined => {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
};

interface Confirm {
  override: LimitOverride;
  lines: string[];
  clear: boolean;
}

interface Failure {
  text: string;
  request: LimitOverride;
  retry: boolean;
  clear: boolean;
}

const failureText = (
  call: Extract<AdminCall<AdminSetOverrideResponse>, { ok: false; kind: 'refused' | 'network' }>,
): string => {
  if (call.kind === 'network') return 'The connection failed. Retry is safe; the change is not applied twice.';
  if (call.status === 503) return 'The change did not finish. Retry is safe; it is not applied twice.';
  if (call.code === 'bonus_cap_reached') return translate('en', 'admin.override.cap_reached');
  if (call.code === 'bad_request') return 'The relay did not accept these values. Check them and try again.';
  if (call.code === 'rate_limited') return 'Too many changes in a short time. Wait a while, then try again.';
  return `The relay refused the change (${call.code}).`;
};

export const OverrideForm: FC<OverrideFormProps> = ({
  email, current, base, onSave, onSaved, newId = newIdempotencyId, stale = false,
}) => {
  const t = useT();
  const [values, setValues] = useState<Record<OverrideField, string>>(() => valuesFrom(current));
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingRef = useRef<{ key: string; id: string } | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const hadConfirmRef = useRef(false);
  const openerRef = useRef<'save' | 'clear'>('save');
  // Set when Retry is pressed: the Retry button goes away while the request runs, so focus returns afterwards.
  const returnFocusRef = useRef(false);
  // Set by a successful Clear all: the button turns off when the override reloads, so focus goes to Save even if the
  // reload and the answer land in the same render (the reset effect below clears hadConfirmRef first).
  const focusSaveRef = useRef(false);
  const currentRef = useRef(current);
  currentRef.current = current;
  // Fields the admin has typed into for this advocate: a fresh read fills only the others, so typed text is kept.
  const editedRef = useRef<Set<OverrideField>>(new Set());
  const emailRef = useRef(email);

  // Another advocate, or a stored override that changed after a save, starts from the stored values again. For the
  // same advocate what the admin typed is kept, and the fresh stored value shows next to it. The key is a plain
  // string, so a parent making a new object with the same values never resets the form.
  const syncKey = `${email}\n${JSON.stringify(current)}\n${JSON.stringify(base)}`;
  // The first values come from useState. A reset on mount runs late and could undo what was typed in the meantime.
  const syncedKey = useRef(syncKey);
  useEffect(() => {
    if (syncedKey.current === syncKey) return;
    syncedKey.current = syncKey;
    if (emailRef.current === email) {
      const fresh = valuesFrom(currentRef.current);
      setValues((prev) => {
        const next = { ...prev };
        for (const field of FIELDS) {
          if (!editedRef.current.has(field.name)) next[field.name] = fresh[field.name];
        }
        return next;
      });
    } else {
      emailRef.current = email;
      editedRef.current.clear();
      setValues(valuesFrom(currentRef.current));
    }
    setConfirm(null);
    setFailure(null);
    setFieldError(null);
    setResult(null);
    pendingRef.current = null;
    hadConfirmRef.current = false;
  }, [syncKey, email]);

  // Focus follows the confirm box: into Confirm when it opens, and back to the button that opened it (Save or
  // Clear all, else the next enabled button) once it closes and the busy save has settled, as CapsForm does.
  useEffect(() => {
    if (confirm !== null) {
      hadConfirmRef.current = true;
      confirmRef.current?.focus();
      return;
    }
    if (!hadConfirmRef.current && !focusSaveRef.current) return;
    if (busy) return;
    hadConfirmRef.current = false;
    focusSaveRef.current = false;
    // The admin may have moved on while the save ran: never take the keyboard back from them.
    if (!focusIsFree(formRef.current)) return;
    const opener = openerRef.current === 'clear' ? clearRef.current : saveRef.current;
    if (opener !== null && !opener.disabled) {
      opener.focus();
      return;
    }
    if (saveRef.current !== null && !saveRef.current.disabled) {
      saveRef.current.focus();
      return;
    }
    const next = formRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (next !== null && next !== undefined) next.focus();
  }, [confirm, busy]);

  // A failed save's Retry button disappears while the retry runs; once it settles, return focus to Save (or the next
  // enabled button) when focus was left on the page body.
  useEffect(() => {
    if (busy || !returnFocusRef.current) return;
    returnFocusRef.current = false;
    const active = document.activeElement;
    const lost = active === null || active === document.body || !active.isConnected;
    if (!lost) return;
    if (saveRef.current !== null && !saveRef.current.disabled) {
      saveRef.current.focus();
      return;
    }
    const next = formRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (next !== null && next !== undefined) next.focus();
  }, [busy, failure, result, fieldError]);

  const visible = FIELDS.filter((field) =>
    field.name !== 'secondsPerDayPerAccount' || base[field.name] !== undefined);
  const hasOverride = FIELDS.some((field) => current[field.name] !== undefined);

  const collect = (): { override: LimitOverride; lines: string[] } | { error: string } => {
    const override: { [K in OverrideField]?: number } = {};
    const lines: string[] = [];
    for (const field of FIELDS) {
      const isVisible = visible.some((shown) => shown.name === field.name);
      const oldValue = current[field.name] ?? base[field.name];
      // A hidden field (dictation while dictation is off) is neither sent nor listed: its stored value stays as is.
      if (!isVisible) continue;
      const parsed = parseField(values[field.name]);
      if (parsed === null) {
        return { error: `Enter a whole number for "${field.label}", or leave it blank for the base limit.` };
      }
      const baseValue = base[field.name];
      if (parsed !== undefined && (baseValue === undefined || parsed !== baseValue)) {
        override[field.name] = parsed;
      }
      const newValue = parsed === undefined ? baseValue : parsed;
      if (oldValue !== newValue) {
        lines.push(`${field.label}: ${showValue(oldValue)} → ${showValue(newValue)}`);
      }
    }
    // Every shown field back to its base sends an empty override, which the relay takes as a full clear: that would
    // also delete a hidden field's stored value without naming it, so Save refuses and points at Clear all (AH M1).
    const hiddenKept = FIELDS.some((field) =>
      !visible.some((shown) => shown.name === field.name) && current[field.name] !== undefined);
    if (hiddenKept && Object.keys(override).length === 0 && lines.length > 0) {
      return { error: 'To remove every override, including the hidden dictation one, use Clear all.' };
    }
    return { override, lines };
  };

  const openSave = (): void => {
    if (stale) return;
    openerRef.current = 'save';
    setFailure(null);
    setResult(null);
    setFieldError(null);
    const built = collect();
    if ('error' in built) {
      setConfirm(null);
      setFieldError(built.error);
      return;
    }
    if (built.lines.length === 0) {
      setConfirm(null);
      setResult('No changes to save.');
      return;
    }
    setConfirm({ override: built.override, lines: built.lines, clear: false });
  };

  const openClear = (): void => {
    if (stale) return;
    openerRef.current = 'clear';
    setFailure(null);
    setResult(null);
    setFieldError(null);
    const lines: string[] = [];
    for (const field of FIELDS) {
      const stored = current[field.name];
      if (stored !== undefined) lines.push(`${field.label}: ${stored} → ${showValue(base[field.name])}`);
    }
    setConfirm({ override: {}, lines, clear: true });
  };

  const send = async (override: LimitOverride, clear = false): Promise<void> => {
    if (busyRef.current || stale) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    setConfirm(null);
    const key = JSON.stringify(override);
    const kept = pendingRef.current;
    let id: string;
    if (kept !== null && kept.key === key) {
      id = kept.id;
    } else {
      try {
        id = newId();
      } catch {
        id = '';
      }
      if (id === '') {
        busyRef.current = false;
        setBusy(false);
        setFailure({ text: 'This browser cannot generate a safe request id. Use a current browser and try again.',
          request: override, retry: false, clear });
        return;
      }
      pendingRef.current = { key, id };
    }
    const answer = await onSave({ email, override, idempotencyId: id });
    busyRef.current = false;
    setBusy(false);
    if (answer.ok) {
      pendingRef.current = null;
      // After a successful Clear all the button turns off once the override reloads, so focus goes to Save instead.
      if (clear) {
        openerRef.current = 'save';
        focusSaveRef.current = true;
      }
      editedRef.current.clear();
      setValues(valuesFrom(answer.value.after));
      setResult(answer.value.result === 'repeat' ? 'Already saved.' : 'Saved.');
      onSaved();
      return;
    }
    if (answer.kind === 'gone') {
      pendingRef.current = null;
      setFailure({ text: 'This page is not available.', request: override, retry: false, clear });
      return;
    }
    // A refused or network answer keeps the id: Retry repeats the same change, and a new change mints a new id.
    setFailure({ text: failureText(answer), request: override, retry: true, clear });
  };

  return (
    <div className="admin-override" ref={formRef}>
      <div className="admin-override__fields">
        {visible.map((field) => {
          const parsedNow = parseField(values[field.name]);
          const storedNow = current[field.name] ?? base[field.name];
          const typedNow = parsedNow === undefined ? base[field.name] : parsedNow;
          const showNow = editedRef.current.has(field.name) && parsedNow !== null && typedNow !== storedNow;
          return (
            <div key={field.name} className="admin-override__field">
              <label htmlFor={fieldId(field.name)}>{field.label}</label>
              <input
                id={fieldId(field.name)}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder={base[field.name] !== undefined ? String(base[field.name]) : ''}
                value={values[field.name]}
                onChange={(event) => {
                  const next = event.target.value;
                  hadConfirmRef.current = false;
                  editedRef.current.add(field.name);
                  setValues((prev) => ({ ...prev, [field.name]: next }));
                  setConfirm(null);
                  setFailure(null);
                  setResult(null);
                  setFieldError(null);
                }}
              />
              {showNow ? <p className="admin-override__now">{`Now: ${showValue(storedNow)}.`}</p> : null}
            </div>
          );
        })}
      </div>
      <div className="admin-drawer__actions">
        <button ref={saveRef} type="button" className="admin-btn admin-btn--primary" onClick={openSave} disabled={busy || stale}>Save</button>
        <button ref={clearRef} type="button" className="admin-btn" onClick={openClear} disabled={busy || stale || !hasOverride}>Clear all</button>
      </div>
      {stale ? <p className="admin-failure__text" role="status">{t('admin.stale_figures.reason')}</p> : null}
      {confirm !== null ? (
        <div className="admin-confirm" role="dialog" aria-modal="true" aria-label="Confirm override">
          <p className="admin-confirm__text">
            {confirm.clear ? `Clear every override for ${email}?` : `Save these changes for ${email}?`}
          </p>
          {confirm.lines.length > 0 ? (
            <ul className="admin-confirm__lines">
              {confirm.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
          <div className="admin-confirm__actions">
            <button
              type="button"
              className="admin-btn"
              data-role="cancel"
              onClick={() => { setConfirm(null); }}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => { void send(confirm.override, confirm.clear); }}
              disabled={busy || stale}
            >
              Confirm
            </button>
          </div>
        </div>
      ) : null}
      {fieldError !== null ? <p className="admin-drawer__error" role="alert">{fieldError}</p> : null}
      {failure !== null ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{failure.text}</p>
          {failure.retry ? (
            <button
              type="button"
              className="admin-btn"
              onClick={() => { returnFocusRef.current = true; void send(failure.request, failure.clear); }}
              disabled={busy || stale}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {result !== null ? <p className="admin-drawer__result" role="status">{result}</p> : null}
    </div>
  );
};
