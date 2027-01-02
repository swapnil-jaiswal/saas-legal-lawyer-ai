// Autosave for one open draft. Edits are debounced (about one second of quiet, at most about five seconds between
// writes) and written with replaceIf against the versions of `base`, the record this editor last loaded or last
// wrote itself. On a refused save the three-body rule of the contract decides what happens, with the body ON SCREEN
// at the moment of the decision as `edited`:
//   screen equals base or fresh  -> adopt the fresh record, no copy
//   fresh body equals base body  -> write screen on the fresh versions, no copy
//   otherwise                    -> exactly one conflict copy of screen; fresh is NOT written, the editor adopts it
// So a divergence makes at most one copy per divergence, never one per keystroke, and the record that is already
// saved keeps every word of its own text: the editor's text lives in the copy, fresh's text lives in fresh.
//
// Every wait inside a save (replaceIf, the re-read, the copy's put, the re-read of a reload) is followed by a check
// of the edit generation: when the advocate typed meanwhile, the body on screen is newer than the one being saved,
// so the older body is never written to the screen, and text typed while a conflict copy is written is stored in
// that copy (the editor's own version), never on the record that was already saved.
//
// The last look at a copy cannot be the same step as the words going on screen without a lock, so the words are
// written once more under the versions that look returned, and that conditional write is the proof: when it is
// refused the copy moved or was deleted meanwhile, and the loop makes a new one. flush() therefore never answers
// true on the strength of a snapshot alone.
//
// A copy the store refuses to prove, while that copy itself still holds the words this tab wrote into it, is a copy
// of the advocate's words all the same. Such a copy is named with the app's own line for a copy, so the words typed
// here are never left in a copy that no line on the screen mentions; the notice beside it says only that the change
// was not saved. Where the copy cannot be read back at all, nothing is claimed about it.
//
// An answer that arrives late for one version is written into the copy that holds its words only while that copy is
// exactly the record this tab wrote itself: its own version vector, nothing newer. Another editor may have changed
// the copy after it was made (an amount corrected there while an answer made from the old one is still running), so
// its inputs may be gone; such a copy is left byte for byte as it is and the answer is written nowhere, which the
// editor reports as 'gone'. Every retry inside editLine reads the copy again and applies the same rule again, never
// a merge onto words the answer was not made from.
//
// A draft that was deleted elsewhere is never written over: the editor's own version is kept as one new draft and
// the editor goes on with that copy, so the text typed here survives the deletion too.
//
// flush() answers true only when the newest text is stored and false when it is not. A rejected or refused write
// stays pending and is tried again at the next edit, at the next flush and after a short wait.
//
// An unreadable stored body (a newer version, a wrong shape) is never opened as a blank form and never written over:
// the hook reports `unreadable`, edit() does nothing, and the stored record is left byte for byte as it is.
//
// A reload() is not a take-up of the app's own work: the drafts list hands this workspace the versions of the open
// draft, and this app's own saves move them too (the body write, and the meta fields patched beside it through
// onSaved). A stored record that holds nothing this editor has not already met therefore counts for nothing: nothing
// is written, nothing is taken up and nothing is said, so the words on screen and the cursor stay where the advocate
// put them. Only a record that holds words or saves this editor has not met is another device; the present rules
// then apply (words pending: the line and nothing else; nothing pending: take it up). A save of this editor's own
// that has landed in the store while its base is not updated yet is that editor's own, never another device.
import { withoutGoneNameAnswers } from '@arzi/core/possibleNames';
import { settleNoticeOpeningChoice } from '@arzi/core/noticeParties';
import { extractText } from '../drafting/runExtract';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceId, DraftMeta, DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { rememberOneBasis } from '@arzi/core/oneBasis';
import { markDiarySave, withoutDiaryMarks } from '@arzi/core/diaryWriters';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import { settleChequeTick } from '@arzi/core/chequeSum';
import { capRevisions, revisionInForce } from '@arzi/core/sections';
import { DRAFT_PAGE_SETTINGS_KEY } from '@arzi/core/pageFormat';
import { PAPER_CHOICES_KEY } from '@arzi/core/paperChoices';
import { STAY_TITLE_OVERRIDE_KEY } from '@arzi/core/stayTitle';
import { CASE_PAPER_KEY } from '@arzi/core/caseTypes';
import { ANNEXURE_DISMISSED_KEY, ANNEXURE_RECORDS_KEY } from '@arzi/core/annexureRuleFormat';
import { QUOTATION_FINDINGS_KEY } from '@arzi/core/checks';
import { DRAFT_FILING_KEY } from '@arzi/core/pdfJoinFormat';
import { LEFT_NOTES_KEY } from '@arzi/core/notesBeforeDownload';
import type { DraftStore } from '../contract';
import { bodyOf, matterOf, readMatter, sameBody, sortedJson } from './matterBody';
import { nextSummaryOf } from '../features/next/useNextState';
import { bodyHasTypedWords } from '@arzi/core/draftRepair';
import { hasApplicantSideLabels, rememberPartiesApplicationSides } from '@arzi/core/causeLabels';
import { planRefusedSave } from './autosavePlan';
import { STOP_WAITING_AFTER_MS } from './useDrafting';

// An answer on its way for a paper: a section drafted or revised, facts read, a document read, a check. While one
// is on its way the remote body of that paper is not taken up under it: the read of Drive when the advocate comes
// back waits for that paper (syncSession.ts), and a version another device stored meanwhile is not taken up here
// (reload below), because that would move the line the answer is written into and the answer would land nowhere.
// The other papers of the list sync as ever. A request that never ends blocks nothing for good: its hold ends after
// the time a request can take.
const answersOnWay = new Map<string, Map<string, number>>();
const answerOnWayListeners = new Set<() => void>();
const tellAnswersOnWay = (): void => {
  for (const listener of Array.from(answerOnWayListeners)) listener();
};

/** Notes that an answer for the paper is on its way, as `holder` (one for each request or source of requests). */
export const markAnswerOnWay = (draftId: string, holder: string): void => {
  const held = answersOnWay.get(draftId) ?? new Map<string, number>();
  held.set(holder, Date.now());
  answersOnWay.set(draftId, held);
  tellAnswersOnWay();
};

/** The answer of `holder` has landed or failed. */
export const clearAnswerOnWay = (draftId: string, holder: string): void => {
  const held = answersOnWay.get(draftId);
  if (held === undefined || !held.delete(holder)) return;
  if (held.size === 0) answersOnWay.delete(draftId);
  tellAnswersOnWay();
};

/** When the last answer on its way for the paper stops holding it (a request's own time limit), else null. */
export const answerOnWayUntil = (draftId: string): number | null => {
  const held = answersOnWay.get(draftId);
  if (held === undefined || held.size === 0) return null;
  let until = 0;
  for (const since of held.values()) until = Math.max(until, since + STOP_WAITING_AFTER_MS);
  return until;
};

/** True while an answer for the paper is on its way. */
export const answerOnWay = (draftId: string, at: number = Date.now()): boolean => {
  const until = answerOnWayUntil(draftId);
  return until !== null && at < until;
};

/** The papers with an answer on its way now. */
export const papersWithAnswerOnWay = (at: number = Date.now()): string[] =>
  [...answersOnWay.keys()].filter((id) => answerOnWay(id, at));

/** Calls the listener whenever a hold changes, for a read set aside until the last answer ends. */
export const subscribeAnswersOnWay = (listener: () => void): (() => void) => {
  answerOnWayListeners.add(listener);
  return () => { answerOnWayListeners.delete(listener); };
};

// The versions of the record whose words each open editor shows. The drafts list and the store can be ahead of them:
// while an answer is on its way, while words are being typed, or while the store is still being read.
const versionsShown = new Map<string, DraftRecord['meta']['versions']>();

/** The versions of the words an open editor shows for the paper; undefined when no editor has it open. */
export const shownVersions = (draftId: string): DraftRecord['meta']['versions'] | undefined => versionsShown.get(draftId);

let answerLineSeq = 0;

/**
 * A new petition carries its roman grounds rule beside the body until typed words let it move into the body. When the
 * words are cleared again the rule leaves the body too: the store reads a body without typed words back without it
 * (draftRepair.ts), so a body saved with it would look like another editor's change at the next save.
 */
const withStoredGroundsRule = (matter: MatterBodyV1, meta: DraftRecord['meta']): MatterBodyV1 => {
  if (matter.groundsNumbering !== undefined && !bodyHasTypedWords(matter)) {
    const { groundsNumbering: _left, ...rest } = matter;
    return rest;
  }
  return meta.groundsNumbering === 'roman' && matter.groundsNumbering !== 'roman' && bodyHasTypedWords(matter)
    ? { ...matter, groundsNumbering: 'roman' } : matter;
};

// A new general application keeps its Applicant/Opposite party side words in the draft; a draft saved before that
// rule keeps Petitioner/Respondent until its stored side-words answer is present. Adding, editing or removing a
// party never sets the answer.
const withStoredApplicationSidesRule = (matter: MatterBodyV1, meta: DraftRecord['meta']): MatterBodyV1 => {
  const answered = hasApplicantSideLabels(matter) || meta.applicationSides === 'applicant';
  return answered && !hasApplicantSideLabels(matter) ? { ...matter, applicationSides: 'applicant' } : matter;
};

const withStoredRules = (matter: MatterBodyV1, meta: DraftRecord['meta']): MatterBodyV1 => {
  const ruled = withStoredApplicationSidesRule(withStoredGroundsRule(matter, meta), meta);
  // Every party of this draft carries its side-word setting to the party sheet.
  rememberPartiesApplicationSides(ruled.parties, hasApplicantSideLabels(ruled));
  return ruled;
};

/**
 * True when the stored sections differ from the ones on screen only by text drafted beside them: every question on
 * screen is still held, and each section that changed holds exactly what adding its new revisions (those not on
 * screen) to the screen's list gives, one after the other, the way appendRevision adds them: each one is capped by
 * capRevisions with the revision in force beside it, which is the screen's revision in force for the first and the
 * revision just added for each one after. The order is never described by hand, so a revision the cap keeps in force
 * while it drops its neighbour counts as drafted too. Any other list is another version, never "only drafted".
 * Nothing was taken from what an answer asked for here was made from, and the rule that adds a late answer
 * still weighs it against these words.
 */
const onlyDrafted = (screen: MatterBodyV1, stored: MatterBodyV1): boolean => {
  if (!screen.questions.every((held) => stored.questions.some((row) => row.id === held.id && row.text === held.text))) {
    return false;
  }
  type SectionKey = keyof MatterBodyV1['sections'];
  const sectionOf = (matter: MatterBodyV1, id: string) => matter.sections[id as SectionKey];
  const changed = [...new Set([...Object.keys(screen.sections), ...Object.keys(stored.sections)])]
    .filter((id) => sortedJson(sectionOf(screen, id) ?? null) !== sortedJson(sectionOf(stored, id) ?? null));
  if (changed.length === 0) return screen.questions.length === stored.questions.length;
  return changed.every((id) => {
    const onScreen = sectionOf(screen, id);
    const saved = sectionOf(stored, id);
    if (saved === undefined) return false;
    const before = onScreen?.revisions ?? [];
    const known = new Set(before.map((revision) => sortedJson(revision)));
    const added = saved.revisions.filter((revision) => !known.has(sortedJson(revision)));
    if (added.length === 0) return false;
    let revisions = [...before];
    let held = revisionInForce(onScreen);
    for (const revision of added) {
      revisions = capRevisions([...revisions, revision], held);
      held = revision;
    }
    return sortedJson(revisions) === sortedJson(saved.revisions);
  });
};

const IDLE_MS = 1000;
const MAX_MS = 5000;
const RETRY_MS = 2000;
// After an unmount a failed write is still tried a few times, so words typed before a sign-out, account switch or a
// forced session expiry that did not wait for a successful flush are not lost silently. A dropped change is not
// retried at all. The bound stops a store that stays down from running timers forever after the screen is gone.
const MAX_UNMOUNTED_RETRIES = 5;
// A save that keeps being refused makes at most one copy per divergence, so it settles in a round or two. The
// bound is only a stop for a store that answers nonsense; the text stays pending and the next flush tries again.
const MAX_ROUNDS = 6;
const MAX_COPY_TRIES = 20;

// The app is told when a save lands, so a notice about an earlier failed save can go away, and when the bounded
// retries after an unmount have all failed, so the advocate is told the last change was not saved. Saved events
// carry the store and the draft id, never draft text or any name; a lost event also carries the draft title so
// the notice can name the draft it is about. Nothing here goes to the relay or any log.
export interface AutosaveSavedEvent {
  store: DraftStore;
  draftId: string;
}
export interface AutosaveLostEvent {
  store: DraftStore;
  draftId: string;
  title: string;
}
export type AutosaveSavedListener = (event: AutosaveSavedEvent) => void;
export type AutosaveLostListener = (event: AutosaveLostEvent) => void;
const autosaveSavedListeners = new Set<AutosaveSavedListener>();
const autosaveLostListeners = new Set<AutosaveLostListener>();

/** Listens for a save that was stored; the returned function stops listening. */
export const subscribeAutosaveSaved = (listener: AutosaveSavedListener): (() => void) => {
  autosaveSavedListeners.add(listener);
  return () => { autosaveSavedListeners.delete(listener); };
};

/** Listens for the last failed unmounted retry of a change that is still unsaved; returns a stop function. */
export const subscribeAutosaveLost = (listener: AutosaveLostListener): (() => void) => {
  autosaveLostListeners.add(listener);
  return () => { autosaveLostListeners.delete(listener); };
};

const publishAutosaveSaved = (event: AutosaveSavedEvent): void => {
  for (const listener of Array.from(autosaveSavedListeners)) listener(event);
};

const publishAutosaveLost = (event: AutosaveLostEvent): void => {
  for (const listener of Array.from(autosaveLostListeners)) listener(event);
};

export const AUTOSAVE_FAILED = 'Your change was not saved. Your draft is as it was before. Try again.';
// The conflict copy could not be written, so nothing was written at all: fresh is untouched and the text on screen
// stays pending, so the workspace keeps itself open.
export const AUTOSAVE_COPY_FAILED = 'Your change was not saved: the conflict copy could not be written. '
  + 'This draft is as it was before. Try again.';
export const AUTOSAVE_UNREADABLE = 'This draft was saved by a newer version of the app, so it cannot be opened here. '
  + 'It has not been changed.';
// The draft moved on under this editor (a sync folded another device's change into it) and words typed here were
// still waiting to be written. Nothing was written and nothing was taken up then: the words stay exactly as typed.
// What happens to them next depends on the change: words written onto the record when only the fields beside them
// moved, one separate copy when both texts differ, a new draft when the draft was deleted elsewhere. So the line
// promises only what holds in every one of those cases: the words stay as typed here and none of them is lost.
export const AUTOSAVE_ELSEWHERE = 'This draft was changed on another device. Your words stay as you typed them, and '
  + 'nothing you typed is lost.';
// The draft is gone: a tombstone was read back, or no record at all. The editor's text is kept as a new draft and
// the editor now sits on that copy.
const DRAFT_GONE = 'This draft is no longer on this device, so it may have been deleted elsewhere. Your text was '
  + 'kept as a new draft, and you are now editing that copy.';

/** True when every device but `device` counts the same in both version vectors. */
const onlyThisDeviceMoved = (base: DraftRecord, stored: DraftRecord, device: DeviceId): boolean => {
  const versions = { ...base.meta.versions, ...stored.meta.versions };
  return Object.keys(versions).every((other) => other === device
    || (base.meta.versions[other] ?? 0) === (stored.meta.versions[other] ?? 0));
};

/**
 * Whether a stored record holds nothing this editor has not already met, so a reload has nothing to do with it:
 * the saves it stands on or is ahead of, or an advance of this device's own that carries the words here (the meta
 * fields patched beside the body through onSaved). `writing` is the record this editor's own save is putting in the
 * store at this moment: that one is this editor's own whatever words it holds, because its base is not updated yet.
 */
const holdsNothingNew = (i: { base: DraftRecord; stored: DraftRecord; writing: DraftRecord | null;
  deviceId: DeviceId; now(): IsoDateTime; newId(): string }): boolean => {
  if (i.writing !== null && sortedJson(i.writing.meta.versions) === sortedJson(i.stored.meta.versions)) return true;
  // The project's own comparison of the two vectors. 'none': the same saves and the same content. 'local': this
  // editor saw every save the record holds. The copy mergeDrafts would make for a conflict is not used here.
  const merged = mergeDrafts(i.base, i.stored, i.now(), i.newId);
  if (merged.winner === 'none' || merged.winner === 'local') return true;
  // The record is ahead. Its advance is this app's own patch of the fields beside the body when it moves nothing but
  // this device's count and its words are the words here. Another device's count, or other words, is a change this
  // editor has not met, and a second tab of this browser writes other words under this same count.
  return merged.conflictCopy === null && sameBody(i.stored.body, i.base.body)
    && onlyThisDeviceMoved(i.base, i.stored, i.deviceId);
};

/** The fields a conflict copy holds of its own beside the fields of the record it was made from. */
const COPY_OWN_META_FIELDS: readonly string[] = ['id', 'title', 'versions', 'revision', 'createdAt', 'updatedAt',
  'deleted', 'conflictOf', 'diaryBy'];

/**
 * Whether a conflict copy carries the fields of the record this editor held (`before`), beside its own id, title,
 * counts and marks. A copy of an older conflict holds other fields or other words, so it is not named as the place
 * where the words on this screen went.
 */
const sameCopySource = (copy: DraftMeta, before: DraftMeta): boolean => {
  const sourceFields = (meta: DraftMeta): Record<string, unknown> =>
    Object.fromEntries(Object.entries(meta).filter(([key]) => !COPY_OWN_META_FIELDS.includes(key)));
  return sortedJson(sourceFields(copy)) === sortedJson(sourceFields(before));
};

/**
 * For every field a matter body may hold, whether a change of it alone can change the words a section answer was
 * written from:
 *   'answer'  — the request builders, toPromptMatter or withDateFacts read it, so the answer was made from it; a
 *               change on another device moves the line and a late answer is refused, as before.
 *   'setting' — notes, layout, ids and set-once envelope choices that no drafting request carries: another device's
 *               value stays on the body, the line stays, and the answer is added to it.
 *   'drafted' — sections and questions: judged by onlyDrafted (an appended revision or added question keeps the
 *               line; any other change moves it).
 * The Record is keyed by every key of MatterBodyV1, so a new field fails the type check until it is given a decision
 * here. A key the table does not name (an extension from a newer build) is compared as 'answer', never silently
 * treated as a setting.
 */
export type BodyFieldChange = 'answer' | 'setting' | 'drafted';
type BodyFieldKey = keyof MatterBodyV1 | typeof DRAFT_PAGE_SETTINGS_KEY | typeof PAPER_CHOICES_KEY
  | typeof STAY_TITLE_OVERRIDE_KEY | typeof CASE_PAPER_KEY | typeof ANNEXURE_RECORDS_KEY
  | typeof ANNEXURE_DISMISSED_KEY | typeof QUOTATION_FINDINGS_KEY | typeof DRAFT_FILING_KEY | typeof LEFT_NOTES_KEY;
export const BODY_CHANGE = {
  kind: 'answer', version: 'answer', // envelope: any other value is unreadable and never taken up
  entryMode: 'setting', // how the Entry form was shown, not in any request
  templateId: 'answer', // the court template choice: refused as today
  impugnedOrder: 'answer', bareFacts: 'answer', reliefSought: 'answer', stay: 'answer',
  applicationSides: 'answer', // the side words the parties are called by: compared as before, never a setting
  parties: 'answer', facts: 'answer', chronology: 'answer', annexures: 'answer', interview: 'answer',
  sections: 'drafted', questions: 'drafted',
  earlierProceedingRefs: 'setting', // citation clean-up only; no request carries it
  authorities: 'answer', // sent with their passages, and the citation check reads them
  confirmations: 'setting', // export confirmation marks only
  annexureNumberUsed: 'setting',
  caseDetails: 'setting', // court and file particulars: no request carries them
  myDetailsFields: 'setting', // the names of My details fields filled once; no request carries them
  docTypeId: 'answer', dateValues: 'answer', // withDateFacts adds typed dates to the prompt matter
  groundsNumbering: 'setting', // how the grounds of the petition print; no request carries it
  paperLayout: 'setting', // the saved paper layout mark; app-set, no request carries it
  oneBasis: 'answer', // the request builders and the verification clause read it
  draftLanguage: 'answer', draftNumerals: 'answer', // the request's language, and Hindi date facts
  fieldValues: 'setting', // printed particulars of an appeal or vakalatnama
  docAnswers: 'answer', // docAnswerLines puts them in the request
  filingChecks: 'setting', stayFilingChecks: 'setting', diary: 'setting',
  selfChecks: 'setting', leftOutDetails: 'setting', readings: 'setting', referencePapers: 'setting',
  caseLink: 'setting',
  sample: 'setting', // the sample case's own mark; no drafting request carries it
  [DRAFT_PAGE_SETTINGS_KEY]: 'setting', [PAPER_CHOICES_KEY]: 'setting', [STAY_TITLE_OVERRIDE_KEY]: 'setting',
  [CASE_PAPER_KEY]: 'setting', [ANNEXURE_RECORDS_KEY]: 'setting', [ANNEXURE_DISMISSED_KEY]: 'setting',
  [QUOTATION_FINDINGS_KEY]: 'setting', [DRAFT_FILING_KEY]: 'setting', [LEFT_NOTES_KEY]: 'setting',
} as const satisfies Record<BodyFieldKey, BodyFieldChange>;

const answerWords = (body: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    const change = (BODY_CHANGE as Record<string, BodyFieldChange>)[key] ?? 'answer';
    if (change === 'answer') out[key] = value;
  }
  return out;
};

export interface AutosaveOptions {
  store: DraftStore;
  deviceId: DeviceId;
  draftId: string;
  /** The record as the store returned it when the workspace opened. */
  initial: DraftRecord;
  now(): IsoDateTime;
  newId(): string;
  /** How long to wait before a rejected or refused write is tried again by itself. */
  retryMs?: number;
  /** Called after every successful write with the record now stored. */
  onSaved?(record: DraftRecord): void;
  /** Adds the small card answer to the meta of the record about to be written. Absent: meta is written as it is. */
  onSaveMeta?(meta: DraftRecord['meta'], body: MatterBodyV1): DraftRecord['meta'];
}

export interface Autosave {
  matter: MatterBodyV1;
  /** True while a write is queued or running. */
  saving: boolean;
  /** True from an edit until the write that carries it resolves, and while a refused change still waits. */
  pending: boolean;
  /** Why the last write did not work, else null. */
  notice: string | null;
  /** The id of a conflict copy this session made, else null. */
  conflictCopyId: string | null;
  /** True from a conflict copy until a later change of this draft is stored. The copy line stays either way. */
  copyUnsaved: boolean;
  /** True when the stored body cannot be read here: nothing may be edited and nothing may be written over it. */
  unreadable: boolean;
  edit(next: MatterBodyV1): void;
  /**
   * Makes `change` on the newest body (the one the last edit left, even before the screen renders it), so edits made
   * one after another in the same turn each build on the one before. Answers false when the body cannot be changed
   * (unreadable), true otherwise.
   */
  editWith(change: (current: MatterBodyV1) => MatterBodyV1): boolean;
  /**
   * Writes any pending change now. Resolves true only when the newest text is stored, false when it is not; a false
   * answer leaves the text pending, so the workspace can keep itself open and offer another try.
   */
  flush(): Promise<boolean>;
  /**
   * Drops the change still waiting to be saved, for "close without saving": nothing writes it afterwards, and a
   * write already running in the store may still finish. Only the close without saving calls it.
   */
  dropPending(): void;
  /** Reads the stored record again and takes it as the new base. */
  reload(): Promise<void>;
  dismissNotice(): void;
  /** The record this tab last saved successfully or last took up from the store: the base of a three-way merge. */
  savedRecord(): DraftRecord;
  /**
   * Names the version whose words are on screen now. It changes only when the editor goes over to words that another
   * editor wrote (a conflict), never with typing. Read it when a request is sent.
   */
  currentLine(): string;
  /** The record this editor saves to: the draft it opened, or the copy it went on with after a deletion elsewhere. */
  recordId(): string;
  /** True once the draft was deleted elsewhere and the editor went on with a copy. It stays true. */
  movedToCopy: boolean;
  /**
   * Applies a late answer to the version it was asked for. 'here': that version is still on screen. 'copy': it is
   * the conflict copy by now, and the answer was stored there. 'gone': neither is possible and nothing was written.
   */
  editLine(line: string, change: (current: MatterBodyV1) => MatterBodyV1): Promise<'here' | 'copy' | 'gone'>;
}

export const useMatterAutosave = (o: AutosaveOptions): Autosave => {
  const { store, deviceId, draftId, initial, now, newId, onSaved, onSaveMeta, retryMs = RETRY_MS } = o;

  // False once the hook has unmounted, so setState is not called on a hook that has no screen. It starts true: an
  // edit that arrives between the first render and the mount effect (a press right as a draft finishes opening) is
  // the advocate's and must not be dropped; the effect below still marks a strict mode cleanup and unmount.
  const mountedRef = useRef(true);

  // The stored body is read once, as the workspace opens. An unreadable one is reported, never opened blank.
  const [opened] = useState(() => readMatter(initial.body));
  const [matter, setMatterState] = useState<MatterBodyV1>(() =>
    rememberOneBasis(opened.ok ? withStoredRules(opened.matter, initial.meta) : emptyMatter()));
  const [saving, setSavingState] = useState(false);
  const [pending, setPendingState] = useState(false);
  const [notice, setNoticeState] = useState<string | null>(null);
  const [conflictCopyId, setConflictCopyIdState] = useState<string | null>(null);
  const [copyUnsaved, setCopyUnsavedState] = useState(false);
  const [unreadable, setUnreadableState] = useState(!opened.ok);
  const [movedToCopy, setMovedToCopyState] = useState(false);
  // State updates from an async write can land after an unmount; each setter is guarded by mountedRef.
  const setMatter = useCallback((v: MatterBodyV1): void => {
    rememberOneBasis(v);
    if (mountedRef.current) setMatterState(v);
  }, []);
  const setSaving = useCallback((v: boolean): void => { if (mountedRef.current) setSavingState(v); }, []);
  const setPending = useCallback((v: boolean): void => { if (mountedRef.current) setPendingState(v); }, []);
  const setNotice = useCallback((v: string | null): void => { if (mountedRef.current) setNoticeState(v); }, []);
  const setConflictCopyId = useCallback((v: string | null): void => {
    if (mountedRef.current) setConflictCopyIdState(v);
  }, []);
  const setCopyUnsaved = useCallback((v: boolean): void => {
    if (mountedRef.current) setCopyUnsavedState(v);
  }, []);
  const setUnreadable = useCallback((v: boolean): void => { if (mountedRef.current) setUnreadableState(v); }, []);
  const setMovedToCopy = useCallback((v: boolean): void => { if (mountedRef.current) setMovedToCopyState(v); }, []);

  const baseRef = useRef<DraftRecord>(initial);
  /** Notes what this editor shows. Once it is closed it shows nothing: a read or a save that ends later notes nothing. */
  const noteShown = useCallback((record: DraftRecord): void => {
    if (mountedRef.current) versionsShown.set(record.meta.id, record.meta.versions);
  }, []);
  const matterRef = useRef<MatterBodyV1>(matter);
  /** Advances on every edit, so a save that waited can tell whether the body on screen moved on. */
  const genRef = useRef(0);
  const pendingRef = useRef(false);
  /**
   * The record this editor's own save is putting in the store right now. Its base is not this record yet, so a read
   * of it must not be mistaken for another device's change.
   */
  const writingRef = useRef<DraftRecord | null>(null);
  const unreadableRef = useRef(!opened.ok);
  /**
   * True while a write of this editor runs. Its record is not in the store and the words it carries are on screen
   * only, so a reload that read the store now would take up a record the write is about to meet.
   */
  const busyRef = useRef(false);
  /** Set when a reload asked while a write was open: that write asks again when its store is quiet. */
  const reloadWantedRef = useRef(false);
  const reloadRef = useRef<() => Promise<void>>(async (): Promise<void> => undefined);
  /** The body already written as a conflict copy, so one divergence never makes two copies. */
  const copiedRef = useRef<DraftRecord | null>(null);
  /** Set when a version stored elsewhere was not taken up because an answer for this paper was on its way. */
  const answerReloadRef = useRef(false);
  /** Wakes that reload when the hold runs out by itself, for an answer that never ends. */
  const answerReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The version on screen, and for each earlier one the copy that holds its words. */
  const lineRef = useRef(draftId);
  const linesRef = useRef(new Map<string, string>());
  /**
   * For each copy this tab wrote, the record exactly as this tab wrote it. Its version vector is the proof that the
   * copy still holds the words an answer was made from: a copy whose versions have moved was changed by someone else
   * and is never written into.
   */
  const wroteRef = useRef(new Map<string, DraftRecord>());
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Retries scheduled after an unmount, bounded by MAX_UNMOUNTED_RETRIES; cleared by a successful write. */
  const unmountedRetriesRef = useRef(0);
  /** True once the advocate was told the last unmounted retry failed, so one lost change is reported once. */
  const lostReportedRef = useRef(false);
  /** Set by dropPending: the unsaved change is never written, by any round, timer or flush from now on. */
  const droppedRef = useRef(false);
  // Writes run one after another: a flush never overlaps the write before it.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const clearTimers = useCallback((): void => {
    for (const timer of [idleTimer, maxTimer, retryTimer]) {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    }
  }, []);

  const adopt = useCallback((record: DraftRecord, ownSave: boolean): void => {
    baseRef.current = record;
    noteShown(record);
    const next = withStoredRules(matterOf(record.body), record.meta);
    matterRef.current = next;
    setMatter(next);
    // The fields the app patches beside the body belong to this editor's own saves. A record taken up from another
    // editor already carries its own fields, and writing the values of the old render over them would put this
    // editor's stale value back (a court changed on the other device, say) with an extra write.
    if (ownSave) onSaved?.(record);
  }, [noteShown, onSaved, setMatter]);

  /**
   * Takes a record saved elsewhere on screen. Other words are another version: a late answer is not put under them. The
   * fields whose decision in BODY_CHANGE is 'setting' (case details, diary, page settings, paper choices, filing ticks,
   * stay title, checks, notes, links, counts) are carried by no drafting request, so a change of one of those alone
   * keeps the version, keeps the other device's value on the body, and the paid answer is still added. So does a
   * change that only drafted section text beside them (another section drafted in another tab); sections and
   * questions are judged by onlyDrafted, and every other field moves the line as before.
   */
  const takeOther = useCallback((record: DraftRecord): void => {
    const stored = withStoredRules(matterOf(record.body), record.meta);
    if (!sameBody(answerWords(bodyOf(stored)), answerWords(bodyOf(matterRef.current)))
      || !onlyDrafted(matterRef.current, stored)) lineRef.current = `${lineRef.current}+`;
    adopt(record, false);
  }, [adopt]);

  const write = useCallback(async (): Promise<boolean> => {
    // An unreadable draft cannot be typed into, so there is nothing to store. Nothing is ever written over it.
    if (unreadableRef.current) return !pendingRef.current;
    // A change that was dropped is never written, not even by a write queued behind the one that dropped it.
    if (droppedRef.current) return true;
    /** One write of the editor's words as a draft of its own, or onto the copy that holds them already. */
    const writeCopy = async (from: DraftRecord, copy: DraftRecord | null, screen: Record<string, unknown>):
      Promise<DraftRecord | null> => {
      if (droppedRef.current) return null;
      // The copy carries its own next-step summary, read from the words it holds (gf77 point 2).
      const summaryOf = (meta: DraftRecord['meta'], words: Record<string, unknown>) => nextSummaryOf(
        meta.docType ?? matterOf(words).docTypeId ?? 'petition', matterOf(words));
      if (copy !== null) {
        const bumped = bumpVersion(copy.meta, deviceId, now());
        const next = markDiarySave(copy, { ...copy, meta: { ...bumped, nextSummary: summaryOf(bumped, screen) }, body: screen }, deviceId);
        if (!await store.replaceIf(copy.meta.id, { ...copy.meta.versions }, next)) return null;
        wroteRef.current.set(next.meta.id, next);
        return next;
      }
      const at = now();
      const id = newId();
      const first: DraftRecord = {
        ...from,
        schemaVersion: 1,
        meta: { ...withoutDiaryMarks(from.meta), id, title: `${from.meta.title} (conflict copy)`, versions: { [id]: 1 }, revision: 1,
          createdAt: at, updatedAt: at, deleted: false, conflictOf: from.meta.id,
          nextSummary: summaryOf(from.meta, screen) },
        body: screen,
      };
      await store.put(first);
      wroteRef.current.set(id, first);
      return first;
    };
    /**
     * Keeps the words on screen in a draft of their own and answers it only when the STORE holds exactly them: what
     * this tab remembers of a copy proves nothing, because another tab may have changed or deleted it meanwhile. Such
     * a copy is left alone and a new one is made. `alongside` runs before the last look; `take` runs in the same turn
     * as the conditional write that proves the words are live, and text typed while that write waits is written into
     * the copy on the next turn instead of being replaced on screen. `held` names the copy whose proof write the store
     * refused while the words it holds are still there: the words are then in a copy of their own, even though the
     * save did not land. Null: it could not be stored; the record that was already saved is never touched here.
     */
    const keepEditorVersion = async (from: DraftRecord, alongside: () => Promise<void>,
      take: (kept: DraftRecord) => void, held: (copy: DraftRecord) => void): Promise<DraftRecord | null> => {
      try {
        let copy = copiedRef.current;
        if (copy !== null && !sameBody(copy.body, bodyOf(matterRef.current))) copy = null;
        for (let tries = 0; tries < MAX_COPY_TRIES; tries += 1) {
          const screen = bodyOf(matterRef.current);
          if (copy === null || !sameBody(copy.body, screen)) {
            copy = await writeCopy(from, copy, screen);
            if (copy === null) continue;
            copiedRef.current = copy;
          }
          await alongside();
          const stored = await store.get(copy.meta.id);
          if (stored === null || stored.meta.deleted || !sameBody(stored.body, copy.body)) {
            copy = null;
            continue;
          }
          if (!sameBody(stored.body, bodyOf(matterRef.current))) {
            copy = stored;
            copiedRef.current = stored;
            continue;
          }
          // Last look: the words are the ones on screen. The look proves only what was stored at that moment, and
          // the copy can be deleted in another tab between this look and the words going on screen; no store here
          // can read and write in one step without a lock. So the words are written once more under the versions
          // just read: that conditional write is the proof a live record holds them, and a refusal means the copy
          // moved or was deleted, so the loop starts again from a new one.
          if (droppedRef.current) return null;
          const touch: DraftRecord = { ...stored, meta: bumpVersion(stored.meta, deviceId, now()) };
          if (!await store.replaceIf(stored.meta.id, { ...stored.meta.versions }, touch)) {
            // Nothing was written. Tell a copy that moved on from a store that refuses every write apart, so a store
            // that never accepts one cannot make a row of copies: only a copy that moved is replaced by a new one.
            const after = await store.get(stored.meta.id);
            const untouched = after !== null && !after.meta.deleted && sameBody(after.body, stored.body)
              && sortedJson(after.meta.versions) === sortedJson(stored.meta.versions);
            if (untouched) {
              // The copy stands in the store with these words: only the proof write was refused. The words are in a
              // copy of their own, so a copy that holds them is named rather than the save being called nothing.
              held(after);
              return null;
            }
            copy = null;
            continue;
          }
          copiedRef.current = touch;
          wroteRef.current.set(touch.meta.id, touch);
          // Typed while the proof write waited: that text is newer than what was stored, so it stays on screen and
          // the next turn writes it into the copy, which is still this tab's to write.
          if (!sameBody(touch.body, bodyOf(matterRef.current))) {
            copy = touch;
            continue;
          }
          take(touch);
          return touch;
        }
        return null;
      } catch {
        return null;
      }
    };

    /**
     * Words that could not be stored as the draft's own may still stand in a copy of their own: the store refused the
     * copy's proof write while the copy itself stayed as this tab wrote it. Such a copy is named with the line the
     * app already has for a copy, and the notice says only that the change was not saved. With no such copy the
     * notice is the one for a copy that could not be written.
     *
     * The copy is compared with the words the save was carrying, never with the screen: `held` names only a copy the
     * store holds with those very words, and a keystroke that lands after the last look puts newer words on the
     * screen while leaving the copy as it was. The copy still holds the advocate's words, so it is still named.
     */
    const sayNotSaved = (copy: DraftRecord | null): void => {
      if (copy !== null) {
        setConflictCopyId(copy.meta.id);
        setCopyUnsaved(true);
        linesRef.current.set(lineRef.current, copy.meta.id);
        setNotice(AUTOSAVE_FAILED);
        return;
      }
      setNotice(AUTOSAVE_COPY_FAILED);
    };

    setSaving(true);
    busyRef.current = true;
    let rounds = 0;
    try {
      while (pendingRef.current && !droppedRef.current) {
        if (unreadableRef.current) return false;
        if (rounds >= MAX_ROUNDS) {
          setNotice(AUTOSAVE_FAILED);
          return false;
        }
        rounds += 1;

        const gen = genRef.current;
        const snapshot = bodyOf(matterRef.current);
        const base = baseRef.current;
        // The record this editor saves to: the draft it opened, or the copy it sits on after a deletion elsewhere.
        const targetId = base.meta.id;
        pendingRef.current = false;
        // A change back to what is already stored needs no write.
        if (sameBody(snapshot, base.body)) continue;

        const metaBase = snapshot.applicationSides === 'applicant' ? { ...base.meta, applicationSides: 'applicant' as const } : base.meta;
        const bumped = bumpVersion(metaBase, deviceId, now());
        const next = markDiarySave(base, { ...base, meta: onSaveMeta === undefined ? bumped : onSaveMeta(bumped, snapshot as unknown as MatterBodyV1), body: snapshot }, deviceId);
        // A stored record that holds the same saves but other words was written by somebody else: a restore, or a
        // second tab sharing this device id. replaceIf compares the counts alone, so a write on these counts would
        // put this editor's words over that one in silence. It is met as another editor's change instead, below.
        let clash: DraftRecord | null = null;
        try {
          const held = await store.get(targetId);
          if (held !== null && !held.meta.deleted && !sameBody(held.body, base.body)
            && sortedJson(held.meta.versions) === sortedJson(base.meta.versions)) clash = held;
        } catch {
          // A store that cannot be read here is answered by the write itself, as before.
        }
        // Dropped while the read above waited: the change is not written.
        if (droppedRef.current) return true;
        let written = false;
        if (clash === null) {
          // The store now holds `next` before the base is updated: a read of it meanwhile is this editor's own save.
          writingRef.current = next;
          try {
            written = await store.replaceIf(targetId, { ...base.meta.versions }, next);
          } catch {
            writingRef.current = null;
            setNotice(AUTOSAVE_FAILED);
            pendingRef.current = true;
            return false;
          }
        }

        if (written) {
          // The written record is the new base, so this editor's own later saves never refuse each other.
          baseRef.current = next;
          noteShown(next);
          writingRef.current = null;
          setNotice(null);
          lostReportedRef.current = false;
          setCopyUnsaved(false);
          publishAutosaveSaved({ store, draftId: next.meta.id });
          onSaved?.(next);
          // Typed while the write waited: that text is newer than what was stored. It stays on screen and the
          // loop writes it next, so the older snapshot never reaches the screen.
          if (genRef.current !== gen) pendingRef.current = true;
          continue;
        }
        writingRef.current = null;

        // Refused: someone else wrote first. Read the fresh record and apply the three-body rule to the newest body.
        let fresh: DraftRecord | null;
        try {
          fresh = clash ?? await store.get(targetId);
        } catch {
          setNotice(AUTOSAVE_FAILED);
          pendingRef.current = true;
          return false;
        }
        // Dropped while the store was read: no copy or other record is written for the change.
        if (droppedRef.current) return true;

        if (fresh === null || fresh.meta.deleted) {
          // A tombstone, or no record at all: nothing here may be written over a deleted draft, and the text on
          // screen must not die with it. It is kept as one new draft, and the editor goes on with that copy.
          let named: DraftRecord | null = null;
          const kept = await keepEditorVersion(fresh ?? base, async () => undefined, (copy) => {
            // The same words go on under another id, so a late answer still belongs to them. It is this editor's
            // own draft from here, so the fields beside the body follow the words onto it.
            adopt(copy, true);
            setMovedToCopy(true);
            setNotice(DRAFT_GONE);
            pendingRef.current = false;
          }, (copy) => { named = copy });
          if (kept === null) {
            // Nothing was overwritten, the text on screen stays pending and the workspace keeps itself open. A copy
            // the store already holds is named, so no word of the advocate's sits in a copy nobody names.
            sayNotSaved(named);
            pendingRef.current = true;
            return false;
          }
          continue;
        }

        if (!readMatter(fresh.body).ok) {
          // A body this build cannot read was stored elsewhere. It is left exactly as it is and the form closes
          // to editing, rather than being replaced by this editor's older body. Words that are not stored anywhere
          // yet are kept in a draft of their own first; while that fails, the editor stays open with them.
          const close = (): void => {
            pendingRef.current = false;
            unreadableRef.current = true;
            setUnreadable(true);
            setNotice(AUTOSAVE_UNREADABLE);
          };
          if (sameBody(bodyOf(matterRef.current), base.body)) close();
          else {
            let named: DraftRecord | null = null;
            const kept = await keepEditorVersion(base, async () => undefined, (copy) => {
              linesRef.current.set(lineRef.current, copy.meta.id);
              setConflictCopyId(copy.meta.id);
              close();
            }, (copy) => { named = copy });
            if (kept === null) {
              sayNotSaved(named);
              pendingRef.current = true;
              return false;
            }
          }
          return false;
        }

        const plan = planRefusedSave({ base, fresh, screen: bodyOf(matterRef.current) });
        if (plan.action === 'adopt') {
          takeOther(fresh);
          setNotice(null);
          // The screen now holds the stored words, so nothing written here is left unsaved.
          setCopyUnsaved(false);
          pendingRef.current = false;
          continue;
        }
        if (plan.action === 'rebase') {
          // Only the meta or the versions moved: the body on screen is still current, so it is written again on
          // fresh's versions. One more round, no copy.
          baseRef.current = fresh;
          noteShown(fresh);
          pendingRef.current = true;
          continue;
        }

        // A true difference: the record that was already saved stays exactly as it is, and the body on screen becomes
        // the one conflict copy. The editor then goes on with fresh, and the workspace says which text is which.
        // A third save may land while the copy is written: the editor goes on with the newest readable record.
        let current = fresh;
        let named: DraftRecord | null = null;
        const kept = await keepEditorVersion(fresh, async () => {
          const again = await store.get(targetId);
          if (again !== null && !again.meta.deleted && readMatter(again.body).ok) current = again;
        }, (copy) => {
          setConflictCopyId(copy.meta.id);
          setCopyUnsaved(true);
          // From here the screen shows words another editor wrote: what was asked for the old ones belongs to the copy.
          linesRef.current.set(lineRef.current, copy.meta.id);
          lineRef.current = `${lineRef.current}+`;
          adopt(current, false);
          setNotice(null);
          pendingRef.current = false;
        }, (copy) => { named = copy });
        if (kept === null) {
          // fresh is untouched, the text on screen stays pending and the editor stays open. A copy the store holds
          // the words in is named, so the words typed here are not left in a copy nobody is told about.
          sayNotSaved(named);
          pendingRef.current = true;
          return false;
        }
      }
      return !pendingRef.current;
    } finally {
      busyRef.current = false;
      setSaving(false);
      setPending(pendingRef.current);
      // A reload that asked while this write was open is answered now, when the store holds what this editor wrote
      // and the screen holds the words the write left there.
      if (reloadWantedRef.current) {
        reloadWantedRef.current = false;
        void reloadRef.current();
      }
      // A stored version set aside while an answer was on its way is read once the last answer has ended.
      if (answerReloadRef.current && !answerOnWay(baseRef.current.meta.id)) {
        answerReloadRef.current = false;
        void reloadRef.current();
      }
    }
  }, [noteShown, store, deviceId, now, newId, onSaved, onSaveMeta, adopt, takeOther, setConflictCopyId, setCopyUnsaved, setMovedToCopy, setNotice, setPending, setSaving, setUnreadable]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimers();
    const run = queue.current.then(() => write());
    queue.current = run.then(() => undefined, () => undefined);
    return run.then((stored) => {
      // A dropped change has nothing left to store or to retry.
      if (droppedRef.current) return true;
      if (stored) unmountedRetriesRef.current = 0;
      // A rejected or refused write stays pending, and is tried again by itself after a short wait. An unreadable
      // draft has nothing to retry. While the workspace is open it retries for as long as the change is pending;
      // after an unmount (sign-out, account switch, forced session expiry) a change that was not dropped still gets
      // a bounded number of tries, so typed words are not lost in silence when the store recovers later. When those
      // tries are used up the app is told, so it can say the last change was not saved.
      if (!stored && !unreadableRef.current && pendingRef.current && retryTimer.current === null) {
        if (mountedRef.current) {
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            void flush();
          }, retryMs);
        } else if (unmountedRetriesRef.current < MAX_UNMOUNTED_RETRIES) {
          unmountedRetriesRef.current += 1;
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            void flush();
          }, retryMs);
        } else if (!lostReportedRef.current) {
          lostReportedRef.current = true;
          publishAutosaveLost({ store, draftId: baseRef.current.meta.id, title: baseRef.current.meta.title });
        }
      }
      return stored;
    });
  }, [clearTimers, write, retryMs, store]);

  const schedule = useCallback((): void => {
    if (idleTimer.current !== null) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      idleTimer.current = null;
      void flush();
    }, IDLE_MS);
    if (maxTimer.current === null) {
      maxTimer.current = setTimeout(() => {
        maxTimer.current = null;
        void flush();
      }, MAX_MS);
    }
  }, [flush]);

  /**
   * Drops the change that is still unsaved, for "close without saving": the waiting retry is cancelled, and no later
   * flush, queued write or round stores it. A write already running in the store cannot be recalled. A new edit
   * after this is a new change and is saved as usual.
   */
  const dropPending = useCallback((): void => {
    droppedRef.current = true;
    pendingRef.current = false;
    clearTimers();
    setPending(false);
  }, [clearTimers, setPending]);

  const edit = useCallback((next: MatterBodyV1): void => {
    // An unreadable draft is not changed, so it is never written over.
    if (unreadableRef.current) return;
    droppedRef.current = false;
    lostReportedRef.current = false;
    // An answer about a word of the facts goes when the advocate deletes the word, so it is not stored any longer.
    // A draft without such answers takes the path it always took.
    // The confirmation of a cheque notice ends for good with any change of what it was given for.
    const stored = withStoredRules(settleChequeTick(matterRef.current, next), baseRef.current.meta);
    const ruled = (stored as { nameAnswers?: unknown }).nameAnswers === undefined ? stored
      : withoutGoneNameAnswers(stored, extractText(matterRef.current), extractText(stored));
    matterRef.current = ruled;
    genRef.current += 1;
    setMatter(ruled);
    pendingRef.current = true;
    setPending(true);
    schedule();
  }, [schedule, setMatter, setPending]);

  const editWith = useCallback((change: (current: MatterBodyV1) => MatterBodyV1): boolean => {
    // An unreadable draft is not changed, and the caller is told so its words are not reported as saved.
    if (unreadableRef.current) return false;
    // A change that hands back the very body it was given has nothing to say: it is no edit, so nothing is written and
    // another device's newer words are still taken up.
    const changed = change(matterRef.current);
    // A stored notice-opening choice whose part is no longer typed in the body is dropped as soon as the body changes.
    const next = changed === matterRef.current ? changed : settleNoticeOpeningChoice(changed);
    if (next !== matterRef.current) edit(next);
    return true;
  }, [edit]);

  const reload = useCallback(async (): Promise<void> => {
    // A write of this editor is open: the record it is writing is not in the store yet and its words are on the
    // screen only. Reading the store now and taking that record up would put another text on the screen while the
    // words typed here are in no record and in no copy. The write is allowed to finish, and it asks again then.
    if (busyRef.current) {
      reloadWantedRef.current = true;
      return;
    }
    // The stored record is read first and met by its version vector, because the drafts list reports the versions of
    // this draft and this app's own saves move them: the body write, and the fields patched beside it. A record that
    // holds nothing this editor has not met is not another device, so nothing is written, nothing is taken up and
    // nothing is said; the words on screen and the cursor stay where the advocate put them.
    let record: DraftRecord | null;
    try {
      record = await store.get(baseRef.current.meta.id);
    } catch {
      setNotice(AUTOSAVE_FAILED);
      return;
    }
    // The write could have opened while that read waited, and it is the one that meets the store: nothing is taken
    // up here either.
    if (busyRef.current) {
      reloadWantedRef.current = true;
      return;
    }
    // A tombstone, or no record at all, is never opened as the current draft: the editor keeps the text it holds, and
    // a save meets the deletion the usual way (one new draft). While words wait, the line says the draft moved on.
    if (record === null || record.meta.deleted) {
      if (pendingRef.current) setNotice(AUTOSAVE_ELSEWHERE);
      return;
    }
    let nothingNew: boolean;
    try {
      nothingNew = holdsNothingNew({
        base: baseRef.current, stored: record, writing: writingRef.current, deviceId, now, newId,
      });
    } catch {
      // A record whose versions cannot be compared (a damaged count) is taken up by nothing and written over by
      // nothing: the words on screen stay as they are, and the next save reports what the store holds.
      return;
    }
    if (nothingNew) {
      noteShown(record);
      return;
    }
    // An answer for this paper is on its way: taking another version up now would move the line the answer is
    // written into, and the paid reply would land nowhere. The stored version is read once the last answer has
    // landed or failed.
    if (answerOnWay(baseRef.current.meta.id)) {
      answerReloadRef.current = true;
      if (answerReloadTimer.current !== null) clearTimeout(answerReloadTimer.current);
      const until = answerOnWayUntil(record.meta.id) ?? Date.now();
      answerReloadTimer.current = setTimeout(() => {
        answerReloadTimer.current = null;
        if (!mountedRef.current || !answerReloadRef.current) return;
        answerReloadRef.current = false;
        void reloadRef.current();
      }, Math.max(0, until - Date.now()) + 50);
      return;
    }
    // Words typed here and not yet written are never flushed because another device stored this draft meanwhile: that
    // write would be refused, and the rule for a refused write would move the screen to the other text while the
    // advocate is still typing. Nothing is written and nothing is taken up here; the next save meets the change the
    // usual way and keeps these words in a copy of their own. This is the line that says the draft moved on.
    if (pendingRef.current) {
      setNotice(AUTOSAVE_ELSEWHERE);
      return;
    }
    if (!readMatter(record.body).ok) {
      unreadableRef.current = true;
      setUnreadable(true);
      setNotice(AUTOSAVE_UNREADABLE);
      return;
    }
    // A sync that folded another device's text into this draft keeps the words this editor had saved as a conflict
    // copy of it: the screen takes up the other text, and the copy's line says where the words went. The copy is
    // named only when it holds this editor's own saved record (its words and the fields beside them), so a copy of
    // any other text says nothing here. A take-up with no such copy clears the line: the words it named are not
    // the ones that were on this screen.
    let keptAs: string | null = null;
    const before = baseRef.current;
    if (!sameBody(record.body, before.body) || sortedJson(record.meta) !== sortedJson(before.meta)) {
      try {
        const found = (await store.all()).find((one) => one.meta.id !== before.meta.id && one.meta.deleted !== true
          && (one.meta as { conflictOf?: unknown }).conflictOf === before.meta.id
          && sameCopySource(one.meta, before.meta)
          && readMatter(one.body).ok && sameBody(one.body, before.body));
        keptAs = found?.meta.id ?? null;
      } catch {
        keptAs = null;
      }
      // The advocate may have typed, or a write or an answer may have started, while the drafts were read: the same
      // rules as above hold again before the screen takes up the other text.
      if (!mountedRef.current) return;
      if (busyRef.current) {
        reloadWantedRef.current = true;
        return;
      }
      if (pendingRef.current) {
        setNotice(AUTOSAVE_ELSEWHERE);
        return;
      }
      if (baseRef.current !== before || answerOnWay(before.meta.id)) {
        void reloadRef.current();
        return;
      }
    }
    // Taken up, so the line that said a change was on its way goes away with it, and so does the badge of words
    // this editor no longer holds unsaved.
    takeOther(record);
    setNotice(null);
    setCopyUnsaved(false);
    setConflictCopyId(keptAs);
  }, [noteShown, store, deviceId, now, newId, takeOther, setConflictCopyId, setNotice, setUnreadable, setCopyUnsaved]);
  // The write above asks for a reload once its store is quiet; the newest callback is the one it calls.
  reloadRef.current = reload;

  // While an answer for this paper is on its way it holds the paper: the sync leaves the paper be, and a version
  // stored meanwhile is not taken up. Once the last answer has landed or failed, the version set aside is read.
  useEffect(() => subscribeAnswersOnWay(() => {
    if (!mountedRef.current || busyRef.current) return;
    if (!answerReloadRef.current || answerOnWay(baseRef.current.meta.id)) return;
    answerReloadRef.current = false;
    void reloadRef.current();
  }), []);

  useEffect(() => {
    mountedRef.current = true;
    const opened = baseRef.current.meta.id;
    noteShown(baseRef.current);
    return () => {
      mountedRef.current = false;
      if (answerReloadTimer.current !== null) clearTimeout(answerReloadTimer.current);
      answerReloadTimer.current = null;
      versionsShown.delete(opened);
      versionsShown.delete(baseRef.current.meta.id);
    };
  }, [noteShown]);

  // Flush on blur, on tab hide, on unload and when the workspace leaves.
  useEffect(() => {
    const writeNow = (): void => {
      void flush();
    };
    // The write is started here, but the page can go before it ends. So while words are not stored yet the browser asks
    // first: staying stores them, and only leaving all the same gives them up. With nothing unsaved it says nothing.
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      const unsaved = !droppedRef.current && (pendingRef.current || busyRef.current);
      writeNow();
      if (!unsaved) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') writeNow();
    };
    // Capture, because a field's blur does not bubble: leaving any edited field flushes.
    window.addEventListener('blur', writeNow, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', writeNow, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
      void flush();
    };
  }, [flush]);

  useEffect(() => clearTimers, [clearTimers]);

  const dismissNotice = useCallback((): void => setNotice(null), [setNotice]);

  const currentLine = useCallback((): string => lineRef.current, []);
  const recordId = useCallback((): string => baseRef.current.meta.id, []);
  const savedRecord = useCallback((): DraftRecord => baseRef.current, []);
  const editLine = useCallback(async (line: string, change: (current: MatterBodyV1) => MatterBodyV1):
    Promise<'here' | 'copy' | 'gone'> => {
    // The answer is landing: the paper stays held until it is written, so no other version moves under it.
    const holder = `line-${++answerLineSeq}`;
    const held = baseRef.current.meta.id;
    markAnswerOnWay(held, holder);
    try {
    for (let tries = 0; tries < MAX_ROUNDS; tries += 1) {
      if (line === lineRef.current && !unreadableRef.current) {
        editWith(change);
        return 'here';
      }
      const copyId = linesRef.current.get(line);
      if (copyId === undefined) return 'gone';
      // The copy must be the record this tab wrote itself. A copy this tab never wrote, or one whose versions have
      // moved since, was changed by another editor: the words the answer was made from may be gone from it, so the
      // answer is written nowhere rather than onto a body it was not made from.
      const mine = wroteRef.current.get(copyId);
      if (mine === undefined) return 'gone';
      try {
        const copy = await store.get(copyId);
        if (copy === null || copy.meta.deleted || !readMatter(copy.body).ok) return 'gone';
        if (sortedJson(copy.meta.versions) !== sortedJson(mine.meta.versions)) return 'gone';
        const words = matterOf(copy.body);
        const body = bodyOf(withStoredRules(settleChequeTick(words, change(words)), copy.meta));
        if (sameBody(body, copy.body)) return 'copy';
        const next: DraftRecord = { ...copy, meta: bumpVersion(copy.meta, deviceId, now()), body };
        if (await store.replaceIf(copyId, { ...copy.meta.versions }, next)) {
          wroteRef.current.set(copyId, next);
          return 'copy';
        }
        // Refused: the copy moved between this look and the write. The next turn reads it again and applies the same
        // rule again; the answer is never merged onto words it was not made from.
      } catch {
        return 'gone';
      }
    }
    return 'gone';
    } finally {
      clearAnswerOnWay(held, holder);
    }
  }, [store, deviceId, now, editWith]);

  return { matter, saving, pending, notice, conflictCopyId, copyUnsaved, unreadable, edit, editWith, flush, dropPending,
    reload, dismissNotice, currentLine, editLine, recordId, savedRecord, movedToCopy };
};
