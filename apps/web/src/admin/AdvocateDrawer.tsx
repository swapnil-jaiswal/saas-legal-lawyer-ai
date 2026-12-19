// Admin page v1, piece W3: the advocate drawer. Counters, "Give extra" (preview, then confirm, end shown in IST) and
// removal after typing the email. A change is previewed before Confirm exists, sends one request however fast it is
// clicked, and keeps one idempotency id for its whole retry life (network failure or a 503 after the write).
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import type {
  AdminGiveBonusResponse, AdminPreviewBonusResponse, AdvocateRow, BonusKind,
} from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import { actFailure, formatCount, formatIst, kindLabel, newIdempotencyId, refusalLabel, type ActFailure } from './adminAct';

export interface AdvocateDrawerProps {
  /** The advocate shown; null keeps the drawer shut. */
  row: AdvocateRow | null;
  client: AdminClient;
  onClose(): void;
  /** Called after any change was applied or was a repeat, so the page refreshes the overview. */
  onChanged(): void;
  /** A new idempotency id; crypto.randomUUID by default. */
  newId?: () => string;
}

export { formatIst };

const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds'];

const countLine = (kind: BonusKind, used: number, limit: number, bonus: number): string => {
  const base = `${formatCount(kind, used)} of ${formatCount(kind, limit)}${kind === 'dictationSeconds' ? ' s' : ''}`;
  return bonus > 0 ? `${base} (${formatCount(kind, bonus)}${kind === 'dictationSeconds' ? ' s' : ''} extra)` : base;
};

const okayAmount = (text: string): number => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : Number.NaN;
};

export const AdvocateDrawer: FC<AdvocateDrawerProps> = ({ row, client, onClose, onChanged, newId = newIdempotencyId }) => {
  const email = row?.email ?? '';

  // Give extra
  const [kind, setKind] = useState<BonusKind>('drafts');
  const [amountText, setAmountText] = useState('');
  const [preview, setPreview] = useState<{ key: string; value: AdminPreviewBonusResponse } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const previewBusyRef = useRef(false);
  const [grantBusy, setGrantBusy] = useState(false);
  const grantBusyRef = useRef(false);
  const pendingGrantRef = useRef<{ key: string; id: string } | null>(null);
  const [grantFailure, setGrantFailure] = useState<ActFailure | null>(null);
  const [grantResult, setGrantResult] = useState<AdminGiveBonusResponse | null>(null);

  // Remove
  const [typed, setTyped] = useState('');
  const [removeBusy, setRemoveBusy] = useState(false);
  const removeBusyRef = useRef(false);
  const pendingRemoveRef = useRef<{ email: string; id: string } | null>(null);
  const [removeFailure, setRemoveFailure] = useState<ActFailure | null>(null);
  const [removeResult, setRemoveResult] = useState<string | null>(null);

  // Another advocate (or a closed drawer) starts clean: no pending id, preview, failure or typed email carries over.
  useEffect(() => {
    setKind('drafts');
    setAmountText('');
    setPreview(null);
    setPreviewError(null);
    setGrantFailure(null);
    setGrantResult(null);
    setTyped('');
    setRemoveFailure(null);
    setRemoveResult(null);
    pendingGrantRef.current = null;
    pendingRemoveRef.current = null;
  }, [email]);

  const amount = useMemo(() => okayAmount(amountText), [amountText]);
  const amountOk = Number.isSafeInteger(amount) && amount > 0;
  const key = `${email}|${kind}|${amountOk ? String(amount) : amountText.trim()}`;
  const previewCurrent = preview !== null && preview.key === key && amountOk ? preview.value : null;
  const retryGrant = grantFailure !== null && grantFailure.retryable;
  // Decision (AF3, Fable M5 and L3): an unbound advocate has no limit to raise; the page says so and disables Give
  // extra. A preview's refusedByAfter is a warning only: Confirm stays on and the relay decides.
  const giveAllowed = row !== null && row.bound;
  const canConfirm = giveAllowed && previewCurrent !== null && !grantBusy && !retryGrant;
  const removeMatches = row !== null && typed.trim().toLowerCase() === row.email.toLowerCase();
  const retryRemove = removeFailure !== null && removeFailure.retryable;

  const edit = (next: () => void): void => {
    next();
    setPreviewError(null);
    setGrantFailure(null);
    setGrantResult(null);
  };

  const handlePreview = async (): Promise<void> => {
    if (row === null || previewBusyRef.current || !row.bound) return;
    if (!amountOk) {
      setPreview(null);
      setPreviewError('Enter a whole number above zero.');
      return;
    }
    previewBusyRef.current = true;
    setPreviewBusy(true);
    setPreviewError(null);
    setPreview(null);
    const askedKey = key;
    const res = await client.previewBonus({ email: row.email, kind, amount });
    previewBusyRef.current = false;
    setPreviewBusy(false);
    if (res.ok) {
      setGrantFailure(null);
      setGrantResult(null);
      setPreview({ key: askedKey, value: res.value });
    } else {
      setPreviewError(actFailure(res).text);
    }
  };

  const sendGrant = async (): Promise<void> => {
    if (row === null || !row.bound || grantBusyRef.current || previewCurrent === null) return;
    if (!amountOk) return;
    grantBusyRef.current = true;
    setGrantBusy(true);
    setGrantFailure(null);
    const pending = pendingGrantRef.current;
    const id = pending !== null && pending.key === key ? pending.id : newId();
    pendingGrantRef.current = { key, id };
    const res: AdminCall<AdminGiveBonusResponse> = await client.giveBonus({
      email: row.email, kind, amount, idempotencyId: id,
    });
    grantBusyRef.current = false;
    setGrantBusy(false);
    if (res.ok) {
      pendingGrantRef.current = null;
      setPreview(null); // spent: the same values need a new preview before another grant
      setGrantResult(res.value);
      onChanged();
    } else {
      const failure = actFailure(res);
      // Decision (AF3, Opus M6): keep the id on a 429 too, so a later Confirm repeats the same change.
      const keepId = failure.retryable || (res.kind === 'refused' && res.status === 429);
      if (!keepId) pendingGrantRef.current = null;
      setGrantFailure(failure);
    }
  };

  const sendRemove = async (): Promise<void> => {
    if (row === null || removeBusyRef.current || !removeMatches) return;
    removeBusyRef.current = true;
    setRemoveBusy(true);
    setRemoveFailure(null);
    const pending = pendingRemoveRef.current;
    const id = pending !== null && pending.email === row.email ? pending.id : newId();
    pendingRemoveRef.current = { email: row.email, id };
    const res = await client.allowRemove({ email: row.email, idempotencyId: id });
    removeBusyRef.current = false;
    setRemoveBusy(false);
    if (res.ok) {
      pendingRemoveRef.current = null;
      setRemoveResult(res.value.result === 'repeat' ? `Already removed ${row.email}.` : `Removed ${row.email}.`);
      setTyped('');
      onChanged();
    } else {
      const failure = actFailure(res);
      // Decision (AF3, Opus M6): keep the id on a 429 too, so a later Remove repeats the same change.
      const keepId = failure.retryable || (res.kind === 'refused' && res.status === 429);
      if (!keepId) pendingRemoveRef.current = null;
      setRemoveFailure(failure);
    }
  };

  if (row === null) return null;

  const refusedAfter = previewCurrent === null ? null : previewCurrent.refusedByAfter;
  const previewText = previewCurrent === null
    ? ''
    : `Limit with extra: ${formatCount(kind, previewCurrent.before)} → ${formatCount(kind, previewCurrent.after)}. `
      + `Cap: ${formatCount(kind, previewCurrent.cap)}. Ends ${formatIst(previewCurrent.endsAt)}.`;
  const grantStatus = grantResult === null
    ? null
    : `${grantResult.result === 'repeat' ? 'Already applied' : 'Given'}: the limit with extra is now `
      + `${formatCount(kind, grantResult.after)} (was ${formatCount(kind, grantResult.before)}).`;

  return (
    <div className="admin-drawer-wrap">
      <div className="admin-drawer__backdrop" aria-hidden="true" onClick={onClose} />
      <aside
        className="admin-drawer"
        role="dialog"
        aria-label={`Advocate ${row.email}`}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header className="admin-drawer__head">
          <h2>{row.email}</h2>
          <button type="button" className="admin-drawer__close" aria-label="Close" onClick={onClose}>×</button>
        </header>

        <section aria-labelledby="admin-drawer-counters">
          <h3 id="admin-drawer-counters">Counters this period</h3>
          <dl className="admin-drawer__counts">
            {KINDS.map((k) => (
              <div key={k} className="admin-drawer__count">
                <dt>{kindLabel(k)}</dt>
                <dd>{countLine(k, row.counts[k].used, row.counts[k].limit, row.counts[k].bonus)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="admin-give-extra">
          <h3 id="admin-give-extra">Give extra</h3>
          {row.bound ? null : (
            <p className="admin-drawer__refused-after" role="status">
              Give extra is unavailable: this advocate has not signed in yet.
            </p>
          )}
          <div className="form-grid form-grid--narrow">
            <div>
              <label htmlFor="admin-bonus-kind">Kind</label>
              <select
                id="admin-bonus-kind"
                value={kind}
                onChange={(event) => edit(() => setKind(event.target.value as BonusKind))}
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>{kindLabel(k)}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="admin-bonus-amount">Extra amount</label>
              <input
                id="admin-bonus-amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={amountText}
                onChange={(event) => edit(() => setAmountText(event.target.value))}
              />
            </div>
          </div>
          <div className="admin-drawer__actions">
            <button type="button" onClick={() => void handlePreview()} disabled={previewBusy || !row.bound}>Preview</button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void sendGrant()}
              disabled={!canConfirm}
            >
              Confirm
            </button>
          </div>
          {previewText !== '' && <p className="admin-drawer__preview">{previewText}</p>}
          {refusedAfter !== null && refusedAfter !== undefined && (
            <p className="admin-drawer__refused-after" role="status">
              {`Warning: still refused by: ${refusalLabel(refusedAfter)}.`}
            </p>
          )}
          {previewError !== null && <p className="admin-drawer__error" role="alert">{previewError}</p>}
          {grantFailure !== null && (
            <p className="admin-drawer__error" role="alert">
              {grantFailure.text}
              {grantFailure.retryable && (
                <button type="button" onClick={() => void sendGrant()} disabled={grantBusy}>Retry</button>
              )}
            </p>
          )}
          {grantStatus !== null && <p className="admin-drawer__result" role="status">{grantStatus}</p>}
        </section>

        <section aria-labelledby="admin-remove-access">
          <h3 id="admin-remove-access">Remove access</h3>
          <label htmlFor="admin-remove-email">Type the email to remove</label>
          <input
            id="admin-remove-email"
            type="email"
            autoComplete="off"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setRemoveFailure(null);
              setRemoveResult(null);
            }}
          />
          <div className="admin-drawer__actions">
            <button
              type="button"
              className="btn-danger"
              onClick={() => void sendRemove()}
              disabled={!removeMatches || removeBusy || retryRemove}
            >
              Remove
            </button>
          </div>
          {removeFailure !== null && (
            <p className="admin-drawer__error" role="alert">
              {removeFailure.text}
              {removeFailure.retryable && (
                <button type="button" onClick={() => void sendRemove()} disabled={removeBusy}>Retry</button>
              )}
            </p>
          )}
          {removeResult !== null && <p className="admin-drawer__result" role="status">{removeResult}</p>}
        </section>
      </aside>
    </div>
  );
};
