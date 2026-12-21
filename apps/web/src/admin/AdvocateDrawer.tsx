// Admin page v1, piece W3: the advocate drawer. Counters, "Give extra" (preview, then confirm, end shown in IST) and
// removal after typing the email. A change is previewed before Confirm exists, sends one request however fast it is
// clicked, and keeps one idempotency id for its whole retry life (network failure or a 503 after the write).
import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import type {
  AdminGiveBonusResponse, AdminPreviewBonusResponse, AdvocateRow, BonusKind,
} from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdvocatePeriod } from '@arzi/core/period';
import { noteText } from '@arzi/core/adminNote';
import { translate } from '@arzi/core/i18n';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdvocateDrawerLaterProps, AdminLaterClient } from '../contractAdminLater';
import {
  giveKey, PENDING_CHANGE_TEXT, removeKey, RETRY_GONE_TEXT, usePendingStore, type PendingStore,
} from './adminPending';
import {
  actFailure, amountHint, formatCount, formatIst, kindLabel, newIdempotencyId, refusalLabel, unitSuffix,
} from './adminAct';
import { OverrideForm } from './OverrideForm';
import { NoteField } from './NoteField';
import { RefusalHistory } from './RefusalHistory';
import { advocatePeriodOf } from './spendRows';
import { outsideText, periodDaysText, windowText } from './spendText';

type SpendRead = NonNullable<AdminLaterClient['spend']>;
const spendReadOf = (laterClient: AdminLaterClient | undefined): SpendRead | undefined => {
  const spend = laterClient?.spend;
  return spend === undefined ? undefined : () => spend.call(laterClient);
};

/** A short fingerprint of the note text (FNV-1a over whole code points), so a pending key never holds the text. */
const noteDigest = (text: string): string => {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
};

/** A failed drawer change: its message and whether its id is still kept, so Retry can repeat the same change. */
interface DrawerFailure {
  text: string;
  retry: boolean;
}

/** True while a failed change's id is kept, so a repeat stays the same change (a lost answer, a 503 or a 429). */
const keepsId = (res: Exclude<AdminCall<unknown>, { ok: true }>): boolean =>
  actFailure(res).retryable || (res.kind === 'refused' && res.status === 429);

export interface AdvocateDrawerProps {
  /** The advocate shown; null keeps the drawer shut. */
  row: AdvocateRow | null;
  client: AdminClient;
  onClose(): void;
  /** Called after any change was applied or was a repeat, so the page refreshes the overview. */
  onChanged(): void;
  /** A new idempotency id; crypto.randomUUID by default. */
  newId?: () => string;
  /** Where ids of changes whose answer was lost are kept; AdminApp's memory by default (a local store alone). */
  pending?: PendingStore;
}

export { formatIst };

const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds'];

const countLine = (kind: BonusKind, used: number, limit: number, bonus: number): string => {
  const base = `${formatCount(kind, used)} of ${formatCount(kind, limit)}${unitSuffix(kind)}`;
  return bonus > 0 ? `${base} (${formatCount(kind, bonus)}${unitSuffix(kind)} extra)` : base;
};

const okayAmount = (text: string): number => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : Number.NaN;
};

/** The v1 props plus the optional later client; absent, the later block does not render and asks for nothing. */
export type AdvocateDrawerAllProps = AdvocateDrawerProps & AdvocateDrawerLaterProps;

export const AdvocateDrawer: FC<AdvocateDrawerAllProps> = ({
  row, client, onClose, onChanged, newId = newIdempotencyId, pending: givenPending, laterClient,
}) => {
  const email = row?.email ?? '';
  const pending = usePendingStore(givenPending);

  // LATER items (15) refusals and (3) override: read when the drawer opens for an advocate, again after a save.
  const [later, setLater] = useState<{ email: string; view: AdminRefusalsResponse } | null>(null);
  const [laterError, setLaterError] = useState<{ email: string; text: string } | null>(null);
  const laterSeq = useRef(0);
  // PLAN3 A9: this advocate's own spending line (period days, the counting window, money outside a period), read
  // when the drawer opens. A failed read stays in this block and never closes the drawer or the page. A relay
  // without the spend path answers 404: the block is simply not shown, with no alert.
  const [spend, setSpend] = useState<{ email: string; entry: AdvocatePeriod | null } | null>(null);
  const [spendError, setSpendError] = useState<{ email: string; text: string } | null>(null);
  const [spendUnavailable, setSpendUnavailable] = useState(false);
  const [spendLoading, setSpendLoading] = useState(false);
  const spendSeq = useRef(0);
  const hasSpend = spendReadOf(laterClient) !== undefined;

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
  const [grantFailure, setGrantFailure] = useState<DrawerFailure | null>(null);
  const [grantResult, setGrantResult] = useState<AdminGiveBonusResponse | null>(null);

  // Remove
  const [typed, setTyped] = useState('');
  const [removeBusy, setRemoveBusy] = useState(false);
  const removeBusyRef = useRef(false);
  const pendingRemoveRef = useRef<{ email: string; id: string } | null>(null);
  const [removeFailure, setRemoveFailure] = useState<DrawerFailure | null>(null);
  const [removeResult, setRemoveResult] = useState<string | null>(null);

  // Another advocate (or a closed drawer) starts clean: no local pending id, preview, failure or typed email carries
  // over. An id whose answer was lost stays in the pending store (AdminApp's memory), so reopening the drawer for the
  // same advocate and values asks for Refresh instead of minting a new id.
  // A request still under way for the advocate shown before must not write its answer, or its busy state, here.
  const openSeq = useRef(0);
  useEffect(() => {
    openSeq.current += 1;
    previewBusyRef.current = false;
    setPreviewBusy(false);
    grantBusyRef.current = false;
    setGrantBusy(false);
    removeBusyRef.current = false;
    setRemoveBusy(false);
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

  const shownEmail = useRef(email);
  shownEmail.current = email;
  const loadLater = useCallback(async (target: string): Promise<void> => {
    // An answer that comes after another advocate was opened must not reload the first one's part here.
    if (laterClient === undefined || target !== shownEmail.current) return;
    laterSeq.current += 1;
    const seq = laterSeq.current;
    setLaterError(null);
    const answer = await laterClient.refusals({ email: target });
    if (seq !== laterSeq.current || target !== shownEmail.current) return;
    if (answer.ok) {
      setLater({ email: target, view: answer.value });
      return;
    }
    setLater(null);
    if (answer.kind === 'gone') {
      setLaterError({ email: target, text: 'This page is not available.' });
      return;
    }
    setLaterError({
      email: target,
      text: answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.',
    });
  }, [laterClient]);

  useEffect(() => {
    if (email === '' || laterClient === undefined) {
      laterSeq.current += 1;
      setLater(null);
      setLaterError(null);
      return;
    }
    setLaterError(null);
    void loadLater(email);
  }, [email, laterClient, loadLater]);

  const loadSpend = useCallback(async (target: string): Promise<void> => {
    const read = spendReadOf(laterClient);
    // An answer that comes after another advocate was opened must not touch this advocate's part here.
    if (read === undefined || target !== shownEmail.current) return;
    spendSeq.current += 1;
    const seq = spendSeq.current;
    setSpendLoading(true);
    setSpendError(null);
    setSpendUnavailable(false);
    const answer = await read();
    if (seq !== spendSeq.current || target !== shownEmail.current) return;
    setSpendLoading(false);
    if (answer.ok) {
      setSpend({ email: target, entry: advocatePeriodOf(answer.value, target) });
      return;
    }
    setSpend(null);
    if (answer.kind === 'gone') {
      // A relay without the spend path: the drawer shows no Spending part and no alert.
      setSpendUnavailable(true);
      return;
    }
    setSpendError({
      email: target,
      text: answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.',
    });
  }, [laterClient]);

  useEffect(() => {
    if (email === '' || !hasSpend) {
      spendSeq.current += 1;
      setSpend(null);
      setSpendError(null);
      setSpendUnavailable(false);
      setSpendLoading(false);
      return;
    }
    void loadSpend(email);
  }, [email, hasSpend, loadSpend]);

  const reloadLater = useCallback((): void => {
    if (email !== '') void loadLater(email);
    onChanged();
  }, [email, loadLater, onChanged]);

  // PR 2a: the advocate's note. Like saveLimit and pause: one id per change, kept only while its answer is unknown.
  // The note text passed noteText before it is sent; the pending key holds only a fingerprint, never the text.
  const saveNote = useCallback(async (
    text: string, retry = false,
  ): Promise<{ ok: true } | { ok: false; message: string; retry: boolean }> => {
    if (email === '' || laterClient === undefined || laterClient.setNote === undefined) {
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    const clean = noteText(text);
    if (clean === null) {
      return { ok: false, message: 'Plain text on one line, no links, at most 120 characters.', retry: false };
    }
    const key = `note|${email}|${[...clean].length}|${noteDigest(clean)}`;
    if (!retry && pending.get(key) !== null) return { ok: false, message: PENDING_CHANGE_TEXT, retry: true };
    // Retry never mints a new id: with no kept id it sends nothing and asks for a Refresh.
    let id = pending.get(key);
    if (retry && id === null) return { ok: false, message: RETRY_GONE_TEXT, retry: false };
    if (id === null) {
      id = newId();
      pending.keep(key, id);
    }
    const answer = await laterClient.setNote({ email, text: clean, idempotencyId: id });
    if (answer.ok) {
      if (pending.get(key) === id) pending.settle(key);
      reloadLater();
      return { ok: true };
    }
    if (answer.kind === 'gone') {
      if (pending.get(key) === id) pending.settle(key);
      // Only the advocate still shown gets the message; a late answer never shows in another advocate's drawer.
      if (email === shownEmail.current) setLaterError({ email, text: 'This page is not available.' });
      return { ok: false, message: 'This page is not available.', retry: false };
    }
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep && pending.get(key) === id) pending.settle(key);
    return {
      ok: false,
      message: answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.',
      // S-LOW (3): Retry is offered only while the store still holds the id at the moment the answer comes.
      retry: keep && pending.get(key) !== null,
    };
  }, [email, laterClient, newId, pending, reloadLater]);

  const amount = useMemo(() => okayAmount(amountText), [amountText]);
  const amountOk = Number.isSafeInteger(amount) && amount > 0;
  const key = `${email}|${kind}|${amountOk ? String(amount) : amountText.trim()}`;
  const previewCurrent = preview !== null && preview.key === key && amountOk ? preview.value : null;
  const retryGrant = grantFailure !== null && grantFailure.retry;
  // Decision (SF3, SOLC PR 46): an id kept from a lost answer blocks the same advocate, kind and amount until a
  // Refresh read the overview again; the failure's own Retry in this session (the local pending ref) still goes on.
  const grantStoreKey = row !== null && amountOk ? giveKey(row.email, kind, amount) : null;
  const localGrantRaw = pendingGrantRef.current;
  // Refresh drops the ids in the store: a local ref no longer matching the store is stale and is ignored.
  const localGrant = localGrantRaw !== null && grantStoreKey !== null
    && pending.get(grantStoreKey) === localGrantRaw.id ? localGrantRaw : null;
  const blockedGrant = grantStoreKey !== null
    && pending.get(grantStoreKey) !== null
    && (localGrant === null || localGrant.key !== key);
  const removeStoreKey = row === null ? null : removeKey(row.email);
  const localRemoveRaw = pendingRemoveRef.current;
  const localRemove = localRemoveRaw !== null && removeStoreKey !== null
    && pending.get(removeStoreKey) === localRemoveRaw.id ? localRemoveRaw : null;
  const blockedRemove = removeStoreKey !== null
    && pending.get(removeStoreKey) !== null
    && (localRemove === null || localRemove.email !== row?.email);
  // Decision (AF3, Fable M5 and L3): an unbound advocate has no limit to raise; the page says so and disables Give
  // extra. A preview's refusedByAfter is a warning only: Confirm stays on and the relay decides.
  const giveAllowed = row !== null && row.bound;
  const canConfirm = giveAllowed && previewCurrent !== null && !grantBusy && !retryGrant && !blockedGrant;
  const removeMatches = row !== null && typed.trim().toLowerCase() === row.email.toLowerCase();
  const retryRemove = removeFailure !== null && removeFailure.retry;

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
    const opened = openSeq.current;
    const res = await client.previewBonus({ email: row.email, kind, amount });
    if (opened !== openSeq.current) return;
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
    const storeKey = giveKey(row.email, kind, amount);
    // Refresh drops the ids in the store: a stale local ref would otherwise send the old id as a new change.
    if (pendingGrantRef.current !== null && pending.get(storeKey) !== pendingGrantRef.current.id) {
      pendingGrantRef.current = null;
    }
    const pendingNow = pendingGrantRef.current;
    // Retry of a failed grant never mints a new id: with the kept id gone it sends nothing.
    if (grantFailure !== null && grantFailure.retry
      && (pendingNow === null || pendingNow.key !== key || pending.get(storeKey) === null)) {
      setGrantFailure({ text: RETRY_GONE_TEXT, retry: false });
      return;
    }
    if ((pendingNow === null || pendingNow.key !== key) && pending.get(storeKey) !== null) {
      // The same values have an id whose answer was lost: ask for a Refresh instead of minting a new one. The
      // blockedGrant line below shows that message.
      return;
    }
    grantBusyRef.current = true;
    setGrantBusy(true);
    setGrantFailure(null);
    const id = pendingNow !== null && pendingNow.key === key ? pendingNow.id : newId();
    pendingGrantRef.current = { key, id };
    pending.keep(storeKey, id);
    const opened = openSeq.current;
    const res: AdminCall<AdminGiveBonusResponse> = await client.giveBonus({
      email: row.email, kind, amount, idempotencyId: id,
    });
    if (opened !== openSeq.current) {
      // Another advocate is open now: only the kept id and the overview are brought up to date.
      // The store may hold the id of a newer change by now: only this request's own id is let go.
      if ((res.ok || !keepsId(res)) && pending.get(storeKey) === id) pending.settle(storeKey);
      if (res.ok) onChanged();
      return;
    }
    grantBusyRef.current = false;
    setGrantBusy(false);
    if (res.ok) {
      pendingGrantRef.current = null;
      pending.settle(storeKey);
      setPreview(null); // spent: the same values need a new preview before another grant
      setGrantResult(res.value);
      onChanged();
    } else {
      const failure = actFailure(res);
      // Decision (AF3, Opus M6): keep the id on a 429 too, so a later Retry repeats the same change. Retry is
      // offered only while an id is kept; a definite refusal keeps none.
      const retry = keepsId(res) && pending.get(storeKey) !== null;
      if (!retry) {
        pendingGrantRef.current = null;
        pending.settle(storeKey);
      }
      setGrantFailure({ text: failure.text, retry });
    }
  };

  const sendRemove = async (): Promise<void> => {
    if (row === null || removeBusyRef.current || !removeMatches) return;
    const storeKey = removeKey(row.email);
    // Refresh drops the ids in the store: a stale local ref would otherwise send the old id as a new change.
    if (pendingRemoveRef.current !== null && pending.get(storeKey) !== pendingRemoveRef.current.id) {
      pendingRemoveRef.current = null;
    }
    const pendingNow = pendingRemoveRef.current;
    // Retry of a failed remove never mints a new id: with the kept id gone it sends nothing.
    if (removeFailure !== null && removeFailure.retry
      && (pendingNow === null || pendingNow.email !== row.email || pending.get(storeKey) === null)) {
      setRemoveFailure({ text: RETRY_GONE_TEXT, retry: false });
      return;
    }
    if ((pendingNow === null || pendingNow.email !== row.email) && pending.get(storeKey) !== null) {
      return;
    }
    removeBusyRef.current = true;
    setRemoveBusy(true);
    setRemoveFailure(null);
    const id = pendingNow !== null && pendingNow.email === row.email ? pendingNow.id : newId();
    pendingRemoveRef.current = { email: row.email, id };
    pending.keep(storeKey, id);
    const opened = openSeq.current;
    const res = await client.allowRemove({ email: row.email, idempotencyId: id });
    if (opened !== openSeq.current) {
      // Another advocate is open now: only the kept id and the overview are brought up to date.
      // The store may hold the id of a newer change by now: only this request's own id is let go.
      if ((res.ok || !keepsId(res)) && pending.get(storeKey) === id) pending.settle(storeKey);
      if (res.ok) onChanged();
      return;
    }
    removeBusyRef.current = false;
    setRemoveBusy(false);
    if (res.ok) {
      pendingRemoveRef.current = null;
      pending.settle(storeKey);
      setRemoveResult(res.value.result === 'repeat' ? `Already removed ${row.email}.` : `Removed ${row.email}.`);
      setTyped('');
      onChanged();
    } else {
      const failure = actFailure(res);
      // Decision (AF3, Opus M6): keep the id on a 429 too, so a later Retry repeats the same change. Retry is
      // offered only while an id is kept; a definite refusal keeps none.
      const retry = keepsId(res) && pending.get(storeKey) !== null;
      if (!retry) {
        pendingRemoveRef.current = null;
        pending.settle(storeKey);
      }
      setRemoveFailure({ text: failure.text, retry });
    }
  };

  if (row === null) return null;

  const hint = amountHint(kind);
  const refusedAfter = previewCurrent === null ? null : previewCurrent.refusedByAfter;
  const previewText = previewCurrent === null
    ? ''
    : `Limit with extra: ${formatCount(kind, previewCurrent.before)} → ${formatCount(kind, previewCurrent.after)}${unitSuffix(kind)}. `
      + `Cap: ${formatCount(kind, previewCurrent.cap)}${unitSuffix(kind)}. Ends ${formatIst(previewCurrent.endsAt)}.`;
  const grantStatus = grantResult === null
    ? null
    : `${grantResult.result === 'repeat' ? 'Already applied' : 'Given'}: the limit with extra is now `
      + `${formatCount(kind, grantResult.after)}${unitSuffix(kind)} (was ${formatCount(kind, grantResult.before)}${unitSuffix(kind)}).`;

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

        {hasSpend && !spendUnavailable ? (
          <section aria-labelledby="admin-drawer-spend-title" className="admin-drawer__spend">
            <h3 id="admin-drawer-spend-title">Spending</h3>
            {spendError !== null && spendError.email === email ? (
              <div className="admin-failure" role="alert">
                <p className="admin-failure__text">{spendError.text}</p>
                <button
                  type="button"
                  className="admin-btn"
                  onClick={() => { if (email !== '') void loadSpend(email); }}
                >
                  Try again
                </button>
              </div>
            ) : spend !== null && spend.email === email ? (
              spend.entry !== null && (spend.entry.period !== null || spend.entry.outsideMicroUsd > 0) ? (
                <div className="admin-drawer__spend-lines">
                  {spend.entry.period !== null ? (
                    <>
                      <p className="admin-quiet">
                        {periodDaysText(spend.entry.daysSince, spend.entry.period.usedDays)}
                      </p>
                      {spend.entry.period.endedMs === null && spend.entry.period.endedBy === null ? (
                        <p className="admin-quiet">
                          {windowText(spend.entry.period.startMs, spend.entry.period.endsMs,
                            spend.entry.period.plan.microUsd, spend.entry.period.plan.drafts)}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {spend.entry.outsideMicroUsd > 0 ? (
                    <p className="admin-quiet">{outsideText(spend.entry.outsideMicroUsd)}</p>
                  ) : null}
                </div>
              ) : (
                <p className="admin-quiet">No spending recorded for this advocate this month.</p>
              )
            ) : spendLoading ? (
              <p className="admin-quiet" role="status">Loading…</p>
            ) : null}
          </section>
        ) : null}

        {laterClient?.setNote !== undefined ? (
          <section aria-labelledby="admin-note-title" className="admin-note-field">
            <h3 id="admin-note-title">Advocate note</h3>
            <NoteField key={email} note={row.note ?? ''} onSave={saveNote} />
          </section>
        ) : null}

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
                aria-describedby={hint === null ? undefined : 'admin-bonus-hint'}
                onChange={(event) => edit(() => setAmountText(event.target.value))}
              />
              {hint !== null && <p id="admin-bonus-hint" className="admin-quiet">{hint}</p>}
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
          {blockedGrant && <p className="admin-drawer__error" role="alert">{PENDING_CHANGE_TEXT}</p>}
          {grantFailure !== null && !blockedGrant && (
            <p className="admin-drawer__error" role="alert">
              {grantFailure.text}
              {grantFailure.retry && (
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
              disabled={!removeMatches || removeBusy || retryRemove || blockedRemove}
            >
              Remove
            </button>
          </div>
          {blockedRemove && <p className="admin-drawer__error" role="alert">{PENDING_CHANGE_TEXT}</p>}
          {removeFailure !== null && !blockedRemove && (
            <p className="admin-drawer__error" role="alert">
              {removeFailure.text}
              {removeFailure.retry && (
                <button type="button" onClick={() => void sendRemove()} disabled={removeBusy}>Retry</button>
              )}
            </p>
          )}
          {removeResult !== null && <p className="admin-drawer__result" role="status">{removeResult}</p>}
        </section>

        {laterClient !== undefined ? (
          <div className="admin-drawer__later">
            {laterError !== null && laterError.email === email ? (
              <div className="admin-failure" role="alert">
                <p className="admin-failure__text">{laterError.text}</p>
                <button
                  type="button"
                  className="admin-btn"
                  onClick={() => { if (email !== '') void loadLater(email); }}
                >
                  Try again
                </button>
              </div>
            ) : later !== null && later.email === email ? (
              <>
                <RefusalHistory days={later.view.days} />
                <section aria-labelledby="admin-override-title">
                  <h3 id="admin-override-title">Limits</h3>
                  <p className="admin-quiet">
                    {translate('en', 'admin.override.limits_line', {
                      factor: later.view.overrideMaxFactor, max: later.view.overrideAccountsMax,
                    })}
                  </p>
                  <OverrideForm
                    email={email}
                    current={later.view.override}
                    base={later.view.base}
                    onSave={(req) => laterClient.setOverride(req)}
                    onSaved={reloadLater}
                    newId={newId}
                  />
                </section>
              </>
            ) : (
              <p className="admin-quiet" role="status">Loading…</p>
            )}
          </div>
        ) : null}
      </aside>
    </div>
  );
};
