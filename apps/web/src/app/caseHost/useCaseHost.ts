// The case register for the draft that is open: which case it is in, the register of that case and the writes the views
// need. Without deps (the switch is off) nothing is read or opened and the answer is undefined.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openCaseId } from '@arzi/core/caseHostOps';
import { caseOfCopy, joinRefusal, rootOfPaper, saysInCase, takenOutCaseOf } from '@arzi/core/caseMembership';
import { readCaseLink } from '@arzi/core/newPaperCase';
import type { DraftMeta, DraftRecord, IsoDate, IsoDateTime } from '@arzi/core/types';
import type { DraftStore } from '../../contract';
import type { CaseRegisterDeps, CaseStore } from '../../contractCaseRegister';
import type { T } from '../../contractNext';
import type { NameChoicesPort } from '../../drafting/nameChoicesPort';
import { useCaseRegister } from '../useCaseRegister';
import { useNameChoices, type NameChoicesDeps } from '../useNameChoices';
import { writeDraftBody } from './caseFiles';
import type { CaseHost } from './contract';

// The case of the open draft when its drafts could not be read at all: no case of that id exists, so the register
// reads as unread and the download is held back.
/** The case id while the drafts can't be read and the open draft's own words name no case: nobody knows yet. */
export const UNREAD_CASE = 'unread';

/** The host of the open draft, with the state the tracker gives it. */
export type OpenCaseHost = CaseHost & { filed: boolean; copy?: boolean; nameChoices?: NameChoicesPort;
  /** The draft, or the one it is a copy of, says itself that it is in a case: a record that is missing here holds it. */
  saysInCase?: boolean;
  /** The case the open paper was taken out of, while caseId is null. */
  takenOutCaseId?: string | null;
  /** For a copy whose draft is still there and stands in a case: the record of that case. The copy is in none. */
  copiedCase?: { record: CaseHost['state']['record'] } };

const kept = (open: DraftRecord): DraftRecord => ({ ...open, meta: { ...open.meta, deleted: false } });
/** The case of the open draft. One deleted on another device stays open and usable here, so its case still counts. */
const caseOfOpen = (open: DraftRecord, drafts: readonly DraftRecord[]): string | null =>
  openCaseId(kept(open), drafts);

type CaseRegisterWiring = CaseRegisterDeps & { nameChoices?: NameChoicesDeps };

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
  // The drafts could not be read: the open draft is kept as it was read on its own, or with a case id that is held
  // as unread when even that failed, so a paper in a case never drops the register check from a failed read.
  const [unread, setUnread] = useState<{ store: DraftStore; openId: string; draft: DraftRecord | null; caseId: string } | null>(null);
  const [again, setAgain] = useState(0);
  const watching = store !== null && openId !== null;
  useEffect(() => {
    if (!watching || store === null || openId === null) return undefined;
    let alive = true;
    const failed = (): void => {
      const hold = (draft: DraftRecord | null): void => {
        if (!alive) return;
        // Whether the draft a copy came from is still there can't be known without the list, so neither can its case.
        setUnread(draft === null || draft.meta.conflictOf !== undefined ? { store, openId, draft, caseId: UNREAD_CASE }
          : { store, openId, draft, caseId: caseOfOpen(draft, [draft]) ?? UNREAD_CASE });
      };
      store.get(openId).then(hold, () => { hold(null); });
    };
    store.all().then((drafts) => { if (alive) { setRead({ store, drafts }); setUnread(null); } }, failed);
    return () => { alive = false; };
  }, [store, watching, rows, again, openId]);
  const unreadHere = unread !== null && unread.store === store && unread.openId === openId ? unread : null;
  const drafts = useMemo(() => (read !== null && read.store === store ? read.drafts : []), [read, store]);
  const open = drafts.find((one) => one.meta.id === openId) ?? (unreadHere?.draft ?? undefined);
  const caseId = useMemo(() => (open !== undefined ? caseOfOpen(open, drafts) ?? unreadHere?.caseId ?? null
    : unreadHere !== null ? unreadHere.caseId : null), [open, drafts, unreadHere]);

  const copiedId = useMemo(() => (open !== undefined && caseId === null ? caseOfCopy(kept(open), drafts) : null), [open, drafts, caseId]);
  const caseRoot = useMemo(() => (open === undefined ? null : rootOfPaper(open, drafts)), [open, drafts]);
  const takenOutCaseId = useMemo(() => (open === undefined ? null : takenOutCaseOf(kept(open), drafts)), [open, drafts]);
  const linked = open !== undefined && readCaseLink((open.body as Record<string, unknown>).caseLink) !== null;
  const says = useMemo(() => open !== undefined && saysInCase(kept(open), drafts), [open, drafts]);

  const heldCase = useCaseRegister({ deps, accountKey: store === null ? null : accountKey, email: i.email, caseId: caseId ?? copiedId ?? takenOutCaseId, drafts, now });
  // The views of a copy are those of a paper in no case; only the check before sending needs the record.
  const register = useMemo(() => (copiedId === null ? heldCase : { ...heldCase, record: null, papers: [] }), [heldCase, copiedId]);
  const nameChoices = useNameChoices({
    deps: (deps as CaseRegisterWiring | undefined)?.nameChoices,
    accountKey: store === null ? null : accountKey,
    email: i.email,
    caseId,
    caseDeleted: register.record !== null && register.record !== 'missing' && register.record.deleted,
    syncRuns: register.syncRuns,
  });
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

  if (deps === undefined || store === null || (open === undefined && unreadHere === null)) return undefined;
  return { t: i.t, today: i.today, deviceId, now, newId, caseId, state: register, reload, withStore, readDrafts, writeDraft,
    openPaper, nameChoices, filed: rows.find((one) => one.id === openId)?.status === 'filed',
    copy: open !== undefined && joinRefusal(kept(open), drafts) === 'conflict_copy',
    saysInCase: says,
    takenOutCaseId,
    ...(copiedId === null ? {} : { copiedCase: { record: heldCase.record } }),
    ...(caseRoot === null || caseId === UNREAD_CASE ? {} : { caseRoot, ...(linked || caseRoot === openId ? {} : { rootId: caseRoot }) }) };
};
