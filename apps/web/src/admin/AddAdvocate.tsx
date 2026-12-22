// Admin page v1, piece W3: Add advocate. The input goes to the relay lowercased and trimmed with one idempotency id;
// after a network failure or a 503 (the KV step did not finish) Retry reuses that id so the relay repeats only the KV
// step. A definite refusal (429, 400) sends nothing new until the admin tries again, with a fresh id.
import { createContext, useContext, useEffect, useRef, useState, type FC } from 'react';
import type { AdminAllowResponse } from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import {
  addKey, PENDING_CHANGE_TEXT, RETRY_GONE_TEXT, usePendingStore, type PendingStore,
} from './adminPending';
import { actFailure, newIdempotencyId, type ActFailure } from './adminAct';

/** Bumped by AdminApp after each successful overview read, so a failure box (and its Retry) clears on Refresh. */
export const AdminReloadContext = createContext(0);

export interface AddAdvocateProps {
  client: AdminClient;
  /** Called after an advocate was allowed (applied or repeat), so the page refreshes the overview. */
  onAdded(): void;
  /** A new idempotency id; crypto.randomUUID by default. */
  newId?: () => string;
  /** Where ids of changes whose answer was lost are kept; AdminApp's memory by default (a local store alone). */
  pending?: PendingStore;
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AddAdvocate: FC<AddAdvocateProps> = ({ client, onAdded, newId = newIdempotencyId, pending: givenPending }) => {
  const pending = usePendingStore(givenPending);
  const reloadKey = useContext(AdminReloadContext);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingRef = useRef<{ email: string; id: string } | null>(null);
  const [failure, setFailure] = useState<ActFailure | null>(null);
  const [result, setResult] = useState<string | null>(null);
  // Counts edits to the email field, so clearing it after a save never wipes text typed while that save ran.
  const editSeq = useRef(0);

  // A successful overview read clears an old failure box (and its Retry), except the failure of a send in flight.
  useEffect(() => {
    if (!busyRef.current) setFailure(null);
  }, [reloadKey]);

  const add = async (retry = false): Promise<void> => {
    if (busyRef.current) return;
    const clean = email.trim().toLowerCase();
    if (!EMAIL_SHAPE.test(clean)) {
      setFailure({ text: 'Enter an email address such as advocate@example.com.', retryable: false });
      setResult(null);
      return;
    }
    const storeKey = addKey(clean);
    // Refresh drops the kept ids in the shared store: a local ref whose id is no longer there is stale and is
    // dropped too, so a later add for the same email starts a new change.
    if (pendingRef.current !== null && pending.get(addKey(pendingRef.current.email)) !== pendingRef.current.id) {
      pendingRef.current = null;
    }
    const local = pendingRef.current;
    // Retry never mints a new id: with no kept id it sends nothing and asks for a Refresh.
    if (retry && (local === null || local.email !== clean || pending.get(storeKey) !== local.id)) {
      setFailure({ text: RETRY_GONE_TEXT, retryable: false });
      setResult(null);
      return;
    }
    if (!retry && (local === null || local.email !== clean) && pending.get(storeKey) !== null) {
      // Decision (SF3, SOLC PR 46): this email has an id whose answer was lost; ask for a Refresh before a new one.
      setFailure({ text: PENDING_CHANGE_TEXT, retryable: false });
      setResult(null);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    const id = local !== null && local.email === clean ? local.id : newId();
    pendingRef.current = { email: clean, id };
    pending.keep(storeKey, id);
    const seqAtSend = editSeq.current;
    const res: AdminCall<AdminAllowResponse> = await client.allowAdd({ email: clean, idempotencyId: id });
    busyRef.current = false;
    setBusy(false);
    if (res.ok) {
      pendingRef.current = null;
      pending.settle(storeKey);
      setResult(res.value.result === 'repeat' ? `Already allowed: ${clean}.` : `Added ${clean}.`);
      // Clear the field only when nothing was typed since the add was sent: text typed while the save ran stays.
      if (editSeq.current === seqAtSend) setEmail('');
      onAdded();
    } else {
      const next = actFailure(res);
      // S-LOW (3): Retry is offered only while the store still holds the id at the moment the answer comes.
      const retryable = next.retryable && pending.get(storeKey) === id;
      if (!retryable) {
        pendingRef.current = null;
        pending.settle(storeKey);
      }
      setFailure({ text: next.text, retryable });
      setResult(null);
    }
  };

  return (
    <div className="admin-add">
      <button
        type="button"
        className="admin-add__toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen((was) => !was);
        }}
      >
        Add advocate
      </button>
      {open && (
        <form
          className="admin-add__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <label htmlFor="admin-add-email">Email</label>
          <input
            id="admin-add-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={email}
            onChange={(event) => {
              editSeq.current += 1;
              setEmail(event.target.value);
              setFailure(null);
              setResult(null);
            }}
          />
          <button type="submit" className="btn-primary" disabled={busy}>Add</button>
        </form>
      )}
      {failure !== null && (
        <p className="admin-add__error" role="alert">
          {failure.text}
          {failure.retryable && (
            <button type="button" onClick={() => void add(true)} disabled={busy}>Retry</button>
          )}
        </p>
      )}
      {result !== null && <p className="admin-add__result" role="status">{result}</p>}
    </div>
  );
};
