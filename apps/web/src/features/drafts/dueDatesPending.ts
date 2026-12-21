// What was typed in a Due row's Dates sheet and not yet known to be stored, with the writes on their way and the
// drafts whose last write failed. The shell holds this above its view switch (keyed by account and draft), so Back
// and then a move to Settings or Drafts while a write is still on its way lose nothing: a write that fails then keeps
// the typed values and the failure until they are stored or explicitly discarded, and the Due list shows them again
// when it comes back. A Due list drawn without a shell's holder makes its own, which lives as long as the list.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DraftDatesPatch } from './DraftDatesFields';

type Send = (id: string, patch: DraftDatesPatch) => void | boolean | Promise<void | boolean>;

export interface DueDatesPending {
  /** What was typed in this draft's sheet and is not yet known to be stored, for the account in front. */
  typedOf(id: string): DraftDatesPatch | undefined;
  /** True when the last write of this draft, for the account in front, was not stored. */
  failedOf(id: string): boolean;
  /** True while a write of this draft, for the account in front, is on its way or waiting its turn. */
  writingOf(id: string): boolean;
  /** The draft of the open sheet once every change typed in it is stored. */
  saved: string | null;
  /** Bumped on every failed write, with the draft it was for: a list that is drawn may open that draft's sheet. */
  failure: { id: string; count: number } | null;
  /** Writes a change of a draft's dates at once; changes are written one at a time, in the order typed. */
  write(id: string, patch: DraftDatesPatch): void;
  /** The draft whose sheet is open (null: none). Its stored writes say Saved; another's stored writes are forgotten. */
  setOpen(id: string | null): void;
  /** The sheet of this draft closed: what is stored is forgotten, what is on its way or failed stays held. */
  close(id: string): void;
  /**
   * The advocate discarded what was typed: nothing more of it is written and the failure is gone. Refused (answers
   * false, nothing changes) while a write of this draft is on its way, since that write already carries what was
   * typed and may yet store it; the view offers Discard again once the write comes back not stored.
   */
  discard(id: string): boolean;
}

const keyOf = (scope: string, id: string): string => `${scope}\u0000${id}`;

/**
 * The holder of a Due list's pending dates. `scope` is the account in front: values typed under one account are
 * never shown or written under another. `send` writes one draft's patch and may answer false (or throw) when the
 * change was not stored.
 */
export function useDueDatesPending(scope: string, send: Send | undefined): DueDatesPending {
  const [typed, setTyped] = useState<Readonly<Record<string, DraftDatesPatch>>>({});
  const typedRef = useRef(typed);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const failedRef = useRef(failed);
  const [saved, setSaved] = useState<string | null>(null);
  // The drafts with a write on its way or waiting in the queue, so a view can hold Discard until it comes back.
  const [writing, setWriting] = useState<readonly string[]>([]);
  const [failure, setFailure] = useState<{ id: string; count: number } | null>(null);
  const failures = useRef(0);
  // One write at a time, in the order typed, so a slower earlier write never lands over a later one. Each carries
  // the fields of that draft's sheet that are not yet known to be stored, so a later write that is stored also
  // stores one that failed, and a field whose save was acknowledged is never sent again by a later change of another
  // field (which would write its old value back over a newer one saved from another tab).
  const writes = useRef<{ busy: boolean; queue: string[]; current: string | null }>({ busy: false, queue: [], current: null });
  // The fields on their way or waiting their turn, per draft, each with the number of the change that set it: a
  // value set again while the earlier write is on its way is not cleared when that write comes back stored.
  const outgoing = useRef<Record<string, { patch: DraftDatesPatch; seqs: Record<string, number> }>>({});
  const nextSeq = useRef(0);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const sendRef = useRef(send);
  sendRef.current = send;
  const openRef = useRef<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const setTypedNow = useCallback((next: Readonly<Record<string, DraftDatesPatch>>): void => {
    typedRef.current = next;
    setTyped(next);
  }, []);
  const setFailedNow = useCallback((next: readonly string[]): void => {
    failedRef.current = next;
    setFailed(next);
  }, []);
  const showWriting = useCallback((): void => {
    const line = writes.current;
    const next = line.current === null || line.queue.includes(line.current) ? [...line.queue] : [line.current, ...line.queue];
    setWriting((was) => (was.length === next.length && was.every((one, at) => one === next[at]) ? was : next));
  }, []);
  const forget = useCallback((key: string): void => {
    if (!(key in typedRef.current)) return;
    const rest = { ...typedRef.current };
    delete rest[key];
    setTypedNow(rest);
  }, [setTypedNow]);
  // A write came back stored: the fields it carried are acknowledged and leave the outgoing queue, unless they were
  // typed again while it was on its way. The values typed stay on screen (typedRef) until the sheet closes.
  const acknowledge = useCallback((key: string, sent: DraftDatesPatch, sentSeqs: Record<string, number>): void => {
    const queued = outgoing.current[key];
    if (queued === undefined) return;
    const patch: Record<string, unknown> = { ...queued.patch };
    const seqs: Record<string, number> = { ...queued.seqs };
    for (const field of Object.keys(sent)) {
      if (seqs[field] !== sentSeqs[field]) continue;
      delete patch[field];
      delete seqs[field];
    }
    const rest = { ...outgoing.current };
    if (Object.keys(patch).length === 0) delete rest[key];
    else rest[key] = { patch: patch as DraftDatesPatch, seqs };
    outgoing.current = rest;
  }, []);

  const drain = useCallback(async (): Promise<void> => {
    const line = writes.current;
    line.busy = true;
    for (let key = line.queue.shift(); key !== undefined; key = line.queue.shift()) {
      const queued = outgoing.current[key];
      const patch = queued?.patch;
      const writer = sendRef.current;
      if (queued === undefined || patch === undefined || Object.keys(patch).length === 0 || writer === undefined) continue;
      const sentSeqs = { ...queued.seqs };
      const [keyScope = '', id = ''] = key.split('\u0000');
      let stored: boolean;
      line.current = key;
      showWriting();
      if (keyScope !== scopeRef.current) {
        // Typed under an account that is no longer in front: never written to another account's drafts.
        stored = false;
      } else {
        try {
          stored = (await writer(id, patch)) !== false;
        } catch {
          stored = false;
        }
      }
      line.current = null;
      if (!alive.current) continue;
      showWriting();
      if (!stored) {
        if (!failedRef.current.includes(key)) setFailedNow([...failedRef.current, key]);
        setSaved(null);
        failures.current += 1;
        if (keyScope === scopeRef.current) setFailure({ id, count: failures.current });
        continue;
      }
      acknowledge(key, patch, sentSeqs);
      if (line.queue.includes(key)) continue;
      setFailedNow(failedRef.current.filter((one) => one !== key));
      if (openRef.current === key) setSaved(id);
      else forget(key);
    }
    line.busy = false;
    if (alive.current) showWriting();
  }, [acknowledge, forget, setFailedNow, showWriting]);

  const write = useCallback((id: string, patch: DraftDatesPatch): void => {
    const key = keyOf(scopeRef.current, id);
    setTypedNow({ ...typedRef.current, [key]: { ...typedRef.current[key], ...patch } });
    // Only the fields passed now join the fields still unacknowledged; a field already stored is left out, so this
    // write never sends an old date again.
    const queued = outgoing.current[key] ?? { patch: {}, seqs: {} };
    const nextPatch: Record<string, unknown> = { ...queued.patch };
    const nextSeqs: Record<string, number> = { ...queued.seqs };
    for (const field of Object.keys(patch)) {
      nextSeq.current += 1;
      nextPatch[field] = (patch as Record<string, unknown>)[field];
      nextSeqs[field] = nextSeq.current;
    }
    outgoing.current = { ...outgoing.current, [key]: { patch: nextPatch as DraftDatesPatch, seqs: nextSeqs } };
    setSaved(null);
    const line = writes.current;
    if (!line.queue.includes(key)) line.queue.push(key);
    showWriting();
    if (!line.busy) void drain();
  }, [drain, setTypedNow, showWriting]);

  const setOpen = useCallback((id: string | null): void => {
    openRef.current = id === null ? null : keyOf(scopeRef.current, id);
    setSaved(null);
  }, []);

  const close = useCallback((id: string): void => {
    const key = keyOf(scopeRef.current, id);
    if (openRef.current === key) openRef.current = null;
    setSaved(null);
    const line = writes.current;
    if (!failedRef.current.includes(key) && !line.queue.includes(key) && line.current !== key) forget(key);
  }, [forget]);

  const discard = useCallback((id: string): boolean => {
    const key = keyOf(scopeRef.current, id);
    const line = writes.current;
    // A write on its way already carries what was typed: letting go of it now could still store the discarded values,
    // or bring the failure back with nothing typed behind it. Wait until it comes back.
    if (line.current === key) return false;
    line.queue = line.queue.filter((one) => one !== key);
    const rest = { ...outgoing.current };
    delete rest[key];
    outgoing.current = rest;
    showWriting();
    forget(key);
    setFailedNow(failedRef.current.filter((one) => one !== key));
    setSaved(null);
    return true;
  }, [forget, setFailedNow, showWriting]);

  return useMemo(() => ({
    typedOf: (id: string) => typed[keyOf(scope, id)],
    failedOf: (id: string) => failed.includes(keyOf(scope, id)),
    writingOf: (id: string) => writing.includes(keyOf(scope, id)),
    saved,
    failure,
    write,
    setOpen,
    close,
    discard,
  }), [typed, failed, writing, saved, failure, scope, write, setOpen, close, discard]);
}
