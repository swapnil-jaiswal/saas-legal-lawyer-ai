// The Import panel's state, in one hook: paste or pick a file, read it in this browser, and hold the text until the
// advocate keeps it. Nothing is written into the matter while an import waits, so a restore or an autosave never picks
// up half-read text. The file name is used for nothing and never shown or logged.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as E from '@arzi/core/export';
import type { ReadImportFileFn } from '../contract45';
import { useMessage, useT } from '../i18n/language';
import { ACCEPTED_IMPORT_TYPES, readImportText, readPickedFile } from './exportDeps';

// Why a read did not go through. The words are taken from the catalogue when they are shown, so they are in the
// language of the screen.
type ImportFault = 'too_large' | 'decide_first' | 'unreadable';

// Read text that waits for Keep or Discard, kept in the browser by draft id: switching to another draft and coming back
// (or a workspace that unmounts as another replaces it) finds the same waiting import, so a decision is never lost.
// Keep or Discard clears it, and a deleted draft's entry is forgotten with it.
const waitingByDraft = new Map<string, E.ImportResult>();

/** How a read ended: its result, or why there is none. */
type ReadEnd = { result: E.ImportResult } | { fault: ImportFault };

// A read still running, by draft id: a panel opened again on that draft before it ends follows it, so it shows as
// running, nothing is exported, no second read starts, and it takes the result or the fault.
const runningByDraft = new Map<string, Promise<ReadEnd>>();

/** Forgets the waiting import kept for a draft, e.g. when the draft is deleted. */
export const forgetWaitingImport = (draftId: string): void => {
  waitingByDraft.delete(draftId);
  runningByDraft.delete(draftId);
};

export interface ImportOptions {
  /** Called only when the advocate keeps the imported text; an import never changes the matter on its own. */
  onKeep(result: E.ImportResult): void;
  /** The readers. The real ones by default; a test may stand in for them. */
  read?: { file: (file: File) => ReturnType<ReadImportFileFn>; text(input: E.ImportInput): Promise<E.ImportResult> };
  /** The draft the panel belongs to, the key its waiting text is kept under. */
  draftId?: string;
}

export interface ImportState {
  accept: readonly string[];
  busy: boolean;
  error: string | null;
  lastResult: E.ImportResult | null;
  resultText(k: E.ImportResult['messageKey']): string;
  onPick(file: File): void;
  onPaste(text: string): void;
  /** Read text waits for Keep or Discard. */
  pending: boolean;
  /** True from the moment a read starts until the text is kept or discarded: nothing is exported meanwhile. */
  open: boolean;
  onResolvePending(keep: boolean): void;
}

export const useImport = (o: ImportOptions): ImportState => {
  const { onKeep } = o;
  const t = useT();
  const message = useMessage();
  // Only a panel that named its draft keeps its waiting text across mounts; without a draft id the state lives in the
  // component as before.
  const persist = o.draftId !== undefined;
  const draftKey = o.draftId ?? '';
  const injected = o.read;
  const read = useMemo(() => injected ?? { file: readPickedFile, text: readImportText }, [injected]);

  // Taken with the first state, so a read that ends before the effect below runs is still followed.
  const [found] = useState(() => (persist ? runningByDraft.get(draftKey) : undefined));
  const [busy, setBusy] = useState(found !== undefined);
  const [error, setError] = useState<ImportFault | null>(null);
  // A panel opened again on a draft with text still waiting finds that same result, so its notice (a partly read
  // PDF names its pages with no text) is shown while the text waits.
  const [lastResult, setLastResult] = useState<E.ImportResult | null>(() =>
    (persist ? waitingByDraft.get(draftKey) ?? null : null));
  const [waiting, setWaiting] = useState<E.ImportResult | null>(() => (persist ? waitingByDraft.get(draftKey) ?? null : null));
  const busyRef = useRef(busy);
  // Read text waits for one decision: a second read must never take its place, whether it works or fails.
  const waitingRef = useRef(waiting !== null);
  const hold = useCallback((result: E.ImportResult | null): void => {
    waitingRef.current = result !== null;
    if (persist) {
      if (result === null) waitingByDraft.delete(draftKey);
      else waitingByDraft.set(draftKey, result);
    }
    setWaiting(result);
  }, [draftKey, persist]);

  const follow = useCallback((job: Promise<ReadEnd>): void => {
    void job.then((end) => {
      busyRef.current = false;
      setBusy(false);
      if ('fault' in end) {
        setError(end.fault);
        if (end.fault === 'unreadable') setLastResult(null);
        return;
      }
      setLastResult(end.result);
      // Text that was read, or a file that is attached and not read, waits for the advocate's decision.
      const waits = end.result.text !== '' || end.result.annexure !== null ? end.result : null;
      waitingRef.current = waits !== null;
      setWaiting(waits);
    });
  }, []);

  useEffect(() => {
    if (found !== undefined) follow(found);
  }, [found, follow]);

  const run = useCallback((work: () => Promise<ReadEnd>): void => {
    if (busyRef.current) return;
    if (waitingRef.current) {
      setError('decide_first');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const job: Promise<ReadEnd> = work().catch((): ReadEnd => ({ fault: 'unreadable' })).then((end) => {
      // Kept here, not in the panel: the read may end after the panel that started it has gone. A draft forgotten in
      // the meantime is no longer in the map, and nothing is kept for it.
      if (persist && runningByDraft.get(draftKey) === job) {
        runningByDraft.delete(draftKey);
        if ('result' in end && (end.result.text !== '' || end.result.annexure !== null)) {
          waitingByDraft.set(draftKey, end.result);
        }
      }
      return end;
    });
    if (persist) runningByDraft.set(draftKey, job);
    follow(job);
  }, [draftKey, persist, follow]);

  const onPaste = useCallback((text: string): void => {
    if (text.trim().length === 0) return;
    run(async () => ({ result: await read.text({ fileName: null, mime: null, bytes: null, pasted: text }) }));
  }, [run, read]);

  const onPick = useCallback((file: File): void => {
    run(async () => {
      const input = await read.file(file);
      if ('tooLarge' in input) return { fault: 'too_large' };
      return { result: await read.text(input) };
    });
  }, [run, read]);

  const onResolvePending = useCallback((keep: boolean): void => {
    if (waiting === null) return;
    if (keep) onKeep(waiting);
    setError(null);
    hold(null);
  }, [waiting, onKeep, hold]);

  return {
    accept: ACCEPTED_IMPORT_TYPES,
    busy,
    error: error === null ? null : error === 'unreadable' ? message('unreadable') : t(`annexures.import.${error}`),
    lastResult,
    resultText: message,
    onPick,
    onPaste,
    pending: waiting !== null,
    open: busy || waiting !== null,
    onResolvePending,
  };
};
