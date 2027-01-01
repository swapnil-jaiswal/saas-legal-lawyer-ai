// The signed-in workspace: drafts list, due list, backup and Drive sync for one
// Google account. The account's store, device id and sync session live in
// useDrafts; this file is the frame around them.
import { clearFactDetailCache } from '@arzi/core/factDetails';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { DraftMeta, DraftRecord, DraftStatus, DeviceId, IsoDate, IsoDateTime, UsageSnapshot } from '@arzi/core/types';
import type { NextStep } from '@arzi/core/nextStep';
import type { CourtTemplate } from '@arzi/core/template';
import { mergeDrafts } from '@arzi/core/drafts';
import { badStoredDate, checkBackupPayload, decryptBackup, encryptBackup, DAMAGED_FILE, looksLikeArziBackup } from '@arzi/core/backup';
import { translate } from '@arzi/core/i18n';
import type { PageSetLibrary } from '@arzi/core/pageFormat';
import type { DictationStatus } from '@arzi/core/apiDictation';
import { loadCatalogue, resolveTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID, DELHI_HC_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import type { CourtTemplateId } from '@arzi/core/templateData';
import { defaultPageSetFor, draftSettingsFromSet, setOwnPageValue } from '@arzi/core/pageSets';
import type { TrackerFilter, UiLang } from '@arzi/core/signaturesNext';
import { trackerOptions, trackerRows, weekView } from '@arzi/core/tracker';
import { readNewPapersSetting, readReadyPapersSetting, readTryPapersSetting } from '../features/vakalatnama/vakalatnamaSetting';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { DocTypeId } from '@arzi/core/doctype';
import type { MatterBodyV1, PartyRole } from '@arzi/core/matter';
import { parseMatterBody } from '@arzi/core/matterOps';
import { buildSampleBody, isSampleDraft, isSampleMatter } from '@arzi/core/sampleCase';
import { carryOffers } from '@arzi/core/newPaper';
import { OFFER_KEYS } from '@arzi/core/newPaperTypes';
import type { CarryOffer } from '@arzi/core/newPaperTypes';
import { realParties } from '@arzi/core/hiddenWords';
import type { CarryChoice, CarryListProps, NewDraftCarry, PaperForm } from '../contractNewPaper';
import type { CaseRegisterDeps, CaseStore } from '../contractCaseRegister';
import type { HostPaper } from './caseHost/contract';
import { useCaseHost } from './caseHost/useCaseHost';
import { useStartTakes } from './caseHost/useStartTakes';
import { restoreCases } from './restoreCases';
import { startPaper } from './startPaper';
import type {
  DraftStore, UnreadableDraft,
  GoogleAuth,
  GoogleSession,
  RelayClient,
  RequestPersistentStorage,
  StartSync,
} from '../contract';
import { SignInScreen } from '../auth/SignInScreen';
import { AppLayout } from '../ui/AppLayout';
import { SyncStatus } from '../ui/SyncStatus';
import { UsageMeter } from '../ui/UsageMeter';
import { AnnouncementLine } from '../ui/AnnouncementLine';
import { useWide } from '../ui/useWide';
import { safeStorage } from '../auth/safeStorage';
import { createLastStageStore } from '../storage/lastStages';
import { isDictationUrl, secondsLeftFromDictationAnswer } from './dictationSeconds';
import { clearStoredWords, trackPersonalWordsAccount } from '../features/dictation/personalWords';
import { clearAllClientQuestionsMemos } from '../features/clientQuestions/clientQuestionsMemo';
import { BackupPanel } from '../features/backup/BackupPanel';
import { DisconnectDrive } from '../features/settings/DisconnectDrive';
import { SignInAgainBar } from '../components/SignInAgainBar';
import type { OneSignIn, OneSignInScreenProps } from '../contractAuth';
import { DamagedAccountProvider, DamagedDrafts, trackDamagedAccount } from '../features/drafts/DamagedDrafts';
import { DraftsSearch } from '../features/drafts/DraftsSearch';
import { DueList } from '../features/drafts/DueList';
import { useDueDatesPending } from '../features/drafts/dueDatesPending';
import { NewDraftForm } from '../features/drafts/NewDraftForm';
import { useDraftPanelOpen } from '../features/drafts/draftPanel';
import { TrackerFilters } from '../features/drafts/TrackerFilters';
import { TrackerTable } from '../features/drafts/TrackerTable';
import { WeekView } from '../features/drafts/WeekView';
import { CalendarFilePanel } from '../features/calendar/CalendarFilePanel';
import { calendarCasesOf, calendarItemsOf } from '../features/calendar/draftsCalendar';
import { LanguageSettings } from '../features/settings/LanguageSettings';
import { TrySwitchNotice } from '../features/settings/TrySwitchNotice';
import { DefectChecksSettings } from '../features/settings/DefectChecksSettings';
import { getDefectSettings, saveDefectSettings } from '../lib/defectSettingsStore';
import { ReportOrderSettings } from '../features/settings/ReportOrderSettings';
import { MyDetailsSettings } from '../features/settings/MyDetailsSettings';
import { clearMyDetails, trackMyDetailsAccount } from '../features/settings/myDetails';
import { hasMyDetails, loadMyDetails } from '../features/settings/myDetails';
import { readReportOrder, writeReportOrder } from '../features/settings/reportOrderStore';
import { AnnexureRuleSettings } from '../features/export/AnnexureRuleSettings';
import { UnconfirmedLayoutList } from '../features/export/UnconfirmedLayoutList';
import { PageSetsSettings } from '../features/pages/PageSetsSettings';
import { createUiLanguageStore, applyDocumentLang } from '../lib/uiLanguage';
import { createPageSetStore } from '../lib/pageSetStore';
import { UiLangProvider, showInLang, useT } from '../i18n/language';
import type { DocTypeChoice, T } from '../contractNext';
import { UI_LANG_STORAGE_KEY } from '../contractNext';
import { PAGE_SETS_STORAGE_KEY } from '../contractPages';
import { requestPersistentStorage } from '../storage/persist';
import type { PersistState } from '../contract';

import { restoreBackup } from './restoreBackup';
import { NEW_DRAFT_LOST, useDrafts } from './useDrafts';
import { shownVersions } from './useMatterAutosave';
import { useNewVersion } from './useNewVersion';
import { SYNC_FAILED } from './syncSession';
import type { Account, NewDraftInput } from './useDrafts';
import { useLocalDay } from './useLocalDay';
import { useAnnexureRuleLibrary } from './useAnnexureWarnings';
import { browserApprovalStore } from './approval';
import type { ApprovalStore } from './approval';
import { MatterWorkspace, type OwnSavedVersions } from './MatterWorkspace';
import { papersSwitchFromMe, papersSwitchOn } from './papersSwitch';
import type { KnownPapersSwitch } from '../contractReferencePapers';
import { ADDRESS_TABS, stageOfTab, type Stage } from './stages';
import { ContinueCard, continueCardButtonStyle } from '../features/drafts/ContinueCard';
import { useNavHistory } from './navHistory';
import type { NavHistoryHandle } from './navHistory';
import type { UnsavedGuardHandle } from './unsavedEdits';
import { shownControl } from './unsavedEdits';
import { forgetWaitingImport } from './useImport';
import { forgetPastedImport } from '../features/matter/ImportPanel';
import type { NavPlace } from './navHistory';
import { announce } from '../ui/announce';
import type { DictationDraftGuard } from '../features/dictation/BoxDictation';
import { CreditsView } from '../features/authorities/CreditsView';
import { anyDraftHoldsIkData } from '../features/authorities/ikCreditHold';
import { useHindiSound } from './useHindiSound';
import { createHindiSoundStore } from '../lib/hindiSoundStore';
import { useHindiShusha } from './useHindiShusha';
import { createHindiShushaStore } from '../lib/hindiShushaStore';
import { reconcileHindiModes } from '../lib/hindiModes';
import { HINDI_SOUND_STORAGE_KEY } from '../contractHindiSound';
import { HINDI_SHUSHA_STORAGE_KEY } from '../contractHindiShusha';
import { parseAllowanceView, REQUEST_MORE_PATH } from '@arzi/core/limits';
import type { AllowanceView, LimitKind, LimitStop } from '@arzi/core/limits';
import { AllowanceBanner } from './AllowanceBanner';
import type { AllowanceRequest, AllowanceState } from './AllowanceBanner';
import { LOOKUP_WAIT_MS, subscribeLimitStops, subscribeSectionSuccess } from './useDrafting';
import { askMoreRequest } from './moreRequestWait';
import { subscribeAutosaveLost, subscribeAutosaveSaved } from './useMatterAutosave';
import './global.css';

// What the workspace needs from the app's own wiring: the template data and the one way out
// (relay base URL, token, fetch). main.tsx builds it with the real pieces; a test builds it with
// fakes. Without it the drafts list stays a list.
export interface AppWorkspace {
  templates: readonly CourtTemplate[];
  relayBaseUrl: string;
  getIdToken(): string | null;
  fetchImpl: typeof fetch;
}

export interface AppProps {
  auth: GoogleAuth;
  relay: RelayClient;
  openStore(accountKey: string): Promise<DraftStore>;
  deviceIdFor(accountKey: string, storeIsEmpty: boolean): DeviceId;
  startSync: StartSync;
  clientId: string;
  today(): IsoDate;
  now(): IsoDateTime;
  newId(): string;
  // The wiring piece passes requestPersistentStorage; the default keeps App usable on its own.
  requestPersistence?: RequestPersistentStorage;
  // The approval flags on this device; the default keeps them in this browser's localStorage.
  approval?: ApprovalStore;
  // The workspace wiring; absent until main.tsx supplies it.
  workspace?: AppWorkspace;
  // The case register; absent while its switch is off, and then nothing of it is drawn, opened, synced or written.
  caseRegister?: CaseRegisterDeps;
}

type View = 'due' | 'drafts' | 'backup' | 'settings' | 'credits';

// The catalogue keys of the navigation, in the order the tabs are shown.
const NAV: { id: View; labelKey: string }[] = [
  { id: 'due', labelKey: 'nav.due' },
  { id: 'drafts', labelKey: 'nav.drafts' },
  { id: 'backup', labelKey: 'nav.backup' },
  { id: 'settings', labelKey: 'nav.settings' },
];

// Every view the address may name, and every tab of an open draft, in the order they are shown.
const VIEW_IDS: readonly View[] = ['due', 'drafts', 'backup', 'settings', 'credits'];
// The phone frame of the app (layout.css): below 640 px.
const PHONE_QUERY = '(max-width: 639.98px)';
const STAGE_LABEL_KEYS: Record<Stage, string> = {
  brief: 'stagesix_header.stage.brief',
  draft: 'stagesix_header.stage.draft',
  authorities: 'stagesix_header.stage.authorities',
  check: 'stagesix_header.stage.check',
};

// The name of a view, in the interface language: the page title and the announcer say it, never a draft's name.
const viewLabelKey = (view: View): string => NAV.find((item) => item.id === view)?.labelKey
  ?? (view === 'credits' ? 's2cite.ik.credits_heading' : 'nav.due');

// The three ways the drafts view shows the same drafts: the version 1 list, the tracker table and the week.
type DraftView = 'list' | 'tracker' | 'week';

const DRAFT_VIEWS: { id: DraftView; labelKey: string }[] = [
  { id: 'list', labelKey: 'drafts.view.list' },
  { id: 'tracker', labelKey: 'drafts.view.tracker' },
  { id: 'week', labelKey: 'drafts.view.week' },
];

// The switch is a row of buttons that wraps at 375 px; each is 44 px tall on a laptop and 48 px on a phone
// (--tap-target) so a thumb can hit it.
const viewSwitchStyle = { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px', maxWidth: '100%' } as const;
const viewButtonStyle = { minHeight: 'var(--tap-target, 44px)', padding: '6px 12px', fontSize: '0.9375rem', cursor: 'pointer' } as const;
// Item 8: the pressed view looks the same everywhere: 600 weight, --accent border and --tint fill from the shared
// pressed rule, no underline. The buttons stay separate so a wrapped label at 375 px never breaks a joined group.
const pressedButtonStyle = { ...viewButtonStyle, fontWeight: 600 } as const;

// Item 8: "+ New draft" beside the Drafts heading is the same outline button Due carries: it shares the Due button's
// style and its class rather than a copy, so the two never drift apart.

// The question that confirms the delete keeps its own row inside the "Draft actions" menu of the workspace header.
const deleteRowStyle = { marginTop: 8 } as const;

// Opening another draft while Dictate is recording or holds text not yet put in the draft: the same in-page
// choice the workspace's Close shows, in the same words.
const dictationLeaveWords: Record<UiLang, { text: string; goBack: string; closeAnyway: string }> = {
  en: {
    text: 'Dictated text has not been put in the draft.',
    goBack: 'Go back',
    closeAnyway: 'Close anyway',
  },
  hi: {
    text: 'बोलकर लिखा पाठ मसौदे में नहीं डाला गया है।',
    goBack: 'वापस जाएँ',
    closeAnyway: 'फिर भी बंद करें',
  },
};
const signOutAnywayWords: Record<UiLang, string> = {
  en: 'Sign out anyway',
  hi: 'फिर भी साइन आउट करें',
};
// The draft open for editing could not be read. The same English line as the catalogue's workspace.load_failed, so Hindi shows.
const OPEN_DRAFT_UNREADABLE = 'This draft could not be read. Try again.';
// The open draft's record is gone (deleted here or elsewhere). It gets its own line through the catalogue's
// workspace.draft_missing, so English and Hindi both read plainly; a failed read keeps the line above.
const OPEN_DRAFT_MISSING = 'This draft is no longer here.';
// The title of a draft as a backup note quotes it: the advocate's own words in quotes, or the catalogued line for
// a draft with no name. The joining word comes from the catalogue too.
const namedDraftTitles = (titles: readonly string[], t: T): string => {
  const named = titles.map((title) => (title.trim() === '' ? t('backup.draft_without_title') : `"${title.trim()}"`));
  return (named.length === 0 ? [t('backup.draft_without_title')] : named).join(t('backup.titles_and'));
};
// The sentence for a lost change: a draft with no title gets its own line rather than "the draft a draft with no name".
const lostChangeWords = (title: string, t: T): string => {
  const trimmed = title.trim();
  return trimmed === ''
    ? t('frame.last_change_lost_no_title')
    : t('frame.last_change_lost', { title: `"${trimmed}"` });
};

// A change lost after its draft closed, kept per account in memory so a sign-out does not hide it from the same
// account's next sign-in in this tab. Only the draft id and title are held here, never a word of the draft.
interface LostChange {
  draftId: string;
  title: string;
}
type LostChanges = Record<string, LostChange[]>;

const addLostChange = (all: LostChanges, sub: string, change: LostChange): LostChanges => {
  const list = all[sub] ?? [];
  if (list.some((entry) => entry.draftId === change.draftId)) {
    return { ...all, [sub]: list.map((entry) => (entry.draftId === change.draftId ? change : entry)) };
  }
  return { ...all, [sub]: [...list, change] };
};

const clearLostChange = (all: LostChanges, sub: string, draftId: string): LostChanges => {
  const list = all[sub];
  if (list === undefined || !list.some((entry) => entry.draftId === draftId)) return all;
  const left = list.filter((entry) => entry.draftId !== draftId);
  if (left.length > 0) return { ...all, [sub]: left };
  const rest = { ...all };
  delete rest[sub];
  return rest;
};
const dictationNoticeStyle = { margin: '0 0 12px', color: 'var(--danger)', overflowWrap: 'anywhere' } as const;
const dictationBarStyle = { display: 'flex', flexWrap: 'wrap', gap: 8 } as const;

// The definitions a new draft may be started as, in picker order: petition first, as version 1 could only make one.
// A paper on trial is offered only where the switch for the new papers is on or its id is named by VITE_READY_PAPERS;
// a draft of it opens either way.
const NEW_PAPERS_ON = readNewPapersSetting().enabled;
const READY_PAPERS = readReadyPapersSetting().enabled;
const TRY_PAPERS = readTryPapersSetting().enabled;
const DOC_TYPE_CHOICES: DocTypeChoice[] = ALL_DEFINITIONS.filter(
  (one) => one.trial !== true || NEW_PAPERS_ON || READY_PAPERS.has(one.id) || TRY_PAPERS.has(one.id),
).map((definition) => ({
  id: definition.id,
  title: definition.title,
  confirmed: definition.confirmed,
  family: definition.family,
}));

// F1: the party roles the chosen document type names, in its order, then "other person".
const rolesForDocType = (docType: DocTypeId | undefined): readonly PartyRole[] => {
  const id = docType ?? DOC_TYPE_CHOICES[0]?.id;
  const definition = ALL_DEFINITIONS.find((one) => one.id === id);
  const roles: PartyRole[] = definition === undefined ? [] : definition.parties.map((side) => side.role);
  return roles.includes('other_person') ? roles : [...roles, 'other_person'];
};

/** How long the page must have been hidden before coming back to it asks /v1/me for the day's seconds again. */
export const DICTATION_VISIBILITY_REFRESH_MS = 5 * 60 * 1000;
/** A second past the UTC day change, so the day read is the new day and not the old one. */
const UTC_DAY_MARGIN_MS = 1000;
// The longest delay setTimeout takes without wrapping in some engines; a deadline further away is scheduled in steps.
const MAX_TIMER_DELAY_MS = 2147483647;
const DAY_MS = 24 * 60 * 60 * 1000;
const NO_UNREADABLE: UnreadableDraft[] = [];
/** How long "Sign out anyway" waits for a last save before it signs out on a store that never answers. */
const SIGN_OUT_FLUSH_LIMIT_MS = 5000;

/** Milliseconds from `at` to the next midnight UTC, never negative. */
export const msUntilNextUtcDay = (at: IsoDateTime): number => {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return DAY_MS;
  const nextMidnight = Math.floor(time / DAY_MS) * DAY_MS + DAY_MS;
  return Math.max(0, nextMidnight - time);
};

/**
 * Reads secondsLeftToday off any /v1/dictate answer and hands it on. A refusal (non-2xx) carries the day's
 * balance too, so a refused piece never leaves the meter showing stale seconds.
 */
export const readDictationSeconds = async (
  url: string,
  response: Response,
  onSeconds: (seconds: number) => void,
): Promise<void> => {
  if (!isDictationUrl(url)) return;
  try {
    const body: unknown = await response.clone().json();
    const seconds = secondsLeftFromDictationAnswer(body);
    if (seconds !== null) onSeconds(seconds);
  } catch {
    // A body that is empty or not JSON carries no balance.
  }
};

/** The banner state for one limit stop: what stopped the call and when the advocate can go on. */
export const allowanceStateForStop = (stop: LimitStop): AllowanceState => {
  switch (stop.limit) {
    case 'period_dollars':
    case 'period_drafts':
    case 'period_days':
      return { kind: 'ended' };
    case 'paper_dollars':
      return { kind: 'document' };
    case 'hour_dollars':
      return stop.untilMs === null ? { kind: 'document' } : { kind: 'hour', againMs: stop.untilMs };
    case 'day_dollars':
      return stop.untilMs === null ? { kind: 'document' } : { kind: 'day', againMs: stop.untilMs };
    case 'day_drafts':
      return stop.untilMs === null ? { kind: 'document' } : { kind: 'dayDrafts', againMs: stop.untilMs };
  }
};

/**
 * The allowance banner's state from /v1/me's allowance and the last LimitStop of a refused section. A missing or
 * damaged allowance and no stop leave the banner off, which is the app as it was.
 */
export const allowanceBannerState = (
  allowance: AllowanceView | null,
  lastStop: LimitStop | null,
): AllowanceState | null => {
  const stop = lastStop ?? allowance?.stops[0] ?? null;
  if (stop !== null) return allowanceStateForStop(stop);
  if (allowance !== null && allowance.pct >= 80) return { kind: 'near', percent: allowance.pct };
  return null;
};

// The draft language and the numerals are defaults for the next new draft, kept in this browser and nowhere else:
// the language a draft is actually written in is stored with that draft.
const DRAFT_LANGUAGE_KEY = 'arzi.draftLanguage';
const DEVANAGARI_NUMERALS_KEY = 'arzi.devanagariNumerals';

const readStorage = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // A browser that refuses storage starts on the defaults: English interface, English draft, Latin numerals.
    return null;
  }
};

const writeStorage = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Quota or private mode: the choice lasts for this page only.
  }
};

const readDraftLanguage = (): 'en' | 'hi' => (readStorage(DRAFT_LANGUAGE_KEY) === 'hi' ? 'hi' : 'en');
const readDevanagariNumerals = (): boolean => readStorage(DEVANAGARI_NUMERALS_KEY) === 'true';

// Built once, on first use: importing the module never reads storage, so a page in a browser that denies it starts
// in English without a failed read at load time.
let cachedUiLanguage: ReturnType<typeof createUiLanguageStore> | null = null;
const uiLanguageStore = (): ReturnType<typeof createUiLanguageStore> =>
  (cachedUiLanguage ??= createUiLanguageStore(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  ));

// The named page sets this browser keeps, built once on first use for the same reason as the language store: importing
// the module never reads storage, so a browser that denies it starts with no sets and no failed read at load time.
let cachedPageSetStore: ReturnType<typeof createPageSetStore> | null = null;
const pageSetStore = (): ReturnType<typeof createPageSetStore> =>
  (cachedPageSetStore ??= createPageSetStore(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  ));

// The Hindi by sound choice of this browser, built once on first use for the same reason again: importing the module
// never reads storage, and a browser that denies it starts with the switch off.
let cachedHindiSoundStore: ReturnType<typeof createHindiSoundStore> | null = null;
const hindiSoundStore = (): ReturnType<typeof createHindiSoundStore> =>
  (cachedHindiSoundStore ??= createHindiSoundStore(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  ));

// The Shusha keys choice of this browser, under its own key and off until the advocate turns it on.
let cachedHindiShushaStore: ReturnType<typeof createHindiShushaStore> | null = null;
const hindiShushaStore = (): ReturnType<typeof createHindiShushaStore> =>
  (cachedHindiShushaStore ??= createHindiShushaStore(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  ));

// The fields that keep every press that lands on them: a select and the date family of inputs have keys of their own,
// so Alt and H there belongs to the field and never turns the sound switch.
const DATE_INPUT_TYPES: ReadonlySet<string> = new Set(['date', 'datetime-local', 'month', 'time', 'week']);
const keepsItsOwnKeys = (target: EventTarget | null): boolean => {
  if (target === null || typeof target !== 'object') return false;
  const field = target as { tagName?: unknown; type?: unknown };
  const tag = typeof field.tagName === 'string' ? field.tagName.toUpperCase() : '';
  if (tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  return typeof field.type === 'string' && DATE_INPUT_TYPES.has(field.type.trim().toLowerCase());
};

// The shipped court template the page values are laid over: the standard the settings screen shows, and the paper the
// sets are checked on. It is the same validated template the export builds from, read once.
const standardTemplate = (() => {
  try {
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
    return resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  } catch {
    return null;
  }
})();

const STATUSES: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const USAGE_UNAVAILABLE = 'The relay cannot check your usage right now. Your drafts are safe on this device.';
const PART_OF_BACKUP_LOST =
  'The backup was restored only in part: not every draft could be saved. The rest are on this device.';
const DELETED_ELSEWHERE = 'This draft was deleted in another tab or on another device. Your change was not saved.';

/** How far the relay has got with approving the signed-in account on this device. */
type Gate = 'checking' | 'approved' | 'denied' | 'unreachable';

interface GateState {
  sub: string;
  gate: Gate;
}

// Built once, on first use: a new store on every render would re-run the approval check endlessly.
let cachedApproval: ApprovalStore | null = null;
const defaultApproval = (): ApprovalStore => (cachedApproval ??= browserApprovalStore());

/**
 * True only for the one-button auth of main.tsx. A plain GoogleAuth (the older button, and every test of it) has none
 * of these, so the screen and the workspace stay exactly as they were for it.
 */
const isOneSignIn = (auth: GoogleAuth): auth is OneSignIn => {
  const candidate = auth as Partial<OneSignIn>;
  return typeof candidate.mode === 'function'
    && typeof candidate.notice === 'function'
    && typeof candidate.needsSignIn === 'function'
    && typeof candidate.onState === 'function'
    && typeof candidate.begin === 'function'
    && typeof candidate.driveGranted === 'function'
    && typeof candidate.driveTokens === 'function'
    && typeof candidate.disconnectDrive === 'function';
};

/**
 * The screen between sign-in and the drafts: nothing of the account is opened until the
 * relay has confirmed the account, and a check that could not run says so and offers a retry.
 */
const AccountGate = ({ gate, onRetry }: { gate: 'checking' | 'unreachable'; onRetry(): void }) => {
  const t = useT();
  return (
    <main className="sign-in">
      <h1>{t('workspace.app.sign_in_heading')}</h1>
      {gate === 'checking' ? (
        <p role="status">{t('workspace.app.checking_account')}</p>
      ) : (
        <>
          <p role="alert">{t('workspace.app.account_unchecked')}</p>
          <button type="button" onClick={onRetry}>
            {t('workspace.try_again')}
          </button>
        </>
      )}
    </main>
  );
};


/** Closes every full-width (modal) side sheet, so a question the app raises is neither covered nor made inert. */
const closeModalSheets = (): void => {
  if (typeof document === 'undefined') return;
  const closes = document.querySelectorAll<HTMLButtonElement>('.side-sheet[aria-modal="true"] .side-sheet__close');
  for (const close of Array.from(closes)) close.click();
};

/** After Keep editing on a list press: a keyboard left on a hidden control or on the page goes to the draft's heading. */
const focusWorkspaceIfLost = (): void => {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  // The choice's own buttons go away with the answer, so a keyboard still on them is lost too.
  if (active instanceof HTMLElement && active !== document.body && shownControl(active)
    && active.closest('.unsaved-choice') === null) return;
  const heading = document.getElementById('workspace-heading');
  if (heading === null) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus();
};

/**
 * State that belongs to the signed-in account. The sub is kept beside the value and read only while it is the
 * current sub, so a new account reads its own starting value on the first render, never the previous account's.
 */
function useAccountState<T>(sub: string | null, initial: T): [T, (next: T | ((current: T) => T)) => void] {
  const [held, setHeld] = useState<{ sub: string | null; value: T }>({ sub, value: initial });
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const value = held.sub === sub ? held.value : initial;
  const set = useCallback((next: T | ((current: T) => T)): void => {
    setHeld((previous) => {
      const current = previous.sub === sub ? previous.value : initialRef.current;
      const resolved = typeof next === 'function' ? (next as (current: T) => T)(current) : next;
      return previous.sub === sub && Object.is(previous.value, resolved) ? previous : { sub, value: resolved };
    });
  }, [sub]);
  return [value, set];
}

export function App(p: AppProps) {
  // The interface language is a display choice this browser keeps; loading and saving it are the store's own job.
  const [uiLang, setUiLang] = useState<UiLang>(() => uiLanguageStore().load());
  return (
    <UiLangProvider value={uiLang}>
      <AppScreen {...p} uiLang={uiLang} setUiLang={setUiLang} />
    </UiLangProvider>
  );
}

function AppScreen({ uiLang, setUiLang, ...p }: AppProps & { uiLang: UiLang; setUiLang(lang: UiLang): void }) {
  const { auth, relay, openStore, deviceIdFor, startSync, clientId, today, now, newId } = p;
  const requestPersistence = p.requestPersistence ?? requestPersistentStorage;
  const approval = p.approval ?? defaultApproval();

  // The Hindi by sound switch is mounted here, once, because two screens read it: the settings screen draws the box and
  // the open draft takes the typing. One state for both, so the box and a press of the shortcut can never disagree, and
  // the choice is this browser's, so it survives a reload.
  // If both stored modes were left on (two tabs, or hand-edited storage), Shusha wins at load: the sound
  // store is written off before either listener mounts, and the reconciled choice is what both hooks load.
  const [hindiInitialStores] = useState(() => {
    const sound = hindiSoundStore();
    const shusha = hindiShushaStore();
    const choice = reconcileHindiModes({ sound, shusha });
    return {
      sound: { load: () => choice.sound, save: (on: boolean): void => sound.save(on) },
      shusha: { load: () => choice.shusha, save: (on: boolean): void => shusha.save(on) },
    };
  });
  const hindiSound = useHindiSound(hindiInitialStores.sound);
  const hindiSoundOn = hindiSound.on;
  const hindiSoundKey = hindiSound.onKeyDown;
  // The Shusha keys switch is a second typing mode beside by-sound. Turning one on turns the other off, so
  // two listeners never convert the same field; with both off the app types plain text as before.
  const hindiShusha = useHindiShusha(hindiInitialStores.shusha);
  const hindiShushaKey = hindiShusha.onKeyDown;
  const setHindiSoundOn = useCallback(
    (next: boolean): void => {
      hindiSound.setOn(next);
      if (next === true) hindiShusha.setOn(false);
    },
    [hindiSound, hindiShusha],
  );
  const setHindiShushaOn = useCallback(
    (next: boolean): void => {
      hindiShusha.setOn(next);
      if (next === true) hindiSound.setOn(false);
    },
    [hindiSound, hindiShusha],
  );

  // Another tab can leave both stored choices on. Keep Shusha on, turn by-sound off and write that back;
  // two listeners never stay active together. A storage that throws leaves this page as it is.
  const soundChoiceOn = hindiSound.on;
  const soundChoiceSetOn = hindiSound.setOn;
  const shushaChoiceOn = hindiShusha.on;
  const shushaChoiceSetOn = hindiShusha.setOn;
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== HINDI_SOUND_STORAGE_KEY && event.key !== HINDI_SHUSHA_STORAGE_KEY) return;
      try {
        const rawSound = hindiSoundStore().load() === true;
        const rawShusha = hindiShushaStore().load() === true;
        if (rawSound === true && rawShusha === true) {
          soundChoiceSetOn(false);
          if (shushaChoiceOn !== true) shushaChoiceSetOn(true);
          return;
        }
        if (rawSound !== soundChoiceOn) soundChoiceSetOn(rawSound);
        if (rawShusha !== shushaChoiceOn) shushaChoiceSetOn(rawShusha);
      } catch {
        // A storage that throws leaves the choices already open on this page.
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [soundChoiceOn, soundChoiceSetOn, shushaChoiceOn, shushaChoiceSetOn]);

  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [session, setSession] = useState<GoogleSession | null>(null);
  // Another account never sees the numbers or the notices of the one before it: every per-account value below is
  // kept with this sub and read only while it matches.
  const sessionSub = session?.sub ?? null;
  const [gateState, setGateState] = useState<GateState | null>(null);
  // The last finished /v1/me answer about the reference papers switch, and the account it was for.
  const [papersSwitch, setPapersSwitch] = useState<KnownPapersSwitch | null>(null);
  // The sign-in attempt that is running now: the Try again of the error screen starts the next one.
  const [initAttempt, setInitAttempt] = useState(0);
  // Bumped when the one-button auth reports that needsSignIn(), driveGranted() or notice() may have changed.
  const [, setOneStateTick] = useState(0);
  const [signInAgainFailed, setSignInAgainFailed] = useAccountState(sessionSub, false);

  const oneSignIn = isOneSignIn(auth) ? auth : null;
  const redirectMode = oneSignIn !== null && oneSignIn.mode() === 'redirect';

  const [usage, setUsage] = useAccountState<UsageSnapshot | null>(sessionSub, null);
  const [usageLoading, setUsageLoading] = useAccountState(sessionSub, false);
  const [usageError, setUsageError] = useAccountState<string | null>(sessionSub, null);
  // What /v1/me said about Indian Kanoon: true set up, false not, null not known (an older relay sends no field). It is
  // passed to the open draft, so the Authorities tab offers a search or says it cannot without spending one to ask.
  const [ikConnected, setIkConnected] = useAccountState<boolean | null>(sessionSub, null);
  // /v1/me's dictation block. Missing in an older relay's answer: undefined, read as off.
  const [dictation, setDictation] = useAccountState<DictationStatus | undefined>(sessionSub, undefined);
  // /v1/me's announcement line (admin on and one set). Absent: undefined, and nothing is shown.
  const [announcement, setAnnouncement] = useAccountState<{ id: string; text: string } | undefined>(sessionSub, undefined);
  // /v1/me's drafting allowance. Absent or damaged: null, and the page is exactly as it was before it existed.
  const [allowance, setAllowance] = useAccountState<AllowanceView | null>(sessionSub, null);
  // The last limit that stopped a section, until the account changes or a newer stop arrives.
  const [lastStop, setLastStop] = useAccountState<LimitStop | null>(sessionSub, null);
  // The answer to Request more: none, sending, sent or failed.
  const [moreRequest, setMoreRequest] = useAccountState<AllowanceRequest>(sessionSub, 'none');
  const relayWorkspace = p.workspace;
  const [reloadToken, setReloadToken] = useState(0);

  // The dictation hook keeps the relay's seconds left to itself; each /v1/dictate answer carries it. The dictation
  // line beside the Dictate button reads it from that answer as the workspace's fetch returns, so it moves after every
  // dictated piece and never asks /v1/me again or makes a request of its own for each second.
  const workspaceFetch = p.workspace?.fetchImpl;
  const fetchForWorkspace = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const fetchImpl = workspaceFetch ?? fetch;
      const response = await fetchImpl(input, init);
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      void readDictationSeconds(url, response, (seconds) => {
        setDictation((current) =>
          current !== undefined && current.enabled ? { ...current, secondsLeftToday: seconds } : current,
        );
      });
      return response;
    },
    [workspaceFetch, setDictation],
  );

  const [view, setView] = useState<View>('due');
  // The stage of the open draft, held here so the address and Back can name it.
  const [workspaceStage, setWorkspaceStage] = useState<Stage>('brief');
  // Bumped on every explicit open from a list or the Continue card, the draft already open included: the workspace
  // then starts on its Overview step even though it never unmounted. Back, Forward and "Back to the draft" leave it.
  const [openNonce, setOpenNonce] = useState(0);
  // Phone round, item 8: the list a draft was opened from (Due or Drafts). The draft's Back returns there. A draft
  // brought in by Back or Forward, or made with New draft, returns to Drafts as before.
  const [backTo, setBackTo] = useState<'due' | 'drafts'>('drafts');
  const backToRef = useRef<'due' | 'drafts'>('drafts');
  backToRef.current = backTo;
  // The list a press in a list asks from, kept until the switch it asked for shows the draft.
  const openFromRef = useRef<'due' | 'drafts'>('drafts');
  // Item 9: the stage each draft was last on in this session, by account and draft id, so Continue opens a draft
  // where the advocate left it rather than on Overview. Only stage ids are held, never a word of the draft. The same
  // stage is kept on this device (storage/lastStages.ts) so a reload resumes there too; a browser that blocks site
  // data still resumes within the session from this map.
  const lastStageRef = useRef<Map<string, Stage>>(new Map());
  // A draft opened from the Drafts list on Brief, a glance (review 25): its kept stage is not overwritten until the
  // advocate moves to a stage. Null otherwise; any other draft opened ends it.
  const glanceRef = useRef<string | null>(null);
  // The new-draft form is closed once drafts exist; it opens on the button beside the heading.
  const [newDraftOpen, setNewDraftOpen] = useState(false);
  // The advanced court format fold on Settings: closed until the advocate opens it, or a link leads to one of its parts.
  const [courtFormatsOpen, setCourtFormatsOpen] = useState(false);
  const [persistence, setPersistence] = useState<PersistState>('unknown');
  const [editingRecord, setEditingRecord] = useState<DraftRecord | null>(null);
  const [restoreNotice, setRestoreNotice] = useAccountState<string | null>(sessionSub, null);
  // Drafts the last backup file left out because they could not be read; null when that could not be checked.
  const [exportUnreadable, setExportUnreadable] = useAccountState<UnreadableDraft[] | null>(sessionSub, NO_UNREADABLE);

  // The open draft is in front, or the view the advocate chose is. The draft's own page stays mounted either way, so
  // nothing typed into it and no request it has running is lost when a view comes in front of it.
  const [draftInFront, setDraftInFront] = useState(false);
  // The sequence number of the draft switch whose save is still on its way, or 0. Kept in a ref so noting that a
  // switch save is pending never re-renders the app: the dictation bar asks for it when speech starts, and it stops
  // naming the current switch on success, failure and refusal, so the old draft is treated as in front only while
  // the save waits and never changes the routing or which draft is shown. The dictation consumers subscribe to the
  // small store below, which tells only them when a save ends (stored, refused or replaced), so the end of a save
  // re-renders them by itself without a state change in the app.
  const switchSaveSeqRef = useRef(0);
  // Counts the presses that bring the draft to the front: each one starts at the top of it, with the focus on its name.
  const [frontSignal, setFrontSignal] = useState(0);
  // The question that deletes the open draft. It is a question, not a step: nothing is deleted until it is answered.
  const [deleteAsking, setDeleteAsking] = useState(false);
  // A draft place read from the address on first load waits here until the list is in and the draft exists.
  const [pendingPlace, setPendingPlace] = useState<NavPlace | null>(null);
  // The place that still waits, as the latest press left it. A press on a view empties it at once: the effect that
  // opens a waiting draft can still run once for the screen drawn just before that press, and it must not put that
  // draft in front of the view the advocate has just picked.
  const waitingPlaceRef = useRef<NavPlace | null>(null);
  // A draft named by the address is on its way to the front. The laptop rail takes its narrow shape from then on, so
  // its buttons do not move away under a press at the moment the draft arrives.
  const [draftArriving, setDraftArriving] = useState(false);
  // While the unfinished-edit choice answers a Back or Forward, the address keeps the place that was shown: the draft
  // comes in front only so the choice can be seen, and no history entry is written for it (review 6b N1). The front
  // state before the question is kept to put back on Keep editing.
  const [heldPlace, setHeldPlace] = useState<NavPlace | null>(null);
  const heldRef = useRef<{ place: NavPlace; front: boolean } | null>(null);
  const placeNowRef = useRef<NavPlace | null>(null);
  // Bumped when a delete the store refuses leaves the draft open: the focus goes back to "Delete this draft" or the notice.
  const [deleteFailedTick, setDeleteFailedTick] = useState(0);
  // The versions of the open draft shown when the delete question opened: the confirmation stands for that version.
  const deleteSeenRef = useRef<Record<string, number> | null>(null);

  // What the drafts view is showing: the version 1 list of editable rows first, then the tracker and the week.
  const [draftView, setDraftView] = useState<DraftView>('list');
  const [filter, setFilter] = useState<TrackerFilter>({});

  // The draft language and the Devanagari numerals are only the defaults a new draft starts from: the language a draft is
  // written in belongs to that draft.
  const [draftLanguage, setDraftLanguage] = useState<'en' | 'hi'>(readDraftLanguage);
  const [devanagariNumerals, setDevanagariNumerals] = useState<boolean>(readDevanagariNumerals);

  // The named page sets, read from this browser once and saved back on every change: like the language, they stay on
  // this device (decision 1 of pageFormat.ts).
  const [pageLibrary, setPageLibrary] = useState<PageSetLibrary>(() => pageSetStore().load());

  // Every new screen takes its words through this, so the same code reads in English or Hindi.
  const t = useCallback<T>((key, params) => translate(uiLang, key, params), [uiLang]);

  // "New paper from this case" (F1): one form opened over the workspace with the tick list of the open draft.
  interface NewPaperFlow {
    token: number;
    sourceId: string;
    sourceTitle: string;
    offers: readonly CarryOffer[];
    parties: CarryListProps['parties'];
    docType?: DocTypeId;
    sourceLanguage: 'en' | 'hi';
    /** The court format of the source, when the new-draft form offers it. */
    sourceCourt?: CourtTemplateId;
    accountKey: string;
    generation: number;
    store: DraftStore;
  }
  const [newPaperFlow, setNewPaperFlow] = useState<NewPaperFlow | null>(null);
  const [newPaperBusy, setNewPaperBusy] = useState(false);
  const [newPaperError, setNewPaperError] = useState<string | null>(null);
  const [newPaperNotice, setNewPaperNotice] = useState<string | null>(null);
  const newPaperSeq = useRef(0);
  const newPaperBusyRef = useRef(false);
  const newPaperFlowRef = useRef<NewPaperFlow | null>(null);
  newPaperFlowRef.current = newPaperFlow;
  const liveOwnerRef = useRef<{ store: DraftStore | null; generation: number | null; sub: string | null }>(
    { store: null, generation: null, sub: null });

  // The input passed to useDrafts.createDraft, shared by the ordinary form and the starting body of F1: the type's
  // default set of page values, the advocate's paper pick and today's numerals, exactly as a new draft takes them.
  const draftInputFor = useCallback((input: PaperForm, startBody?: MatterBodyV1): NewDraftInput => {
    const docType = input.docType ?? DOC_TYPE_CHOICES[0]?.id;
    const chosenCourt = input.templateId ?? DEFAULT_COURT_TEMPLATE_ID;
    const set = docType === undefined || chosenCourt !== DEFAULT_COURT_TEMPLATE_ID
      ? null
      : defaultPageSetFor(pageLibrary, docType);
    const copy = set === null ? undefined : draftSettingsFromSet(set);
    const settings = copy === undefined || input.ownPaper === undefined
      ? copy
      : setOwnPageValue(copy, 'paper', { size: input.ownPaper });
    // A new draft takes the advocate's own name, enrolment and place from My details, kept in this browser for the
    // signed-in account only; the details themselves never leave the browser except into the draft the advocate asked
    // for, exactly as if typed there. Nothing is kept without Keep. The court and bench come from the template.
    const mine = loadMyDetails(sessionSub);
    return {
      title: input.title,
      paperSize: input.paperSize,
      ...(input.docType === undefined ? {} : { docType: input.docType }),
      ...(input.templateId === undefined ? {} : { templateId: input.templateId }),
      draftLanguage: input.draftLanguage ?? draftLanguage,
      draftNumerals: devanagariNumerals ? 'devanagari' : 'latin',
      ...(settings === undefined ? {} : { pageSettings: settings }),
      ...(startBody === undefined ? {} : { startBody }),
      ...(hasMyDetails(mine) ? { myDetails: { name: mine.name, enrolment: mine.enrolment, place: mine.place } } : {}),
    };
  }, [draftLanguage, devanagariNumerals, pageLibrary, sessionSub]);

  // One local day for the whole screen, read again at local midnight and on every return to the window. The tracker,
  // the week, the due list and the draft list all take their day from here, so no two of them can say different days.
  const day = useLocalDay(today);

  // The page says which language it is in, so a screen reader reads Hindi with the Hindi voice and the line breaks
  // follow the chosen language.
  useEffect(() => {
    applyDocumentLang(document, uiLang);
  }, [uiLang]);

  // Alt and H works in a field and with no field at all, so the one listener is on the document. A press that lands on a
  // select or a date field belongs to that field and is left alone; a composition is refused inside the hook itself.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (keepsItsOwnKeys(event.target) === true) return;
      if (hindiSoundKey(event, setHindiSoundOn) === true) event.preventDefault();
      if (hindiShushaKey(event, setHindiShushaOn) === true) event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hindiSoundKey, hindiShushaKey, setHindiSoundOn, setHindiShushaOn]);

  const chooseUiLang = useCallback((lang: UiLang): void => {
    setUiLang(lang);
    uiLanguageStore().save(lang);
  }, [setUiLang]);

  const chooseDraftLanguage = useCallback((lang: 'en' | 'hi'): void => {
    setDraftLanguage(lang);
    writeStorage(DRAFT_LANGUAGE_KEY, lang);
  }, []);

  const chooseDevanagariNumerals = useCallback((on: boolean): void => {
    setDevanagariNumerals(on);
    writeStorage(DEVANAGARI_NUMERALS_KEY, on ? 'true' : 'false');
  }, []);

  const choosePageLibrary = useCallback((next: PageSetLibrary): void => {
    setPageLibrary(next);
    pageSetStore().save(next);
  }, []);

  // Settings kept in this browser follow a change made in another tab of the same browser.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onStorage = (event: StorageEvent): void => {
      if (event.key === null || event.key === UI_LANG_STORAGE_KEY) setUiLang(uiLanguageStore().load());
      if (event.key === null || event.key === DRAFT_LANGUAGE_KEY) setDraftLanguage(readDraftLanguage());
      if (event.key === null || event.key === DEVANAGARI_NUMERALS_KEY) setDevanagariNumerals(readDevanagariNumerals());
      if (event.key === null || event.key === PAGE_SETS_STORAGE_KEY) setPageLibrary(pageSetStore().load());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [setUiLang]);

  // An account approved on this device before opens at once, also offline: the relay is
  // asked again in the background and its answer can still close the workspace.
  const approvedBefore = session !== null && approval.isApproved(session.sub);
  const gate: Gate | null =
    session === null
      ? null
      : gateState !== null && gateState.sub === session.sub
        ? gateState.gate
        : approvedBefore
          ? 'approved'
          : 'checking';
  const approved = gate === 'approved';

  // The open draft's own flush, handed here by MatterWorkspace while it is mounted. Absent: no draft is open to save.
  const flushDraftRef = useRef<(() => Promise<boolean>) | null>(null);
  const ownSavedDraftRef = useRef<(() => OwnSavedVersions | null) | null>(null);
  const registerFlush = useCallback((flush: (() => Promise<boolean>) | null, saved?: () => OwnSavedVersions | null): void => {
    flushDraftRef.current = flush;
    ownSavedDraftRef.current = saved ?? null;
  }, []);
  const ownSavedOpenDraft = useCallback((): OwnSavedVersions | null => ownSavedDraftRef.current?.() ?? null, []);
  const flushOpenDraft = useCallback(async (): Promise<boolean> => {
    const flush = flushDraftRef.current;
    if (flush === null) return true;
    try {
      return (await flush()) === true;
    } catch {
      return false;
    }
  }, []);

  // The open draft's dictation guard, filled by the provider of that draft: asked before another draft replaces it,
  // and before the page leaves for Google, for signing in again or for signing out.
  const dictationGuard = useRef<DictationDraftGuard | null>(null);
  // Dictation still recording or waiting when the page is about to leave: the microphone stops and the same question
  // Close asks stands in the page until the advocate answers it.
  const [leaveAsk, setLeaveAsk] = useState<{ kind: 'closeAnyway' | 'signOut'; proceed: () => void;
    onNotSaved?: () => void; allowUnsaved?: boolean } | null>(null);
  // Sign out could not save the open draft: the advocate stays signed in, with Go back and Sign out anyway offered.
  const [signOutNotSaved, setSignOutNotSaved] = useState(false);
  // "Sign out anyway" is racing the last save against its time limit: the line says so while the wait runs.
  const [signOutWaiting, setSignOutWaiting] = useState(false);
  // Calls off a bounded sign-out save still waiting, when the advocate asks again, goes back or starts dictating.
  const cancelSignOutWaitRef = useRef<(() => void) | null>(null);
  // The bounded retries after the draft closed all failed: the app-level notice tells the advocate so, kept per
  // account in memory so sign-out does not hide it from the same account's next sign-in in this tab.
  const [lostChanges, setLostChanges] = useState<LostChanges>({});
  const askDictationLeave = useCallback((kind: 'closeAnyway' | 'signOut', proceed: () => void,
    onNotSaved?: () => void, allowUnsaved = false): boolean => {
    // A new sign-out question calls off any bounded sign-out still waiting on an earlier answer.
    if (kind === 'signOut') cancelSignOutWaitRef.current?.()
    const guard = dictationGuard.current;
    if (guard === null || !guard.hasPending()) return false;
    guard.stopRecording();
    setLeaveAsk({ kind, proceed, onNotSaved, ...(allowUnsaved ? { allowUnsaved: true } : {}) });
    return true;
  }, []);
  const checkDictationLeave = useCallback((kind: 'closeAnyway' | 'signOut', proceed: () => void,
    onNotSaved?: () => void): void => {
    if (!askDictationLeave(kind, proceed, onNotSaved)) proceed();
  }, [askDictationLeave]);
  const guardDriveLeave = useCallback((go: () => void, onNotSaved: () => void): boolean =>
    askDictationLeave('closeAnyway', go, onNotSaved), [askDictationLeave]);
  // The workspace's unsaved-edit question, for Connect Google Drive's leave (useDrafts): filled with askUnsaved below.
  // The page leaves with the open draft, so a section answer still on its way is asked about (`leaves`).
  const askUnsavedRef = useRef<((proceed: () => void, refuse: () => void, by?: 'list' | 'place',
    accepted?: () => void, leaves?: boolean | 'reload') => boolean) | null>(null);
  const askUnsavedForDrive = useCallback((proceed: () => void, refuse: () => void, leaves = false): void => {
    const ask = askUnsavedRef.current;
    if (ask === null) proceed();
    else ask(proceed, refuse, 'list', undefined, leaves);
  }, []);
  // A changed account starts with no question left from the one before it. A lost-change notice is kept per account
  // in memory and shown on the next sign-in of the same account in this tab, so it is not cleared here.
  useEffect(() => {
    cancelSignOutWaitRef.current?.();
    setLeaveAsk(null);
    setSignOutNotSaved(false);
    setSignOutWaiting(false);
  }, [session?.sub]);
  // Leaving the screen calls off a bounded sign-out still waiting, so its timer and dictation listener never outlive it.
  useEffect(() => () => {
    cancelSignOutWaitRef.current?.();
  }, []);

  // Closing or reloading the tab while dictated words are still waiting: the browser asks first, as Close does.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      const guard = dictationGuard.current;
      if (guard === null || !guard.hasPending()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // The store each account's drafts list opened, kept after sign-out so a late failed-save report after the
  // workspace unmounted is still tied to the account it belonged to. The owner is taken from the key the store was
  // opened with, never from the session at report time: a direct A-to-B switch clears the session later than it
  // changes, so pairing a stale account with the new session would show A's draft title to B.
  const storeOwnerRef = useRef<Map<DraftStore, string>>(new Map());
  const openedStoreKeyRef = useRef<string | null>(null);
  const ownedAccountRef = useRef<Account | null>(null);
  const openStoreOwned = useCallback((key: string): Promise<DraftStore> => {
    openedStoreKeyRef.current = key;
    return openStore(key);
  }, [openStore]);

  const drafts = useDrafts({
    // No store, no device id and no sync session before the relay has approved the account.
    accountKey: approved ? (session?.sub ?? null) : null,
    email: session?.email ?? null,
    openStore: openStoreOwned,
    deviceIdFor,
    startSync,
    now,
    newId,
    oneSignIn,
    // Drive saving starts by itself only after approval, only in redirect mode, and only with the Drive grant held.
    autoConnectDrive: redirectMode && oneSignIn.driveGranted(),
    flushOpenDraft,
    guardLeave: guardDriveLeave,
    askUnsaved: askUnsavedForDrive,
    ownSavedOpenDraft,
  });
  const { account, reload, isOpen, open: setOpenId } = drafts;

  // The sign-out not-saved notice belongs to the open draft: once the draft is closed it has nothing left to say.
  useEffect(() => {
    if (drafts.openId === null) setSignOutNotSaved(false);
  }, [drafts.openId]);

  // Indian Kanoon data already on this device: a draft that holds an authority added from the service. Their terms ask
  // for a credit only where their data is used, so a stored authority is the second way to know the service is in use,
  // beside the relay's own answer (an older relay sends no field at all).
  const [storedIkData, setStoredIkData] = useState(false);
  const storedDraftCount = drafts.drafts === null ? 0 : drafts.drafts.length;
  useEffect(() => {
    if (account === null) {
      setStoredIkData(false);
      return undefined;
    }
    // The relay said true: no read is needed, and none is made.
    if (ikConnected === true) return undefined;
    const store = account.store;
    let cancelled = false;
    void store
      .all()
      .then((records) => {
        if (cancelled || !isOpen(store)) return;
        setStoredIkData(anyDraftHoldsIkData(records.map((record) => record.body)));
      })
      .catch(() => {
        // A store that cannot be read credits nothing: nothing is shown that may not be used.
        if (!cancelled) setStoredIkData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [account, ikConnected, isOpen, storedDraftCount]);

  // The record of the draft open for editing, read once each time the draft is opened.
  const openId = drafts.openId;
  const openVisitDraftId = editingRecord !== null && editingRecord.meta.id === openId && !editingRecord.meta.deleted
    ? editingRecord.meta.id
    : null;
  const openVisitDraftRef = useRef<string | null>(openVisitDraftId);
  openVisitDraftRef.current = openVisitDraftId;
  const routed = p.workspace !== undefined;
  useEffect(() => {
    if (openId === null || account === null) {
      setEditingRecord(null);
      return;
    }
    let cancelled = false;
    const store = account.store;
    // The draft could not be read or is missing: each says so in its own line, and the open id is cleared, so a
    // second press on the same draft reads it again. A late answer for a draft that is no longer open changes nothing.
    const closeWith = (notice: string): void => {
      if (cancelled || !isOpen(store)) return;
      setEditingRecord(null);
      setDraftArriving(false);
      setRestoreNotice(notice);
      setOpenId(null);
    };
    void store
      .get(openId)
      .then((record) => {
        if (cancelled || !isOpen(store)) return;
        if (record === null || record === undefined || record.meta.deleted) return closeWith(OPEN_DRAFT_MISSING);
        setEditingRecord(record);
        setRestoreNotice((notice) => (notice === OPEN_DRAFT_UNREADABLE || notice === OPEN_DRAFT_MISSING ? null : notice));
      })
      .catch(() => closeWith(OPEN_DRAFT_UNREADABLE));
    return () => {
      cancelled = true;
    };
  }, [openId, account, isOpen, setOpenId, setRestoreNotice]);

  // Sign-in: start Google once, then follow every change it reports.
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = auth.onChange((next) => {
      if (!cancelled) setSession(next);
    });

    setSession(auth.current());
    void auth
      .init(clientId)
      .then(() => {
        if (cancelled) return;
        setSession(auth.current());
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setReady(true);
        setAuthError('Google sign-in could not start. Check the connection and reload the page.');
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [auth, clientId, initAttempt]);

  // The way back from a sign-in that could not start: the same start runs again, and nothing else of the app changes.
  const initAgain = useCallback((): void => {
    setAuthError(null);
    setReady(false);
    setInitAttempt((attempt) => attempt + 1);
  }, []);

  // One sign-in reports when needsSignIn(), driveGranted() or notice() may have changed: the bar and the screen
  // redraw from it. The subscription starts no check and touches no session.
  useEffect(() => {
    if (!isOneSignIn(auth)) return undefined;
    return auth.onState(() => setOneStateTick((tick) => tick + 1));
  }, [auth]);

  // While the screen says the sign-in service can't be reached, the connection returning runs the start again:
  // one start for each online event, and nothing while the screen says nothing of the kind.
  const serviceUnreachable = ready && (authError !== null
    || (session === null && oneSignIn !== null && oneSignIn.notice() === 'unavailable'));
  // The listener is there from the start and reads the newest answer, so a connection that returns in the same moment as
  // the screen says so is not missed.
  const serviceUnreachableRef = useRef(serviceUnreachable);
  serviceUnreachableRef.current = serviceUnreachable;
  useEffect(() => {
    const onOnline = (): void => {
      if (serviceUnreachableRef.current) initAgain();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [initAgain]);

  // The fact texts kept to speed up typing never outlive the signed-in advocate: every way a session ends or changes
  // (the Sign out button, an expired token answered 401, a sign-out in another tab, an account switch) changes the
  // sub, and the cache is emptied in this one place.
  useEffect(() => {
    clearFactDetailCache();
  }, [sessionSub]);
  const subNowRef = useRef(sessionSub);
  subNowRef.current = sessionSub;
  const accountNowRef = useRef(account);
  accountNowRef.current = account;
  // The account object is born after the store opened for its key: record the owner once per opened account from
  // that key, so a later session change cannot relabel the store that is still installed.
  useEffect(() => {
    if (account === null || ownedAccountRef.current === account) return;
    ownedAccountRef.current = account;
    const key = openedStoreKeyRef.current;
    if (key !== null) storeOwnerRef.current.set(account.store, key);
  }, [account]);
  // A later save that lands, or the last failed retry after an unmount, is reported for the store and draft it was
  // about: only that account hears it. The subscription stays mounted while signed out, so a loss reported after
  // sign-out is kept per account in memory and shown on the next sign-in of the same account in this tab. The saved
  // event carries the draft id so only a save of that draft clears its notice; no draft text travels with either.
  useEffect(() => {
    const subOf = (store: DraftStore): string | null => storeOwnerRef.current.get(store) ?? null;
    const stopSaved = subscribeAutosaveSaved((event) => {
      const sub = subOf(event.store);
      if (sub === null) return;
      if (subNowRef.current === sub && accountNowRef.current?.store === event.store) setSignOutNotSaved(false);
      setLostChanges((all) => clearLostChange(all, sub, event.draftId));
    });
    const stopLost = subscribeAutosaveLost((event) => {
      const sub = subOf(event.store);
      if (sub === null) return;
      setLostChanges((all) => addLostChange(all, sub, { draftId: event.draftId, title: event.title }));
    });
    return () => {
      stopSaved();
      stopLost();
    };
  }, []);
  liveOwnerRef.current = {
    store: drafts.account?.store ?? null,
    generation: drafts.account?.generation ?? null,
    sub: sessionSub,
  };
  // A new sign-in or sign-out closes the new-paper form and drops any answer still on its way.
  useEffect(() => {
    newPaperSeq.current += 1;
    newPaperBusyRef.current = false;
    setNewPaperBusy(false);
    setNewPaperFlow(null);
    setNewPaperError(null);
    setNewPaperNotice(null);
  }, [sessionSub, drafts.account?.generation, setLastStop]);
  const moreSeq = useRef(0);
  // A request more still on its way when the screen goes is aborted quietly: the helper stops its timer and its
  // answer is dropped, so no late answer reaches the screen.
  const moreAsk = useRef<{ stop(): void } | null>(null);
  useEffect(() => () => {
    moreSeq.current += 1;
    moreAsk.current?.stop();
  }, []);
  // A /v1/me answer may remove a stop only when it was asked for after the stop arrived: the counter moves when a
  // request starts, and each stop remembers the counter at its arrival.
  const meAskSeq = useRef(0);
  const lastStopMeSeq = useRef(0);
  const nowRef = useRef(now);
  nowRef.current = now;
  // A refused section's stop is shown by the banner; the listener follows the signed-in account and the open draft.
  useEffect(() => {
    if (sessionSub === null) return undefined;
    const sub = sessionSub;
    return subscribeLimitStops((stop) => {
      if (subNowRef.current !== sub) return;
      lastStopMeSeq.current = meAskSeq.current;
      setLastStop(stop);
    });
  }, [sessionSub, setLastStop]);
  // A later section of the open draft drafted or revised successfully: the stop it got past is gone.
  useEffect(() => {
    if (sessionSub === null) return undefined;
    const sub = sessionSub;
    return subscribeSectionSuccess((draftId) => {
      if (subNowRef.current !== sub) return;
      if (draftId !== openVisitDraftRef.current) return;
      setLastStop(null);
      setAllowance((current) => (current === null || current.stops.length === 0
        ? current
        : { ...current, stops: [] }));
    });
  }, [sessionSub, setLastStop, setAllowance]);
  // Another draft opened (or the open one closed) ends the visit the refused section belonged to, and drops any
  // new-paper sentence that belonged to the draft just left.
  useEffect(() => {
    newPaperSeq.current += 1;
    setLastStop(null);
    setNewPaperNotice(null);
  }, [openVisitDraftId, setLastStop]);
  const bannerStop = lastStop ?? allowance?.stops[0] ?? null;
  const bannerStopKey = bannerStop === null ? null : `${bannerStop.limit}:${bannerStop.untilMs ?? 'null'}`;
  const bannerStopKeyRef = useRef<string | null>(bannerStopKey);
  bannerStopKeyRef.current = bannerStopKey;
  // A sent answer belongs to the stop it was sent for: a new kind or no stop lets a later stop be asked about again.
  // A request still sending is left alone so its one answer is never cut off.
  useEffect(() => {
    setMoreRequest((request) => (request === 'sent' ? 'none' : request));
  }, [bannerStopKey, setMoreRequest]);
  // A stop whose time has passed goes away: one timer, set again for the next deadline or in steps for one further
  // away than setTimeout allows, and taken away with the screen.
  useEffect(() => {
    const deadlines: number[] = [];
    if (lastStop !== null && lastStop.untilMs !== null) deadlines.push(lastStop.untilMs);
    if (allowance !== null) {
      for (const stop of allowance.stops) if (stop.untilMs !== null) deadlines.push(stop.untilMs);
    }
    if (deadlines.length === 0) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const expire = (at: number): void => {
      setLastStop((current) => (current !== null && current.untilMs !== null && at >= current.untilMs
        ? null
        : current));
      setAllowance((current) => {
        if (current === null) return current;
        const kept = current.stops.filter((stop) => stop.untilMs === null || at < stop.untilMs);
        return kept.length === current.stops.length ? current : { ...current, stops: kept };
      });
    };
    const schedule = (): void => {
      if (cancelled) return;
      const at = Date.parse(nowRef.current());
      if (!Number.isFinite(at)) return;
      const future = deadlines.filter((deadline) => deadline > at);
      if (future.length < deadlines.length) {
        expire(at);
        return;
      }
      const delay = Math.min(Math.max(0, Math.min(...future) - at), MAX_TIMER_DELAY_MS);
      timer = setTimeout(() => {
        timer = null;
        schedule();
      }, delay);
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [lastStop, allowance, setLastStop, setAllowance]);
  // Another account never sees the answers of the one before it: the usage and allowance, the stop and its request,
  // the restore note, and what /v1/me said about Indian Kanoon, dictation, the announcement and the reference papers
  // are cleared until the new account's own answer arrives. A lost-change notice is kept per account in memory and
  // shown on the next sign-in of the same account in this tab, so it is not cleared here.
  useEffect(() => {
    moreSeq.current += 1;
    trackDamagedAccount(sessionSub);
    setUsage(null);
    setAllowance(null);
    setLastStop(null);
    setMoreRequest('none');
    setRestoreNotice(null);
    setSignInAgainFailed(false);
    setIkConnected(null);
    setDictation(undefined);
    setAnnouncement(undefined);
    setPapersSwitch(null);
    setExportUnreadable([]);
  }, [sessionSub, setUsage, setAllowance, setLastStop, setMoreRequest, setRestoreNotice, setSignInAgainFailed,
    setIkConnected, setDictation, setAnnouncement, setExportUnreadable]);

  // Personal dictation words belong to the signed-in account: a real switch clears any other account's words,
  // sign-out clears them below, and a session that merely expires keeps them for the same account's return.
  useEffect(() => {
    trackPersonalWordsAccount(sessionSub);
    trackMyDetailsAccount(sessionSub);
  }, [sessionSub]);

  // One relay answer decides both the approval and the usage meter: the drafts of a new
  // account are not opened before it, whatever the screen does with the numbers. The account's
  // id alone is the trigger, so a renewed token of the same account asks nothing again.
  useEffect(() => {
    if (sessionSub === null) {
      setUsage(null);
      setUsageLoading(false);
      setUsageError(null);
      setGateState(null);
      setIkConnected(null);
      setDictation(undefined);
      setAnnouncement(undefined);
      setPapersSwitch(null);
      return;
    }

    const sub = sessionSub;
    const askSeq = ++meAskSeq.current;
    let cancelled = false;
    const knownHere = approval.isApproved(sub);
    if (!knownHere) setGateState({ sub, gate: 'checking' });
    setUsageLoading(true);
    setUsageError(null);

    // A check that did not run (503, no connection) never denies the account: an account
    // approved here stays open, and one that was never approved says so and offers a retry.
    const notChecked = (): void => {
      if (cancelled) return;
      setUsageLoading(false);
      if (knownHere) setUsageError(USAGE_UNAVAILABLE);
      else setGateState({ sub, gate: 'unreachable' });
    };

    void relay
      .me()
      .then((result) => {
        if (cancelled) return;
        // Every finished answer, a failed or refused one too, says whether reference papers are on for this account.
        setPapersSwitch(papersSwitchFromMe(sub, result));
        setUsageLoading(false);
        if (result.ok) {
          approval.remember(sub);
          setGateState({ sub, gate: 'approved' });
          setUsage(result.data.usage);
          // A field the relay does not send is "not known": nothing is decided from it, and the tab keeps its own way.
          setIkConnected(typeof result.data.ikConnected === 'boolean' ? result.data.ikConnected : null);
          setDictation(result.data.dictation);
          setAnnouncement(result.data.announcement);
          const nextAllowance = parseAllowanceView(result.data.allowance);
          setAllowance(nextAllowance);
          // A stop of this visit goes away when an answer asked for after it lists no stop of that kind. A
          // paper_dollars stop is never listed there and stays until a later section succeeds or another draft opens.
          setLastStop((current) => {
            if (current === null || current.limit === 'paper_dollars') return current;
            if (askSeq <= lastStopMeSeq.current || nextAllowance === null) return current;
            return nextAllowance.stops.some((stop) => stop.limit === current.limit) ? current : null;
          });
          return;
        }
        if (result.status === 401) {
          // An ended token never closes the open draft in one sign-in redirect mode: the session stays on the
          // screen and the relay refuses a dead token by itself. The older button path behaves as before.
          if (isOneSignIn(auth) && auth.mode() === 'redirect') {
            notChecked();
            return;
          }
          // A token the relay no longer accepts is a way out of the account: My details leave with it, as the
          // personal words do on a sign-out.
          clearMyDetails(sub);
          auth.signOut();
          return;
        }
        if (result.status === 403 || result.code === 'not_allowed') {
          // The flag is forgotten so the next visit is checked before anything opens.
          approval.forget(sub);
          setGateState({ sub, gate: 'denied' });
          setUsage(null);
          setAllowance(null);
          setLastStop(null);
          return;
        }
        notChecked();
      })
      .catch(() => {
        if (!cancelled) setPapersSwitch({ sub, on: false });
        notChecked();
      });

    return () => {
      cancelled = true;
    };
  }, [sessionSub, relay, auth, approval, reloadToken, setUsage, setUsageLoading, setUsageError, setIkConnected,
    setDictation, setAnnouncement, setAllowance, setLastStop]);

  // After a relay call the usage meter is re-read. This never reopens the account or the
  // draft: a check or a draft must not be interrupted by its own refresh.
  const refreshMe = useCallback((): void => {
    setReloadToken((token) => token + 1);
  }, []);

  // Request more for a stopped draft: the note and the limit go to the relay's own path and nowhere else. A failed
  // answer leaves the banner offering another try with the note still typed there.
  const sendMoreRequest = useCallback((note: string): void => {
    const stop = lastStop ?? allowance?.stops[0] ?? null;
    const limit: LimitKind | null = stop === null ? null : stop.limit;
    const sentFor = bannerStopKey;
    const seq = ++moreSeq.current;
    const sub = subNowRef.current;
    setMoreRequest('sending');
    const finish = (state: AllowanceRequest): void => {
      if (seq !== moreSeq.current || subNowRef.current !== sub) return;
      // An answer for a stop that moved on while the request ran never reads as sent for the new one.
      setMoreRequest(state === 'sent' && sentFor !== bannerStopKeyRef.current ? 'none' : state);
    };
    const workspace = relayWorkspace;
    if (workspace === undefined) {
      finish('failed');
      return;
    }
    let token: string | null;
    try {
      token = workspace.getIdToken();
    } catch {
      finish('failed');
      return;
    }
    if (token === null || token === '') {
      finish('failed');
      return;
    }
    const url = `${workspace.relayBaseUrl.replace(/\/+$/, '')}${REQUEST_MORE_PATH}`;
    // A request that never answers is given up after the same wait as the app's other short relay calls: only this
    // request is aborted, what answers later is dropped, and the banner offers another try. Nothing is sent again by
    // itself.
    moreAsk.current?.stop();
    const ask = askMoreRequest(workspace.fetchImpl, url, token, limit, note, LOOKUP_WAIT_MS);
    moreAsk.current = ask;
    void ask.done.then((parsed) => finish(parsed === null ? 'failed' : 'sent'));
  }, [lastStop, allowance, relayWorkspace, bannerStopKey, setMoreRequest]);

  // The dictation seconds belong to the UTC day: when the day changes while the page stays open, /v1/me is read
  // again so the minutes line starts the new day without a reload. The timer is set again for the next day.
  useEffect(() => {
    if (sessionSub === null) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (): void => {
      timer = setTimeout(() => {
        timer = null;
        refreshMe();
        schedule();
      }, msUntilNextUtcDay(now()) + UTC_DAY_MARGIN_MS);
    };
    schedule();
    return () => {
      if (timer !== null) clearTimeout(timer);
    };
  }, [sessionSub, now, refreshMe]);

  // Coming back to the page after more than five minutes away: the dictation allowance may have moved or the day
  // may have changed, so /v1/me is read again. A shorter look away asks nothing.
  useEffect(() => {
    if (sessionSub === null) return undefined;
    let hiddenAt: number | null = null;
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        if (hiddenAt === null) hiddenAt = Date.now();
        return;
      }
      const since = hiddenAt;
      hiddenAt = null;
      if (since !== null && Date.now() - since > DICTATION_VISIBILITY_REFRESH_MS) refreshMe();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [sessionSub, refreshMe]);

  const retry = useCallback((): void => {
    // The usage notice only asks the relay again; an open draft and its words are never touched. A store
    // that failed to open is the one storage retried here, because the relay check cannot open it.
    if (usageError !== null) {
      setUsageError(null);
      setReloadToken((token) => token + 1);
      if (drafts.account === null) drafts.retry();
      return;
    }
    setUsageError(null);
    setRestoreNotice(null);
    setReloadToken((token) => token + 1);
    drafts.retry();
  }, [drafts, usageError, setUsageError, setRestoreNotice]);

  // The way back from a check that could not run: the relay is asked again, and nothing
  // else of the account is touched.
  const checkAgain = useCallback((): void => {
    setUsageError(null);
    setReloadToken((token) => token + 1);
  }, [setUsageError]);

  const signOutNow = useCallback((): void => {
    // Personal words are cleared on sign-out, before the session ends, so they never outlive the advocate here.
    // Only this sign-out and a real account switch clear them; a session that expires alone keeps them stored.
    clearStoredWords();
    // The client questions memo of this account's drafts goes too: it outlived sign-out on a shared device.
    if (subNowRef.current !== null) clearAllClientQuestionsMemos(subNowRef.current);
    // My details are this account's own and are cleared with the other per-account settings on the way out.
    clearMyDetails(subNowRef.current);
    auth.signOut();
  }, [auth]);

  // The fact texts kept to speed up typing belong to the open draft: another draft starts with none of them.
  useEffect(() => {
    clearFactDetailCache();
  }, [drafts.openId]);

  // Sign in again writes the open draft first and leaves for Google only when it answered true. Pressing it keeps
  // the advocate's present Drive choice: a session with the Drive grant asks for Drive again, one without asks for
  // the sign-in alone. False or a rejection keeps the page and says the draft could not be saved.
  const signInAgain = useCallback((): void => {
    if (oneSignIn === null) return;
    setSignInAgainFailed(false);
    const drive = oneSignIn.driveGranted();
    if (drafts.openId === null) {
      oneSignIn.begin({ drive });
      return;
    }
    const leave = (): void => {
      void flushOpenDraft().then((saved) => {
        if (!saved) {
          setSignInAgainFailed(true);
          return;
        }
        // Dictation started while the save was pending stops and asks the same question before the page goes. Its
        // "Close anyway" runs this whole leave again: the draft is saved once more before the page goes.
        const late = dictationGuard.current;
        if (late !== null && late.hasPending()) {
          late.stopRecording();
          setLeaveAsk({ kind: 'closeAnyway', proceed: leave, onNotSaved: () => setSignInAgainFailed(true) });
          return;
        }
        oneSignIn.begin({ drive });
      });
    };
    const leaveNow = (): void => {
      checkDictationLeave('closeAnyway', leave, () => setSignInAgainFailed(true));
    };
    const ask = askUnsavedRef.current;
    if (ask === null) leaveNow();
    else ask(leaveNow, () => undefined, 'list', undefined, true);
  }, [oneSignIn, drafts.openId, flushOpenDraft, checkDictationLeave, setSignInAgainFailed]);
  // Disconnect asks Google to withdraw the whole permission. Only a clear true is a confirmed withdrawal: the sync
  // session stops and the quiet line says this device only, while DisconnectDrive stays on the page to say so.
  const disconnectGoogle = useCallback(async (): Promise<boolean> => {
    if (oneSignIn === null) return false;
    const done = await oneSignIn.disconnectDrive();
    if (done === true) drafts.driveDisconnected();
    return done;
  }, [oneSignIn, drafts]);

  // Runs on the case store of the signed-in account and closes it. undefined, with nothing opened, while the switch is off.
  const caseDeps = p.caseRegister;
  const caseAccount = session?.sub ?? null;
  const withCases = useCallback(async <R,>(run: (cases: CaseStore) => Promise<R>): Promise<R | undefined> => {
    if (caseDeps === undefined || caseAccount === null) return undefined;
    const cases = await caseDeps.openStore(caseAccount);
    try {
      return await run(cases);
    } finally {
      cases.close();
    }
  }, [caseDeps, caseAccount]);

  const exportBackup = useCallback(
    async (password: string): Promise<Blob> => {
      if (account === null) throw new Error('No account is open');
      const store = account.store;
      const records = await store.all();
      // Drafts that cannot be read are not in the file; the backup screen names them, or says it could not check.
      const unreadable = typeof store.unreadable === 'function' ? await store.unreadable().catch(() => null) : [];
      // The advocate may have left this account while its store was read: the file would
      // hold another account's drafts, so no file is made.
      if (!isOpen(store)) throw new Error('The account changed');
      // With the case register on, the cases go into the file too, the deleted ones as well. A register that can't be
      // read stops the backup: a file without it would look complete.
      const cases = await withCases((held) => held.all()) ?? [];
      if (!isOpen(store)) throw new Error('The account changed');
      const payload = { schemaVersion: 1 as const, exportedAt: now(), drafts: records, ...(cases.length === 0 ? {} : { cases }),
        defectChecks: getDefectSettings(), settings: { reportOrder: readReportOrder() } };
      // The export screen says the file is ready only after the same check the import makes of it: a file that
      // restore would refuse is never announced as ready. The file keeps each draft as it is, without the A4
      // default the import fills in for an old draft that has no paperSize, so a later import still says A4 was
      // used. Only a date that is not a real date is cleared to null here, and the export screen names that draft.
      const checked = checkBackupPayload(payload);
      const drafts: DraftRecord[] = [];
      const clearedTitles: string[] = [];
      for (const draft of records) {
        const meta = draft.meta as unknown as Record<string, unknown>;
        const dueBad = badStoredDate(meta.dueDate);
        const nextBad = badStoredDate(meta.nextDate);
        if (!dueBad && !nextBad) {
          drafts.push(draft);
          continue;
        }
        // A tombstone keeps its cleared date in the file too, but the note names only drafts the advocate still has.
        if (!draft.meta.deleted) clearedTitles.push(draft.meta.title);
        drafts.push({
          ...draft,
          meta: {
            ...draft.meta,
            ...(dueBad ? { dueDate: null } : {}),
            ...(nextBad ? { nextDate: null } : {}),
          },
        } as DraftRecord);
      }
      const file = await encryptBackup({ ...checked, drafts }, password);
      // The same check once more: the encryption takes long enough for the account to change.
      if (!isOpen(store)) throw new Error('The account changed');
      // Only a date left out of this file is announced: a clean export leaves an earlier restore notice in place.
      if (clearedTitles.length > 0) {
        setRestoreNotice(t('backup.export_date_left_out_note', { titles: namedDraftTitles(clearedTitles, t) }));
      }
      // The backup screen says how many drafts are not in the file, once the file is made.
      setExportUnreadable(unreadable);
      return new Blob([JSON.stringify(file)], { type: 'application/json' });
    },
    [account, isOpen, now, t, withCases, setRestoreNotice, setExportUnreadable],
  );

  // The case host of the open draft as it stands now: the backup import reads the register of the open draft again
  // through it, after the restored cases went straight into the case store.
  const caseHostRef = useRef<ReturnType<typeof useCaseHost>>(undefined);

  const importBackup = useCallback(
    async (file: File, password: string): Promise<{
      imported: number; conflictCopies: number; failed?: number; defaultPaperTitles?: string[]; clearedDateTitles?: string[]; removedTitles?: string[];
    }> => {
      if (account === null) throw new Error('No account is open');
      const store = account.store;
      setRestoreNotice(null);

      // A bad password or a file that is not a backup throws before anything is written.
      const text = await file.text();
      let parsedFile: unknown;
      try {
        parsedFile = JSON.parse(text);
      } catch {
        // A file whose bytes are not JSON at all is not an Arzi backup; give it the same code the
        // decrypt path uses so the panel names the file instead of sending the advocate to the password.
        // A text that starts as an Arzi backup is a cut-off or damaged copy of one, not a foreign file.
        const error = new Error('backup contents are not readable') as Error & { code: string; reason?: string };
        error.code = 'bad_format';
        if (looksLikeArziBackup(text)) error.reason = DAMAGED_FILE;
        throw error;
      }
      const payload = await decryptBackup(parsedFile, password);
      // Decryption takes long enough for the account to change. No restore and no settings change for an account
      // that was left.
      if (!isOpen(store)) throw new Error('The account changed');
      const outcome = await restoreBackup(payload.drafts, {
        store,
        merge: mergeDrafts,
        now,
        newId,
        isCurrent: () => isOpen(store),
        deviceId: account.deviceId,
      });

      // The cases of the file are merged, never written over. A file that holds none changes no case.
      const cases = payload.cases ?? [];
      const restored = cases.length === 0 ? null
        : await withCases((held) => restoreCases(cases, held, () => isOpen(store))).catch(() => ({ restored: 0, deleted: 0, failed: cases.length }));
      // The cases went straight into the case store: the open draft's register is read again too, so its panel and
      // the download checks show the restored case and not what was there before the import.
      if (restored !== null) caseHostRef.current?.reload();
      // No answer: the case register is switched off on this device, so the cases stay in the file only and that is said.
      const casesLeft = cases.length > 0 && restored === undefined;

      await reload();
      // The settings in the file become this device's again only after every draft was restored for the account that
      // is still open; a failed or partial restore changes no setting, so an older file cannot overwrite what this
      // device wrote later. The defect checks come back when the file holds them, the report order cleaned on the way
      // in; an older file leaves this device's as they are.
      // A setting that really changed is said, because the one this device held is gone.
      const settingsNow = (): [string, string] => [JSON.stringify(getDefectSettings()), readReportOrder().join()];
      const [checksBefore, orderBefore] = settingsNow();
      if (isOpen(store) && outcome.failed === 0) {
        if (payload.defectChecks !== undefined) saveDefectSettings(payload.defectChecks);
        if (payload.settings?.reportOrder !== undefined) writeReportOrder(payload.settings.reportOrder);
      }
      const [checksAfter, orderAfter] = settingsNow();
      const settingsNote = [
        ...(checksAfter === checksBefore ? [] : [t('backup.checks_replaced')]),
        ...(orderAfter === orderBefore ? [] : [t('backup.report_order_replaced')]),
      ];
      // The account may have changed while the drafts were written: a restore of the
      // account that was left says nothing on the next account's screen.
      if (isOpen(store) && (outcome.failed > 0 || (restored?.failed ?? 0) > 0)) {
        // Said whole it is put into the language of the screen where it is shown; joined to others it must be here.
        setRestoreNotice(settingsNote.length === 0 ? PART_OF_BACKUP_LOST
          : [showInLang(t, PART_OF_BACKUP_LOST), ...settingsNote].join(' '));
      }
      else if (isOpen(store)) {
        const registers = [
          ...((restored?.restored ?? 0) > 0 ? [t('case_register.restored', { count: restored?.restored ?? 0 })] : []),
          ...((restored?.deleted ?? 0) > 0 ? [t('case_register.stays_deleted', { count: restored?.deleted ?? 0 })] : []),
        ].join('. ');
        const notes = [
          ...(registers === '' ? [] : [settingsNote.length === 0 ? registers : `${registers}.`]),
          ...(casesLeft ? [t('case_register.not_restored_off')] : []),
          ...settingsNote,
        ];
        if (notes.length > 0) setRestoreNotice(notes.join(' '));
      }
      return {
        imported: outcome.imported,
        conflictCopies: outcome.conflictCopies,
        // A restore of the account that was left reports no failure on the next account's screen either.
        failed: isOpen(store) ? outcome.failed : 0,
        ...(outcome.defaultPaperTitles === undefined ? {} : { defaultPaperTitles: outcome.defaultPaperTitles }),
        ...(outcome.clearedDateTitles === undefined ? {} : { clearedDateTitles: outcome.clearedDateTitles }),
        // Like the failure above, a removal is named only while its own account is still open.
        ...(isOpen(store) && outcome.removedTitles !== undefined ? { removedTitles: outcome.removedTitles } : {}),
      };
    },
    [account, isOpen, now, newId, reload, withCases, t, setRestoreNotice],
  );

  const askForPersistence = useCallback((): void => {
    void requestPersistence().then((state) => setPersistence(state));
  }, [requestPersistence]);

  // --- The open draft, the view in front of it, and the question that deletes it. Every hook lives here, above the
  // early returns, so the order of the hooks is the same whatever the account is doing.

  // What was typed in Due's Dates sheet and not yet stored, and the writes that failed: held here, above the view
  // switch and keyed by account and draft, so Back and a move away while a write is on its way lose nothing.
  const duePending = useDueDatesPending(sessionSub ?? '', drafts.updateMeta);

  // The control that opened the open draft, so closing it puts the keyboard back where it came from.
  const openerRef = useRef<HTMLElement | null>(null);
  // The control pressed while another draft was open with pending dictation, kept until the notice is answered.
  const pendingOpenerRef = useRef<HTMLElement | null>(null);
  const returnFocusToOpener = useRef(false);
  // The account (its sub and the store generation) that opened the open workspace. The stage the workspace is on is
  // kept only for that owner: on an account switch there is a render where the new sub and the old open draft meet,
  // and nothing of the old draft may be written under the new account (review 23).
  const workspaceOwnerRef = useRef<{ sub: string; generation: number; id: string } | null>(null);
  const ownerSubRef = useRef(sessionSub);
  ownerSubRef.current = sessionSub;
  const ownerAccountRef = useRef(account);
  ownerAccountRef.current = account;
  const { open: openDraftId } = drafts;
  const openById = useCallback((id: string | null): void => {
    const sub = ownerSubRef.current;
    const generation = ownerAccountRef.current?.generation;
    workspaceOwnerRef.current = id === null || sub === null || generation === undefined ? null : { sub, generation, id };
    if (id !== glanceRef.current) glanceRef.current = null;
    openDraftId(id);
  }, [openDraftId]);
  // The draft the advocate chose while dictation was pending; the choice in the page is asked before opening it.
  const [pendingOpenId, setPendingOpenId] = useState<string | null>(null);
  // The stage asked for with that draft: a list press asks for Brief, Back or Forward for its own place's stage.
  const pendingOpenStageRef = useRef<Stage>('brief');
  // Back or Forward asked for a ghost (deleted or unknown) draft entry while dictation was pending: "Close anyway"
  // runs this fallback after the flush instead of opening a draft.
  const pendingGhostRef = useRef<(() => void) | null>(null);
  // Whether the pending question was asked by Back or Forward ('place') or by a press in a list ('list').
  const pendingOpenByRef = useRef<'list' | 'place'>('list');
  // Whether the list press that waits on that question opens its draft as a glance (see openDraft), once it opens.
  const pendingGlanceRef = useRef<boolean | undefined>(undefined);
  // Counts the asks to show a draft: an awaited flush answers the latest ask only.
  const switchSeq = useRef(0);
  const switchSaving = useCallback((): boolean => (
    switchSaveSeqRef.current !== 0 && switchSaveSeqRef.current === switchSeq.current
  ), []);
  // The dictation provider's own subscription to the switch save: its subscribers re-render when a save ends
  // (stored, refused or replaced by a newer switch), so the recording kept behind the list stops at the end of
  // the save without the app's routing state changing.
  const switchSavingListenersRef = useRef<Set<() => void>>(new Set());
  const subscribeSwitchSaving = useCallback((listener: () => void): (() => void) => {
    switchSavingListenersRef.current.add(listener);
    return () => {
      switchSavingListenersRef.current.delete(listener);
    };
  }, []);
  const notifySwitchSaving = useCallback((): void => {
    for (const listener of [...switchSavingListenersRef.current]) listener();
  }, []);
  // The account and the open draft a queued history question belongs to (finding 5, review 2): a queued question is
  // dropped when either changes before it runs, so it never asks for another account or draft.
  const askSessionRef = useRef(sessionSub);
  askSessionRef.current = sessionSub;
  const askOpenIdRef = useRef(drafts.openId);
  askOpenIdRef.current = drafts.openId;
  // The address handles of useNavHistory (replace the next entry, put a kept place back in the address).
  const navHandleRef = useRef<NavHistoryHandle | null>(null);
  // The "Go back" answer of that notice: the keyboard moves to it when the notice appears.
  const goBackButtonRef = useRef<HTMLButtonElement | null>(null);

  // Opening a draft, or coming back to it, starts at the top of it: the first words read are the draft's own name.
  // A question about opening another draft belongs to the draft that was open when it was asked, so it goes with it.
  const bringDraftToFront = useCallback((): void => {
    setPendingOpenId(null);
    pendingOpenerRef.current = null;
    pendingGhostRef.current = null;
    pendingOpenByRef.current = 'list';
    setDraftInFront(true);
    setFrontSignal((count) => count + 1);
  }, []);

  // The open draft changing (closed, opened, replaced) or the account changing ends the question with the draft it
  // was asked about: no notice of an earlier session stays on screen and no leftover "Close anyway" opens its id.
  useEffect(() => {
    setPendingOpenId(null);
    pendingOpenerRef.current = null;
    pendingGhostRef.current = null;
    pendingOpenByRef.current = 'list';
    setLeaveAsk(null);
    // A held address never outlives the draft it was held for.
    heldRef.current = null;
    setHeldPlace(null);
  }, [drafts.openId, sessionSub]);

  // An account change cancels an awaited "Close anyway" or switch: the flush it waits on can answer under the
  // new account, and its answer must not open the previous account's draft. This is its own effect, so an
  // openId change never cancels a switch started in the same tick.
  useEffect(() => {
    switchSeq.current += 1;
  }, [sessionSub]);

  // The open draft's unsaved-edits guard, filled by MatterWorkspace while it is mounted, and whether an old address
  // waiting on the dictation question is to be replaced once the advocate answers Close anyway.
  const unsavedGuard = useRef<UnsavedGuardHandle | null>(null);
  const pendingReplaceRef = useRef(false);
  const frontNowRef = useRef(draftInFront);
  frontNowRef.current = draftInFront;
  // One guard before anything that abandons the open workspace: with an unfinished edit, the workspace's own choice
  // asks first (the draft comes in front so the choice can be seen); Keep editing runs refuse, anything else proceed.
  // A press in a list that was refused because the open draft's last change could not be written: the list says why
  // (review 6 m8), in the words the draft's own Close uses, until the next switch is asked for.
  const [listPressRefused, setListPressRefused] = useState(false);
  //
  // For a Back or Forward (by 'place') the committed history does not move while the question is open: the browser
  // goes back to the entry of the place still shown first, the address is held on that place while the draft comes
  // in front to show the choice, Keep editing puts back what was in front, and Save or Discard first moves the
  // browser to the entry asked for again (awaited) and only then runs the move. Either way the Forward trail stays.
  // A list press keeps editing in the draft that asked: the keyboard goes back to the pressed control when it can
  // still be seen, otherwise to the workspace heading.
  const endHold = useCallback((restoreFront: boolean): void => {
    const held = heldRef.current;
    if (held === null) return;
    heldRef.current = null;
    setHeldPlace(null);
    if (restoreFront) setDraftInFront(held.front);
  }, []);
  // Answers false when the press was refused because the question was already open: the caller then changes nothing
  // of its own. `accepted` runs once the press is taken (at once, before the question opens or the action runs), so a
  // caller's own state change (the list a draft was opened from, a closed delete question) never follows a refused
  // press (review 23).
  // `leaves` says that the move closes the open draft, so the answer of a section being drafted is asked about too;
  // 'reload' (the Reload of the new-version line) also asks about a document reading whose answer is due, and only
  // there, so the other ways of leaving ask exactly what they asked before.
  const askUnsaved = useCallback((proceed: () => void, refuse: () => void, by: 'list' | 'place' = 'list',
    accepted?: () => void, leaves: boolean | 'reload' = false): boolean => {
    const handle = unsavedGuard.current;
    handle?.dropLeaving();
    // The unsaved-words question is already open (review 20, review 23): the first question stays and this press is
    // refused before anything else happens, even when no edit is pending any more. No sheet closes, no place is held,
    // the draft is not brought in front; the guard says to answer the open question first (on screen and aloud). A
    // refused Back or Forward takes the browser back to the entry of the place still shown, as Keep editing would, so
    // the address keeps following the app; the move the first question will replay is left as it was.
    if (handle !== null && handle.isAsking()) {
      if (!handle.guard(proceed, refuse, leaves)) {
        if (by === 'place') navHandleRef.current?.returnToShown(true);
        refuse();
        return false;
      }
      return true;
    }
    accepted?.();
    if (handle === null || handle.pending(leaves).length === 0) {
      proceed();
      return true;
    }
    // A phone's full-width sheet would cover the question and make everything behind it inert: it closes first.
    closeModalSheets();
    if (by === 'place') {
      const shown = placeNowRef.current;
      if (shown !== null && heldRef.current === null) {
        heldRef.current = { place: shown, front: frontNowRef.current };
        setHeldPlace(shown);
      }
      // The move this question replays on Save or Discard is its own, captured now: a later refused move cannot
      // change it.
      const replay = navHandleRef.current?.returnToShown() ?? null;
      if (!frontNowRef.current) setDraftInFront(true);
      const sessionAtAsk = askSessionRef.current;
      const draftAtAsk = askOpenIdRef.current;
      const ask = (): void => {
        if (askSessionRef.current !== sessionAtAsk || askOpenIdRef.current !== draftAtAsk) return;
        handle.guard(() => {
          // The move runs only once the browser is back on the very entry the question held (review 25): when it went
          // anywhere else, or never moved, nothing runs and the place still shown stays, as Keep editing leaves it.
          void (navHandleRef.current?.goAgain(replay) ?? Promise.resolve(true)).then((arrived) => {
            if (arrived) proceed();
            else endHold(true);
          });
        }, (withdrawn) => { endHold(withdrawn !== true); }, leaves);
      };
      // The question opens once the browser is back on the entry shown, so its address and the answer's replay agree.
      const nav = navHandleRef.current;
      if (nav !== null) nav.whenSettled(ask);
      else ask();
      return true;
    }
    if (!frontNowRef.current) setDraftInFront(true);
    handle.guard(proceed, (withdrawn) => {
      refuse();
      if (withdrawn !== true) focusWorkspaceIfLost();
    }, leaves);
    return true;
  }, [endHold]);
  askUnsavedRef.current = askUnsaved;

  // Saves the open draft before the page goes to the same address (Reload): dictation still waiting is asked about
  // first, then unsaved words and a due answer (leaves: the draft closes with the page; 'reload' also asks about a
  // document reading whose answer is on its way), and only a saved draft goes. A save that answers false stays and
  // refuses. Dictation started while the save was pending stops and asks the same question before the page goes;
  // its "Close anyway" runs this whole way again, so the draft is saved once more and the questions asked again.
  const saveBeforeLeaveRef = useRef<(then: () => void, onNotSaved: () => void) => void>(() => undefined);
  const saveBeforeLeave = useCallback((then: () => void, onNotSaved: () => void): void => {
    const save = (): void => {
      // Anything already waiting here was answered by the guard before this save began (the advocate chose to leave
      // it): only what starts while the save is on its way is looked for again before the page goes.
      const keptAtStart = new Set(unsavedGuard.current?.pending('reload') ?? []);
      const typedAtStart = formTypedRef.current;
      const noteAtStart = allowanceUnfinishedRef.current;
      void flushOpenDraft().then((saved) => {
        if (!saved) {
          onNotSaved();
          return;
        }
        const late = dictationGuard.current;
        if (late !== null && late.hasPending()) {
          late.stopRecording();
          setLeaveAsk({ kind: 'closeAnyway', proceed: () => saveBeforeLeaveRef.current(then, onNotSaved), onNotSaved });
          return;
        }
        if (formTypedRef.current && !typedAtStart) {
          setNewVersionTypedAsk(true);
          return;
        }
        if (allowanceUnfinishedRef.current && !noteAtStart) {
          setNewVersionNoteAsk(true);
          return;
        }
        if (unsavedGuard.current?.isAsking() === true
          || (unsavedGuard.current?.pending('reload') ?? []).some((id) => !keptAtStart.has(id))) {
          askUnsaved(save, () => undefined, 'list', undefined, 'reload');
          return;
        }
        then();
      });
    };
    checkDictationLeave('closeAnyway', () => {
      askUnsaved(save, () => undefined, 'list', undefined, 'reload');
    }, onNotSaved);
  }, [flushOpenDraft, checkDictationLeave, askUnsaved]);
  saveBeforeLeaveRef.current = saveBeforeLeave;

  // Turning the trial off in Settings takes the mark out; the switches are read at load, so the page is reloaded once
  // the open draft is saved, and stays with the alert when it could not be saved.
  const [tryOffUnsaved, setTryOffUnsaved] = useState(false);
  const turnOffTrial = useCallback((): void => {
    setTryOffUnsaved(false);
    saveBeforeLeave(() => window.location.reload(), () => setTryOffUnsaved(true));
  }, [saveBeforeLeave]);

  // A new version is ready: shown only when nothing waits to be saved (asked again every 5 s while the version is
  // found), kept once shown so it never blinks while typing, and Later hides it until the next page load. Nothing
  // waits means unsaved words, an answer on its way (a section, the facts, or a document reading: a question, a
  // summary or a review), dictation, and words typed in the new draft form. The press goes the guarded way above, and
  // a save that fails stays and says nothing was reloaded.
  const newVersionFound = useNewVersion();
  const [newVersionShown, setNewVersionShown] = useState(false);
  const [newVersionLater, setNewVersionLater] = useState(false);
  const [newVersionUnsaved, setNewVersionUnsaved] = useState(false);
  const [newVersionTypedAsk, setNewVersionTypedAsk] = useState(false);
  // A Request more note typed or a send on its way: reported by the banner, asked about by Reload in words of its own.
  const [newVersionNoteAsk, setNewVersionNoteAsk] = useState(false);
  const allowanceUnfinishedRef = useRef(false);
  const reportAllowanceUnfinished = useCallback((unfinished: boolean): void => {
    allowanceUnfinishedRef.current = unfinished;
  }, []);
  const noteAskId = useId();
  const noteAskStayRef = useRef<HTMLButtonElement | null>(null);
  const typedAskId = useId();
  const typedAskStayRef = useRef<HTMLButtonElement | null>(null);
  const reloadButtonRef = useRef<HTMLButtonElement | null>(null);
  // The typed new-draft question is read aloud once and takes the focus on Stay here, the answer that loses nothing,
  // as the unsaved-words and leave-while-drafting choices do. Stay here gives the focus back to Reload.
  useEffect(() => {
    if (!newVersionTypedAsk) return;
    announce(t('frame.new_version.typed'));
    typedAskStayRef.current?.focus();
  }, [newVersionTypedAsk, t]);
  const stayOnTypedAsk = useCallback((): void => {
    setNewVersionTypedAsk(false);
    reloadButtonRef.current?.focus();
  }, []);
  useEffect(() => {
    if (!newVersionNoteAsk) return;
    announce(t('frame.new_version.unsent_request'));
    noteAskStayRef.current?.focus();
  }, [newVersionNoteAsk, t]);
  const stayOnNoteAsk = useCallback((): void => {
    setNewVersionNoteAsk(false);
    reloadButtonRef.current?.focus();
  }, []);
  const formTypedRef = useRef(false);
  const reportFormTyped = useCallback((typed: boolean): void => { formTypedRef.current = typed; }, []);
  const versionBusy = useCallback((): boolean =>
    unsavedGuard.current?.isAsking() === true ||
    (unsavedGuard.current?.pending('reload').length ?? 0) > 0 ||
    dictationGuard.current?.hasPending() === true ||
    formTypedRef.current ||
    allowanceUnfinishedRef.current, []);
  useEffect(() => {
    if (!newVersionFound || newVersionShown) return undefined;
    const check = (): void => {
      if (!versionBusy()) setNewVersionShown(true);
    };
    const id = setInterval(check, 5_000);
    check();
    return () => clearInterval(id);
  }, [newVersionFound, newVersionShown, versionBusy]);
  const reloadNow = useCallback((): void => {
    setNewVersionUnsaved(false);
    saveBeforeLeave(() => window.location.reload(), () => setNewVersionUnsaved(true));
  }, [saveBeforeLeave]);
  // Words typed in the new draft form are saved nowhere: Reload asks about them first, in words of their own.
  const reloadForNewVersion = useCallback((): void => {
    if (formTypedRef.current) {
      setNewVersionTypedAsk(true);
      return;
    }
    if (allowanceUnfinishedRef.current) {
      setNewVersionNoteAsk(true);
      return;
    }
    reloadNow();
  }, [reloadNow]);

  // The one bounded sign-out save: it shows the signing-out state, races the open draft's flush against the limit
  // and calls onDone with the answer (or a timeout), unless the wait was called off first or the account changed.
  const startSignOutWait = useCallback((onDone: (saved: boolean, timedOut: boolean) => void): void => {
    cancelSignOutWaitRef.current?.();
    const signOutSub = subNowRef.current;
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopListening: (() => void) | null = null;
    const clearWait = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (stopListening !== null) stopListening();
      stopListening = null;
      setSignOutWaiting(false);
    };
    const cancel = (): void => {
      if (finished) return;
      finished = true;
      clearWait();
      if (cancelSignOutWaitRef.current === cancel) cancelSignOutWaitRef.current = null;
    };
    cancelSignOutWaitRef.current = cancel;
    setSignOutWaiting(true);
    // A new recording takes the page back: sign-out never runs in the middle of it.
    const guard = dictationGuard.current;
    if (guard !== null) stopListening = guard.onStart(cancel);
    const finish = (saved: boolean, timedOut: boolean): void => {
      if (finished) return;
      finished = true;
      clearWait();
      if (cancelSignOutWaitRef.current === cancel) cancelSignOutWaitRef.current = null;
      // A different account (or none) is signed in now: its sign-out is not ours to run.
      if (signOutSub === null || subNowRef.current !== signOutSub) return;
      onDone(saved, timedOut);
    };
    timer = setTimeout(() => finish(false, true), SIGN_OUT_FLUSH_LIMIT_MS);
    void flushOpenDraft().then((saved) => finish(saved, false), () => finish(false, false));
  }, [flushOpenDraft]);

  // Saves the open draft and signs out only when the save answered true within the limit. A failed or unanswered
  // save stays signed in with the not-saved notice, from which "Sign out anyway" tries once more and then signs out
  // even when it still cannot be saved. Speech started while the save waited stops and asks the sign-out question,
  // whose answer runs this whole leave again.
  const signOutLeaveRef = useRef<() => void>(() => undefined);
  const signOutLeave = useCallback((): void => {
    startSignOutWait((saved) => {
      if (!saved) {
        setSignOutNotSaved(true);
        return;
      }
      const late = dictationGuard.current;
      if (late !== null && late.hasPending()) {
        late.stopRecording();
        setLeaveAsk({ kind: 'signOut', proceed: () => signOutLeaveRef.current(),
          onNotSaved: () => setSignOutNotSaved(true) });
        return;
      }
      signOutNow();
    });
  }, [startSignOutWait, signOutNow]);
  signOutLeaveRef.current = signOutLeave;

  // "Sign out anyway" on the not-saved notice: a save is tried once more, but the press signs out even when that
  // still fails (the notice already said the last change is not saved). A save that never settles (a stalled
  // database) must not block sign-out on a shared computer, so the wait is bounded and then signs out. Dictation
  // started after the notice appeared is asked about first, and its own "Sign out anyway" then signs out without a
  // further save standing in the way.
  const signOutAnyway = useCallback((): void => {
    setSignOutNotSaved(false);
    startSignOutWait(() => {
      const late = dictationGuard.current;
      if (late !== null && late.hasPending()) {
        late.stopRecording();
        setLeaveAsk({ kind: 'signOut', allowUnsaved: true, proceed: signOutNow,
          onNotSaved: () => setSignOutNotSaved(true) });
        return;
      }
      signOutNow();
    });
  }, [startSignOutWait, signOutNow]);

  // Sign out with an open draft asks the same questions as its Close: unfinished edits first, then dictation waiting
  // (with its own "Sign out anyway" choice), and saves the open draft before leaving. Forced sign-outs never come
  // here. A pending bounded wait is called off first thing, so Keep editing or a new press never leaves it running.
  const signOut = useCallback((): void => {
    cancelSignOutWaitRef.current?.();
    setSignOutNotSaved(false);
    if (drafts.openId === null) {
      signOutNow();
      return;
    }
    askUnsaved(() => {
      checkDictationLeave('signOut', () => signOutLeave(), () => setSignOutNotSaved(true));
    }, () => undefined);
  }, [drafts.openId, askUnsaved, checkDictationLeave, signOutNow, signOutLeave]);

  // Every way to show a draft goes through here: a press in a list, Back or Forward, and the draft a first load's
  // address names. A draft that is already open on its tab only changes its tab. Another draft replaces the open one:
  // if dictation is still waiting, the microphone stops and the page asks first, remembering the target draft and its
  // tab; otherwise the open draft's newest words are flushed first, and a refused write keeps the current draft and
  // place instead of leaving words behind. Dictation started while the flush waits is asked about in the same way
  // before the switch leaves.
  // `origin` is the list a press in a list was made from (Due or Drafts): the switch's own, held in this closure, so a
  // refused press while a question is open cannot change where the accepted switch returns (review 23). `accepted`
  // is the caller's own state change, made only once the press is taken. `glance` (a list press only) says whether
  // the draft opens as a glance; it is set only once the switch has really happened (review 27), so a press the
  // question or a refused write kept from opening leaves no glance behind.
  const switchToDraft = useCallback(
    (id: string, stage: Stage, opener: HTMLElement | null, by: 'list' | 'place', replaceAddress = false,
      origin: 'due' | 'drafts' = 'drafts', accepted?: () => void, glance?: boolean): void => {
      const from = drafts.openId;
      const run = (): void => {
        const seq = ++switchSeq.current;
        setListPressRefused(false);
        // Kept for "Close anyway" of the dictation question this switch may still ask.
        if (by === 'list') openFromRef.current = origin;
        const show = (): void => {
          if (seq !== switchSeq.current) return;
          endHold(false);
          setPendingOpenId(null);
          if (by === 'list') {
            openerRef.current = opener;
            pendingOpenerRef.current = null;
            setOpenNonce((nonce) => nonce + 1);
            setBackTo(origin);
          } else {
            setBackTo('drafts');
          }
          returnFocusToOpener.current = false;
          if (id !== from) openById(id);
          if (glance !== undefined) glanceRef.current = glance && id !== from ? id : null;
          // The Drafts view is set only once the switch succeeds, so a refused switch keeps the view it was on. An old
          // tab id in the address is replaced by the stage's own name in the same write.
          if (by === 'place') setView('drafts');
          if (replaceAddress) navHandleRef.current?.replaceNext();
          setWorkspaceStage(stage);
          bringDraftToFront();
          if (by === 'place') announce(t(STAGE_LABEL_KEYS[stage]));
        };
        if (id === from) {
          show();
          return;
        }
        const guard = dictationGuard.current;
        if (guard !== null && guard.hasPending()) {
          guard.stopRecording();
          endHold(true);
          closeModalSheets();
          pendingOpenerRef.current = opener;
          pendingOpenStageRef.current = stage;
          pendingOpenByRef.current = by;
          pendingGlanceRef.current = glance;
          pendingGhostRef.current = null;
          pendingReplaceRef.current = replaceAddress;
          setPendingOpenId(id);
          // The popstate has already moved the browser to the entry asked for: it goes back to the entry of the place
          // still shown without rewriting either, so Forward and Back keep their trail whatever the answer.
          if (by === 'place') navHandleRef.current?.returnToShown();
          return;
        }
        switchSaveSeqRef.current = seq;
        void flushOpenDraft().then((stored) => {
          if (seq !== switchSeq.current) {
            notifySwitchSaving();
            return;
          }
          switchSaveSeqRef.current = 0;
          if (!stored) {
            // The current draft and place stay; the browser goes back to the entry of the place still shown. A press
            // in a list says on screen why nothing opened.
            endHold(true);
            if (by === 'place') navHandleRef.current?.returnToShown();
            else setListPressRefused(true);
            notifySwitchSaving();
            return;
          }
          // Speech may have started while the save was pending and the old workspace was still on screen: the guard
          // is asked again before the switch leaves and unmounts it, with the same question as before the save.
          const late = dictationGuard.current;
          if (late !== null && late.hasPending()) {
            late.stopRecording();
            endHold(true);
            closeModalSheets();
            pendingOpenerRef.current = opener;
            pendingOpenStageRef.current = stage;
            pendingOpenByRef.current = by;
            pendingGlanceRef.current = glance;
            pendingGhostRef.current = null;
            pendingReplaceRef.current = replaceAddress;
            setPendingOpenId(id);
            if (by === 'place') navHandleRef.current?.returnToShown();
            notifySwitchSaving();
            return;
          }
          show();
          notifySwitchSaving();
        });
      };
      // Another draft abandons the open one: unfinished edits are answered first, then dictation, then the flush. The
      // same draft pressed again in a list (or its Continue) starts it over on its first step, so it asks too.
      askUnsaved(run, () => undefined, by, accepted, id !== from);
    },
    [drafts.openId, openById, flushOpenDraft, bringDraftToFront, t, askUnsaved, endHold, notifySwitchSaving],
  );

  // The stage a draft was last on: in this session first, else the one kept on this device, else Brief. Never read
  // from the draft's saved meta: the stage is per device and is never synced, so moving between stages writes nothing
  // to the draft (follow-up after the phone round, review 20).
  const stageStore = useMemo(
    () => (sessionSub === null ? null : createLastStageStore(sessionSub, safeStorage('local'))),
    [sessionSub],
  );
  const resumeStageOf = useCallback((id: string): Stage => {
    const inSession = sessionSub === null ? undefined : lastStageRef.current.get(`${sessionSub}\u0000${id}`);
    return inSession ?? stageStore?.load(id) ?? 'brief';
  }, [sessionSub, stageStore]);

  // Any list of drafts opens the same way: the draft comes to the front, whatever was in front before it. The Due
  // list and the Drafts list hand the stage the draft was last on (follow-up after the phone round, review 27); any
  // other list starts on Brief. That Brief is a glance, not a choice (review 25): the stage kept for the draft stays
  // until the advocate picks a stage, so Continue and Due still resume where the draft was left. The glance is set
  // only once the switch has really happened (review 27).
  // The page's scroll place before a draft was opened from a list, put back when that draft is closed.
  const scrollBeforeDraftRef = useRef<number | null>(null);
  const restoreScrollRef = useRef<number | null>(null);
  const openDraft = useCallback(
    (id: string, clicked?: HTMLElement | null, resume?: Stage): void => {
      // A pointer click does not move focus to a button in every browser (Safari leaves the keyboard on the
      // previous control), so a list passes the row that was pressed. Without one, the focused control opened it;
      // the page body is no control, so a draft opened with nothing focused has no opener to return to.
      const active = document.activeElement;
      const opener = clicked ?? (active instanceof HTMLElement && active !== document.body ? active : null);
      if (!draftInFront && typeof window !== 'undefined' && typeof window.scrollY === 'number') {
        scrollBeforeDraftRef.current = window.scrollY;
      }
      // A question asked about one draft is never left open on another; a press refused while the unsaved-words
      // question is open closes nothing.
      switchToDraft(id, resume ?? 'brief', opener, 'list', false, view === 'due' ? 'due' : 'drafts',
        () => { setDeleteAsking(false); }, resume === undefined);
    },
    [switchToDraft, view, draftInFront],
  );
  // A Drafts row resumes its draft where it was left, as Continue and Due do (review 27): the stage the open draft is
  // on when its own row is pressed again (unless it was only glanced at, when the stage kept for it stays the one),
  // else the stage it was last on.
  const openDraftRow = useCallback(
    (id: string, clicked?: HTMLElement | null): void => {
      const stage = id === drafts.openId && glanceRef.current !== id ? workspaceStage : resumeStageOf(id);
      openDraft(id, clicked, stage);
    },
    [openDraft, drafts.openId, workspaceStage, resumeStageOf],
  );

  // "Close anyway" opens the draft the advocate chose, letting the open draft's dictation go. It starts on the tab
  // that asked for it, as any opened draft does, and closing it later returns the keyboard to the control that asked.
  const openPendingDraft = useCallback((): void => {
    if (pendingOpenId === null) return;
    const id = pendingOpenId;
    const stage = pendingOpenStageRef.current;
    const ghost = pendingGhostRef.current;
    const by = pendingOpenByRef.current;
    const opener = pendingOpenerRef.current;
    const replace = pendingReplaceRef.current;
    const glance = by === 'list' ? pendingGlanceRef.current : undefined;
    pendingGlanceRef.current = undefined;
    const seq = ++switchSeq.current;
    setPendingOpenId(null);
    pendingGhostRef.current = null;
    pendingOpenByRef.current = 'list';
    pendingReplaceRef.current = false;
    // A Back or Forward the question held: the browser goes to the entry that was asked for (no entry is rewritten),
    // so the place opens on its own entry and the trail on both sides of it stays.
    const there = by === 'place' && ghost === null ? navHandleRef.current?.goAgain() : undefined;
    void Promise.all([flushOpenDraft(), there]).then(([stored, arrived]) => {
      if (seq !== switchSeq.current) return;
      // A held move whose entry the browser did not reach opens nothing, as a refused write does.
      if (!stored || arrived === false) {
        // The current draft and place stay; the browser goes back to the entry of the place still shown.
        if (by === 'place') navHandleRef.current?.returnToShown();
        return;
      }
      if (ghost !== null) {
        ghost();
        return;
      }
      openerRef.current = opener;
      pendingOpenerRef.current = null;
      returnFocusToOpener.current = false;
      // An old tab id in the address the question held is replaced by the stage's own name, as an unasked move does.
      if (replace) navHandleRef.current?.replaceNext();
      openById(id);
      // A glance is set only now that the draft has opened (review 27).
      if (glance !== undefined) glanceRef.current = glance ? id : null;
      setWorkspaceStage(stage);
      if (by === 'list') setOpenNonce((nonce) => nonce + 1);
      setBackTo(by === 'list' ? openFromRef.current : 'drafts');
      bringDraftToFront();
    });
  }, [pendingOpenId, flushOpenDraft, openById, bringDraftToFront]);

  // "Go back" keeps the open draft and its dictation, so the keyboard returns to the row that asked to open another
  // draft; when that row is gone, it starts at the heading of what is in front: the open draft's own name when the
  // draft is the page, otherwise the heading of the view that is (the Drafts heading while the list is in front, the
  // workspace heading being folded away then). Nothing is moved in front: the list stays in front only if it was.
  const goBackFromPendingOpen = useCallback((): void => {
    setPendingOpenId(null);
    pendingGhostRef.current = null;
    pendingOpenByRef.current = 'list';
    pendingReplaceRef.current = false;
    // The address already names the place still shown: a refused draft's entry was left by returnToShown, untouched,
    // and a ghost entry was replaced when the question was asked.
    const opener = pendingOpenerRef.current;
    pendingOpenerRef.current = null;
    if (opener !== null && opener.isConnected) {
      opener.focus();
      return;
    }
    const heading = document.getElementById(draftInFront ? 'workspace-heading' : `${view}-heading`);
    if (heading !== null) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus();
    }
  }, [draftInFront, view]);

  // The question takes the focus on the answer that keeps the draft, so a second press is always a considered one.
  useEffect(() => {
    if (pendingOpenId !== null || leaveAsk !== null) goBackButtonRef.current?.focus();
  }, [pendingOpenId, leaveAsk]);

  // "Close anyway" or "Sign out anyway" saves the open draft first and drops the dictated words the question was
  // about only once the flush answered true. For a sign-out the advocate's answer already accepted dropping those
  // words: they go now and the leave runs the same bounded sign-out save as a plain Sign out, which shows the
  // not-saved notice on a failed or unanswered save instead of signing out.
  const answerLeave = useCallback((): void => {
    const ask = leaveAsk;
    if (ask === null) return;
    setLeaveAsk(null);
    if (ask.kind === 'signOut') {
      dictationGuard.current?.discardPending();
      ask.proceed();
      return;
    }
    void flushOpenDraft().then((saved) => {
      if (!saved && ask.allowUnsaved !== true) {
        ask.onNotSaved?.();
        return;
      }
      dictationGuard.current?.discardPending();
      ask.proceed();
    });
  }, [leaveAsk, flushOpenDraft]);

  // Closing a draft puts the list it was opened from in front (Due or Drafts): the status row and that list are what
  // the advocate works from next.
  const closeDraft = useCallback((): void => {
    switchSeq.current += 1;
    newPaperSeq.current += 1;
    setDeleteAsking(false);
    setPendingOpenId(null);
    pendingGhostRef.current = null;
    openById(null);
    setWorkspaceStage('brief');
    void reload();
    setView(backToRef.current);
    setBackTo('drafts');
    setNewPaperNotice(null);
    returnFocusToOpener.current = true;
    restoreScrollRef.current = scrollBeforeDraftRef.current;
    scrollBeforeDraftRef.current = null;
    setDraftInFront(false);
    setTopSignal((count) => count + 1);
  }, [openById, reload]);

  // A view the advocate chose is read from its first line, whatever the page before it was scrolled to. The focus stays
  // on the pressed button, which says which view is the current one. A list read again moves nothing.
  const [topSignal, setTopSignal] = useState(0);
  const viewRef = useRef(view);
  const focusDraftsNext = useRef(false);
  const focusViewHeadingNext = useRef(false);
  const newDraftFormRef = useRef<HTMLDivElement | null>(null);
  const newDraftFormWasOpen = useRef(false);
  viewRef.current = view;
  useEffect(() => {
    if (topSignal === 0) return;
    // Closing a draft puts the page back where the list was left; any other view starts at its first line.
    const restore = restoreScrollRef.current;
    restoreScrollRef.current = null;
    try {
      window.scrollTo(0, restore ?? 0);
    } catch {
      // A browser without scrolling keeps the page where it is.
    }
    // Credits is reached from the foot of the page, Drafts after a delete took the pressed button away, and a view
    // Back or Forward lands on has no pressed button at all, so reading starts at the view's heading.
    const focusHeading = focusDraftsNext.current || focusViewHeadingNext.current;
    focusDraftsNext.current = false;
    focusViewHeadingNext.current = false;
    const headingId = viewRef.current === 'credits' ? 'credits-heading' : focusHeading ? `${viewRef.current}-heading` : null;
    if (headingId !== null) {
      const heading = document.getElementById(headingId);
      if (heading !== null) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
  }, [topSignal]);

  // Closing the draft returns the keyboard to the row that opened it, once the view holding it is in front again.
  // This effect is declared after the scroll-to-top above, so the page is put back at its old scroll place first and
  // the focus is set with preventScroll, leaving that place alone; a row no longer at that place stays off-screen.
  // When the opener is gone, reading starts at the heading of the list the close returned to (Due or Drafts).
  useEffect(() => {
    if (draftInFront || !returnFocusToOpener.current) return;
    returnFocusToOpener.current = false;
    const opener = openerRef.current;
    if (opener !== null && opener.isConnected && opener.closest('[hidden]') === null) {
      opener.focus({ preventScroll: true });
      // The button of the New draft form is still there but folded away after the draft is made, and takes no focus.
      if (document.activeElement === opener) return;
    }
    const heading = document.getElementById(viewRef.current === 'due' ? 'due-heading' : 'drafts-heading');
    if (heading !== null) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }, [draftInFront]);

  // A press on a view puts that view in front of the open draft, which is folded away and kept, not closed.
  // The lists are read again then: a date, a title or a court written in the draft shows in them without closing it.
  const chooseView = useCallback((id: string): void => {
    setDeleteAsking(false);
    setCourtFormatsOpen(false);
    // A view the advocate picked now stands over a draft the address named on first load and that is still waiting
    // for the list: the restore must not pull the draft back in front when the list arrives.
    waitingPlaceRef.current = null;
    setDraftArriving(false);
    setPendingPlace(null);
    setPendingOpenId(null);
    pendingGhostRef.current = null;
    const next = NAV.find((item) => item.id === id)?.id ?? 'due';
    setView(next);
    // The draft is folded here, not closed: the place its list was left at is not kept for a later draft's close.
    scrollBeforeDraftRef.current = null;
    setDraftInFront(false);
    setTopSignal((count) => count + 1);
    announce(t(viewLabelKey(next)));
    void reload();
  }, [reload, t]);

  // The folded draft may still be writing its last words when a list is already in front: the list follows that write.
  const draftInFrontRef = useRef(draftInFront);
  useEffect(() => { draftInFrontRef.current = draftInFront; }, [draftInFront]);
  const draftStored = useCallback((): void => {
    if (!draftInFrontRef.current) void reload();
  }, [reload]);

  // The Credits view is reached from the foot of every signed-in screen, so it is not in the navigation and takes no
  // place of its own there.
  const openCredits = useCallback((): void => {
    setDeleteAsking(false);
    // As in chooseView: the advocate's own move wins over a draft the address named and still waits to open.
    waitingPlaceRef.current = null;
    setDraftArriving(false);
    setPendingPlace(null);
    setPendingOpenId(null);
    pendingGhostRef.current = null;
    setView('credits');
    // As in chooseView: a folded draft keeps no scroll place for a later draft's close.
    scrollBeforeDraftRef.current = null;
    setDraftInFront(false);
    setTopSignal((count) => count + 1);
  }, []);

  const deleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusToDelete = useRef(false);
  const focusedForSignal = useRef(0);
  const draftPageRef = useRef<HTMLDivElement | null>(null);

  // The heading takes the focus with tabindex -1, and the page its top. MatterWorkspace is not touched: the heading
  // is its own, and this only says where reading starts. The workspace reads its own record before it draws that
  // heading, so this waits for that heading for a moment rather than asking once. It watches the page for the heading
  // and focuses it in the same task that draws it: a timer that only looked again every few milliseconds left the
  // drawn draft with the keyboard on <body> until its next look (the week view's buttons are hidden by then).
  useEffect(() => {
    if (!routed || !draftInFront || frontSignal === 0 || focusedForSignal.current === frontSignal) return undefined;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let watcher: MutationObserver | null = null;
    const stop = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      watcher?.disconnect();
      watcher = null;
    };
    const start = (): void => {
      if (focusedForSignal.current === frontSignal) return;
      const heading = document.getElementById('workspace-heading');
      if (heading === null || draftPageRef.current?.hidden !== false) {
        // A store that has not answered within a second and a half has its own notice on screen, and nothing to focus.
        if (timer === null) {
          tries += 1;
          if (tries < 60) timer = setTimeout(() => { timer = null; start(); }, 25);
          else stop();
        }
        if (watcher === null && tries < 60 && typeof MutationObserver === 'function') {
          watcher = new MutationObserver(() => start());
          watcher.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
        }
        return;
      }
      stop();
      focusedForSignal.current = frontSignal;
      // The tabs are drawn before the heading. Someone already at work in the draft keeps the focus where it is.
      const held = document.activeElement;
      if (held !== null && held !== document.body && draftPageRef.current?.contains(held) === true) return;
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus();
      try {
        window.scrollTo(0, 0);
      } catch {
        // A browser that will not scroll has the focus in the right place all the same.
      }
    };
    start();
    return stop;
  }, [routed, draftInFront, frontSignal]);

  // The question takes the focus on the answer that keeps the draft, so a second press is always a considered one.
  useEffect(() => {
    if (deleteAsking) keepButtonRef.current?.focus();
  }, [deleteAsking]);

  // Escape is the same answer as "Keep it": the question closes and the focus goes back to the press that asked,
  // inside the still-open "Draft actions" panel. It stops there: the panel's own Escape would close it and take the
  // focus off the question, so a second Escape closes the panel from "Delete this draft" and puts the focus on More.
  // It acts only while the focus is inside the question: an Escape pressed anywhere else on the page is left to that
  // place.
  useEffect(() => {
    if (!deleteAsking) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      const question = document.getElementById('delete-question');
      const group = question === null ? null : question.closest('[role="group"]');
      const held = document.activeElement;
      if (group === null || held === null || !group.contains(held)) return;
      event.preventDefault();
      event.stopPropagation();
      setDeleteAsking(false);
      returnFocusToDelete.current = true;
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [deleteAsking]);

  useEffect(() => {
    if (deleteAsking || !returnFocusToDelete.current) return;
    returnFocusToDelete.current = false;
    deleteButtonRef.current?.focus();
  }, [deleteAsking]);

  // A delete the store refused leaves the draft open: the focus goes back to "Delete this draft", or to the notice
  // that says why when that button is not on the page.
  useEffect(() => {
    if (deleteFailedTick === 0) return;
    const button = deleteButtonRef.current;
    if (button !== null) {
      button.focus();
      return;
    }
    const notice = document.querySelector<HTMLElement>('.app-banner[role="status"]');
    if (notice !== null) {
      notice.setAttribute('tabindex', '-1');
      notice.focus();
    }
  }, [deleteFailedTick]);

  const keepDraft = useCallback((): void => {
    setDeleteAsking(false);
    returnFocusToDelete.current = true;
  }, []);

  // The second press, and only it, deletes. A delete the store refuses leaves the page on the draft, where its notice
  // says what happened, so the advocate can look at the newer draft and delete again.
  const deleteThisDraft = useCallback((): void => {
    setDeleteAsking(false);
    const id = drafts.openId;
    if (id === null || account === null) return;
    const store = account.store;
    const stages = stageStore;
    const sub = sessionSub;
    void drafts.removeDraft(id, deleteSeenRef.current ?? undefined).then(async (outcome) => {
      if (outcome === 'moved') {
        if (isOpen(store)) setDeleteFailedTick((tick) => tick + 1);
        return;
      }
      let gone: boolean;
      try {
        const record = await store.get(id);
        gone = record === null || record.meta.deleted;
      } catch {
        // A store that cannot be read keeps the draft page, where the notice of the failed delete is in sight.
        gone = false;
      }
      // The account may have been left while the delete ran: the next account's screen is told nothing.
      if (!isOpen(store)) return;
      // A delete the store refused (or a draft that changed elsewhere) leaves the page on the draft: the focus goes
      // back to "Delete this draft" or to the notice that says why.
      if (!gone) {
        setDeleteFailedTick((tick) => tick + 1);
        return;
      }
      // Whatever the deleted draft kept in the browser for Keep or Discard goes with it.
      forgetWaitingImport(id);
      forgetPastedImport(id);
      // So does the stage it was last on, in this session and on this device (review 23).
      if (sub !== null) lastStageRef.current.delete(`${sub}\u0000${id}`);
      stages?.forget(id);
      setView('drafts');
      scrollBeforeDraftRef.current = null;
      setDraftInFront(false);
      focusDraftsNext.current = true;
      setTopSignal((count) => count + 1);
    });
  }, [account, drafts, isOpen, stageStore, sessionSub]);

  // The court whose annexure checks the settings screen changes: the open draft's own court, else the default one. The
  // rules are kept on this device for that court, so the same library serves every draft filed in it. Kept above the
  // sign-in returns, as every hook of this component is, so the hook order never changes with the session.
  const annexureCourt = useMemo(() => {
    const named = editingRecord?.body.templateId;
    try {
      const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
      const resolved = resolveTemplate(typeof named === 'string' && named !== '' ? named : undefined,
        catalogue, DEFAULT_COURT_TEMPLATE_ID);
      return resolved?.template ?? standardTemplate;
    } catch {
      return standardTemplate;
    }
  }, [editingRecord]);
  const annexureRules = useAnnexureRuleLibrary(annexureCourt?.id ?? '', annexureCourt?.name ?? '', { newId, now });
  // The layout values the court format came with and nobody has confirmed yet: listed in Settings, where the format
  // is chosen and changed, never on the Check and download page.
  const unconfirmedLayout = useMemo(
    () => (annexureCourt === null ? [] : unconfirmedPaths(annexureCourt)), [annexureCourt]);

  // The list and the open draft. They stay above the sign-in returns with the hooks that read them: the place the
  // address keeps, and the page title, are asked every render, signed in or not.
  const rows: DraftMeta[] = useMemo(() => drafts.drafts ?? [], [drafts.drafts]);
  // A new draft created from the form opens itself on its Overview once the list holds it: exactly the id the write
  // returned, never a row guessed from the list (a draft that syncs in meanwhile is not opened in its place). A failed
  // write returns no id, so nothing stays armed to open the next draft that arrives.
  const [createdId, setCreatedId] = useState<string | null>(null);
  // The place the Continue card opens: the step its line names, and a nonce so a second press asks again.
  const [goStep, setGoStep] = useState<{ id: string; step: NextStep; nonce: number } | null>(null);
  const goNonceRef = useRef(0);
  useEffect(() => {
    if (createdId === null) return;
    if (!rows.some((row) => row.id === createdId && !row.deleted)) return;
    setCreatedId(null);
    openDraft(createdId);
  }, [rows, createdId, openDraft]);

  // "Open a sample case": an ordinary draft kept in this browser, made without any AI call or allowance. Opening it a
  // second time brings back the one that is already there. A paper made from the sample is a sample in every respect
  // (marked in its row and body), but is not the sample this button opens; isSampleDraft tells the two apart.
  const sampleOpeningRef = useRef(false);
  const openSample = useCallback((): void => {
    const existing = rows.find((row) => !row.deleted && isSampleDraft(row));
    if (existing !== undefined) {
      openDraft(existing.id, null, 'brief');
      return;
    }
    if (sampleOpeningRef.current) return;
    sampleOpeningRef.current = true;
    const lang = uiLang === 'hi' ? 'hi' : 'en';
    void drafts.createDraft({
      title: t('sample_case.title'),
      paperSize: 'legal',
      docType: 'petition',
      draftLanguage: lang,
      draftNumerals: 'latin',
      startBody: buildSampleBody(lang, now()),
      sample: true,
    }).then((id) => {
      sampleOpeningRef.current = false;
      if (id !== null) setCreatedId(id);
    }, () => { sampleOpeningRef.current = false; });
  }, [rows, uiLang, t, now, drafts, openDraft]);

  // After the sample's download: the one next step is the advocate's own draft, already on its form.
  const startOwnDraft = useCallback((): void => {
    chooseView('drafts');
    setNewDraftOpen(true);
  }, [chooseView]);

  // The most recently edited ordinary draft: the one the Home continue card offers. The sample case is not counted in
  // Due, so it never sits on the card or in the Due list.
  const lastDraft = useMemo(() => {
    const sorted = rows.filter((row) => !row.deleted && !isSampleMatter(row))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    const last = sorted[0];
    // Its dates and Urgent mark travel with it, so the card says what its row says and Due need not repeat it under Later.
    return last === undefined
      ? null
      : {
        id: last.id,
        title: last.title,
        updatedAt: last.updatedAt,
        ...(last.nextSummary === undefined ? {} : { nextSummary: last.nextSummary }),
        dueDate: last.dueDate ?? null,
        nextDate: last.nextDate ?? null,
        urgent: last.urgent === true,
      };
  }, [rows]);
  // The list is null while the account's store is read, and after a read that failed.
  const loading = drafts.drafts === null && drafts.notice === null;
  const opened = drafts.openId === null ? null : (rows.find((draft) => draft.id === drafts.openId && !draft.deleted) ?? null);
  // The record of the open draft, once it has been read: the page the advocate works on. While it is still being read,
  // this is null, so the drafts view is what shows and never an empty page. A draft deleted elsewhere stays on its page
  // until it is closed, because words typed here may not be stored anywhere yet.
  const openRecord =
    editingRecord !== null && editingRecord.meta.id === drafts.openId && !editingRecord.meta.deleted ? editingRecord : null;
  const deletedElsewhere = openRecord !== null && opened === null && drafts.drafts !== null;
  // The page in front. A view the advocate chose is in front until a draft is opened or brought back.
  const draftShown = openRecord !== null && draftInFront;
  useEffect(() => {
    if (draftShown) setDraftArriving(false);
  }, [draftShown]);
  const caseHost = useCaseHost({ deps: p.caseRegister, accountKey: sessionSub, email: session?.email ?? null, account,
    openId: openRecord?.meta.id ?? null, rows, t, today: day, now, newId, onOpen: openDraft, onWritten: draftStored });
  caseHostRef.current = caseHost;
  // The open paper as the register sees it, asked for only while the form of a new paper is open.
  const [casePaper, setCasePaper] = useState<HostPaper | null>(null);
  const startTakes = useStartTakes({ host: caseHost, source: newPaperFlow === null ? null : casePaper });

  // "New paper from this case" (F1): flush the open draft, read the stored source, offer its rows and open the form
  // over the workspace. Every failure shows a sentence: not_saved when the flush fails, not_found when the record is
  // missing or deleted, and not_readable when the store, the body or the offers cannot be read.
  const openNewPaper = useCallback(async (docType?: DocTypeId): Promise<void> => {
    const current = drafts.account;
    const sourceId = openRecord?.meta.id ?? null;
    if (current === null || sourceId === null || sessionSub === null) return;
    const seq = ++newPaperSeq.current;
    // Safari leaves the focus where it was when a button is clicked, and that may be a text box: only a button counts.
    newPaperOpenerRef.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setNewPaperNotice(null);
    // The open draft must stay the source through every await: switching or closing it drops this open request.
    const stillOnSource = (): boolean => seq === newPaperSeq.current && openVisitDraftRef.current === sourceId;
    let saved: boolean;
    try {
      saved = await flushOpenDraft();
    } catch {
      saved = false;
    }
    if (!stillOnSource()) return;
    const liveAfterFlush = liveOwnerRef.current;
    if (liveAfterFlush.store !== current.store || liveAfterFlush.generation !== current.generation
      || liveAfterFlush.sub !== sessionSub) return;
    if (!saved) {
      setNewPaperNotice(t('new_paper.error.not_saved'));
      return;
    }
    let rec: DraftRecord | null;
    try {
      rec = await current.store.get(sourceId);
    } catch {
      if (!stillOnSource()) return;
      setNewPaperNotice(t('new_paper.error.not_readable'));
      return;
    }
    if (!stillOnSource()) return;
    const live = liveOwnerRef.current;
    if (live.store !== current.store || live.generation !== current.generation || live.sub !== sessionSub) return;
    if (rec === null || rec.meta.deleted) {
      setNewPaperNotice(t('new_paper.error.not_found'));
      return;
    }
    const parsed = parseMatterBody(rec.body);
    if (!parsed.ok) {
      setNewPaperNotice(t('new_paper.error.not_readable'));
      return;
    }
    const matter = parsed.matter;
    let offers: CarryOffer[];
    try {
      offers = carryOffers(matter);
    } catch {
      setNewPaperNotice(t('new_paper.error.not_readable'));
      return;
    }
    if (!stillOnSource()) return;
    newPaperBusyRef.current = false;
    setNewPaperBusy(false);
    setNewPaperError(null);
    setNewPaperNotice(null);
    setNewPaperFlow({
      token: seq,
      sourceId,
      sourceTitle: rec.meta.title,
      offers,
      parties: realParties(matter.parties).map((party) => ({
        id: party.id, name: party.name, role: party.role, roleChosen: party.roleChosen,
      })),
      ...(docType === undefined ? {} : { docType }),
      sourceLanguage: matter.draftLanguage === 'hi' ? 'hi' : 'en',
      ...(matter.templateId === DELHI_HC_COURT_TEMPLATE_ID ? { sourceCourt: DELHI_HC_COURT_TEMPLATE_ID } : {}),
      accountKey: sessionSub,
      generation: current.generation,
      store: current.store,
    });
  }, [drafts.account, openRecord, sessionSub, flushOpenDraft, t]);

  // Cancel and Escape give the keyboard back to the button that opened the form, else to the draft's More button. It
  // waits for the form to go, because everything behind the form takes no focus while it is open.
  const newPaperOpenerRef = useRef<HTMLElement | null>(null);
  const newPaperCancelled = useRef(false);
  useEffect(() => {
    if (newPaperFlow !== null || !newPaperCancelled.current) return;
    newPaperCancelled.current = false;
    const opener = newPaperOpenerRef.current;
    if (opener !== null && opener.isConnected) opener.focus();
    if (opener !== null && document.activeElement === opener) return;
    draftPageRef.current?.querySelector<HTMLElement>('.draft-header__more > button')?.focus();
  }, [newPaperFlow]);
  const closeNewPaper = useCallback((): void => {
    newPaperSeq.current += 1;
    newPaperCancelled.current = true;
    newPaperBusyRef.current = false;
    setNewPaperBusy(false);
    setNewPaperFlow(null);
    setNewPaperError(null);
    setNewPaperNotice(null);
  }, []);

  // One press of Create: flush the source through the existing registerFlush, read the stored source, build the body
  // and write the new draft. Two quick presses make one draft; an answer after leaving or an account change is dropped.
  const startNewPaper = (flow: NewPaperFlow, form: PaperForm, choice: CarryChoice): void => {
    if (newPaperBusyRef.current) return;
    const live = liveOwnerRef.current;
    if (live.store !== flow.store || live.generation !== flow.generation || live.sub !== flow.accountKey) return;
    newPaperBusyRef.current = true;
    setNewPaperBusy(true);
    setNewPaperError(null);
    const ownerStillOn = (): boolean => {
      const now = liveOwnerRef.current;
      return newPaperSeq.current === flow.token
        && newPaperFlowRef.current?.token === flow.token
        && now.store === flow.store && now.generation === flow.generation && now.sub === flow.accountKey;
    };
    // At Create the form must carry the parties it showed, and only while Parties is ticked: if the source's party
    // ids, names, roles or roleChosen changed since the form opened, the read marks it and create refuses with the
    // parties_changed sentence. When Parties is unticked a party change does not refuse Create.
    let partyChanged = false;
    const partySig = (list: NewPaperFlow['parties']): string =>
      list.map((party) => [party.id, party.name, party.role,
        party.roleChosen === false ? '0' : '-'].join('\u0000'))
        .sort().join('\u0001');
    let takesRefused = false;
    const deps = {
      ...(caseHost?.rootId === undefined ? {} : { rootId: caseHost.rootId }),
      flush: (): Promise<boolean> => flushOpenDraft(),
      read: async (): Promise<DraftRecord | null> => {
        const record = await flow.store.get(flow.sourceId);
        if (record !== null && !record.meta.deleted) {
          const parsed = parseMatterBody(record.body);
          if (parsed.ok && choice.picks.parties) {
            const shown = partySig(flow.parties);
            const now = partySig(realParties(parsed.matter.parties));
            partyChanged = shown !== now;
          }
        }
        return record;
      },
      create: (formNow: PaperForm, startBody: MatterBodyV1): Promise<string | null> => {
        if (!ownerStillOn() || partyChanged) return Promise.resolve(null);
        if (!startTakes.replacesPlainTicks) return drafts.createDraft(draftInputFor(formNow, startBody));
        // The register is read again at the press. An entry that changed since stops the new paper and says so.
        return startTakes.apply(startBody).then((body) => {
          takesRefused = body === null;
          return body === null || !ownerStillOn() ? null : drafts.createDraft(draftInputFor(formNow, body as MatterBodyV1));
        });
      },
    };
    // With a register the plain ticks of these four rows are not offered, so none of them comes along.
    const chosen: CarryChoice = !startTakes.replacesPlainTicks ? choice
      : { ...choice, picks: { ...choice.picks, facts: false, chronology: false, impugned_order: false, bare_facts: false } };
    void startPaper(form, chosen, deps).then((result) => {
      if (!ownerStillOn()) return;
      newPaperBusyRef.current = false;
      setNewPaperBusy(false);
      if (result.ok) {
        setNewPaperFlow(null);
        setNewPaperError(null);
        setCreatedId(null);
        setCreatedId(result.id);
      } else {
        setNewPaperError(takesRefused ? null : t(result.reason === 'not_created' && partyChanged
          ? 'new_paper.error.parties_changed'
          : `new_paper.error.${result.reason}`));
      }
    }).catch(() => {
      if (!ownerStillOn()) return;
      newPaperBusyRef.current = false;
      setNewPaperBusy(false);
      setNewPaperError(t('new_paper.error.not_created'));
    });
  };

  // Below 640 px: the phone frame, where Settings carries Sign out (item 8). jsdom without matchMedia is not a phone.
  const phoneFrame = useWide(PHONE_QUERY);

  // The Dictate session reads body[data-draft-front] to draw its foot mic only while the draft is the page in front:
  // "on" while the draft is in front, "off" while it is folded (Due, Backup and Settings in front carry no mic) or no
  // draft is open. The mark is never removed while the app is up, so a reader never sees it flicker away between the
  // two; only the app's unmount takes it off (agreed with the Dictate session).
  useEffect(() => {
    document.body.dataset.draftFront = draftShown ? 'on' : 'off';
  }, [draftShown]);
  useEffect(() => () => { delete document.body.dataset.draftFront; }, []);

  // Item 9: one resume control. When the Continue card names the open draft, Continue brings it back where it was
  // (its stage, step and scroll kept), as "Back to the draft" did. Any other draft opens on the stage it was last on
  // in this session, else on the stage kept on this device (surviving a reload), else on Brief; its Back returns to
  // Due.
  // The place Continue named counts once: when its draft is closed or left, a later opening starts afresh.
  const goStepDraft = openRecord?.meta.id;
  useEffect(() => () => {
    setGoStep((now) => (now !== null && now.id === goStepDraft ? null : now));
  }, [goStepDraft]);
  const continueDraft = useCallback((id: string): void => {
    // The Continue card goes to the place its line names and focuses it (gf77 point 1): the step stored with the best
    // draft's summary. Without a summary it resumes the stored stage as before.
    const summary = rows.find((row) => row.id === id && !row.deleted)?.nextSummary;
    const step: NextStep | null = summary === undefined ? null
      : { place: summary.place, stage: summary.stage, focus: summary.focus, count: summary.count,
        key: summary.key, params: summary.params, button: null };
    const go = (): void => {
      if (step !== null) {
        goNonceRef.current += 1;
        setGoStep({ id, step, nonce: goNonceRef.current });
      }
    };
    if (openRecord !== null && openRecord.meta.id === id) {
      setDeleteAsking(false);
      bringDraftToFront();
      go();
      return;
    }
    const active = document.activeElement;
    // Continue does not save a scroll place of its own; no earlier list's place is kept for this draft's close.
    scrollBeforeDraftRef.current = null;
    switchToDraft(id, step === null ? resumeStageOf(id) : step.stage, active instanceof HTMLElement ? active : null,
      'list', false, 'due', () => { setDeleteAsking(false); go(); });
  }, [openRecord, rows, resumeStageOf, bringDraftToFront, switchToDraft]);

  // Item 9: the stage the open draft is on, kept for Continue, and on this device so a reload resumes there. Only the
  // stage id is kept, never a word of the draft, and never in the draft itself: a stage change writes nothing to the
  // draft store, moves no version count and uploads nothing.
  // Skipped until the workspace's owner (the account and store generation that opened it) is the active session.
  useEffect(() => {
    if (drafts.openId === null || sessionSub === null || account === null) return;
    const owner = workspaceOwnerRef.current;
    if (owner === null || owner.id !== drafts.openId || owner.sub !== sessionSub || owner.generation !== account.generation) {
      return;
    }
    // A draft opened from the Drafts list starts on Brief without choosing it (review 25): nothing is kept, so the
    // stage it was left on stays, until the advocate moves to a stage.
    if (glanceRef.current === drafts.openId) {
      if (workspaceStage === 'brief') return;
      glanceRef.current = null;
    }
    lastStageRef.current.set(`${sessionSub}\u0000${drafts.openId}`, workspaceStage);
    stageStore?.save(drafts.openId, workspaceStage);
  }, [drafts.openId, sessionSub, account, stageStore, workspaceStage]);

  // The Continue card says the stage its draft opens on: the stage of the stored next-step line, which is the place
  // pressing Continue opens (4bee2263e), else the open draft's own stage, else the stage it was last on. The button
  // never names a stage the press does not open.
  const continueLast = useMemo(
    () => (lastDraft === null ? null : {
      ...lastDraft,
      stage: lastDraft.nextSummary?.stage
        ?? (lastDraft.id === drafts.openId ? workspaceStage : resumeStageOf(lastDraft.id)),
    }),
    [lastDraft, drafts.openId, workspaceStage, resumeStageOf],
  );

  // The place the address holds: the view, the draft's own random id when a draft is in front, and its tab. Never a
  // title, a name or any word of the draft. A draft place read on first load keeps its address while it waits.
  const draftInPlace = draftInFront && drafts.openId !== null ? drafts.openId : null;
  const place: NavPlace = useMemo(
    () => heldPlace ?? pendingPlace ?? { view, draft: draftInPlace, tab: draftInPlace === null ? null : workspaceStage },
    [heldPlace, pendingPlace, view, draftInPlace, workspaceStage],
  );
  placeNowRef.current = place;
  const stageNowRef = useRef(workspaceStage);
  stageNowRef.current = workspaceStage;
  // Back or Forward brings the place of that history entry in front, opening its draft when it has to. It says the
  // new view or tab in the announcer, and starts reading where a press would: the view's heading when no draft shows,
  // the draft's own heading and top when one does. A draft that is deleted or not in the list leaves no ghost: it is
  // closed and the Drafts view shows, with #/drafts in the address.
  const applyPlace = useCallback((next: NavPlace): void => {
    // While the unsaved-words question is open (review 25), a second Back or Forward goes through the guard before
    // anything here: no question is closed, no switch is cancelled and the same-stage shortcut below never releases
    // the held place. The guard refuses it and the browser returns to the entry of the place still shown, so the
    // first question's own move is the one its answer replays.
    unsavedGuard.current?.dropLeaving();
    if (unsavedGuard.current?.isAsking() === true) {
      askUnsaved(() => undefined, () => undefined, 'place');
      return;
    }
    const nextView = VIEW_IDS.find((id) => id === next.view) ?? 'due';
    setDeleteAsking(false);
    setPendingOpenId(null);
    pendingGhostRef.current = null;
    switchSeq.current += 1;
    if (next.draft === null) {
      waitingPlaceRef.current = null;
      setDraftArriving(false);
      setPendingPlace(null);
      // A view reached by the advocate's own move while a held move was still on its way there: the view is shown, the
      // hold is over.
      endHold(false);
      setView(nextView);
      scrollBeforeDraftRef.current = null;
      setDraftInFront(false);
      focusViewHeadingNext.current = true;
      setTopSignal((count) => count + 1);
      announce(t(viewLabelKey(nextView)));
      return;
    }
    const nextStage: Stage = stageOfTab(next.tab ?? '') ?? 'brief';
    if (drafts.drafts === null) {
      // The list has not loaded yet, or its read failed for the moment: the place waits for it, kept as the address
      // named it (an old tab id is mapped only when the draft opens), and is opened once the list is in and the
      // draft exists.
      setView('drafts');
      const waiting: NavPlace = { view: 'drafts', draft: next.draft, tab: next.tab ?? nextStage };
      waitingPlaceRef.current = waiting;
      setDraftArriving(true);
      setPendingPlace(waiting);
      return;
    }
    waitingPlaceRef.current = null;
    setDraftArriving(false);
    setPendingPlace(null);
    const targetId = next.draft;
    const known = drafts.drafts !== null && rows.some((draft) => draft.id === targetId && !draft.deleted);
    if (!known) {
      // A ghost entry: the draft is closed through the same awaited flush as any switch, and the address it came from
      // is replaced by #/drafts so Back leaves instead of bouncing onto the same entry again. The Drafts view is not
      // shown until the flush has answered, so a refused write keeps the page the advocate is on. If dictation is
      // still waiting, the guard is asked first, as for any other draft switch.
      const run = (): void => {
        endHold(false);
        navHandleRef.current?.replaceNext();
        setView('drafts');
        openById(null);
        setWorkspaceStage('brief');
        scrollBeforeDraftRef.current = null;
        setDraftInFront(false);
        focusViewHeadingNext.current = true;
        setTopSignal((count) => count + 1);
        announce(t(viewLabelKey('drafts')));
      };
      if (drafts.openId === null) {
        switchSeq.current += 1;
        run();
        return;
      }
      // Closing the open draft abandons its workspace: unfinished edits first, then dictation, then the flush. The
      // ghost entry is a confirmed ghost, so a refusal replaces it with the place still shown.
      const leave = (): void => {
        const seq = ++switchSeq.current;
        const guard = dictationGuard.current;
        if (guard !== null && guard.hasPending()) {
          guard.stopRecording();
          endHold(true);
          closeModalSheets();
          pendingOpenerRef.current = null;
          pendingOpenStageRef.current = nextStage;
          pendingOpenByRef.current = 'place';
          pendingGhostRef.current = run;
          pendingReplaceRef.current = false;
          setPendingOpenId(targetId);
          navHandleRef.current?.syncAddress();
          return;
        }
        switchSaveSeqRef.current = seq;
        void flushOpenDraft().then((stored) => {
          if (seq !== switchSeq.current) {
            notifySwitchSaving();
            return;
          }
          switchSaveSeqRef.current = 0;
          if (!stored) {
            endHold(true);
            navHandleRef.current?.syncAddress();
            notifySwitchSaving();
            return;
          }
          // Dictation started during the save is asked about before the workspace is closed and unmounted.
          const late = dictationGuard.current;
          if (late !== null && late.hasPending()) {
            late.stopRecording();
            endHold(true);
            closeModalSheets();
            pendingOpenerRef.current = null;
            pendingOpenStageRef.current = nextStage;
            pendingOpenByRef.current = 'place';
            pendingGhostRef.current = run;
            pendingReplaceRef.current = false;
            setPendingOpenId(targetId);
            navHandleRef.current?.syncAddress();
            notifySwitchSaving();
            return;
          }
          run();
          notifySwitchSaving();
        });
      };
      askUnsaved(leave, () => undefined, 'place', undefined, true);
      return;
    }
    // An old tab id in the address (#/draft/<id>/sections) lands on its stage and the address is put on the stage's
    // own name, replacing the old one so Back leaves it.
    const oldTabId = (next.tab ?? '') !== nextStage;
    // Another draft replaces the open one through the same path as a list press: the dictation guard first, then the
    // awaited flush; a refused write keeps the current draft and place (the address is put back on them). The Drafts
    // view is set only once the switch succeeds, so a refused switch keeps the view it was on.
    if (drafts.openId !== targetId) {
      switchToDraft(targetId, nextStage, null, 'place', oldTabId);
      return;
    }
    // The same draft on another stage: a change of stage asks about unfinished work first (decision 6.6), and Keep
    // editing leaves the browser on the entry of the stage still shown.
    const sameDraft = (): void => {
      endHold(false);
      if (oldTabId) navHandleRef.current?.replaceNext();
      setView('drafts');
      setWorkspaceStage(nextStage);
      bringDraftToFront();
      announce(t(STAGE_LABEL_KEYS[nextStage]));
    };
    if (nextStage !== stageNowRef.current) askUnsaved(sameDraft, () => undefined, 'place');
    else sameDraft();
  }, [rows, drafts.drafts, drafts.openId, openById, bringDraftToFront, t, switchToDraft, flushOpenDraft, askUnsaved,
    endHold, notifySwitchSaving]);
  // Whether the unsaved-words question holds the place shown: Forward onto a closed sheet's entry is then the app's to
  // refuse, as any other second move is (review 27).
  const questionHolds = useCallback((): boolean => unsavedGuard.current?.isAsking() === true, []);
  const navHandle = useNavHistory(place, applyPlace, VIEW_IDS, ADDRESS_TABS, questionHolds);
  navHandleRef.current = navHandle;

  // A draft place read from the address on first load: once the list is in, the draft is opened on its tab through the
  // same guarded, flushed path as any other draft switch. A draft that is deleted or not in the list falls back to the
  // Drafts view, and its ghost entry is replaced by #/drafts.
  useEffect(() => {
    if (pendingPlace === null || pendingPlace.draft === null) return;
    // Another view was picked, or another place asked for, since this screen was drawn: nothing is opened for it.
    if (waitingPlaceRef.current !== pendingPlace) return;
    // A list that could not be read for the moment is not a draft that is gone: the place waits for a list that is in.
    if (drafts.drafts === null) return;
    const id = pendingPlace.draft;
    const nextStage: Stage = stageOfTab(pendingPlace.tab ?? '') ?? 'brief';
    const known = drafts.drafts !== null && rows.some((draft) => draft.id === id && !draft.deleted);
    waitingPlaceRef.current = null;
    setPendingPlace(null);
    if (!known) {
      setDraftArriving(false);
      const run = (): void => {
        navHandleRef.current?.replaceNext();
        setView('drafts');
        openById(null);
        setWorkspaceStage('brief');
        scrollBeforeDraftRef.current = null;
        setDraftInFront(false);
        focusViewHeadingNext.current = true;
        setTopSignal((count) => count + 1);
        announce(t(viewLabelKey('drafts')));
      };
      if (drafts.openId === null) {
        switchSeq.current += 1;
        run();
        return;
      }
      // Closing the open draft abandons its workspace: unfinished edits first, then dictation, then the flush. The
      // ghost entry is a confirmed ghost, so a refusal replaces it with the place still shown.
      const leave = (): void => {
        const seq = ++switchSeq.current;
        const guard = dictationGuard.current;
        if (guard !== null && guard.hasPending()) {
          guard.stopRecording();
          pendingOpenerRef.current = null;
          pendingOpenStageRef.current = nextStage;
          pendingOpenByRef.current = 'place';
          pendingGhostRef.current = run;
          pendingReplaceRef.current = false;
          setPendingOpenId(id);
          navHandleRef.current?.syncAddress();
          return;
        }
        switchSaveSeqRef.current = seq;
        void flushOpenDraft().then((stored) => {
          if (seq !== switchSeq.current) {
            notifySwitchSaving();
            return;
          }
          switchSaveSeqRef.current = 0;
          if (!stored) {
            navHandleRef.current?.syncAddress();
            notifySwitchSaving();
            return;
          }
          // Dictation started during the save is asked about before the workspace is closed and unmounted.
          const late = dictationGuard.current;
          if (late !== null && late.hasPending()) {
            late.stopRecording();
            pendingOpenerRef.current = null;
            pendingOpenStageRef.current = nextStage;
            pendingOpenByRef.current = 'place';
            pendingGhostRef.current = run;
            pendingReplaceRef.current = false;
            setPendingOpenId(id);
            navHandleRef.current?.syncAddress();
            notifySwitchSaving();
            return;
          }
          run();
          notifySwitchSaving();
        });
      };
      askUnsaved(leave, () => { navHandleRef.current?.syncAddress(); }, 'list', undefined, true);
      return;
    }
    setView('drafts');
    switchToDraft(id, nextStage, null, 'place', (pendingPlace.tab ?? '') !== nextStage);
  }, [pendingPlace, drafts.drafts, drafts.notice, drafts.openId, rows, openById, bringDraftToFront, t, switchToDraft, flushOpenDraft, askUnsaved,
    notifySwitchSaving]);

  // With no draft the new-draft form is open; once drafts exist it opens from the button beside the heading. The form
  // stays mounted, hidden while closed, so a half-typed title is kept; opening it puts the focus on the title field.
  const newDraftFormOpen = !loading && (rows.length === 0 || newDraftOpen);
  // "+ New draft" gets the focus back when the panel is closed by its Cancel or by Escape. The panel's own cleanup has
  // lifted the inert background by the time this effect runs.
  const newDraftToggleRef = useRef<HTMLButtonElement | null>(null);
  const newDraftReturnFocus = useRef(false);
  const closeNewDraft = useCallback((): void => {
    newDraftReturnFocus.current = true;
    setNewDraftOpen(false);
  }, []);
  useEffect(() => {
    const wasOpen = newDraftFormWasOpen.current;
    newDraftFormWasOpen.current = newDraftFormOpen;
    if (!newDraftFormOpen && newDraftReturnFocus.current) {
      newDraftReturnFocus.current = false;
      newDraftToggleRef.current?.focus();
      return;
    }
    if (!newDraftFormOpen || wasOpen) return;
    const title = newDraftFormRef.current?.querySelector<HTMLInputElement>('input[type="text"]');
    if (title !== null && title !== undefined) title.focus();
  }, [newDraftFormOpen]);

  // The title names the view, in the interface language, and never the draft. Before sign-in no view is shown, so the
  // title is the app's own name.
  useEffect(() => {
    document.title = session === null ? 'Arzi' : t(viewLabelKey(view));
  }, [view, t, session]);

  // The sign-in screen's one-button props, only in redirect mode: a plain GoogleAuth and a relay that does not offer
  // one sign-in keep the older screen, whose button Google draws.
  const signInScreen: OneSignInScreenProps = oneSignIn === null || !redirectMode
    ? {}
    : {
        oneSignIn: {
          notice: oneSignIn.notice(),
          onBegin: (drive: boolean): void => {
            oneSignIn.begin({ drive });
          },
          onChoose: (): void => {
            oneSignIn.begin({ drive: true, choose: true });
          },
        },
      };
  // The New draft panel's open state: the frame keeps its bar inert while it is open, whichever bar it draws.
  const draftPanelOpen = useDraftPanelOpen();
  // The small line of SyncStatus is shown in the quiet status row of Due and Drafts; the settings screen carries the
  // full card.

  if (!ready) return <SignInScreen status="loading" renderGoogleButton={auth.renderButton} {...signInScreen} />;
  if (authError !== null) {
    return (
      <SignInScreen
        status="error"
        message={showInLang(t, authError)}
        renderGoogleButton={auth.renderButton}
        {...signInScreen}
        {...(oneSignIn === null ? {} : { onRetry: initAgain })}
      />
    );
  }
  if (session === null) {
    // A refused account gets no session from one sign-in, so its notice is what says it is not on the approved list.
    if (redirectMode && oneSignIn.notice() === 'not_allowed') {
      return <SignInScreen status="not_allowed" renderGoogleButton={auth.renderButton} {...signInScreen} />;
    }
    return <SignInScreen status="signed_out" renderGoogleButton={auth.renderButton} {...signInScreen} />;
  }
  if (gate === 'denied') {
    return <SignInScreen status="not_allowed" renderGoogleButton={auth.renderButton} onSignOut={signOut} {...signInScreen} />;
  }
  // Nothing of the account is shown, and no store is open, until the relay has approved it.
  if (gate !== 'approved') {
    return <AccountGate gate={gate === 'unreachable' ? 'unreachable' : 'checking'} onRetry={checkAgain} />;
  }

  const lostHere = sessionSub === null ? [] : (lostChanges[sessionSub] ?? []);
  // Drafts that never arrived from Drive are not "safe on this device": say what was not fetched. A Drive that could not
  // be reached or checked keeps its own reason.
  const unfetched = drafts.sync.message === SYNC_FAILED ? (drafts.sync.unfetched ?? 0) : 0;
  const nothingFetched = !loading && rows.length === 0 && drafts.sync.lastSyncedAt === null
    && drafts.sync.message === SYNC_FAILED;
  const fetchProblem = unfetched > 0
    ? t('frame.sync.unfetched_count', { count: unfetched })
    : nothingFetched
      ? t('frame.sync.unfetched')
      : null;
  // Over the list the new-draft form itself says why the new draft could not be saved when it opens again: the frame's
  // banner stays out of the way then, so the refusal is never said twice in sight. With no drafts, or with the form
  // closed, the banner is the one place it is said.
  const draftsNotice = drafts.notice === NEW_DRAFT_LOST && rows.length > 0 && newDraftFormOpen ? null : drafts.notice;
  const notice = usageError ?? draftsNotice ?? restoreNotice ?? fetchProblem ?? drafts.sync.message;
  const allowanceState = allowanceBannerState(allowance, lastStop);
  // A change that was not saved because the draft is gone cannot be fixed by retrying it.
  const noticeRetryable = usageError !== null || (draftsNotice !== null && draftsNotice !== DELETED_ELSEWHERE);
  const dismissLost = (draftId: string): void => {
    if (sessionSub === null) return;
    setLostChanges((all) => clearLostChange(all, sessionSub, draftId));
  };
  const banner =
    notice === null && lostHere.length === 0 ? undefined : (
      <>
        {notice === null ? null : (
          <p className="app-banner" role="status">
            {showInLang(t, notice)}{' '}
            {noticeRetryable ? (
              <button type="button" onClick={retry}>
                {t('workspace.try_again')}
              </button>
            ) : null}
          </p>
        )}
        {lostHere.map((lost) => (
          <p key={lost.draftId} className="app-banner" role="status">
            {lostChangeWords(lost.title, t)}{' '}
            <button type="button" onClick={() => dismissLost(lost.draftId)}>
              {t('interview.dismiss')}
            </button>
          </p>
        ))}
      </>
    );
  // The change the advocate typed for a draft that is gone, kept where it can be copied.
  const unsaved = drafts.unsaved;
  const unsavedField =
    unsaved === null ? null : (
      <div className="app-banner">
        <p style={{ margin: 0 }}>
          {t('frame.unsaved.kept', { label: showInLang(t, unsaved.label) })}
        </p>
        <input
          type="text"
          readOnly
          aria-label={t('frame.unsaved.field')}
          value={unsaved.text}
          onFocus={(event) => event.currentTarget.select()}
        />
      </div>
    );

  // Nothing to show yet while Drive is being checked: say that, never that there are no drafts.
  const driveOnly = drafts.driveChecking && rows.every((row) => row.deleted);
  const loadingDrafts = (
    <p style={{ margin: 0, color: 'var(--ink-soft)' }} role="status">
      {t(driveOnly ? 'frame.sync.checking_drafts' : 'drafts.loading')}
    </p>
  );
  // Drafts on this device that can't be read. The app opens on Due, so they are named there too; the drafts list shows
  // the same note itself.
  const damagedNote = <DamagedDrafts damaged={drafts.damaged} onKeep={drafts.keepDamaged} t={t} />;
  // The drafts view. The list comes first because that is what an advocate's six drafts looked like before; the
  // tracker and the week are one press away, over the same drafts and the same store.
  const draftsBody =
    draftView === 'list' ? (
      <DraftsSearch
        drafts={rows}
        today={day}
        store={account === null ? null : account.store}
        onOpen={openDraftRow}
        onUpdateMeta={drafts.updateMeta}
        statuses={STATUSES}
        damaged={drafts.damaged}
        onKeepDamaged={drafts.keepDamaged}
        t={t}
      />
    ) : draftView === 'tracker' ? (
      // The filters sit in their own labelled region: a screen reader says where it is, and the new-draft form's own
      // document type picker above it is a different control with the same name.
      <section aria-label={t('drafts.filters_label')}>
        <TrackerFilters
          t={t}
          value={filter}
          // A sample is not an ordinary draft: it stays out of the tracker's rows and its filter options.
          options={trackerOptions(rows.filter((row) => !isSampleMatter(row)))}
          statuses={STATUSES}
          onChange={setFilter}
        />
        <TrackerTable t={t} rows={trackerRows(rows.filter((row) => !isSampleMatter(row)), filter, day)} today={day} onOpen={openDraft} />
      </section>
    ) : (
      <WeekView t={t} week={weekView(rows.filter((row) => !isSampleMatter(row)), day)} onOpen={openDraft} />
    );

  const workspace = p.workspace;
  // The one control that deletes the open draft lives in the workspace header's "Draft actions" menu. One press asks
  // the question and the second deletes; the question keeps the words, the role and the focus on "Keep it" it had.
  const deleteActions: ReactNode =
    openRecord === null || deletedElsewhere ? undefined : deleteAsking ? (
      <div className="app-banner" role="group" aria-labelledby="delete-question" style={deleteRowStyle}>
        <p id="delete-question" role="alert" style={{ margin: 0 }}>
          {t('drafts.delete_question', { title: openRecord.meta.title })}
        </p>
        <button type="button" onClick={deleteThisDraft}>
          {t('drafts.delete')}
        </button>
        <button type="button" ref={keepButtonRef} onClick={keepDraft}>
          {t('drafts.delete_keep')}
        </button>
      </div>
    ) : (
      <>
        <button
          type="button"
          className="btn-quiet"
          data-closes-menu=""
          onClick={() => {
            setDeleteAsking(false);
            void openNewPaper();
          }}
        >
          {t('new_paper.open')}
        </button>
        <button type="button" className="btn-quiet" ref={deleteButtonRef} onClick={() => {
          // The versions of the words the open editor shows. The list can be ahead of them, so a newer save is not
          // deleted before its words have been on screen, however often the question is asked.
          const shown = shownVersions(openRecord.meta.id)
            ?? rows.find((meta) => meta.id === openRecord.meta.id)?.versions ?? openRecord.meta.versions;
          deleteSeenRef.current = shown === undefined ? null : { ...shown };
          setDeleteAsking(true);
        }}>
          {t('drafts.delete_this')}
        </button>
      </>
    );
  // The controlled tab and the header actions are the shared contract of the workspace header; the spread keeps this
  // file building against the base before that piece lands too.
  const workspaceExtras = {
    stage: workspaceStage,
    onStage: setWorkspaceStage,
    ...(deleteActions === undefined ? {} : { headerActions: deleteActions }),
    // When the "Draft actions" menu closes (a press outside, Escape, the menu button), the delete question it held is
    // cleared too. The workspace calls this optional prop; it is passed through this spread until the workspace has it.
    onMenuClosed: () => { setDeleteAsking(false); },
    backTo,
    onStartPaper: (id: DocTypeId) => { void openNewPaper(id); },
  };
  // The switch beside the fields of the draft is handed down only while the draft is in front. A view in front of it
  // shows the one on the settings screen instead, so the page never holds two boxes that say the same state, and a
  // press of Alt and H is answered by the one listener mounted above both.
  const workspaceView =
    routed && workspace !== undefined && account !== null && openRecord !== null ? (
      <MatterWorkspace
        key={openRecord.meta.id}
        draftId={openRecord.meta.id}
        store={account.store}
        {...(opened === null ? {} : { storedVersions: JSON.stringify(opened.versions) })}
        deviceId={account.deviceId}
        {...(goStep !== null && goStep.id === openRecord.meta.id ? { goStep: { step: goStep.step, nonce: goStep.nonce } } : {})}
        templates={workspace.templates}
        relayBaseUrl={workspace.relayBaseUrl}
        getIdToken={workspace.getIdToken}
        accountKey={session.sub}
        {...(papersSwitchOn(papersSwitch, sessionSub) ? { referencePapers: true } : {})}
        dictationGuardRef={dictationGuard}
        unsavedGuardRef={unsavedGuard}
        openNonce={openNonce}
        pageLibrary={pageLibrary}
        fetchImpl={fetchForWorkspace}
        now={now}
        today={day}
        newId={newId}
        onRelayCall={refreshMe}
        uiLang={uiLang}
        registerFlush={registerFlush}
        {...(draftShown ? {
          hindiSound: { ...hindiSound, setOn: setHindiSoundOn },
          hindiShusha: { ...hindiShusha, setOn: setHindiShushaOn },
        } : {})}
        {...(ikConnected === null ? {} : { ikConnected })}
        {...(dictation === undefined ? {} : { dictation })}
        inFront={draftShown}
        switchSaving={switchSaving}
        subscribeSwitchSaving={subscribeSwitchSaving}
        onClose={closeDraft}
        onStored={draftStored}
        onOpenSettings={() => {
          chooseView('settings');
          setCourtFormatsOpen(true);
        }}
        onStartOwnDraft={startOwnDraft}
        {...(caseHost === undefined ? {} : { caseHost })}
        nameChoices={caseHost?.nameChoices}
        {...(p.caseRegister === undefined ? {} : { caseRegisterOn: true })}
        {...(caseHost === undefined || newPaperFlow === null ? {} : { onCasePaper: setCasePaper })}
        {...workspaceExtras}
      />
    ) : null;

  // The draft's own page: the workspace, in a wrapper that is hidden, not unmounted, while a view is in front, so a
  // typed word and a running request are still there when the advocate comes back to it. Deleting is in the header.
  const draftPage =
    openRecord === null ? null : (
      <div ref={draftPageRef} hidden={!draftShown}
        inert={signOutWaiting || undefined} aria-busy={signOutWaiting || undefined}>
        {deletedElsewhere ? <p className="app-banner" role="status">{t('drafts.deleted_elsewhere')}</p> : null}
        {workspaceView}
      </div>
    );

  // F1: the form opened from the menu or a suggestion, with the tick list filled from the stored source draft.
  const newPaperCarry: NewDraftCarry | null = newPaperFlow === null ? null : {
    sourceTitle: newPaperFlow.sourceTitle,
    offers: startTakes.replacesPlainTicks
      ? newPaperFlow.offers.filter((offer) => !(OFFER_KEYS as readonly string[]).includes(offer.key)) : newPaperFlow.offers,
    parties: newPaperFlow.parties,
    rolesFor: rolesForDocType,
    busy: newPaperBusy,
    error: newPaperError ?? startTakes.error,
    onCreate: (form, choice) => { startNewPaper(newPaperFlow, form, choice); },
  };
  const newPaperForm = newPaperFlow === null || newPaperCarry === null ? null : (
    <NewDraftForm
      key={`new-paper-${newPaperFlow.token}`}
      defaultDraftLanguage={newPaperFlow.sourceLanguage}
      {...(newPaperFlow.sourceCourt === undefined ? {} : { defaultCourt: newPaperFlow.sourceCourt })}
      onCreate={() => undefined}
      open
      onClose={closeNewPaper}
      docTypeChoices={DOC_TYPE_CHOICES}
      defaultDocType={newPaperFlow.docType ?? DOC_TYPE_CHOICES[0]?.id}
      setPaperFor={(docType, templateId) => {
        const court = templateId ?? DEFAULT_COURT_TEMPLATE_ID;
        const set = docType === undefined || court !== DEFAULT_COURT_TEMPLATE_ID
          ? null
          : defaultPageSetFor(pageLibrary, docType);
        return set === null ? null : { paper: set.values.paper, setName: set.name };
      }}
      t={t}
      carry={newPaperCarry}
      registerSlot={startTakes.slot}
      registerOffers={startTakes.replacesPlainTicks}
    />
  );

  // The bar at the top that says the draft is still open while a view is in front of it, with the one press that
  // brings it back. It is not the drafts view and not the draft: it is the way between them.
  // Item 9: on Due, when the Continue card names the open draft, Continue is the one way back to it, so the bar is not
  // drawn there.
  const continueIsOpen = openRecord !== null && lastDraft !== null && lastDraft.id === openRecord.meta.id;
  const stillOpenBar =
    openRecord === null || deletedElsewhere || draftShown || (view === 'due' && continueIsOpen) ? null : (
      <div className="app-banner app-banner--info" role="status">
        <p style={{ margin: 0 }}>{t('drafts.still_open', { title: openRecord.meta.title })}</p>
        <button type="button" className="btn-primary" onClick={bringDraftToFront}>
          {t('drafts.back_to_draft')}
        </button>
      </div>
    );

  // Shown in redirect mode while the session has ended and can't be renewed, above the page. The open draft stays
  // on the screen; pressing the bar saves it and starts the sign-in again.
  const signInAgainBar = redirectMode && oneSignIn !== null && oneSignIn.needsSignIn() ? (
    <SignInAgainBar
      onSignIn={signInAgain}
      problem={signInAgainFailed ? t('frame.sign_in_again.unsaved') : null}
    />
  ) : null;

  // The line that says a new version is ready, beside the sign-in-again bar: never together with it and not while
  // signing out. It appears above work in progress and never takes the focus. role="status" holds only its words:
  // the buttons and the error stand beside it.
  const signingOut = signOutWaiting || leaveAsk?.kind === 'signOut';
  const newVersionBar =
    newVersionFound && newVersionShown && !newVersionLater && !signingOut &&
    !(redirectMode && oneSignIn !== null && oneSignIn.needsSignIn()) ? (
      <>
        <div className="app-banner app-banner--info">
          <p role="status" style={{ margin: 0 }}>{t('frame.new_version.ready')}</p>
          <button type="button" className="btn-primary" ref={reloadButtonRef} onClick={reloadForNewVersion}>
            {t('frame.new_version.reload')}
          </button>
          <button type="button" className="btn-quiet" onClick={() => setNewVersionLater(true)}>
            {t('frame.new_version.later')}
          </button>
          {newVersionUnsaved ? <p role="alert" style={{ margin: 0 }}>{t('frame.new_version.unsaved')}</p> : null}
        </div>
        {newVersionNoteAsk ? (
          <div
            className="app-banner app-banner--info" role="group" aria-labelledby={noteAskId}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              stayOnNoteAsk();
            }}
          >
            <p id={noteAskId} style={{ margin: 0 }}>{t('frame.new_version.unsent_request')}</p>
            <button type="button" className="btn-primary" ref={noteAskStayRef} onClick={stayOnNoteAsk}>
              {t('stagesix_unsaved.stay')}
            </button>
            <button type="button" className="btn-quiet" onClick={() => {
              setNewVersionNoteAsk(false);
              reloadNow();
            }}>
              {t('frame.new_version.reload_anyway')}
            </button>
          </div>
        ) : null}
        {newVersionTypedAsk ? (
          <div
            className="app-banner app-banner--info" role="group" aria-labelledby={typedAskId}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              stayOnTypedAsk();
            }}
          >
            <p id={typedAskId} style={{ margin: 0 }}>{t('frame.new_version.typed')}</p>
            <button type="button" className="btn-primary" ref={typedAskStayRef} onClick={stayOnTypedAsk}>
              {t('stagesix_unsaved.stay')}
            </button>
            <button type="button" className="btn-quiet" onClick={() => {
              setNewVersionTypedAsk(false);
              reloadNow();
            }}>
              {t('frame.new_version.reload_anyway')}
            </button>
          </div>
        ) : null}
      </>
    ) : null;

  const body =
    view === 'backup' ? (
      // Keyed by account, so a finished link, a typed password or a notice never survives
      // into the next account at the same position in the tree.
      <section key={session.sub} aria-labelledby="backup-heading">
        <h1 id="backup-heading" className="view-heading">{t('nav.backup')}</h1>
        <BackupPanel
          onExport={exportBackup}
          unreadableInFile={exportUnreadable === null ? null : exportUnreadable.length}
          unreadableTitles={exportUnreadable?.map((draft) => draft.title)}
          onImport={importBackup}
          persistence={persistence}
          onRequestPersistence={askForPersistence}
        />
      </section>
    ) : view === 'settings' ? (
      <section aria-labelledby="settings-heading">
        <h1 id="settings-heading" className="view-heading">{t('nav.settings')}</h1>
        {/* On a phone the header leaves the account's address out; it is read here, under Account. */}
        {/* Phone round, item 8: on a phone the bar at the top is not drawn inside a draft, so Sign out is here too,
            under Account. A laptop keeps Sign out in its bar alone and this section as it was. */}
        {session.email === '' && !phoneFrame ? null : (
          <section aria-labelledby="settings-account-heading" className="settings-account">
            <h2 id="settings-account-heading">{t('polish_shell.account_heading')}</h2>
            {session.email === '' ? null : (
              <p style={{ margin: 0, overflowWrap: 'anywhere' }}>{t('polish_shell.signed_in_as', { email: session.email })}</p>
            )}
            {phoneFrame ? (
              <button type="button" className="settings-account__signout" style={{ marginTop: 8, minHeight: 48 }} onClick={signOut}>
                {t('frame.layout.sign_out')}
              </button>
            ) : null}
          </section>
        )}
        {/* The full usage meter and the Drive card live here; Due and Drafts carry only one quiet status row. */}
        <UsageMeter usage={usage} loading={usageLoading} />
        {account === null ? null : (
          <SyncStatus
            state={drafts.sync.state}
            lastSyncedAt={drafts.sync.lastSyncedAt}
            onSyncNow={drafts.syncNow}
            onConnect={drafts.connectDrive}
            checking={drafts.driveChecking}
            problem={fetchProblem}
            pending={drafts.sync.pending === true}
          />
        )}
        <TrySwitchNotice t={t} onOff={turnOffTrial} notSaved={tryOffUnsaved} />
        <LanguageSettings
          t={t}
          uiLang={uiLang}
          onUiLang={chooseUiLang}
          draftLanguage={draftLanguage}
          onDraftLanguage={chooseDraftLanguage}
          devanagariNumerals={devanagariNumerals}
          onDevanagariNumerals={chooseDevanagariNumerals}
          hindiSoundOn={hindiSoundOn}
          onHindiSound={setHindiSoundOn}
          hindiShushaOn={hindiShusha.on}
          onHindiShusha={setHindiShushaOn}
          accountKey={sessionSub}
        />
        <ReportOrderSettings t={t} />
        {/* The advocate's own particulars for the papers' Court and counsel fields: this browser, this account only. */}
        <MyDetailsSettings t={t} accountKey={session?.sub ?? null} />
        <details
          open={courtFormatsOpen}
          onToggle={(event) => { setCourtFormatsOpen(event.currentTarget.open); }}
          style={{ margin: '0 0 16px' }}
        >
          <summary
            style={{
              cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontSize: '1.125rem',
              fontWeight: 600, overflowWrap: 'anywhere',
            }}
          >
            {t('settings.court_formats')}
          </summary>
        {/* The named sets carry their own heading (pages_sets.heading) and their own words. */}
        {standardTemplate === null ? null : (
          <PageSetsSettings
            t={t}
            library={pageLibrary}
            standard={standardTemplate}
            paperSize={standardTemplate.paper.defaultSize}
            docTypes={DOC_TYPE_CHOICES}
            onChange={choosePageLibrary}
            newId={newId}
            now={now}
          />
        )}
        {/* The layout the file prints with when nobody has confirmed it: its unconfirmed values stand under the court
            formats, in Settings alone. */}
        <UnconfirmedLayoutList paths={unconfirmedLayout} />
        {/* The annexure checks of one court, beside the page sets and kept on this device the same way. The court is
            the open draft's own, else the default one, so the rules that are changed here are the rules that run. */}
        {annexureCourt === null ? null : (
          <AnnexureRuleSettings
            courtName={annexureCourt.name}
            settings={annexureRules.settings}
            t={t}
            onSave={annexureRules.saveCourtRules}
            onReset={annexureRules.resetCourtRules}
          />
        )}
        {/* The advocate's own registry-defect checks and the built-in ones switched off, kept on this device. */}
        <DefectChecksSettings />
        </details>
        {/* Disconnecting Google belongs in settings and is offered to every one sign-in session: signing out ends this
            browser's session, so this is the one control that withdraws the permission. A device-only session says
            "Disconnect Google" and its question does not speak of Drive. It stays on the page once shown, so the
            confirmed answer goes on being said after the grant is cleared. */}
        {redirectMode && oneSignIn !== null ? (
          <DisconnectDrive drive={oneSignIn.driveGranted()} onDisconnect={disconnectGoogle} />
        ) : null}
      </section>
    ) : view === 'credits' ? (
      // Their terms ask for a prominent place of their own when their data stands as context for the AI model, which is
      // what this view is. It is reached from the foot of the screen, never from a court document.
      <section aria-labelledby="credits-heading">
        <h1 id="credits-heading" className="view-heading">{t('s2cite.ik.credits_heading')}</h1>
        <CreditsView />
      </section>
    ) : view === 'drafts' ? (
      <section aria-labelledby="drafts-heading">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h1 id="drafts-heading" className="view-heading">{t('nav.drafts')}</h1>
          {rows.length > 0 ? (
            <button
              type="button"
              className="continue-card__new"
              style={continueCardButtonStyle}
              aria-expanded={newDraftFormOpen}
              aria-controls="new-draft-form"
              ref={newDraftToggleRef}
              onClick={() => setNewDraftOpen((open) => !open)}
            >
              {t('design_a.new_draft')}
            </button>
          ) : (
            <button
              type="button"
              className="continue-card__new"
              style={continueCardButtonStyle}
              onClick={openSample}
            >
              {t('sample_case.open')}
            </button>
          )}
        </div>
        {/* With no drafts the form is open at once; once drafts exist the list comes first and "+ New draft" opens it.
            It stays mounted, hidden while closed, so a half-typed title is kept. */}
        <div id="new-draft-form" ref={newDraftFormRef} hidden={!newDraftFormOpen}>
            <NewDraftForm
              defaultDraftLanguage={draftLanguage}
              open={newDraftFormOpen}
              // Words typed here are saved nowhere: the Reload of a new version asks about them first.
              onTypedChange={reportFormTyped}
              // With drafts the form is a modal panel over the list and closes back to "+ New draft"; with none it is
              // the screen itself and has no Cancel.
              {...(rows.length > 0 ? { onClose: closeNewDraft } : {})}
              // A new draft takes the language and the numerals chosen at this moment, and keeps them from then on. It also
              // starts with a copy of the default set of page values of its document type, when one is named.
              onCreate={(input) => {
                setNewDraftOpen(false);
                setCreatedId(null);
                return drafts.createDraft(draftInputFor(input)).then((id) => {
                  setCreatedId(id);
                  // Not stored: the form comes back with the words still in it. The notice says so, and over the list the form does.
                  if (id === null) setNewDraftOpen(true);
                  return id !== null;
                });
              }}
              // The paper control starts on the paper of the type's default set, and moves with the type until the
              // advocate picks one; a set that prints on its own size is named in the form, with that size.
              setPaperFor={(docType, templateId) => {
                const court = templateId ?? DEFAULT_COURT_TEMPLATE_ID;
                const set = docType === undefined || court !== DEFAULT_COURT_TEMPLATE_ID
                  ? null
                  : defaultPageSetFor(pageLibrary, docType);
                return set === null ? null : { paper: set.values.paper, setName: set.name };
              }}
              docTypeChoices={DOC_TYPE_CHOICES}
              defaultDocType={DOC_TYPE_CHOICES[0]?.id}
              t={t}
            />
        </div>
        <div role="group" aria-label={t('drafts.view.label')} style={viewSwitchStyle}>
          {DRAFT_VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={draftView === option.id}
              onClick={() => setDraftView(option.id)}
              style={draftView === option.id ? pressedButtonStyle : viewButtonStyle}
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
        {loading || driveOnly || draftView !== 'list' ? damagedNote : null}
        {loading || driveOnly ? loadingDrafts : draftsBody}
        {/* Every coming date of the drafts above, or the ticked ones, as a calendar file. The list holds no party
            names, so this one saves the case reference alone. */}
        {loading || calendarItemsOf(rows).length === 0 ? null : (
          <CalendarFilePanel
            t={t}
            cases={calendarCasesOf(rows.filter((row) => !isSampleMatter(row)), t)}
            items={calendarItemsOf(rows.filter((row) => !isSampleMatter(row)))}
            today={day}
            stamp={now()}
          />
        )}
        {/* Once there are drafts, the sample case stands small at the foot of this page. */}
        {!loading && rows.length > 0 ? (
          <p style={{ margin: '12px 0 0', fontSize: 'var(--small-text, 13px)' }}>
            <button type="button" className="btn-quiet" onClick={openSample}>
              {t('sample_case.open')}
            </button>
          </p>
        ) : null}
      </section>
    ) : (
      <section aria-labelledby="due-heading">
        <h1 id="due-heading" className="view-heading">{t('nav.due')}</h1>
        {driveOnly ? null : (
          <ContinueCard
            last={continueLast}
            today={day}
            plainStart={allowanceState !== null && allowanceState.kind !== 'near' && allowanceState.kind !== 'document'}
            onContinue={continueDraft}
            onNew={() => { setView('drafts'); setNewDraftOpen(true); }}
            onOpenSample={openSample}
          />
        )}
        {damagedNote}
        {loading || driveOnly ? loadingDrafts : (
          <DueList items={rows.filter((row) => !isSampleMatter(row))} today={day} onOpen={openDraft} onUpdateMeta={drafts.updateMeta} statuses={STATUSES}
            pending={duePending} stageOf={resumeStageOf} />
        )}
      </section>
    );

  const pendingOpenWords = dictationLeaveWords[uiLang] ?? dictationLeaveWords.en;

  // One quiet line under the work of Due and Drafts: where drafts are saved and the way to Back up, plus a line on
  // the drafts left only when 2 or fewer remain. The full usage meter and the Drive card stay in Settings. A real sync
  // failure keeps its alert, in full.
  const draftsLeft = usage === null ? null : Math.max(0, usage.drafts.remaining);
  const statusRow = draftShown || account === null || (view !== 'due' && view !== 'drafts') ? null : (
    <div className="status-row status-row--foot">
      {drafts.sync.state === 'error' ? (
        <SyncStatus
          state={drafts.sync.state}
          lastSyncedAt={drafts.sync.lastSyncedAt}
          onSyncNow={drafts.syncNow}
          onConnect={drafts.connectDrive}
          checking={drafts.driveChecking}
          problem={fetchProblem}
          pending={drafts.sync.pending === true}
        />
      ) : (
        <SyncStatus
          state={drafts.sync.state}
          lastSyncedAt={drafts.sync.lastSyncedAt}
          onSyncNow={drafts.syncNow}
          onConnect={drafts.connectDrive}
          checking={drafts.driveChecking}
          problem={fetchProblem}
          pending={drafts.sync.pending === true}
          line
        />
      )}
      <span aria-hidden="true" className="status-row__dot">·</span>
      <a
        href="#/backup"
        onClick={(event) => {
          event.preventDefault();
          chooseView('backup');
        }}
      >
        {t('polish_shell.back_up')}
      </a>
      {draftsLeft !== null && draftsLeft <= 2 ? (
        <p className="status-row__left" style={{ margin: 0, flexBasis: '100%' }}>
          {draftsLeft === 0
            ? t('polish_shell.drafts_left_none')
            : draftsLeft === 1
              ? t('polish_shell.drafts_left_one')
              : t('polish_shell.drafts_left_many', { count: draftsLeft })}
        </p>
      ) : null}
    </div>
  );

  // The layout's current-item kind is part of the shared contract; the spread keeps this file building before that
  // piece lands too. Inside an open draft the view "Drafts" is current with aria-current="true".
  const layoutExtra = { currentKind: draftShown ? ('true' as const) : ('page' as const) };

  return (
    <DamagedAccountProvider accountKey={sessionSub}>
    <AppLayout
      email={session.email}
      nav={NAV.map((item) => ({ id: item.id, label: t(item.labelKey) }))}
      current={draftShown ? 'drafts' : view}
      onNavigate={chooseView}
      onSignOut={signOut}
      banner={banner}
      railCompact={draftShown || draftArriving}
      draftFront={draftShown}
      navInert={draftPanelOpen}
      {...layoutExtra}
    >
      {/* The admin's one-line announcement, just under the top bar; absent unless /v1/me carried one. */}
      <AnnouncementLine
        announcement={announcement}
        accountKey={session.email}
        dismissLabel={t('interview.dismiss')}
        storage={safeStorage('local')}
      />
      <AllowanceBanner state={allowanceState} request={moreRequest} onRequestMore={sendMoreRequest}
        documentOpen={draftShown} onUnfinished={reportAllowanceUnfinished} />
      {signInAgainBar}
      {stillOpenBar}
      {newPaperNotice === null ? null : (
        <div className="app-banner" role="alert">
          <span>{newPaperNotice}</span>{' '}
          <button type="button" className="btn-quiet" onClick={() => setNewPaperNotice(null)}>
            {t('interview.dismiss')}
          </button>
        </div>
      )}
      {listPressRefused && openRecord !== null ? <p className="app-banner" role="alert">{t('workspace.close_unsaved')}</p> : null}
      {newVersionBar}
      {/* Opening another draft while the open one still holds dictation asks here, as the draft's Close does. */}
      {pendingOpenId === null ? null : (
        <div role="alert" style={dictationNoticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{pendingOpenWords.text}</p>
          <div style={dictationBarStyle}>
            <button type="button" ref={goBackButtonRef} onClick={goBackFromPendingOpen}>
              {pendingOpenWords.goBack}
            </button>
            <button type="button" onClick={openPendingDraft}>
              {pendingOpenWords.closeAnyway}
            </button>
          </div>
        </div>
      )}
      {/* Dictation still waiting while the page leaves for Sign in again, Connect Google Drive or Sign out. */}
      {leaveAsk === null ? null : (
        <div role="alert" style={dictationNoticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{pendingOpenWords.text}</p>
          <div style={dictationBarStyle}>
            <button type="button" ref={goBackButtonRef} onClick={() => {
              cancelSignOutWaitRef.current?.();
              setLeaveAsk(null);
            }}>
              {pendingOpenWords.goBack}
            </button>
            <button type="button" onClick={answerLeave}>
              {leaveAsk.kind === 'signOut'
                ? (signOutAnywayWords[uiLang] ?? signOutAnywayWords.en)
                : pendingOpenWords.closeAnyway}
            </button>
          </div>
        </div>
      )}
      {/* The open draft could not be saved, so Sign out stayed signed in. "Sign out anyway" tries once more and
          then signs out even when the save still fails. */}
      {signOutNotSaved ? (
        <div role="alert" style={dictationNoticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{t('frame.sign_out.unsaved')}</p>
          <div style={dictationBarStyle}>
            <button
              type="button"
              onClick={() => {
                cancelSignOutWaitRef.current?.();
                setSignOutNotSaved(false);
              }}
            >
              {pendingOpenWords.goBack}
            </button>
            <button type="button" onClick={signOutAnyway}>
              {signOutAnywayWords[uiLang] ?? signOutAnywayWords.en}
            </button>
          </div>
        </div>
      ) : null}
      {signOutWaiting ? (
        <p className="app-banner" role="status">{t('frame.sign_out.signing_out')}</p>
      ) : null}
      {unsavedField}
      <div hidden={draftShown}>
        {body}
        {statusRow}
      </div>
      {draftPage}
      {newPaperForm}
      {/* The foot of every signed-in screen: the one way to the Credits view, and only while their data is really used:
          the relay says the service is set up, or a draft on this device already holds an authority from it. */}
      {ikConnected === true || storedIkData ? (
        <p className="app-credits">
          <button type="button" className="btn-quiet" onClick={openCredits}>
            {t('s2cite.ik.credits_link')}
          </button>
        </p>
      ) : null}
    </AppLayout>
    </DamagedAccountProvider>
  );
}