// Admin page v1, piece W3: the advocate drawer. Counters, "Give extra" (preview, then confirm, end shown in IST) and
// removal after typing the email. A change is previewed before Confirm exists, sends one request however fast it is
// clicked, and keeps one idempotency id for its whole retry life (network failure or a 503 after the write).
import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import type {
  AdminGiveBonusResponse, AdminPreviewBonusResponse, AdvocateRow, BonusKind,
} from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse, LimitOverride, OverrideField } from '@arzi/core/apiAdminLater';
import type { AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import { PERIOD_DEFAULTS } from '@arzi/core/period';
import { RESET_COUNTERS } from '@arzi/core/limits';
import type { PeriodHistoryResponse, PlanChange, ResetCounter as ResetCounterKind } from '@arzi/core/limits';
import { noteText } from '@arzi/core/adminNote';
import { translate } from '@arzi/core/i18n';
import { useUiLang } from '../i18n/language';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdvocateDrawerLaterProps, AdminLaterClient } from '../contractAdminLater';
import {
  giveKey, holdOpenRenewals, openRenewals, PENDING_CHANGE_TEXT, removeKey, RENEWAL_CHECK_TEXT,
  RENEWAL_WENT_THROUGH_TEXT, renewKey, RETRY_GONE_TEXT, usePendingStore, type PendingStore,
} from './adminPending';
import {
  actFailure, amountHint, formatCount, formatIst, kindLabel, newIdempotencyId, refusalLabel, unitSuffix,
} from './adminAct';
import { OverrideForm, useOverrideSender } from './OverrideForm';
import { NoteField } from './NoteField';
import { PapersSwitch } from './PapersSwitch';
import { RefusalHistory } from './RefusalHistory';
import { PeriodCard, type PeriodEnded, type PeriodInfo, type PeriodPlan as CardPlan } from './PeriodCard';
import { PeriodHistory, type PeriodEndReason, type PeriodHistoryRow } from './PeriodHistory';
import { CapsForm, type CapsKey, type CapsValues, type RaiseOutcome } from './CapsForm';
import { ResetCounter, type ResetCounterItem } from './ResetCounter';
import { advocatePeriodOf, capsDefaultsOf, capsOwnPlanOf, largestCallOf } from './spendRows';
import { outsideText, periodDaysText, windowText } from './spendText';

type SpendRead = NonNullable<AdminLaterClient['spend']>;

/** The message for a renewal press that was not applied after a definite refusal while a refused plan+save is still
 *  held: it says plainly that the plan change was not applied, with the conflict wording only when the allowance
 *  really moved on. An answer that never came is not a refusal (see renewalFailureText). */
const notAppliedText = (conflict: boolean): string => (conflict
  ? translate('en', 'admin.renew.plan_not_applied')
  : translate('en', 'admin.renew.plan_not_applied_failed'));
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

/** One change's failure text as the drawer words it. */
const capsFailureText = (answer: AdminCall<unknown>): string =>
  (!answer.ok && answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.');

/** True when the renewal's outcome is unknown: no answer came at all, or the relay answered 503. */
const uncertainAnswer = (answer: AdminCall<unknown>): boolean => !answer.ok
  && (answer.kind === 'network' || (answer.kind === 'refused' && answer.status === 503));

/** True for a 429: the relay turned this press away before doing anything. Its id is still kept, and an earlier press
 *  under the same id may have gone through, so the words are only that there were too many changes. */
const turnedAway = (answer: AdminCall<unknown>): boolean => !answer.ok && answer.kind === 'refused' && answer.status === 429;

/** The message for a renewal press that was not applied. A definite refusal (409, another refused code) with a kept
 *  plan says the plan change was not applied; an unanswered press says the renewal may have gone through and retry
 *  is safe, and only that the values are still in Renew with changes. The plan-change clause appears only when the
 *  press actually carried the plan (planSent), never for a plain Renew while a refused plan is held. */
const renewalFailureText = (answer: AdminCall<unknown>, held: boolean, planSent: boolean): string => {
  if (turnedAway(answer)) return capsFailureText(answer);
  if (uncertainAnswer(answer)) {
    if (!held) return capsFailureText(answer);
    return translate('en', planSent ? 'admin.renew.plan_change_unknown' : 'admin.renew.unknown_no_plan');
  }
  const conflict = !answer.ok && answer.kind === 'refused' && answer.status === 409;
  if (!held) {
    return conflict ? 'This allowance has changed since the page was read. Refresh and look again.'
      : capsFailureText(answer);
  }
  return conflict ? notAppliedText(true) : notAppliedText(false);
};

/** The relay answered 404 to a change: the page has no such path, and the change was not sent. */
const GONE_ACT_TEXT = 'This page is not available. Nothing was changed.';

/** A renewal with no number read: the figures must be read before a renewal can be sent. */
const FIGURES_FIRST_TEXT = 'The spending figures must be read first. Refresh and try again.';

const PERIOD_CAPS_DEFAULTS: CapsValues = {
  perDocumentMicroUsd: PERIOD_DEFAULTS.perDocumentMicroUsd,
  perHourMicroUsd: PERIOD_DEFAULTS.perHourMicroUsd,
  perDayMicroUsd: PERIOD_DEFAULTS.perDayMicroUsd,
  draftsPerDay: PERIOD_DEFAULTS.draftsPerDay,
  autoRenew: PERIOD_DEFAULTS.autoRenew,
};

const capsValuesOf = (plan: PeriodPlan | null): CapsValues => ({
  perDocumentMicroUsd: plan?.perDocumentMicroUsd ?? PERIOD_CAPS_DEFAULTS.perDocumentMicroUsd,
  perHourMicroUsd: plan?.perHourMicroUsd ?? PERIOD_CAPS_DEFAULTS.perHourMicroUsd,
  perDayMicroUsd: plan?.perDayMicroUsd ?? PERIOD_CAPS_DEFAULTS.perDayMicroUsd,
  draftsPerDay: plan?.draftsPerDay ?? PERIOD_CAPS_DEFAULTS.draftsPerDay,
  autoRenew: plan?.autoRenew ?? PERIOD_CAPS_DEFAULTS.autoRenew,
});

/** The card's period from the spend answer's PeriodView; only a cap ending (dollars, drafts, days) is shown. */
const periodInfoOf = (entry: AdvocatePeriod | null): PeriodInfo | null => {
  const period = entry?.period;
  if (period === null || period === undefined) return null;
  const ended: PeriodEnded | null =
    period.endedBy === 'dollars' || period.endedBy === 'drafts' || period.endedBy === 'days' ? period.endedBy : null;
  return {
    startMs: period.startMs,
    spentMicroUsd: period.spentMicroUsd,
    drafts: period.drafts,
    day: entry?.daysSince ?? 0,
    activeDays: period.usedDays,
    ended,
    endedMs: period.endedMs,
  };
};

/** Why a past period ended: only the ends that end a period; window reasons (document, hour, day, dayDrafts) are none. */
const historyReasonOf = (by: PeriodView['endedBy']): PeriodEndReason | null =>
  by === 'dollars' || by === 'drafts' || by === 'days' || by === 'renewed' || by === 'removed' || by === 'switch'
    ? by
    : null;

const historyRowsOf = (answer: PeriodHistoryResponse): PeriodHistoryRow[] =>
  answer.periods.map((period) => ({
    n: period.n,
    startMs: period.startMs,
    endedMs: period.endedMs,
    reason: historyReasonOf(period.endedBy),
    drafts: period.drafts,
    spentMicroUsd: period.spentMicroUsd,
    activeDays: period.usedDays,
  }));

const RESET_NAMES: Readonly<Record<ResetCounterKind, string>> = {
  hour_dollars: 'Dollars in one hour',
  day_dollars: 'Dollars in one day',
  day_drafts: 'Drafts in one day',
  paper_dollars: 'Dollars on one document',
};

const ID_ERROR = 'This browser cannot generate a safe request id. Use a current browser and try again.';

const CAPS_KEYS: readonly CapsKey[] = [
  'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay', 'autoRenew',
];

const capsPartOf = (part: Partial<PeriodPlan>): Partial<CapsValues> => {
  const out: Partial<CapsValues> = {};
  for (const key of CAPS_KEYS) {
    const value = part[key];
    if (value !== undefined) (out as Record<string, unknown>)[key] = value;
  }
  return out;
};

const FOCUSABLE = 'a[href], area[href], button, input, select, textarea, summary, audio[controls], video[controls], '
  + '[tabindex], [contenteditable="true"]';

/** The drawer's controls in tab order: reachable, enabled and drawn. */
const focusableIn = (root: HTMLElement): HTMLElement[] => {
  // jsdom has no layout (every box is empty), so only a real browser is asked whether the element is drawn.
  const layoutExists = document.documentElement.getClientRects().length > 0;
  const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    // summary, audio[controls] and video[controls] are tabbable by nature even where tabIndex reads -1.
    const intrinsic = element.matches('summary, audio[controls], video[controls]');
    const reachable = element.tabIndex >= 0 || (intrinsic && element.getAttribute('tabindex') === null);
    return reachable &&
      !element.matches(':disabled') &&
      element.closest('[aria-hidden="true"], [inert]') === null &&
      (!layoutExists || element.getClientRects().length > 0);
  });
  // A radio group takes one Tab stop: the checked radio, or the first when none is checked. A radio with an
  // explicit tabindex="0" is a tab stop too. Groups are keyed by name inside their closest form/fieldset, so two
  // forms that reuse a name never share a stop.
  const groups = new Map<HTMLElement, Map<string, HTMLInputElement[]>>();
  for (const element of items) {
    if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || element.name === '') continue;
    const scope = element.closest<HTMLElement>('form, fieldset') ?? root;
    let byName = groups.get(scope);
    if (byName === undefined) {
      byName = new Map<string, HTMLInputElement[]>();
      groups.set(scope, byName);
    }
    const group = byName.get(element.name);
    if (group === undefined) byName.set(element.name, [element]);
    else group.push(element);
  }
  const skip = new Set<HTMLElement>();
  for (const byName of groups.values()) {
    for (const group of byName.values()) {
      const stops = new Set<HTMLInputElement>();
      const checked = group.find((radio) => radio.checked);
      if (checked !== undefined) stops.add(checked);
      for (const radio of group) {
        if (radio.getAttribute('tabindex') === '0') stops.add(radio);
      }
      if (stops.size === 0) stops.add(group[0]!);
      for (const radio of group) if (!stops.has(radio)) skip.add(radio);
    }
  }
  return items.filter((element) => !skip.has(element));
};

/** The topmost open nested confirm question inside the drawer, or undefined when none is open. */
const openQuestionIn = (root: HTMLElement): HTMLElement | undefined => {
  const questions = Array.from(root.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'));
  if (questions.length === 0) return undefined;
  const focused = questions.find((question) => question.contains(document.activeElement));
  return focused ?? questions[questions.length - 1];
};

const wrapTab = (root: HTMLElement, event: KeyboardEvent): void => {
  const items = focusableIn(root);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (active === null || !root.contains(active)) {
    // Focus outside the root (the page body or behind the drawer): Tab goes to the first control, Shift+Tab to the last.
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (active instanceof HTMLInputElement && active.type === 'radio' && active.name !== '') {
    // Focus on any radio leaves the whole group: Tab goes to the next control after it, Shift+Tab to the one before,
    // so a later unchecked radio never sends Shift+Tab back to the checked radio of its own group.
    const scope = active.closest<HTMLElement>('form, fieldset') ?? root;
    const group = new Set<HTMLElement>(
      Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
        .filter((radio) => radio.name === active.name),
    );
    const outside = items.filter((item) => !group.has(item));
    event.preventDefault();
    if (outside.length === 0) return;
    const next = event.shiftKey
      ? [...outside].reverse().find((item) => (active.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_PRECEDING) !== 0)
      : outside.find((item) => (active.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    (next ?? (event.shiftKey ? outside[outside.length - 1]! : outside[0]!)).focus();
    return;
  }
  if (!items.includes(active)) {
    // Focus inside the root but not on a listed control (the panel itself, or a tabIndex -1 heading): move to the
    // next (Shift+Tab: previous) listed control in DOM order after the active element.
    const following = event.shiftKey
      ? [...items].reverse().find((item) => (active.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_PRECEDING) !== 0)
      : items.find((item) => (active.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    event.preventDefault();
    (following ?? (event.shiftKey ? last : first)).focus();
    return;
  }
  if (!event.shiftKey) {
    // Tab from the last control goes to the first.
    if (active === last) {
      event.preventDefault();
      first.focus();
    }
  } else if (active === first) {
    // Shift+Tab from the first control goes to the last.
    event.preventDefault();
    last.focus();
  }
};

/** The four counters the relay lets an admin set back to zero, with the PLAN3 limit names. */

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
  const uiLang = useUiLang();
  const pending = usePendingStore(givenPending);
  const asideRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerOpen = row !== null;

  // LATER items (15) refusals and (3) override: read when the drawer opens for an advocate, again after a save.
  const [later, setLater] = useState<{ email: string; view: AdminRefusalsResponse } | null>(null);
  const [laterError, setLaterError] = useState<{ email: string; text: string } | null>(null);
  const laterSeq = useRef(0);
  // PLAN3 A9: this advocate's own spending line (period days, the counting window, money outside a period), read
  // when the drawer opens. A failed read stays in this block and never closes the drawer or the page. A relay
  // without the spend path answers 404: the block is simply not shown, with no alert.
  const [spend, setSpend] = useState<{
    email: string; entry: AdvocatePeriod | null; defaults: CapsValues | null; largestCall: number | null;
    ruleOn?: boolean;
  } | null>(null);
  const [spendError, setSpendError] = useState<{ email: string; text: string } | null>(null);
  const [spendUnavailable, setSpendUnavailable] = useState(false);
  const [spendLoading, setSpendLoading] = useState(false);
  const spendSeq = useRef(0);
  const hasSpend = spendReadOf(laterClient) !== undefined;
  // M4: the advocate's own plan values from the last set-advocate-plan answer (its `after`), overlaid on the running
  // period's snapshot until another advocate is shown.
  const [ownCaps, setOwnCaps] = useState<{ email: string; values: Partial<PeriodPlan> } | null>(null);
  // The monthly limit just raised from CapsForm's button (set-override's `after`), overlaid on the refusals view
  // until the reload answers, so N and the button are right at once. One sender is shared by OverrideForm and
  // CapsForm: one busy lock and one kept idempotency id, so two whole replacements can never cross.
  const [overrideSnap, setOverrideSnap] = useState<{ email: string; override: LimitOverride } | null>(null);
  const overrideSnapRef = useRef<{ email: string; override: LimitOverride } | null>(null);
  const putOverrideSnap = useCallback((next: { email: string; override: LimitOverride } | null): void => {
    overrideSnapRef.current = next;
    setOverrideSnap(next);
  }, []);
  const overrideWriteSeq = useRef(0);
  // Drawer-owned modal state: while a question in one form is open, the other form in the drawer is inert.
  const [capsModal, setCapsModal] = useState(false);
  const [overrideModal, setOverrideModal] = useState(false);
  const shownEmail = useRef(email);
  shownEmail.current = email;
  const onFencedRef = useRef<(target: string) => void>(() => {});
  const overrideSender = useOverrideSender({
    email,
    scope: email,
    onSave: (req) => (laterClient === undefined
      ? Promise.resolve({ ok: false as const, kind: 'gone' as const })
      : laterClient.setOverride(req)),
    newId,
    onFenced: (target) => onFencedRef.current(target),
  });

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

  // Opening the drawer, or showing another advocate, moves focus into it: onto its Close button. The opener row is
  // recorded by main.tsx before opening, so closing still returns focus there.
  useEffect(() => {
    if (email === '') return;
    closeRef.current?.focus();
  }, [email]);

  // Tab and Escape are handled at the document while the drawer is open, so a key pressed with focus on the body or
  // behind the drawer is pulled into it (Tab to its first or last control, Escape closes the drawer or its question).
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      const aside = asideRef.current;
      if (aside === null) return;
      if (event.key === 'Tab') {
        // A nested confirm question, when open, is the modal root: Tab wraps inside that question alone.
        wrapTab(openQuestionIn(aside) ?? aside, event);
        return;
      }
      if (event.key !== 'Escape') return;
      // An open question (confirm box) takes the Escape: only one closes, the one that has the focus (else the
      // last one opened), focus goes back to its button, and the drawer stays open with what was typed.
      // Escape with no question open closes the drawer.
      const question = openQuestionIn(aside);
      if (question !== undefined) {
        event.stopPropagation();
        const cancel = question.querySelector<HTMLButtonElement>('[data-role="cancel"]')
          ?? Array.from(question.querySelectorAll('button'))
            .find((button) => button.textContent?.trim() === 'Cancel');
        if (cancel !== null && cancel !== undefined) cancel.click();
        return;
      }
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); };
  }, [drawerOpen, onClose]);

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
    setOwnCaps(null);
    putOverrideSnap(null);
    overrideWriteSeq.current += 1;
    overrideSender.reset();
    setCapsModal(false);
    setOverrideModal(false);
    pendingGrantRef.current = null;
    pendingRemoveRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset is stable; only a change of advocate resets
  }, [email]);

  const loadLater = useCallback(async (target: string): Promise<void> => {
    // An answer that comes after another advocate was opened must not reload the first one's part here.
    if (laterClient === undefined || target !== shownEmail.current) return;
    laterSeq.current += 1;
    const seq = laterSeq.current;
    const writesAtStart = overrideWriteSeq.current;
    setLaterError(null);
    const answer = await laterClient.refusals({ email: target });
    if (seq !== laterSeq.current || target !== shownEmail.current) return;
    if (answer.ok) {
      // A read that started after the latest completed write is authoritative: it replaces the optimistic
      // snapshot even when the stored override disagrees, so the next whole replacement is built from the read.
      // A read that started before a write never replaces the write's `after`.
      if (writesAtStart === overrideWriteSeq.current && overrideSnapRef.current !== null) putOverrideSnap(null);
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
  }, [laterClient, putOverrideSnap]);
  // A write whose opening was closed while it ran settles here: refresh the opening shown now for that account.
  onFencedRef.current = (target: string): void => {
    if (target !== '' && target === shownEmail.current) void loadLater(target);
  };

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

  /** Reads the period again; true only when a new answer for `target` is on the screen. */
  const loadSpend = useCallback(async (target: string): Promise<boolean> => {
    const read = spendReadOf(laterClient);
    if (read === undefined) return false;
    // Another advocate is shown by now: their own read is on its way, so nothing is read for this one.
    if (target !== shownEmail.current) return false;
    spendSeq.current += 1;
    const seq = spendSeq.current;
    setSpendLoading(true);
    setSpendError(null);
    setSpendUnavailable(false);
    const answer = await read();
    if (seq !== spendSeq.current || target !== shownEmail.current) return false;
    setSpendLoading(false);
    if (answer.ok) {
      setSpend({
        email: target, entry: advocatePeriodOf(answer.value, target), defaults: capsDefaultsOf(answer.value),
        largestCall: largestCallOf(answer.value), ruleOn: answer.value.ruleOn,
      });
      return true;
    }
    setSpend(null);
    if (answer.kind === 'gone') {
      // A relay without the spend path: the drawer shows no Spending part and no alert.
      setSpendUnavailable(true);
      return false;
    }
    setSpendError({
      email: target,
      text: answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.',
    });
    return false;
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

  /** One set-override from CapsForm's "Raise the monthly limit" button: the stored fields that have a base, plus
   *  draftsPerMonth = d. A stored dictation value whose field has no base (dictation off) is left out: the relay
   *  keeps it by itself and answers 400 if it is resent. The daily box is never saved here. */
  const raiseMonthly = useCallback(async (d: number, retry = false): Promise<RaiseOutcome> => {
    if (laterClient === undefined || later === null || later.email !== email) return null;
    const target = email;
    const gen = openSeq.current;
    const stored = overrideSnap !== null && overrideSnap.email === target ? overrideSnap.override : later.view.override;
    const full: { [K in OverrideField]?: number } = {};
    for (const field of Object.keys(later.view.base) as OverrideField[]) {
      const value = stored[field];
      if (value !== undefined) full[field] = value;
    }
    full.draftsPerMonth = d;
    const outcome = await overrideSender.send(full, { retry });
    // A late answer for an earlier opening never touches the state shown now.
    if (gen !== openSeq.current || target !== shownEmail.current) return { ok: true };
    if (outcome === null || !outcome.ok) return outcome;
    overrideWriteSeq.current += 1;
    putOverrideSnap({ email: target, override: outcome.value.after });
    // Text typed but not saved in "Drafts a month" must not later undo the raise; other typed fields are kept.
    overrideSender.forgetEdited('draftsPerMonth');
    reloadLater();
    return { ok: true };
  }, [email, later, laterClient, openSeq, overrideSnap, overrideSender, reloadLater, putOverrideSnap]);

  // PLAN3 3a: the period card, past allowances, safety limits and counter reset. Each part shows only while the
  // later client has its method; a 404 hides that part and never closes the drawer or ends the session.
  // A 404 on a change keeps the part on screen for this opening, with the message and what was typed; the part is
  // hidden at the next opening (the refs outlive the reset of the flags).
  const renewGoneAfterRef = useRef(false);
  const capsGoneAfterRef = useRef(false);
  const resetGoneAfterRef = useRef(false);
  const [periodGone, setPeriodGone] = useState(false);
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);
  // A repeat that proves the earlier renewal went through is informational: a status notice, never an error alert.
  const [renewNotice, setRenewNotice] = useState<string | null>(null);
  // A new token once a renewal for this advocate is applied, so the card closes its changes form.
  const [renewClose, setRenewClose] = useState<number | null>(null);
  const renewCloseRef = useRef(0);
  // True after a lost renewal was asked about under its kept id and the figures had moved on: the admin is offered
  // a separate confirm button for a renewal of the allowance shown, and nothing else sends a new id.
  const [renewMoved, setRenewMoved] = useState(false);
  // The plan and save carried by the lost renewal that asked about itself when the figures had moved on, so the
  // confirm button sends the same plan and save (the relay accepts both on renew-period).
  const [movedCarry, setMovedCarry] = useState<{ plan: CardPlan | null; keep: boolean } | null>(null);
  // True when the moved prompt came from a repeat answer: the earlier renewal went through, so its text must not
  // also say it had no answer.
  const [movedRepeated, setMovedRepeated] = useState(false);
  // After the moved confirm was refused with 409, the plan and save the admin chose are handed back to the changes
  // form once the allowance has been read again; nothing is sent by that hand-over.
  const [renewReopen, setRenewReopen] = useState<{ plan: CardPlan; keep: boolean; token: number } | null>(null);
  const reopenToken = useRef(0);
  // Read by the renewal answer paths, so a kept plan+save is never dropped by a later press that is not applied.
  const renewReopenRef = useRef(renewReopen);
  renewReopenRef.current = renewReopen;
  const renewBusyRef = useRef(false);
  const [historyRows, setHistoryRows] = useState<PeriodHistoryRow[] | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyGone, setHistoryGone] = useState(false);
  const historySeq = useRef(0);
  const [capsGone, setCapsGone] = useState(false);
  const [capsBusy, setCapsBusy] = useState(false);
  const [capsFailure, setCapsFailure] = useState<{ text: string; retry: boolean } | null>(null);
  const capsChangeRef = useRef<PlanChange | null>(null);
  const capsBusyRef = useRef(false);
  const [resetGone, setResetGone] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFailure, setResetFailure] = useState<{ text: string; retry: boolean } | null>(null);
  const resetCounterRef = useRef<ResetCounterKind>('hour_dollars');
  const [resetDone, setResetDone] = useState<string | null>(null);
  const resetBusyRef = useRef(false);

  // Sign-out unmounts the drawer with the app: a renewal answer that settles after that is not remembered.
  useEffect(() => holdOpenRenewals(pending), [pending]);

  useEffect(() => {
    setPeriodGone(renewGoneAfterRef.current);
    setRenewBusy(false);
    setRenewError(null);
    setRenewNotice(null);
    setRenewClose(null);
    setRenewMoved(false);
    setMovedCarry(null);
    setMovedRepeated(false);
    setRenewReopen(null);
    setHistoryRows(null);
    setHistoryBusy(false);
    setHistoryError(null);
    setHistoryGone(false);
    setCapsGone(capsGoneAfterRef.current);
    setCapsBusy(false);
    setCapsFailure(null);
    capsChangeRef.current = null;
    setResetGone(resetGoneAfterRef.current);
    setResetBusy(false);
    setResetFailure(null);
    setResetDone(null);
    renewBusyRef.current = false;
    capsBusyRef.current = false;
    resetBusyRef.current = false;
  }, [email]);

  const loadHistory = useCallback(async (target: string): Promise<void> => {
    if (laterClient?.periodHistory === undefined || target !== shownEmail.current) return;
    historySeq.current += 1;
    const seq = historySeq.current;
    setHistoryBusy(true);
    setHistoryError(null);
    const answer = await laterClient.periodHistory({ email: target });
    if (seq !== historySeq.current || target !== shownEmail.current) return;
    setHistoryBusy(false);
    if (answer.ok) {
      setHistoryGone(false);
      setHistoryRows(historyRowsOf(answer.value));
      return;
    }
    setHistoryRows(null);
    if (answer.kind === 'gone') {
      setHistoryGone(true);
      return;
    }
    setHistoryError(answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.');
  }, [laterClient]);

  useEffect(() => {
    if (email === '' || laterClient?.periodHistory === undefined) {
      historySeq.current += 1;
      setHistoryRows(null);
      setHistoryError(null);
      setHistoryBusy(false);
      return;
    }
    void loadHistory(email);
  }, [email, laterClient, loadHistory]);

  // Returns true when the renewal (or the re-read before it) was taken and the parent is busy with it; false when
  // nothing was sent and the card must free itself at once.
  const renewCard = useCallback((plan: CardPlan | null, keep: boolean): boolean => {
    if (email === '' || laterClient?.renewPeriod === undefined || renewBusyRef.current) return false;
    const target = email;
    const key = renewKey(target, plan, keep);
    const open = openRenewals(pending);
    const earlier = open.get(target) ?? null;
    const spendHere = spend !== null && spend.email === target;
    const spendShown = spendHere ? spend.entry?.period?.n ?? 0 : null;
    // A renewal needs the number of the allowance the page shows. With no number known nothing is sent and nothing
    // is said to have changed.
    if (earlier === null && spendShown === null) {
      setRenewError(FIGURES_FIRST_TEXT);
      return false;
    }
    // While the confirm button for an allowance shown after a moved lost renewal is up, only that button sends the
    // new renewal. The card's buttons are disabled with this reason; if this is still reached, say why.
    if (renewMoved && earlier === null) {
      setRenewError(translate('en', 'admin.renew.moved_hint'));
      return false;
    }
    if (earlier !== null && earlier.key !== key) {
      // Another renewal of this advocate has no answer yet: nothing is sent on top of it. Once it is no longer on its
      // way the period is read again and shown, and the next press is a new renewal made with that in view.
      if (earlier.inFlight) {
        // Nothing is sent and the card never goes busy, so it must be told: false frees its buttons.
        setRenewError(PENDING_CHANGE_TEXT);
        return false;
      }
      renewBusyRef.current = true;
      setRenewBusy(true);
      setRenewError(null);
      void (async () => {
        const readAgain = await loadSpend(target);
        if (readAgain && open.get(target) === earlier) {
          open.delete(target);
          pending.settle(earlier.key);
        }
        if (target !== shownEmail.current) return;
        renewBusyRef.current = false;
        setRenewBusy(false);
        setRenewError(readAgain ? RENEWAL_CHECK_TEXT : PENDING_CHANGE_TEXT);
      })();
      return true;
    }
    // The figures have moved on since the unanswered renewal: first ask the relay with the KEPT id (it can never
    // apply the same renewal twice, and a repeat answer proves it was applied). Then show what is known and offer a
    // separate confirm button; only that confirm sends a NEW id with the allowance shown.
    if (earlier !== null && !earlier.inFlight && spendShown !== null && earlier.seenN !== spendShown) {
      const kept = earlier;
      renewBusyRef.current = true;
      setRenewBusy(true);
      setRenewError(null);
      setRenewNotice(null);
      setRenewMoved(false);
      setMovedCarry(null);
      setMovedRepeated(false);
      void (async () => {
        const answer = await laterClient.renewPeriod!({
          email: target, idempotencyId: kept.id, seenN: kept.seenN,
          ...(plan === null ? {} : { plan: { microUsd: plan.microUsd, drafts: plan.drafts, days: plan.days } }),
          ...(keep ? { save: true as const } : {}),
        });
        const current = target === shownEmail.current;
        if (current) {
          renewBusyRef.current = false;
          setRenewBusy(false);
        }
        if (answer.ok) {
          pending.settle(kept.key);
          if (open.get(target)?.id === kept.id) open.delete(target);
          const repeated = answer.value.result === 'repeat';
          if (current) {
            // Any answer that applied the renewal (or proved it was applied) closes the changes form and clears
            // the held refused plan: no stale enabled form can send a second renewal.
            renewCloseRef.current += 1;
            setRenewClose(renewCloseRef.current);
            setRenewReopen(null);
            if (repeated) {
              // Decision: a repeat proves the earlier renewal went through. The moved prompt stays (the admin may
              // still confirm a renewal of the allowance shown) but it no longer says the earlier one had no answer.
              setRenewNotice(RENEWAL_WENT_THROUGH_TEXT);
              setRenewMoved(true);
              setMovedCarry({ plan, keep });
              setMovedRepeated(true);
            } else {
              // The kept-id ask itself applied the renewal: this press did it, and no further renewal is offered
              // from this prompt.
              setRenewMoved(false);
              setMovedCarry(null);
              setMovedRepeated(false);
            }
            void loadSpend(target);
            void loadHistory(target);
          }
          onChanged();
          return;
        }
        if (answer.kind === 'gone') {
          pending.settle(kept.key);
          if (open.get(target)?.id === kept.id) open.delete(target);
          if (current) {
            renewGoneAfterRef.current = true;
            setRenewError(GONE_ACT_TEXT);
          }
          return;
        }
        const keepId = answer.kind === 'network'
          || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
        if (keepId) {
          if (open.get(target)?.id === kept.id) open.set(target, { ...kept, inFlight: false });
          if (current) {
            const held = renewReopenRef.current !== null;
            // A plan chosen in the reopened form is the latest one: it replaces the older held plan.
            if (held && plan !== null) {
              reopenToken.current += 1;
              setRenewReopen({ plan, keep, token: reopenToken.current });
            }
            setRenewError(renewalFailureText(answer, held, plan !== null));
          }
          return;
        }
        // A definite refusal (409: the allowance moved on) applied nothing: show what is known and let the admin
        // confirm any renewal of the allowance shown.
        pending.settle(kept.key);
        if (open.get(target)?.id === kept.id) open.delete(target);
        if (current) {
          setRenewMoved(true);
          setMovedCarry({ plan, keep });
          setMovedRepeated(false);
          void loadSpend(target);
          const conflict = answer.kind === 'refused' && answer.status === 409;
          const held = renewReopenRef.current !== null;
          if (held && plan !== null) {
            reopenToken.current += 1;
            setRenewReopen({ plan, keep, token: reopenToken.current });
          }
          if (!conflict) {
            setRenewError(held ? notAppliedText(false) : capsFailureText(answer));
          } else if (held) {
            setRenewError(notAppliedText(true));
          }
        }
      })();
      return true;
    }
    let id: string;
    if (earlier !== null) {
      id = earlier.id;
    } else {
      try {
        id = newId();
      } catch {
        setRenewError(ID_ERROR);
        return false;
      }
    }
    pending.keep(key, id);
    // The allowance the drawer showed for this advocate (0 when none): the relay refuses a renewal whose seenN is no
    // longer the stored n, so one renewal never happens twice. A repeat carries the number of its first try.
    const seenN = earlier !== null ? earlier.seenN : spendShown ?? 0;
    open.set(target, { key, id, seenN, inFlight: true });
    const settled = (): void => {
      pending.settle(key);
      if (open.get(target)?.id === id) open.delete(target);
    };
    renewBusyRef.current = true;
    setRenewBusy(true);
    setRenewError(null);
    setRenewNotice(null);
    setRenewMoved(false);
    setMovedCarry(null);
    setMovedRepeated(false);
    void (async () => {
      const answer = await laterClient.renewPeriod!({
        email: target, idempotencyId: id, seenN,
        ...(plan === null ? {} : { plan: { microUsd: plan.microUsd, drafts: plan.drafts, days: plan.days } }),
        ...(keep ? { save: true as const } : {}),
      });
      const current = target === shownEmail.current;
      if (current) {
        renewBusyRef.current = false;
        setRenewBusy(false);
      }
      if (answer.ok) {
        settled();
        const repeated = answer.value.result === 'repeat';
        if (current) {
          renewCloseRef.current += 1;
          setRenewClose(renewCloseRef.current);
          setRenewReopen(null);
          // A repeat proves the earlier renewal was applied; this press applied nothing new and is never a success.
          if (repeated) setRenewNotice(RENEWAL_WENT_THROUGH_TEXT);
          void loadSpend(target);
          void loadHistory(target);
        }
        onChanged();
        return;
      }
      if (answer.kind === 'gone') {
        settled();
        // The part stays for this opening with the true words; the next opening hides it.
        if (current) {
          renewGoneAfterRef.current = true;
          setRenewError(GONE_ACT_TEXT);
        }
        return;
      }
      const keepId = answer.kind === 'network'
        || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
      if (!keepId) settled();
      else if (open.get(target)?.id === id) open.set(target, { key, id, seenN, inFlight: false });
      // 409 on a renewal is the allowance having changed since the page was read (the relay's one conflict code).
      // The figures are read again, so the next press carries the new number; the message stays until then.
      const conflict = answer.kind === 'refused' && answer.status === 409;
      if (current) {
        const held = renewReopenRef.current !== null;
        // A plan chosen in the reopened form is the latest one: it replaces the older held plan, so the older plan
        // is never offered again or sent by a later press.
        if (held && plan !== null) {
          reopenToken.current += 1;
          setRenewReopen({ plan, keep, token: reopenToken.current });
        }
        setRenewError(renewalFailureText(answer, held, plan !== null));
        if (conflict) void loadSpend(target);
      }
    })();
    return true;
  }, [email, laterClient, loadHistory, loadSpend, newId, onChanged, pending, renewMoved, spend]);

  // The separate confirm for a renewal of the allowance shown after a lost renewal's figures had moved on. This is
  // the only path that mints a new id there, and it carries the shown seenN; success only when the relay applies it.
  const confirmMovedRenew = useCallback((): void => {
    if (email === '' || laterClient?.renewPeriod === undefined || renewBusyRef.current) return;
    const target = email;
    const open = openRenewals(pending);
    const shownNow = spend !== null && spend.email === target ? spend.entry?.period?.n ?? 0 : null;
    if (shownNow === null) {
      setRenewError(FIGURES_FIRST_TEXT);
      return;
    }
    const existing = open.get(target) ?? null;
    if (existing !== null && existing.inFlight) {
      setRenewError(PENDING_CHANGE_TEXT);
      return;
    }
    const carry = movedCarry;
    // The visit and the applied-renewal token at the press: a reopen that settles after another visit or another
    // applied renewal belongs to an old session or an old period and is dropped, as loadSpend fences its own read.
    const opened = openSeq.current;
    const closedAt = renewCloseRef.current;
    const key = renewKey(target, carry?.plan ?? null, carry?.keep ?? false);
    let id: string;
    try {
      id = newId();
    } catch {
      setRenewError(ID_ERROR);
      return;
    }
    pending.keep(key, id);
    open.set(target, { key, id, seenN: shownNow, inFlight: true });
    const settled = (): void => {
      pending.settle(key);
      if (open.get(target)?.id === id) open.delete(target);
    };
    renewBusyRef.current = true;
    setRenewBusy(true);
    setRenewError(null);
    setRenewNotice(null);
    void (async () => {
      const answer = await laterClient.renewPeriod!({
        email: target, idempotencyId: id, seenN: shownNow,
        ...(carry?.plan == null ? {} : {
          plan: { microUsd: carry.plan.microUsd, drafts: carry.plan.drafts, days: carry.plan.days },
        }),
        ...(carry?.keep ? { save: true as const } : {}),
      });
      const current = target === shownEmail.current;
      if (current) {
        renewBusyRef.current = false;
        setRenewBusy(false);
      }
      if (answer.ok) {
        settled();
        const repeated = answer.value.result === 'repeat';
        if (current) {
          // The renewal is applied: close the changes form so its stale values cannot send another one, and clear
          // the held refused plan for good.
          renewCloseRef.current += 1;
          setRenewClose(renewCloseRef.current);
          setRenewReopen(null);
          setRenewMoved(false);
          setMovedCarry(null);
          setMovedRepeated(false);
          if (repeated) setRenewNotice(RENEWAL_WENT_THROUGH_TEXT);
          void loadSpend(target);
          void loadHistory(target);
        }
        onChanged();
        return;
      }
      if (answer.kind === 'gone') {
        settled();
        if (current) {
          renewGoneAfterRef.current = true;
          setRenewMoved(false);
          setMovedCarry(null);
          setMovedRepeated(false);
          setRenewError(GONE_ACT_TEXT);
        }
        return;
      }
      const keepId = answer.kind === 'network'
        || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
      if (!keepId) settled();
      else if (open.get(target)?.id === id) open.set(target, { key, id, seenN: shownNow, inFlight: false });
      const conflict = answer.kind === 'refused' && answer.status === 409;
      const carriedPlan = carry?.plan ?? null;
      if (current) {
        setRenewMoved(false);
        setMovedCarry(null);
        setMovedRepeated(false);
        if (conflict && carriedPlan !== null) {
          // Decision: the plan and save the admin confirmed are not dropped. Say plainly that they were not applied
          // and why, then once the allowance has been read again open Renew with changes with those values.
          // Nothing is sent by that opening, and an old visit or an applied renewal meanwhile drops the reopening.
          setRenewError(translate('en', 'admin.renew.plan_not_applied'));
          void (async () => {
            await loadSpend(target);
            if (target !== shownEmail.current || opened !== openSeq.current) return;
            if (renewCloseRef.current !== closedAt) return;
            reopenToken.current += 1;
            setRenewReopen({ plan: carriedPlan, keep: carry?.keep ?? false, token: reopenToken.current });
          })();
        } else {
          setRenewError(renewalFailureText(answer, renewReopenRef.current !== null, carriedPlan !== null));
          if (conflict) void loadSpend(target);
        }
      }
    })();
  }, [email, laterClient, loadHistory, loadSpend, movedCarry, newId, onChanged, pending, spend]);

  // Returns true when the limits change was taken and the parent is busy with it; false when nothing was sent (a
  // kept id blocks it, or no safe id could be made) and the form must free itself at once. One way for all children.
  const sendCaps = useCallback((change: PlanChange, retry = false): boolean => {
    if (email === '' || laterClient?.setAdvocatePlan === undefined || capsBusyRef.current) return false;
    const target = email;
    const key = `caps|${target}|${JSON.stringify(change)}`;
    // A try that is not a retry never goes on top of an unanswered change; a retry reuses the kept id, never a new one.
    if (!retry && pending.get(key) !== null) {
      setCapsFailure({ text: PENDING_CHANGE_TEXT, retry: false });
      return false;
    }
    let id: string | null = pending.get(key);
    if (retry && id === null) {
      setCapsFailure({ text: RETRY_GONE_TEXT, retry: false });
      return false;
    }
    if (id === null) {
      try {
        id = newId();
      } catch {
        setCapsFailure({ text: ID_ERROR, retry: false });
        return false;
      }
    }
    // Every send, including a Retry of a kept id, takes a fresh stamp so a Refresh sent earlier does not drop it.
    pending.keep(key, id);
    const sentId: string = id;
    capsChangeRef.current = change;
    capsBusyRef.current = true;
    setCapsBusy(true);
    setCapsFailure(null);
    void (async () => {
      const answer = await laterClient.setAdvocatePlan!({ email: target, change, idempotencyId: sentId });
      const current = target === shownEmail.current;
      if (current) {
        capsBusyRef.current = false;
        setCapsBusy(false);
      }
      if (answer.ok) {
        pending.settle(key);
        if (current) {
          setOwnCaps({ email: target, values: answer.value.after });
          void loadSpend(target);
        }
        onChanged();
        return;
      }
      if (answer.kind === 'gone') {
        pending.settle(key);
        if (current) {
          // Keep the form and the typed values for this opening; hide the part at the next one.
          capsGoneAfterRef.current = true;
          setCapsFailure({ text: GONE_ACT_TEXT, retry: false });
        }
        return;
      }
      const keepId = answer.kind === 'network'
        || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
      if (!keepId) pending.settle(key);
      if (current) {
        setCapsFailure({
          text: capsFailureText(answer),
          retry: keepId && pending.get(key) !== null,
        });
      }
    })();
    return true;
  }, [email, laterClient, loadSpend, newId, onChanged, pending]);

  const saveCaps = useCallback((changed: Partial<CapsValues>): boolean => sendCaps(changed as PlanChange), [sendCaps]);

  const retryCaps = useCallback((): void => {
    const change = capsChangeRef.current;
    if (change !== null) sendCaps(change, true);
  }, [sendCaps]);

  const backCaps = useCallback((keys: CapsKey[]): boolean => {
    const change: PlanChange = {};
    for (const key of keys) change[key] = null;
    return sendCaps(change);
  }, [sendCaps]);

  // Returns true when the reset was taken and the parent is busy with it; false when nothing was sent (a kept id
  // blocks it, or no safe id could be made) and the child must free itself at once.
  const sendReset = useCallback((id: string, retry = false): boolean => {
    if (email === '' || laterClient?.resetCounter === undefined || resetBusyRef.current) return false;
    const target = email;
    const counter = id as ResetCounterKind;
    resetCounterRef.current = counter;
    const key = `reset|${target}|${id}`;
    if (!retry && pending.get(key) !== null) {
      setResetFailure({ text: PENDING_CHANGE_TEXT, retry: false });
      return false;
    }
    let fresh: string | null = pending.get(key);
    if (retry && fresh === null) {
      setResetFailure({ text: RETRY_GONE_TEXT, retry: false });
      return false;
    }
    if (fresh === null) {
      try {
        fresh = newId();
      } catch {
        setResetFailure({ text: ID_ERROR, retry: false });
        return false;
      }
    }
    // Every send, including a Retry of a kept id, takes a fresh stamp so a Refresh sent earlier does not drop it.
    pending.keep(key, fresh);
    const sentId: string = fresh;
    resetBusyRef.current = true;
    setResetBusy(true);
    setResetFailure(null);
    setResetDone(null);
    void (async () => {
      const answer = await laterClient.resetCounter!({ email: target, counter, idempotencyId: sentId });
      const current = target === shownEmail.current;
      if (current) {
        resetBusyRef.current = false;
        setResetBusy(false);
      }
      if (answer.ok) {
        pending.settle(key);
        if (current) {
          setResetDone(`${RESET_NAMES[counter]} is back to zero.`);
          void loadSpend(target);
        }
        onChanged();
        return;
      }
      if (answer.kind === 'gone') {
        pending.settle(key);
        if (current) {
          // Keep the form and the choice for this opening; hide the part at the next one.
          resetGoneAfterRef.current = true;
          setResetFailure({ text: GONE_ACT_TEXT, retry: false });
        }
        return;
      }
      const keepId = answer.kind === 'network'
        || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
      if (!keepId) pending.settle(key);
      if (current) {
        setResetFailure({
          text: capsFailureText(answer),
          retry: keepId && pending.get(key) !== null,
        });
      }
    })();
    return true;
  }, [email, laterClient, loadSpend, newId, onChanged, pending]);

  const retryReset = useCallback((): boolean => sendReset(resetCounterRef.current, true), [sendReset]);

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
    }
    // Every send, including a Retry of a kept id, takes a fresh stamp so a Refresh sent earlier does not drop it.
    pending.keep(key, id);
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

  // S-6: the reference papers switch. Its id is kept like the note's, one per change, so Retry repeats the same change.
  const setPapersFor = useCallback(async (
    target: boolean, retry = false,
  ): Promise<{ ok: true } | { ok: false; message: string; retry: boolean }> => {
    if (email === '' || laterClient === undefined || laterClient.setPapers === undefined) {
      return { ok: false, message: GONE_ACT_TEXT, retry: false };
    }
    const key = `papers|${email}|${target ? 'on' : 'off'}`;
    // A change that starts or finishes here forgets the kept id of the other direction, so a later press there is new.
    const otherKey = `papers|${email}|${target ? 'off' : 'on'}`;
    if (!retry && pending.get(key) !== null) return { ok: false, message: PENDING_CHANGE_TEXT, retry: true };
    let id = pending.get(key);
    if (retry && id === null) return { ok: false, message: RETRY_GONE_TEXT, retry: false };
    if (id === null) {
      id = newId();
      pending.keep(key, id);
      pending.settle(otherKey);
    }
    const answer = await laterClient.setPapers({ email, on: target, idempotencyId: id });
    if (answer.ok) {
      if (pending.get(key) === id) pending.settle(key);
      pending.settle(otherKey);
      reloadLater();
      return { ok: true };
    }
    if (answer.kind === 'gone') {
      if (pending.get(key) === id) pending.settle(key);
      pending.settle(otherKey);
      return { ok: false, message: GONE_ACT_TEXT, retry: false };
    }
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep && pending.get(key) === id) pending.settle(key);
    if (!keep) pending.settle(otherKey);
    return {
      ok: false,
      message: answer.kind === 'refused' ? actFailure(answer).text : 'Could not reach the relay. Try again.',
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

  const spendEntry = spend !== null && spend.email === email ? spend.entry : null;
  const capsDefaults = spend !== null && spend.email === email ? spend.defaults : null;
  // Three-state for the form: undefined while the Spending answer is not loaded or failed (nothing is shown; the
  // Spending section shows its own load error), otherwise the loaded answer's figure or null when it carries none.
  const largestCall = spend !== null && spend.email === email ? spend.largestCall : undefined;
  const ownForEmail: Partial<PeriodPlan> = ownCaps !== null && ownCaps.email === email ? ownCaps.values : {};
  // The cap in force for a new call: the advocate's own value (`advPlan`, or the `after` of the last save) over the
  // relay's defaults (settings over built-in). The running period's snapshot is only the fallback for an older relay.
  // Non-caps plan fields (microUsd, drafts, days) are ignored here.
  const ownCapsSaved: Partial<CapsValues> | null = ownCaps !== null && ownCaps.email === email
    ? capsPartOf(ownForEmail)
    : capsOwnPlanOf(spendEntry);
  const baseCaps: CapsValues = capsDefaults ?? capsValuesOf(spendEntry?.period?.plan ?? null);
  const capsValues: CapsValues = {
    perDocumentMicroUsd: ownCapsSaved?.perDocumentMicroUsd ?? baseCaps.perDocumentMicroUsd,
    perHourMicroUsd: ownCapsSaved?.perHourMicroUsd ?? baseCaps.perHourMicroUsd,
    perDayMicroUsd: ownCapsSaved?.perDayMicroUsd ?? baseCaps.perDayMicroUsd,
    draftsPerDay: ownCapsSaved?.draftsPerDay ?? baseCaps.draftsPerDay,
    autoRenew: ownCapsSaved?.autoRenew ?? baseCaps.autoRenew,
  };
  // The relay names the advocate's own plan fields (`ownPlan` from `advPlan`, or the `after` of the last save); an
  // older relay sends neither and falls back to the period view's `own`. Without the fields nothing is claimed.
  const periodOwn: readonly string[] = spendEntry?.period?.own ?? [];
  const capsOwn: CapsKey[] = ownCapsSaved !== null
    ? CAPS_KEYS.filter((key) => ownCapsSaved[key] !== undefined && ownCapsSaved[key] !== null)
    : CAPS_KEYS.filter((key) => periodOwn.includes(key));
  // Usage of the four reset counters is not in the drawer's answers: each counter shows its name alone.
  const resetItems: ResetCounterItem[] = RESET_COUNTERS.map((id) => ({ id, name: RESET_NAMES[id] }));
  // The card states the period in force, so only that period's own plan is shown, never a plan saved for the next one.
  const cardBase = spendEntry?.period?.plan ?? null;
  const cardPlan: CardPlan = {
    microUsd: cardBase?.microUsd ?? PERIOD_DEFAULTS.microUsd,
    drafts: cardBase?.drafts ?? PERIOD_DEFAULTS.drafts,
    days: cardBase?.days ?? PERIOD_DEFAULTS.days,
  };
  const spendReady = spend !== null && spend.email === email;
  // ruleOn from the Spending answer: undefined while that read is not loaded, failed or absent (older relay).
  const spendRuleOn = spendReady ? spend.ruleOn : undefined;
  // The monthly limit facts for CapsForm's honest line and raise button: only when both reads are on screen.
  const laterHere = later !== null && later.email === email;
  const shownOverride: LimitOverride | undefined = overrideSnap !== null && overrideSnap.email === email
    ? overrideSnap.override
    : laterHere ? later.view.override : undefined;
  const monthlyBase = laterHere ? later.view.base.draftsPerMonth : undefined;
  const monthlyFactor = laterHere ? later.view.overrideMaxFactor : undefined;
  const monthly = spendReady && typeof monthlyBase === 'number' && typeof monthlyFactor === 'number'
    ? {
      base: monthlyBase, factor: monthlyFactor,
      ...(shownOverride?.draftsPerMonth !== undefined ? { override: shownOverride.draftsPerMonth } : {}),
      bonus: row?.counts?.drafts?.bonus ?? 0, bound: row?.bound === true,
    }
    : null;
  const retryHistory = (): void => { if (email !== '') void loadHistory(email); };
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
        ref={asideRef}
        className="admin-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Advocate ${row.email}`}
        tabIndex={-1}
      >
        <header className="admin-drawer__head">
          <h2>{row.email}</h2>
          <button ref={closeRef} type="button" className="admin-drawer__close" aria-label="Close" onClick={onClose}>×</button>
        </header>

        <section aria-labelledby="admin-drawer-counters" className="admin-drawer__monthly">
          <h3 id="admin-drawer-counters">Monthly counters</h3>
          <dl className="admin-drawer__counts">
            {KINDS.map((k) => (
              <div key={k} className="admin-drawer__count">
                <dt>{k === 'drafts' ? 'Shared monthly drafts:' : kindLabel(k)}</dt>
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

        {laterClient?.renewPeriod !== undefined && !periodGone && spendReady ? (
          <div className="admin-drawer__period">
            <PeriodCard
              key={`period-${email}`}
              email={email}
              period={periodInfoOf(spendEntry)}
              plan={cardPlan}
              autoRenew={spendEntry?.period?.plan.autoRenew ?? false}
              busy={renewBusy}
              error={renewError}
              notice={renewNotice}
              onRenew={renewCard}
              disabledReason={renewMoved
                ? translate('en', movedRepeated ? 'admin.renew.moved_repeat_hint' : 'admin.renew.moved_hint')
                : null}
              holdChangesOpen={renewMoved && movedCarry !== null && (movedCarry.plan !== null || movedCarry.keep)}
              reopen={renewReopen}
              closeChanges={renewClose}
            />
            {renewMoved ? (
              <div className="admin-failure period-card__failure" role="status">
                <p className="admin-failure__text">
                  {movedRepeated
                    ? translate('en', 'admin.renew.moved_repeat', { n: spendEntry?.period?.n ?? 0 })
                    : translate('en', 'admin.renew.moved', { n: spendEntry?.period?.n ?? 0 })}
                </p>
                <button
                  type="button"
                  className="admin-btn admin-btn--primary"
                  disabled={renewBusy}
                  onClick={() => confirmMovedRenew()}
                >
                  {translate('en', 'admin.renew.moved_confirm', { n: spendEntry?.period?.n ?? 0 })}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {laterClient?.renewPeriod !== undefined && !periodGone && !spendReady && renewError !== null ? (
          // The card is not on screen while the figures could not be read: keep the renewal's message visible beside
          // the failed read, so a plan not applied is still said.
          <div className="admin-failure period-card__failure" role="alert">
            <p className="admin-failure__text">{renewError}</p>
          </div>
        ) : null}

        {laterClient?.periodHistory !== undefined && !historyGone ? (
          <PeriodHistory key={`history-${email}`} rows={historyRows ?? []} busy={historyBusy} error={historyError} onRetry={retryHistory} />
        ) : null}

        {laterClient?.setAdvocatePlan !== undefined && !capsGone && spendReady ? (
          <>
            <CapsForm
              key={`caps-${email}`}
              who={email}
              values={capsValues}
              defaults={capsDefaults}
              own={capsOwn}
              largestCallMicroUsd={largestCall}
              ruleOn={spendRuleOn}
              monthly={monthly}
              onRaiseMonthly={raiseMonthly}
              locked={overrideModal}
              onModalChange={setCapsModal}
              busy={capsBusy}
              error={capsFailure !== null && !capsFailure.retry ? capsFailure.text : null}
              onSave={saveCaps}
              onBackToDefault={backCaps}
            />
            {capsFailure !== null && capsFailure.retry ? (
              <div className="admin-failure" role="alert">
                <p className="admin-failure__text">{capsFailure.text}</p>
                <button type="button" className="admin-btn" disabled={capsBusy} onClick={retryCaps}>
                  Try again
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {laterClient?.resetCounter !== undefined && !resetGone ? (
          <ResetCounter
            key={`reset-${email}`}
            email={email}
            counters={resetItems}
            busy={resetBusy}
            error={resetFailure !== null ? resetFailure.text : null}
            done={resetDone}
            onReset={(id) => sendReset(id)}
            onRetry={resetFailure !== null && resetFailure.retry ? retryReset : undefined}
          />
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
                {laterClient.setPapers !== undefined && typeof later.view.referencePapers === 'boolean' ? (
                  // An older relay sends no field: no switch, and the papers read as off.
                  <PapersSwitch
                    email={email}
                    on={later.view.referencePapers === true}
                    bound={row.bound}
                    onSet={setPapersFor}
                  />
                ) : null}
                <section aria-labelledby="admin-override-title">
                  <h3 id="admin-override-title">{translate(uiLang, 'admin.override.heading')}</h3>
                  <p className="admin-quiet">
                    {translate(uiLang, 'admin.override.limits_line', {
                      factor: later.view.overrideMaxFactor, max: later.view.overrideAccountsMax,
                    })}
                  </p>
                  <OverrideForm
                    email={email}
                    current={shownOverride ?? later.view.override}
                    base={later.view.base}
                    onSave={(req) => laterClient.setOverride(req)}
                    onSaved={reloadLater}
                    onWrote={(after) => {
                      if (email !== shownEmail.current) return;
                      overrideWriteSeq.current += 1;
                      putOverrideSnap({ email, override: after });
                    }}
                    newId={newId}
                    sender={overrideSender}
                    ruleOn={spendRuleOn}
                    locked={capsModal}
                    onModalChange={setOverrideModal}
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
