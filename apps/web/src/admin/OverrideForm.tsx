// Admin page LATER item (3): an advocate's persistent limit override. Four number fields (blank = base limit),
// Save after a confirm that lists the changes, Clear all, one idempotency id per confirmed change kept for its Retry.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FC } from 'react';
import type {
  AdminSetOverrideRequest, AdminSetOverrideResponse, LimitOverride, OverrideField,
} from '@arzi/core/apiAdminLater';
import { translate } from '@arzi/core/i18n';
import { useUiLang } from '../i18n/language';
import type { AdminCall } from '../contractAdmin';
import type { OverrideFormProps } from '../contractAdminLater';
import { newIdempotencyId } from './adminAct';
import { focusIsFree } from './focusIsFree';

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

/** Whether two stored overrides hold the same value in every field (property order does not matter). */
const sameOverride = (a: LimitOverride, b: LimitOverride): boolean =>
  FIELDS.every((field) => a[field.name] === b[field.name]);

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

/** The outcome of one set-override send shared by OverrideForm's Save and CapsForm's monthly raise. */
export type OverrideSendOutcome =
  | { ok: true; value: AdminSetOverrideResponse }
  | { ok: false; retry: boolean; text: string; stale?: boolean }
  /** The shared sender was busy: nothing was sent. */
  | null;

/** One sender for every whole-override replacement: the busy lock and the kept idempotency id live here, so two
 *  replacements (OverrideForm's Save and CapsForm's raise) can never cross and a Retry reuses the kept id. */
export interface OverrideSender {
  busy: boolean;
  /** retry: true repeats the exact failed request with its kept id; a stale retry is refused, not re-sent. */
  send(override: LimitOverride, opts?: { retry?: boolean }): Promise<OverrideSendOutcome>;
  noteEdited(field: OverrideField): void;
  hasEdited(field: OverrideField): boolean;
  takeEdited(): OverrideField[];
  restoreEdited(fields: OverrideField[]): void;
  forgetEdited(field: OverrideField): void;
  /** Another advocate is shown: no kept id and no typed fields carry over. */
  reset(): void;
}

export const useOverrideSender = ({ email, scope, onSave, newId = newIdempotencyId, onFenced }: {
  email: string;
  /** The opening this sender serves (advocate plus opening generation): a new scope drops every kept id and typed marker. */
  scope?: string;
  onSave(req: AdminSetOverrideRequest): Promise<AdminCall<AdminSetOverrideResponse>>;
  newId?: () => string;
  /** Called with the email a request was sent to when its opening was replaced while it ran (to refresh the new one). */
  onFenced?: (email: string) => void;
}): OverrideSender => {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const tokenRef = useRef(0);
  const pendingRef = useRef<{ key: string; id: string } | null>(null);
  const failedRef = useRef<{ key: string; id: string } | null>(null);
  const editedRef = useRef<Set<OverrideField>>(new Set());
  const emailRef = useRef(email);
  emailRef.current = email;
  const scopeNow = scope ?? email;
  const scopeRef = useRef(scopeNow);
  if (scopeRef.current !== scopeNow) {
    scopeRef.current = scopeNow;
    // Fence the late answer's UI effects, but keep the in-flight write lock until that request settles.
    tokenRef.current += 1;
    editedRef.current.clear();
    pendingRef.current = null;
    failedRef.current = null;
  }
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onFencedRef = useRef(onFenced);
  onFencedRef.current = onFenced;
  const newIdRef = useRef(newId);
  newIdRef.current = newId;

  const send = useCallback(async (override: LimitOverride, opts?: { retry?: boolean }): Promise<OverrideSendOutcome> => {
    if (busyRef.current) return null;
    const key = JSON.stringify(override);
    const retry = opts?.retry === true;
    let id: string;
    if (retry) {
      // A Retry repeats only its own failed request with its kept id: after any other applied change or a new
      // opening there is nothing to repeat, so the caller must confirm the change again.
      const failed = failedRef.current;
      if (failed === null || failed.key !== key) {
        return { ok: false, retry: false, stale: true,
          text: 'The stored limits changed since that failed change. Confirm the change again.' };
      }
      id = failed.id;
      pendingRef.current = { key, id };
    } else {
      const kept = pendingRef.current;
      if (kept !== null && kept.key === key) {
        id = kept.id;
      } else {
        try {
          id = newIdRef.current();
        } catch {
          id = '';
        }
        if (id === '') {
          return { ok: false, retry: false,
            text: 'This browser cannot generate a safe request id. Use a current browser and try again.' };
        }
        pendingRef.current = { key, id };
      }
    }
    tokenRef.current += 1;
    const token = tokenRef.current;
    busyRef.current = true;
    setBusy(true);
    const sentTo = emailRef.current;
    let answer: AdminCall<AdminSetOverrideResponse>;
    try {
      answer = await onSaveRef.current({ email: sentTo, override, idempotencyId: id });
    } catch {
      answer = { ok: false, kind: 'network' };
    }
    // The write lock is released only when the request settles, even if its opening was closed meanwhile.
    busyRef.current = false;
    setBusy(false);
    if (token !== tokenRef.current) {
      onFencedRef.current?.(sentTo);
      return null;
    }
    if (answer.ok) {
      pendingRef.current = null;
      failedRef.current = null;
      return { ok: true, value: answer.value };
    }
    if (answer.kind === 'gone') {
      pendingRef.current = null;
      failedRef.current = null;
      return { ok: false, retry: false, text: 'This page is not available.' };
    }
    // A refused or network answer keeps the id: Retry repeats the same change, and a new change mints a new id.
    failedRef.current = { key, id };
    return { ok: false, retry: true, text: failureText(answer) };
  }, []);

  const noteEdited = useCallback((field: OverrideField): void => { editedRef.current.add(field); }, []);
  const hasEdited = useCallback((field: OverrideField): boolean => editedRef.current.has(field), []);
  const takeEdited = useCallback((): OverrideField[] => {
    const sent = [...editedRef.current];
    editedRef.current.clear();
    return sent;
  }, []);
  const restoreEdited = useCallback((fields: OverrideField[]): void => {
    for (const field of fields) editedRef.current.add(field);
  }, []);
  const forgetEdited = useCallback((field: OverrideField): void => { editedRef.current.delete(field); }, []);
  const reset = useCallback((): void => {
    // A new opening fences late UI effects and drops kept ids, but a request already sent keeps the write lock
    // until it settles: two whole replacements must never overlap.
    tokenRef.current += 1;
    editedRef.current.clear();
    pendingRef.current = null;
    failedRef.current = null;
  }, []);

  return { busy, send, noteEdited, hasEdited, takeEdited, restoreEdited, forgetEdited, reset };
};

export const OverrideForm: FC<OverrideFormProps> = ({
  email, current, base, onSave, onSaved, onWrote, newId = newIdempotencyId, sender: givenSender, ruleOn,
  locked = false, onModalChange,
}) => {
  const ownSender = useOverrideSender({ email, onSave, newId, scope: email });
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);
  const uiLang = useUiLang();
  const sender = givenSender ?? ownSender;
  const busy = sender.busy;
  const lockedNow = locked === true;
  const blocked = busy || lockedNow;
  const [values, setValues] = useState<Record<OverrideField, string>>(() => valuesFrom(current));
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  // The form's own last applied snapshot: a stored copy of it keeps the acknowledgement on screen.
  const ownWriteRef = useRef<LimitOverride | null>(null);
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
  // Fields typed into for this advocate live in the shared sender: a late stored value (a save answer or a reload)
  // never overwrites typed text.
  const emailRef = useRef(email);
  // The opening generation: a post-await answer from an earlier opening never writes this form's state.
  const senderScope = useRef(0);
  const previousEmail = useRef(email);
  if (previousEmail.current !== email) {
    previousEmail.current = email;
    senderScope.current += 1;
  }

  // Another advocate starts from the stored values again. For the same advocate, stored values that arrive later
  // (a save answer or a reload) fill only the fields not typed into: what the admin typed is kept. The key is a
  // plain string, so a parent making a new object with the same values never resets the form.
  const syncKey = `${email}\n${JSON.stringify(current)}\n${JSON.stringify(base)}`;
  // The first values come from useState. A reset on mount runs late and could undo what was typed in the meantime.
  const syncedKey = useRef(syncKey);
  useEffect(() => {
    if (syncedKey.current === syncKey) return;
    syncedKey.current = syncKey;
    const fresh = valuesFrom(currentRef.current);
    const sameOpening = emailRef.current === email;
    if (sameOpening) {
      setValues((prev) => {
        const next = { ...prev };
        for (const field of FIELDS) {
          if (!sender.hasEdited(field.name)) next[field.name] = fresh[field.name];
        }
        return next;
      });
    } else {
      emailRef.current = email;
      sender.reset();
      setValues(fresh);
    }
    setConfirm(null);
    setFailure(null);
    setFieldError(null);
    // The form's own write coming back keeps its acknowledgement; any other stored change clears it.
    const own = ownWriteRef.current;
    if (!(sameOpening && own !== null && sameOverride(currentRef.current, own))) {
      ownWriteRef.current = null;
      setResult(null);
    }
    hadConfirmRef.current = false;
  }, [syncKey, email, sender]);

  // Tell the drawer while this form's own question is open, so the other form in it is inert.
  useLayoutEffect(() => {
    onModalChange?.(confirm !== null);
    return () => { onModalChange?.(false); };
  }, [confirm, onModalChange]);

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
    if (blocked) return;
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
    if (blocked) return;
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

  const send = async (override: LimitOverride, clear = false, retry = false): Promise<void> => {
    if (blocked) return;
    setFailure(null);
    setConfirm(null);
    // What was typed before this press is what the press sends (or clears), so the answer may replace it. Only words
    // typed while the save runs are kept. A failed save keeps the earlier words as typed.
    const sent = sender.takeEdited();
    const startedEmail = email;
    const startedScope = senderScope.current;
    const outcome = await sender.send(override, { retry });
    // A late answer for another advocate or another opening never writes this form's state or the typed
    // markers of the opening shown now.
    if (!mountedRef.current || emailRef.current !== startedEmail || senderScope.current !== startedScope) {
      return;
    }
    if (outcome === null) {
      sender.restoreEdited(sent);
      return;
    }
    if (!outcome.ok) {
      sender.restoreEdited(sent);
      if (outcome.stale === true) {
        setFailure(null);
        setResult(outcome.text);
        return;
      }
      setFailure({ text: outcome.text, request: override, retry: outcome.retry, clear });
      return;
    }
    // After a successful Clear all the button turns off once the override reloads, so focus goes to Save instead.
    if (clear) {
      openerRef.current = 'save';
      focusSaveRef.current = true;
    }
    setValues((prev) => {
      const fresh = valuesFrom(outcome.value.after);
      const next = { ...prev };
      for (const field of FIELDS) {
        if (!sender.hasEdited(field.name)) next[field.name] = fresh[field.name];
      }
      return next;
    });
    ownWriteRef.current = outcome.value.after;
    setResult(outcome.value.result === 'repeat' ? 'Already saved.' : 'Saved.');
    onWrote?.(outcome.value.after);
    onSaved();
  };

  return (
    <div className="admin-override" ref={formRef}>
      <div className="admin-override__fields">
        {visible.map((field) => (
          <div key={field.name} className="admin-override__field">
            <label htmlFor={fieldId(field.name)}>{field.label}</label>
            {field.name === 'draftsPerMonth' && ruleOn === true ? (
              <p className="admin-quiet">{translate(uiLang, 'admin.override.rule_on_note')}</p>
            ) : null}
            <input
              id={fieldId(field.name)}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={base[field.name] !== undefined ? String(base[field.name]) : ''}
              value={values[field.name]}
              disabled={lockedNow}
              onChange={(event) => {
                if (lockedNow) return;
                const next = event.target.value;
                hadConfirmRef.current = false;
                ownWriteRef.current = null;
                sender.noteEdited(field.name);
                setValues((prev) => ({ ...prev, [field.name]: next }));
                setConfirm(null);
                setFailure(null);
                setResult(null);
                setFieldError(null);
              }}
            />
          </div>
        ))}
      </div>
      <div className="admin-drawer__actions">
        <button ref={saveRef} type="button" className="admin-btn admin-btn--primary" onClick={openSave} disabled={blocked}>Save</button>
        <button ref={clearRef} type="button" className="admin-btn" onClick={openClear} disabled={blocked || !hasOverride}>Clear all</button>
      </div>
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
              disabled={blocked}
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => { void send(confirm.override, confirm.clear); }}
              disabled={blocked}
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
              onClick={() => { returnFocusRef.current = true; void send(failure.request, failure.clear, true); }}
              disabled={blocked}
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
