// The case register for the draft that is open: which case it is in, the register of that case and the writes the views
// need. Without deps (the switch is off) nothing is read or opened and the answer is undefined.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openCaseId } from '@arzi/core/caseHostOps';
import type { DraftMeta, DraftRecord, IsoDate, IsoDateTime } from '@arzi/core/types';
import type { DraftStore } from '../../contract';
import type { CaseRegisterDeps, CaseStore } from '../../contractCaseRegister';
import type { T } from '../../contractNext';
import { useCaseRegister } from '../useCaseRegister';
import { writeDraftBody } from './caseFiles';
import type { CaseHost } from './contract';

/** The host of the open draft, with the state the tracker gives it. */
export type OpenCaseHost = CaseHost & { filed: boolean };

export const useCaseHost = (i: {
  deps: CaseRegisterDeps | undefined;
  accountKey: string | null;
  email: string | null;
  account: { store: DraftStore; deviceId: string } | null;
  openId: string | null;
  /** The drafts list as last read: a change of it means a stored draft changed. */
  rows: readonly DraftMeta[];
  t: T;
  today: IsoDate;
  now(): IsoDateTime;
  newId(): string;
  onOpen(draftId: string): void;
  /** Another draft was written here, so the list is to be read again. */
  onWritten(): void;
}): OpenCaseHost | undefined => {
  const { deps, accountKey, account, openId, rows, now, newId } = i;
  const store = deps === undefined || accountKey === null ? null : account?.store ?? null;
  const deviceId = account?.deviceId ?? '';
  const [read, setRead] = useState<{ store: DraftStore; drafts: readonly DraftRecord[] } | null>(null);
  const [again, setAgain] = useState(0);
  const watching = store !== null && openId !== null;
  useEffect(() => {
    if (!watching || store === null) return undefined;
    let alive = true;
    store.all().then((drafts) => { if (alive) setRead({ store, drafts }); }, () => undefined);
    return () => { alive = false; };
  }, [store, watching, rows, again]);
  const drafts = useMemo(() => (read !== null && read.store === store ? read.drafts : []), [read, store]);
  const open = drafts.find((one) => one.meta.id === openId);
  const caseId = useMemo(() => (open === undefined ? null : openCaseId(open, drafts)), [open, drafts]);

  const register = useCaseRegister({ deps, accountKey: store === null ? null : accountKey, email: i.email, caseId, drafts, now });
  const { reload: readRecord } = register;
  const latest = useRef(i);
  latest.current = i;

  const reload = useCallback(() => { setAgain((n) => n + 1); readRecord(); }, [readRecord]);
  const withStore = useCallback(async <R,>(run: (cases: CaseStore) => Promise<R>): Promise<R> => {
    if (deps === undefined || accountKey === null) throw new Error('The case register is off');
    const cases = await deps.openStore(accountKey);
    try {
      return await run(cases);
    } finally {
      cases.close();
    }
  }, [deps, accountKey]);
  const writeDraft = useCallback<CaseHost['writeDraft']>(async (draftId, change) => {
    if (store === null) return false;
    const stored = await writeDraftBody(store, draftId, change, { deviceId, now });
    if (stored) latest.current.onWritten();
    return stored;
  }, [store, deviceId, now]);
  const readDrafts = useCallback(async () => (store === null ? [] : store.all()), [store]);
  const openPaper = useCallback((draftId: string) => { latest.current.onOpen(draftId); }, []);

  if (deps === undefined || store === null || open === undefined) return undefined;
  return { t: i.t, today: i.today, deviceId, now, newId, caseId, state: register, reload, withStore, readDrafts, writeDraft,
    openPaper, filed: rows.find((one) => one.id === openId)?.status === 'filed' };
};
