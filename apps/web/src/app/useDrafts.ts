// The signed-in account's drafts: the store, the device id and the sync session,
// opened once per account and kept for as long as it does. Every write the screen
// makes goes through here, so each one reports what went wrong instead of leaving a
// rejection nobody sees. Answers that arrive after a sign-out or an account change
// are dropped.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceId, DraftMeta, DraftRecord, IsoDateTime, PaperSize } from '@arzi/core/types';
import { bumpVersion, goodDate } from '@arzi/core/drafts';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import { NEW_PAPER_LAYOUT } from '@arzi/core/paperLayout';
import { isSampleMatter } from '@arzi/core/sampleCase';
import { definitionFor } from '@arzi/core/buildDocument';
import { bodyHasTypedWords } from '@arzi/core/draftRepair';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DRAFT_PAGE_SETTINGS_KEY } from '@arzi/core/pageFormat';
import { isGeneralApplicationDocType } from '@arzi/core/causeLabels';
import type { DraftPageSettings } from '@arzi/core/pageFormat';
import { effectivePageValues, withDraftPageSettings } from '@arzi/core/pageSets';
import { withMyDetails } from '@arzi/core/myDetailsFill';
import type { MyDetailsFill } from '@arzi/core/myDetailsFill';
import type { DocTypeId } from '@arzi/core/doctype';
import type { CourtTemplateId } from '@arzi/core/templateData';
import type { DraftStore, UnreadableDraft, MetaPatch, StartSync, SyncSession, SyncSnapshot } from '../contract';
import type { OneSignIn } from '../contractAuth';
import { clearClientQuestionsMemo, clearGoneClientQuestionsMemos } from '../features/clientQuestions/clientQuestionsMemo';

/** The snapshot the quiet line reads: pending true while a local change waits for Drive. */
export interface DraftsSyncSnapshot extends SyncSnapshot {
  pending?: boolean;
  unfetched?: number;
}

const MAX_WRITE_ATTEMPTS = 3;

// Another tab of this browser on the same account reads this key on a storage event and reads its list again.
const CHANGED_KEY_PREFIX = 'arzi.drafts-changed:';
const changedKeyOf = (accountKey: string): string => `${CHANGED_KEY_PREFIX}${encodeURIComponent(accountKey)}`;
let changeMark = 0;
const tellOtherTabs = (accountKey: string): void => {
  try {
    const storage = typeof window === 'undefined' ? null : window.localStorage;
    if (storage === null) return;
    changeMark += 1;
    storage.setItem(changedKeyOf(accountKey), `${Date.now()}:${changeMark}`);
  } catch {
    // A browser that refuses storage has no other tab to tell.
  }
};

const NOT_CONNECTED: SyncSnapshot = { state: 'not_connected', lastSyncedAt: null, message: null };

const STORE_UNAVAILABLE = 'The drafts saved on this device could not be opened. Try again.';
const LIST_UNREADABLE = 'The drafts on this device could not be read. Try again.';
export const NEW_DRAFT_LOST = 'Your new draft could not be saved. Try again.';
const CHANGE_NOT_SAVED = 'Your change was not saved. Your draft is as it was before. Try again.';
const DELETE_FAILED = 'The draft could not be deleted. Try again.';
const DRAFT_CHANGED = 'This draft changed after you opened it. Look at the new version, then delete again.';
const DRAFT_DELETED_ELSEWHERE = 'This draft was deleted in another tab or on another device. Your change was not saved.';
const OPEN_DRAFT_NOT_SAVED = 'Your open draft could not be saved. Try again.';
const INVALID_DATE = translate('en', 'date.not_a_date');

// A date change the store must never take: anything but empty, null (cleared) or a good date as the form checks it.
const badDate = (value: unknown): boolean =>
  value !== undefined && value !== null && !goodDate(value);

const FIELD_LABELS: Record<keyof MetaPatch, string> = {
  status: 'Status',
  dueDate: 'Due date',
  urgent: 'Urgent',
  nextDate: 'Next date',
  nextDateFrom: 'Next date',
  orderNote: 'Note',
};

/** What the new draft form and the settings decide for a draft made now. */
export interface NewDraftInput { title: string; paperSize: PaperSize; docType?: DocTypeId;
  draftLanguage?: 'en' | 'hi'; draftNumerals?: 'latin' | 'devanagari';
  /** The court template chosen for this draft; absent: the default Lucknow Bench template. */
  templateId?: CourtTemplateId;
  /** The copy of a named set of page values this draft starts with; absent: the standard values. */
  pageSettings?: DraftPageSettings;
  /** "New paper from this case": the body the draft starts with (buildPaperFromCase). The type, the template, the
   *  language and the page values above always win over what it holds. Not read yet: useDrafts.startBody.test.ts. */
  startBody?: MatterBodyV1;
  /** The sample case: kept in this browser and marked in the list and under its title. Absent on every ordinary draft. */
  sample?: true
  /** The advocate's own details from My details, kept in this browser only; a never-written field takes them. */
  myDetails?: MyDetailsFill }

/** A change that could not be saved, written out so the advocate can copy it. */
export interface UnsavedChange {
  /** The field the change was made in. */
  label: string;
  /** The text the advocate typed, or a description of the value. */
  text: string;
}

const describePatch = (patch: MetaPatch): UnsavedChange => {
  const [field, value] = (Object.entries(patch) as [keyof MetaPatch, MetaPatch[keyof MetaPatch]][])[0] ?? [
    'orderNote',
    '',
  ];
  const label = FIELD_LABELS[field] ?? 'Your change';
  if (typeof value === 'string') return { label, text: value };
  if (typeof value === 'boolean') return { label, text: value ? label : `not ${label.toLowerCase()}` };
  return { label, text: `${label}: cleared` };
};

/** The account a write may still go to: a new sign-in or sign-out retires it. */
export interface Account {
  store: DraftStore;
  deviceId: DeviceId;
  generation: number;
}

export interface UseDraftsOptions {
  /** The signed-in account key (the session's sub), or null when signed out. */
  accountKey: string | null;
  /** The signed-in email, or null when signed out. */
  email: string | null;
  openStore(accountKey: string): Promise<DraftStore>;
  deviceIdFor(accountKey: string, storeIsEmpty: boolean): DeviceId;
  startSync: StartSync;
  now(): IsoDateTime;
  newId(): string;
  /** The one-button way in, when App has it: in redirect mode the Connect button may have to ask Google for Drive. */
  oneSignIn?: OneSignIn | null;
  /** True when Drive saving starts by itself as soon as the approved account's store is open (redirect mode with a grant). */
  autoConnectDrive?: boolean;
  /**
   * Writes the open draft's newest text (MatterWorkspace's own flush) and answers true only when it is stored.
   * Connect Google Drive asks this before leaving for Google; absent: nothing to flush.
   */
  flushOpenDraft?: () => Promise<boolean>;
  /**
   * Runs the open draft's dictation check before the page leaves for Google from Connect Google Drive: with dictation
   * waiting it asks in the page and answers true (the answer runs `go` after a save), otherwise false and the caller
   * runs `go` itself. `onNotSaved` shows the not-saved notice when a save fails after the answer.
   */
  guardLeave?: (go: () => void, onNotSaved: () => void) => boolean;
  /**
   * Asks the workspace's unsaved-edit question before Connect Google Drive leaves the page, as Sign out does: a
   * pending paragraph edit is saved, discarded or kept by the advocate's answer before `proceed` runs. `leaves`
   * says the open draft goes with the page, so an answer still on its way is asked about too.
   */
  askUnsaved?: (proceed: () => void, refuse: () => void, leaves?: boolean) => void;
  /**
   * The id and versions of the open draft as this tab's own last save stored them, or null when this tab has not
   * saved it. Read only after a flush that answered true.
   */
  ownSavedOpenDraft?: () => { id: string; versions: Record<string, number> } | null;
}

export interface DraftsApi {
  account: Account | null;
  drafts: DraftMeta[] | null;
  /** The stored drafts on this device that cannot be read; null when that could not be checked. */
  damaged: UnreadableDraft[] | null;
  /** Stops showing a damaged draft whose file the advocate has; false when it was not done. */
  keepDamaged(draft: UnreadableDraft): Promise<boolean>;
  /** Why the last read or write did not work, else null. */
  notice: string | null;
  /** A change that was not saved and is kept on screen so it can be copied, else null. */
  unsaved: UnsavedChange | null;
  sync: DraftsSyncSnapshot;
  /** True while Google Drive is being asked for the first time: drafts of other devices may still be on their way. */
  driveChecking: boolean;
  openId: string | null;
  open(id: string | null): void;
  retry(): void;
  reload(): Promise<void>;
  isOpen(store: DraftStore): boolean;
  /** Writes a new draft and answers its id once the list holds it; null when it was not written. */
  createDraft(input: NewDraftInput): Promise<string | null>;
  /** Writes the change; answers true once it is stored, false when it was not (the notice then says why). */
  updateMeta(id: string, patch: MetaPatch): Promise<boolean>;
  /**
   * Deletes the draft only if it still holds `seen` (the versions shown when the confirmation opened); without it,
   * the versions the list was read with. Resolves to 'moved' when the words on screen live in a copy: nothing was
   * deleted, and the copy is now open.
   */
  removeDraft(id: string, seen?: Record<string, number>): Promise<'moved' | undefined>;
  connectDrive(): void;
  syncNow(): void;
  /** A confirmed Disconnect at Google: the sync session stops and the line says this device only. */
  driveDisconnected(): void;
}

/** The records that cannot be read; null when the store fails, so that is never shown as none and the list still loads. */
const damagedOf = async (store: DraftStore): Promise<UnreadableDraft[] | null> => {
  if (typeof store.unreadable !== 'function') return [];
  try {
    return await store.unreadable();
  } catch {
    return null;
  }
};

/** True when the store holds this draft no more, or only its tombstone. A store that cannot be read says nothing. */
const isGone = async (store: DraftStore, id: string): Promise<boolean> => {
  try {
    const record = await store.get(id);
    return record === null || record.meta.deleted;
  } catch {
    return false;
  }
};

/** True when the account's store holds no record at all; a tombstone counts as a record. */
const storeIsEmpty = async (store: DraftStore): Promise<boolean> => {
  try {
    return (await store.all()).length === 0;
  } catch {
    // A store that cannot be read yet keeps the device id this browser already holds.
    return false;
  }
};

export const useDrafts = (o: UseDraftsOptions): DraftsApi => {
  const { accountKey, email, openStore, deviceIdFor, startSync, now, newId, oneSignIn } = o;
  const autoConnectDrive = o.autoConnectDrive === true;

  const [account, setAccount] = useState<Account | null>(null);
  const [drafts, setDrafts] = useState<DraftMeta[] | null>(null);
  const [damaged, setDamaged] = useState<UnreadableDraft[] | null>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<UnsavedChange | null>(null);
  /** The draft whose words `unsaved` holds, so a change to another draft does not take them away. */
  const unsavedOf = useRef<string | null>(null);
  const [sync, setSync] = useState<DraftsSyncSnapshot>(NOT_CONNECTED);
  const [openId, setOpenId] = useState<string | null>(null);
  // The first answer of Drive: not asked yet, being asked, or answered (well or badly).
  const [driveAsk, setDriveAsk] = useState<'none' | 'asking' | 'answered'>('none');
  const [attempt, setAttempt] = useState(0);

  const accountRef = useRef<Account | null>(null);
  const disconnectedRef = useRef(false);
  const syncRef = useRef<SyncSession | null>(null);
  const generationRef = useRef(0);
  // The account generation whose existing sync session already got automatic runs and a connect.
  const autoConnectedRef = useRef(0);
  // The metas the screen loaded: an edit is written against these versions, never
  // against a fresh read, so a change made elsewhere is never silently overwritten.
  const metasRef = useRef<DraftMeta[]>([]);
  // Read by connectDrive and by the open-account effect, so a later render of the app never restarts anything.
  const oneRef = useRef<OneSignIn | null>(oneSignIn ?? null);
  oneRef.current = oneSignIn ?? null;
  const autoConnectRef = useRef(o.autoConnectDrive === true);
  autoConnectRef.current = o.autoConnectDrive === true;
  const flushOpenRef = useRef(o.flushOpenDraft);
  flushOpenRef.current = o.flushOpenDraft;
  const guardLeaveRef = useRef(o.guardLeave);
  guardLeaveRef.current = o.guardLeave;
  const askUnsavedRef = useRef(o.askUnsaved);
  askUnsavedRef.current = o.askUnsaved;
  const ownSavedRef = useRef(o.ownSavedOpenDraft);
  ownSavedRef.current = o.ownSavedOpenDraft;
  const openIdRef = useRef<string | null>(openId);
  openIdRef.current = openId;
  // Date saves waiting per draft and field: only the latest value is written after the one in flight, so an
  // earlier send can never land last on a slow store.
  type DateSlot = { pending: { generation: number; patch: MetaPatch; resolve(ok: boolean): void } | null };
  const dateQueueRef = useRef<Map<string, DateSlot>>(new Map());

  const isOpen = useCallback((store: DraftStore): boolean => accountRef.current?.store === store, []);

  // Connect, and note when Drive has answered. A session of a retired account says nothing about the next one.
  const askDrive = useCallback((session: SyncSession): void => {
    const generation = generationRef.current;
    const answered = (): void => {
      if (generationRef.current === generation) setDriveAsk('answered');
    };
    setDriveAsk('asking');
    void Promise.resolve(session.connect()).then(answered, answered);
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    const current = accountRef.current;
    if (current === null) return;

    let rows: DraftMeta[];
    try {
      rows = await current.store.list();
    } catch {
      const found = await damagedOf(current.store);
      if (accountRef.current?.generation !== current.generation) return;
      setDamaged(found);
      setNotice(LIST_UNREADABLE);
      return;
    }
    if (accountRef.current?.generation !== current.generation) return;

    const found = await damagedOf(current.store);
    if (accountRef.current?.generation !== current.generation) return;

    metasRef.current = rows;
    setDrafts(rows);
    setDamaged(found);
    // A draft deleted on another device or in another tab is gone here too, and its client questions memo with it.
    if (accountKey !== null && found !== null && found.length === 0) {
      clearGoneClientQuestionsMemos(accountKey, new Set(rows.filter((row) => !row.deleted).map((row) => row.id)));
    }
    // A read that works clears its own failure line, and no other notice.
    setNotice((shown) => (shown === LIST_UNREADABLE ? null : shown));
  }, [accountKey]);

  const keepDamaged = useCallback(async (draft: UnreadableDraft): Promise<boolean> => {
    const current = accountRef.current;
    const store = current?.store;
    if (store?.markUnreadableKept === undefined) return false;
    try {
      // A key can come to hold another record: only the one whose file was saved stops being shown.
      const held = (await store.unreadable?.())?.find((one) => one.key === draft.key);
      // The advocate may have left this account while its store was read.
      if (accountRef.current?.generation !== current?.generation) return false;
      const same = held !== undefined && JSON.stringify(held.record) === JSON.stringify(draft.record);
      const done = same && (await store.markUnreadableKept(draft.key));
      await reload();
      return done;
    } catch {
      return false;
    }
  }, [reload]);

  // One store, device id and sync session per account. Closing this effect retires
  // all three. The deps are the account's key and email, not the session object, so a
  // renewed token for the same account changes nothing here.
  useEffect(() => {
    generationRef.current += 1;
    const generation = generationRef.current;

    setAccount(null);
    accountRef.current = null;
    metasRef.current = [];
    setDrafts(null);
    setDamaged([]);
    setOpenId(null);
    setNotice(null);
    setUnsaved(null);
    setSync(NOT_CONNECTED);
    setDriveAsk('none');
    disconnectedRef.current = false;
    for (const slot of dateQueueRef.current.values()) slot.pending?.resolve(false);
    dateQueueRef.current.clear();

    if (accountKey === null) return;

    let cancelled = false;
    const fresh = (): boolean => !cancelled && generationRef.current === generation;

    const onChange = (next: SyncSnapshot): void => {
      if (fresh()) setSync(next);
    };
    const onSynced = (): void => {
      tellOtherTabs(accountKey);
      void reload();
    };
    const onStorage = (event: StorageEvent): void => {
      if (cancelled || generationRef.current !== generation) return;
      if (event.key !== changedKeyOf(accountKey)) return;
      void reload();
    };
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);

    void (async () => {
      let store: DraftStore;
      try {
        store = await openStore(accountKey);
      } catch {
        if (fresh()) setNotice(STORE_UNAVAILABLE);
        return;
      }
      if (!fresh()) return;

      // The read is awaited before the account is installed: the advocate may leave this
      // account while it is pending, and the account that was left must never be installed.
      const empty = await storeIsEmpty(store);
      if (!fresh()) return;

      // A device id that cannot be stored must be reported, not left as a rejection: without
      // an id no save has a version to count, so the account is not installed.
      let deviceId: DeviceId;
      try {
        deviceId = deviceIdFor(accountKey, empty);
      } catch {
        if (fresh()) setNotice(STORE_UNAVAILABLE);
        return;
      }
      if (!fresh()) return;

      // Every successful write the app makes goes through this wrapper, so each one marks this account's own
      // sync session as having waiting changes. The sync session itself gets the raw store, so a run's own
      // writes never mark a change. A late write of a retired account never marks the next account's session.
      const autoDriveAtOpen = autoConnectRef.current;
      let startedSession: (SyncSession & { noteLocalChange?: () => void }) | null = null;
      const mark = (): void => {
        if (!autoConnectRef.current || disconnectedRef.current) return;
        if (accountRef.current?.generation !== generation) return;
        startedSession?.noteLocalChange?.();
      };
      const watchedStore: DraftStore = {
        list: () => store.list(),
        get: (id) => store.get(id),
        all: () => store.all(),
        // Bound here, so a store without the method keeps it absent.
        unreadable: store.unreadable?.bind(store),
        markUnreadableKept: store.markUnreadableKept?.bind(store),
        setAsideUnreadable: store.setAsideUnreadable?.bind(store),
        put: async (record) => {
          await store.put(record);
          mark();
          tellOtherTabs(accountKey);
        },
        replaceIf: async (id, expected, next) => {
          const written = await store.replaceIf(id, expected, next);
          if (written) {
            mark();
            tellOtherTabs(accountKey);
          }
          return written;
        },
        remove: async (id, expected, device, at) => {
          const written = await store.remove(id, expected, device, at);
          if (written) {
            mark();
            tellOtherTabs(accountKey);
          }
          return written;
        },
      };

      const opened: Account = { store: watchedStore, deviceId, generation };
      accountRef.current = opened;
      setAccount(opened);

      const startOptions: Parameters<StartSync>[0] & { autoDrive?: boolean } = {
        store,
        email: email ?? '',
        deviceId,
        onChange,
        onSynced,
        autoDrive: autoDriveAtOpen,
      };
      const started = startSync(startOptions);
      if (!fresh()) {
        started.stop();
        return;
      }
      startedSession = started as SyncSession & { noteLocalChange?: () => void };
      syncRef.current = started;
      setSync(started.snapshot());
      await reload();
      // One sign-in in redirect mode already holds the Drive grant: saving starts by itself once the account is
      // approved and its store is open, once for this opened account and only when driveGranted() is true.
      if (fresh() && autoConnectRef.current) {
        autoConnectedRef.current = generation;
        (started as SyncSession & { setAutoDrive?: () => void }).setAutoDrive?.();
        askDrive(started);
      }
    })();

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
      if (syncRef.current !== null) {
        syncRef.current.stop();
        syncRef.current = null;
      }
      accountRef.current = null;
    };
  }, [accountKey, email, attempt, openStore, deviceIdFor, startSync, reload, askDrive]);

  // Drive permission can come while the same account's store is already open (a device-only sign-in that then
  // obtains Drive): turn automatic runs on and connect the existing sync session without reopening the store.
  useEffect(() => {
    if (!autoConnectDrive) return;
    const current = accountRef.current;
    const started = syncRef.current as (SyncSession & { setAutoDrive?: () => void }) | null;
    if (current === null || started === null || disconnectedRef.current) return;
    started.setAutoDrive?.();
    if (autoConnectedRef.current === current.generation) return;
    autoConnectedRef.current = current.generation;
    askDrive(started);
  }, [autoConnectDrive, account, askDrive]);

  const retry = useCallback((): void => {
    setNotice(null);
    // Opening the store again is the only way back from a store that failed to open. A store that is
    // already open keeps its account and any open draft; only the list is read again.
    if (accountRef.current === null) setAttempt((count) => count + 1);
    void reload();
  }, [reload]);

  // A new draft starts with the screen-only defaults of its type saved as its own answers, so a later print, gate
  // or request reads the draft and not the definition. A draft started from a copy keeps the answers it already
  // holds, and an old draft, created before this rule, holds no such answer.
  const withSavedScreenDefaults = (body: Record<string, unknown>, docType: DocTypeId | undefined): Record<string, unknown> => {
    if (docType === undefined) return body;
    const definition = definitionFor(docType);
    if (definition === null) return body;
    const defaults = definition.questions.filter((question) => question.screenDefault !== undefined);
    if (defaults.length === 0) return body;
    const held = body.docAnswers;
    const answers: Record<string, unknown> = held !== null && typeof held === 'object' && !Array.isArray(held)
      ? { ...(held as Record<string, unknown>) } : {};
    let changed = false;
    for (const question of defaults) {
      if (answers[question.key] !== undefined) continue;
      answers[question.key] = question.screenDefault;
      changed = true;
    }
    if (!changed) return body;
    // A new draft stored as an empty body has no kind yet; the saved answer makes it a matter so it reads back.
    const base = body.kind === undefined
      ? { ...emptyMatter(), ...(docType === undefined ? {} : { docTypeId: docType }), ...body }
      : body;
    return { ...base, docAnswers: answers };
  };

  const createDraft = useCallback(
    async (input: NewDraftInput): Promise<string | null> => {
      const current = accountRef.current;
      if (current === null) return null;

      const at = now();
      // A named paper in the page values is the paper the draft is set on as well: decision 8 of pageFormat.ts.
      const pagePaper = input.pageSettings === undefined ? undefined : effectivePageValues(input.pageSettings).paper;
      const paperSize: PaperSize = pagePaper !== undefined && pagePaper.size !== 'custom'
        ? pagePaper.size
        : input.paperSize;
      const meta: DraftMeta = {
        id: newId(),
        title: input.title,
        status: 'in_progress',
        dueDate: null,
        urgent: false,
        nextDate: null,
        orderNote: '',
        paperSize,
        // Only when the form asked for a type: a draft made without one is stored exactly as version 1 stored it.
        ...(input.docType === undefined ? {} : { docType: input.docType }),
        createdAt: at,
        updatedAt: at,
        versions: { [current.deviceId]: 1 },
        revision: 1,
        deleted: false,
        // A new writ petition numbers its grounds in roman numerals; a draft made before that rule carries no key and
        // keeps its letters. A stay or another paper sets no key. Kept beside the body so the draft's own empty body
        // stays empty until it holds typed words.
        ...(input.docType === undefined || input.docType === 'petition' ? { groundsNumbering: 'roman' as const } : {}),
        // A general application begun with this version names its sides Applicant and Opposite party; a draft begun
        // before that rule carries no mark and keeps Petitioner and Respondent.
        ...(isGeneralApplicationDocType(input.docType) ? { applicationSides: 'applicant' as const } : {}),
        ...(input.sample === true || isSampleMatter(input.startBody) ? { sample: true as const } : {}),
        ...(input.sample !== true && isSampleMatter(input.startBody) ? { sampleCopy: true as const } : {}),
      };

      try {
        // A new draft has no earlier version, so put is the only writer it needs.
        // A draft made in Hindi holds its language and numerals from its first save: no other device and no later change
        // of the settings decides them. An English draft is stored exactly as version 1 stored it, unless it starts
        // with a copy of a set's page values: that copy is written into the body beside the rest of the matter.
        // A starting body is copied, never changed. Its own type, template, language, numerals and page values are
        // dropped: the form decides them, so the rule of the new type wins.
        let body: Record<string, unknown>;
        // A new writ petition (no type chosen is the version 1 petition) numbers its grounds in roman numerals; a
        // draft made before that rule carries no key and keeps its letters. A stay or another paper sets no key.
        const romanGrounds = input.docType === undefined || input.docType === 'petition';
        const applicantSides = isGeneralApplicationDocType(input.docType);
        if (input.startBody === undefined) {
          // Anything beyond the layout mark starts from a complete empty matter, so the saved body always parses.
          const withSettings: Record<string, unknown> | null = input.draftLanguage !== 'hi'
            && input.pageSettings === undefined && input.templateId === undefined && input.myDetails === undefined
            ? null
            : { ...emptyMatter(),
              ...(input.docType === undefined ? {} : { docTypeId: input.docType }),
              ...(input.templateId === undefined ? {} : { templateId: input.templateId }),
              ...(applicantSides ? { applicationSides: 'applicant' } : {}),
              ...(input.draftLanguage !== 'hi' ? {} : { draftLanguage: 'hi', draftNumerals: input.draftNumerals ?? 'latin' }) };
          body = withSettings === null ? {}
            : input.pageSettings === undefined ? withSettings
              : withDraftPageSettings(withSettings as unknown as MatterBodyV1, input.pageSettings) as unknown as Record<string, unknown>;
        } else {
          const copy = structuredClone(input.startBody) as unknown as Record<string, unknown>;
          delete copy.docTypeId;
          delete copy.templateId;
          delete copy.draftLanguage;
          delete copy.draftNumerals;
          delete copy.groundsNumbering;
          delete copy.applicationSides;
          // A paper made from the sample is a sample in every respect: its row and body both carry the mark, so it
          // is never synced, filed, listed in due, tracker or calendar, and prints the sample line on every page.
          delete copy[DRAFT_PAGE_SETTINGS_KEY];
          if (input.docType !== undefined) copy.docTypeId = input.docType;
          if (input.templateId !== undefined) copy.templateId = input.templateId;
          if (applicantSides) copy.applicationSides = 'applicant';
          if (input.draftLanguage === 'hi') {
            copy.draftLanguage = 'hi';
            copy.draftNumerals = input.draftNumerals ?? 'latin';
          }
          // The flag is written beside typed words only, never on an empty body on its own.
          if (romanGrounds && bodyHasTypedWords(copy)) copy.groundsNumbering = 'roman';
          body = input.pageSettings === undefined ? copy
            : withDraftPageSettings(copy as unknown as MatterBodyV1, input.pageSettings) as unknown as Record<string, unknown>;
        }
        if (input.myDetails !== undefined) {
          body = withMyDetails(body as unknown as MatterBodyV1, input.myDetails) as unknown as Record<string, unknown>;
        }
        // A body that holds anything at all is a complete matter: no field is written into an empty object.
        if (Object.keys(body).length > 0 && body.kind === undefined) body = { ...emptyMatter(), ...body };
        // Every draft created now carries the mark of the new paper layout; an old draft has no mark.
        body.paperLayout = NEW_PAPER_LAYOUT;
        // A copied or case-starting body keeps the answers it already holds; only a fresh draft takes the defaults.
        if (input.startBody === undefined) body = withSavedScreenDefaults(body, input.docType);
        await current.store.put({ schemaVersion: 1, meta, body });
      } catch {
        if (accountRef.current?.generation === current.generation) setNotice(NEW_DRAFT_LOST);
        return null;
      }
      if (accountRef.current?.generation !== current.generation) return null;
      await reload();
      return accountRef.current?.generation === current.generation ? meta.id : null;
    },
    [now, newId, reload],
  );

  const writeMeta = useCallback(
    async (current: Account, id: string, patch: MetaPatch): Promise<boolean> => {
      // Words kept for copying go only when their own field of the same draft is written again.
      const { label } = describePatch(patch);
      const settle = (): void => setUnsaved((kept) => (kept?.label === label && unsavedOf.current === id ? null : kept));
      // The note is typed words: when it cannot be stored, the box goes back to the old one, so it is kept here.
      const keepNote = (): void => {
        if (!patch.orderNote) return;
        unsavedOf.current = id;
        setUnsaved(describePatch(patch));
      };
      settle();
      if (badDate(patch.dueDate) || badDate(patch.nextDate)) {
        // The old value stays stored; the screen says what a real date looks like.
        setNotice(INVALID_DATE);
        return false;
      }

      // The versions the row in the list was loaded with; the first try writes
      // against those, so a stale row is refused rather than trusted.
      const loadedVersions = metasRef.current.find((meta) => meta.id === id)?.versions;

      for (let tries = 0; tries < MAX_WRITE_ATTEMPTS; tries += 1) {
        try {
          const loaded: DraftRecord | null = await current.store.get(id);
          if (accountRef.current?.generation !== current.generation) return false;

          // The draft this tab still shows is gone or deleted: the change is never reported
          // as saved. The list is refreshed and the typed text stays on screen to be copied.
          if (loaded === null || loaded.meta.deleted) {
            await reload();
            if (accountRef.current?.generation !== current.generation) return false;
            unsavedOf.current = id;
            setUnsaved(describePatch(patch));
            setNotice(DRAFT_DELETED_ELSEWHERE);
            return false;
          }

          // A sample is not for filing: a write that would mark it Filed is refused and stores nothing.
          if ((isSampleMatter(loaded.meta) || isSampleMatter(loaded.body)) && patch.status === 'filed') return false;

          const next: DraftRecord = {
            ...loaded,
            meta: bumpVersion({ ...loaded.meta, ...patch }, current.deviceId, now()),
          };
          const expected =
            tries === 0 && loadedVersions !== undefined ? { ...loadedVersions } : { ...loaded.meta.versions };

          const written = await current.store.replaceIf(id, expected, next);
          if (accountRef.current?.generation !== current.generation) return false;
          if (written) {
            setNotice(null);
            settle();
            await reload();
            return true;
          }
          // Someone else saved first: read the fresh record and apply the same change to it.
        } catch {
          if (accountRef.current?.generation === current.generation) {
            setNotice(CHANGE_NOT_SAVED);
            keepNote();
          }
          return false;
        }
      }

      setNotice(CHANGE_NOT_SAVED);
      keepNote();
      return false;
    },
    [now, reload],
  );

  // Bound to the account this hook handed its callers: a change queued for a closed account is refused and never
  // reaches the next account's store, draft or screen.
  const updateMeta = useCallback(
    (id: string, patch: MetaPatch): Promise<boolean> => {
      // The render may not carry the account yet: the ref holds the open one. A rendered account that is no longer
      // the open one is a stale caller, and its change is refused.
      const current = account ?? accountRef.current;
      if (current === null) return Promise.resolve(false);
      if (account !== null && accountRef.current?.generation !== account.generation) return Promise.resolve(false);
      const isDate = 'dueDate' in patch || 'nextDate' in patch;
      if (!isDate) return writeMeta(current, id, patch);

      const field = ['dueDate' in patch ? 'due' : '', 'nextDate' in patch ? 'next' : '']
        .filter((part) => part !== '').join('+');
      const key = `${id}:${field}`;
      const generation = current.generation;
      const slots = dateQueueRef.current;
      const running = slots.get(key);

      if (running !== undefined) {
        // A write for this draft and field is in flight: keep only this latest patch and answer the replaced
        // wait true, because a newer value will be written after the write in flight.
        running.pending?.resolve(true);
        return new Promise<boolean>((resolve) => {
          running.pending = { generation, patch, resolve };
        });
      }

      const slot: DateSlot = { pending: null };
      slots.set(key, slot);
      return new Promise<boolean>((resolve) => {
        const run = async (entryPatch: MetaPatch, entryResolve: (ok: boolean) => void): Promise<void> => {
          const owner = accountRef.current;
          const ok = owner !== null && owner.generation === generation
            ? await writeMeta(owner, id, entryPatch)
            : false;
          entryResolve(ok);
          const next = slot.pending;
          if (next === null) {
            if (slots.get(key) === slot) slots.delete(key);
            return;
          }
          slot.pending = null;
          if (next.generation !== generationRef.current || accountRef.current === null) {
            next.resolve(false);
            if (slots.get(key) === slot) slots.delete(key);
            return;
          }
          void run(next.patch, next.resolve);
        };
        void run(patch, resolve);
      });
    },
    [account, writeMeta],
  );

  const removeDraft = useCallback(
    async (id: string, seenAtOpen?: Record<string, number>): Promise<'moved' | undefined> => {
      const current = accountRef.current;
      if (current === null) return undefined;

      // The open draft is written first, so the words typed a moment ago are in the store. This tab's own last save
      // is then what the delete is checked against, because the list still holds the versions from before it. The
      // store refuses the tombstone when anyone else saved since: a tab of this browser (same device id) or another
      // device. A flush that fails keeps the versions the list was read with.
      let own: Record<string, number> | undefined;
      if (openIdRef.current === id) {
        let saved: boolean;
        try {
          const flush = flushOpenRef.current;
          saved = flush === undefined ? true : (await flush()) === true;
        } catch {
          saved = false;
        }
        if (accountRef.current?.generation !== current.generation) return undefined;
        const mine = saved ? (ownSavedRef.current?.() ?? null) : null;
        if (mine !== null && mine.id === id) own = { ...mine.versions };
        if (mine !== null && mine.id !== id && openIdRef.current === id && await isGone(current.store, id)
          && !await isGone(current.store, mine.id)) {
          // Another tab deleted this draft and the words typed since stand in a copy. Deleting the old one again would
          // look like a delete of what is on screen, so the copy is opened under its own name and the question is asked anew.
          if (accountRef.current?.generation !== current.generation || openIdRef.current !== id) return undefined;
          setOpenId(mine.id);
          await reload();
          if (accountRef.current?.generation !== current.generation) return undefined;
          setNotice(DRAFT_CHANGED);
          return 'moved';
        }
      }

      // The versions the advocate saw. The store writes the tombstone only when the
      // record still holds them, so a save made elsewhere is never deleted unseen.
      const listed = seenAtOpen ?? metasRef.current.find((meta) => meta.id === id)?.versions;
      // This tab's own save counts only while it is at least as new as the list. After a refusal the list holds the
      // newer version the advocate was shown, so the next press is checked against that one and goes through.
      const ownIsNewest = own !== undefined
        && Object.entries(listed ?? {}).every(([device, count]) => (own?.[device] ?? 0) >= count);
      const seen = ownIsNewest ? own : listed;
      let expected: Record<string, number>;
      if (seen !== undefined) {
        expected = { ...seen };
      } else {
        try {
          const loaded = await current.store.get(id);
          if (accountRef.current?.generation !== current.generation) return undefined;
          if (loaded === null) {
            setOpenId((open) => (open === id ? null : open));
            await reload();
            return undefined;
          }
          expected = { ...loaded.meta.versions };
        } catch {
          if (accountRef.current?.generation === current.generation) setNotice(DELETE_FAILED);
          return undefined;
        }
      }

      if (seenAtOpen !== undefined) {
        // A draft deleted elsewhere while the confirmation stood is not this confirmation's to finish: the advocate
        // is told and asked anew, as for one changed since.
        let held: DraftRecord | null;
        try {
          held = await current.store.get(id);
        } catch {
          if (accountRef.current?.generation === current.generation) setNotice(DELETE_FAILED);
          return undefined;
        }
        if (accountRef.current?.generation !== current.generation) return undefined;
        if (held === null || held.meta.deleted) {
          await reload();
          if (accountRef.current?.generation !== current.generation) return undefined;
          setNotice(DRAFT_CHANGED);
          return undefined;
        }
      }

      let written: boolean;
      try {
        written = await current.store.remove(id, expected, current.deviceId, now());
      } catch {
        if (accountRef.current?.generation === current.generation) setNotice(DELETE_FAILED);
        return undefined;
      }
      if (accountRef.current?.generation !== current.generation) return undefined;

      if (!written) {
        // The draft changed after the confirmation opened (or the list was read): show the newer one and ask again.
        await reload();
        if (accountRef.current?.generation !== current.generation) return undefined;
        setNotice(DRAFT_CHANGED);
        return undefined;
      }

      setOpenId((open) => (open === id ? null : open));
      setNotice(null);
      // The deleted draft's client questions memo goes with it, so it cannot return if the draft is restored.
      if (accountKey !== null) clearClientQuestionsMemo(accountKey, id);
      await reload();
      return undefined;
    },
    [accountKey, now, reload],
  );

  const connectDrive = useCallback((): void => {
    const one = oneRef.current;
    // One sign-in in redirect mode without the Drive grant cannot open a token pop-up: the page leaves for Google
    // instead. The open draft is checked to be in its store first, so leaving loses no typed text; a store that
    // cannot answer keeps the page here and says so.
    // The same when Google answered that the permission is missing, though the sign-in still holds a grant.
    const refused = (syncRef.current?.snapshot() as { needsPermission?: boolean } | undefined)?.needsPermission === true;
    if (one !== null && one.mode() === 'redirect' && (!one.driveGranted() || refused)) {
      const current = accountRef.current;
      const id = openIdRef.current;
      if (current === null || id === null) {
        one.begin({ drive: true });
        return;
      }
      const generation = current.generation;
      const notSaved = (): void => {
        if (accountRef.current?.generation === generation) setNotice(OPEN_DRAFT_NOT_SAVED);
      };
      const leave = (): void => {
        void (async () => {
          // The open draft's own flush writes its newest text before the page leaves for Google. Only a clear true
          // lets the page go; false or a rejection keeps it here and says the draft could not be saved.
          let saved: boolean;
          try {
            const flush = flushOpenRef.current;
            saved = flush === undefined ? true : (await flush()) === true;
          } catch {
            saved = false;
          }
          if (accountRef.current?.generation !== generation) return;
          if (!saved) {
            setNotice(OPEN_DRAFT_NOT_SAVED);
            return;
          }
          // Dictation started while the save was pending stops and asks again before the page goes, as Sign in again
          // does. Its answer runs this whole leave again: the draft is saved once more before the page goes.
          const guardLeave = guardLeaveRef.current;
          if (guardLeave !== undefined && guardLeave(leave, notSaved)) return;
          one.begin({ drive: true });
        })();
      };
      // Unfinished edits ask first, as Sign out does; then dictation still waiting asks in the page before anything
      // is flushed or Google is asked for the grant. The page leaves with the open draft, so a section answer still
      // on its way is asked about too (`leaves`).
      const ask = askUnsavedRef.current;
      const guarded = (): void => {
        const guardLeave = guardLeaveRef.current;
        if (guardLeave === undefined || !guardLeave(leave, notSaved)) leave();
      };
      if (ask === undefined) guarded(); else ask(guarded, () => undefined, true);
      return;
    }
    if (syncRef.current !== null) askDrive(syncRef.current);
  }, [askDrive]);

  const runSyncNow = useCallback((): void => {
    void syncRef.current?.syncNow();
  }, []);

  const driveDisconnected = useCallback((): void => {
    disconnectedRef.current = true;
    const current = syncRef.current;
    if (current !== null) {
      current.stop();
      syncRef.current = null;
    }
    setSync(NOT_CONNECTED);
    setDriveAsk('answered');
  }, []);

  return {
    account,
    drafts,
    damaged,
    keepDamaged,
    notice,
    unsaved,
    sync,
    // A first run tried again later (nothing synced yet) counts too.
    driveChecking: driveAsk === 'asking'
      || (driveAsk === 'none' && autoConnectDrive && account !== null)
      || (sync.state === 'syncing' && sync.lastSyncedAt === null),
    openId,
    open: setOpenId,
    retry,
    reload,
    isOpen,
    createDraft,
    updateMeta,
    removeDraft,
    connectDrive,
    syncNow: runSyncNow,
    driveDisconnected,
  };
};
