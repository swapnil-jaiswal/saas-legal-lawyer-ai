// The Brief stage as steps (decision 6.1): a 240 px sticky rail and one step pane on a wide screen, every step
// stacked as a fold on a phone. Every pane stays mounted (hidden when not current) so nothing typed is lost, and
// the panes sit in one tree at every width, so crossing 1024 px keeps them mounted too.
// A change of step, or a reveal asked for by a nonce (a repair link, Continue), moves focus to the step's heading
// on a wide screen and opens, scrolls to and focuses it on a phone.
// Below 640 px (phone rules) only Overview and the first step still to be done open at first; every other fold
// starts closed and keeps its text. Each open step ends with "Next: <step>", and the last step a draft cannot be
// written without ends with "Next: Draft", not the optional Hearing diary.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { EntryStep, StepStatus } from '../../app/stages';
import { ENTRY_STEPS } from '../../app/stages';
import { draftIdFromHash, readLastPlace, saveLastPlace, type LastPlace } from '../../storage/lastPlace';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons';
import { usePhone } from './usePhone';
import './entry.css';

export interface EntryStepPane { id: EntryStep; content: ReactNode; status: StepStatus }

export interface EntryStepsProps {
  /** Every step in ENTRY_STEPS order; a step left out is not drawn. */
  steps: readonly EntryStepPane[];
  step: EntryStep;
  onStep(next: EntryStep): void;
  /** True from 1024 px (useWide): rail and one pane. False: stacked folds, all open at first. */
  wide: boolean;
  /** The foot button of the last step: "Next: Draft". */
  onFinish(): void;
  finishLabel: string;
  /**
   * Bumped to ask for `step` to be revealed even when it did not change (a repair link to the step already shown).
   * A new nonce opens the step on a phone and focuses it, wide or narrow.
   */
  revealNonce?: number;
  /**
   * Where a reveal asked for by the nonce puts the focus on a phone: 'head' is Overview's Continue button,
   * which only names the step, so the fold head takes the focus and the keyboard stays down; 'target' is a link that
   * names its own target (the register's Add button, a repair field), so the target keeps the focus. Default: 'target'.
   */
  revealFocus?: 'head' | 'target';
  /**
   * The id of the field a reveal asked for by the nonce puts the keyboard on, on a wide screen and a phone alike
   * (a repair to an empty answer). When absent the reveal focuses the heading or the step's first control as before.
   */
  revealField?: string | null;
  /** Changes each time the draft is opened again from a list: the step in use before is then forgotten. */
  openNonce?: number | undefined;
}

// The facts step reads as the task it is: "Check facts and dates" (final polish, rail).
export const labelKeyOf = (id: EntryStep): string =>
  id === 'facts' ? 'polish_entry.step.facts' : ENTRY_STEPS.find((entry) => entry.id === id)?.labelKey ?? id;

/** Steps a draft cannot be written without; until done the rail says "Needed for drafting" with a brass dot. */
const NEEDED: readonly EntryStep[] = ['parties', 'order', 'facts'];
/** Steps a draft does without; until done the rail says "Optional". Questions carries its own word below. */
export const OPTIONAL: readonly EntryStep[] = ['questions', 'annexures', 'diary'];
/** Steps not needed to draft but to check before filing: delay or another remedy can defeat a writ. */
const CHECK_BEFORE_FILING: readonly EntryStep[] = ['questions'];
/** Steps the Word file needs; until done the rail says "Needed for the Word file". */
const WORD_FILE: readonly EntryStep[] = ['court'];

/**
 * The first step a phone opens beside Overview: the first of the steps a draft cannot be written without whose
 * status is not done. Null when all of them are done (or none is drawn).
 */
export const firstStepStillNeeded = (steps: readonly EntryStepPane[]): EntryStep | null => {
  for (const id of NEEDED) {
    const pane = steps.find((one) => one.id === id);
    if (pane !== undefined && pane.status.kind !== 'done') return id;
  }
  return null;
};

/**
 * The step after which a phone ends with "Next: Draft": the last step a draft cannot be written without (the last
 * of NEEDED in the list), so the optional Hearing diary after it carries no "Next: Draft". Falls back to the last
 * step drawn when the list holds none of the needed steps.
 */
export const lastStepNeedingDraft = (steps: readonly EntryStepPane[]): EntryStep | null => {
  const needed = steps.filter((pane) => NEEDED.includes(pane.id));
  const last = needed[needed.length - 1] ?? steps[steps.length - 1];
  return last?.id ?? null;
};

/**
 * What the rail says of a step (final polish): Done with a tick, a word that asks for attention, "Needed for
 * drafting", "Optional" or "Needed for the Word file". Nothing at all for a step merely started or not started that
 * is in none of the lists, and nothing for Overview.
 */
export const railStatusOf = (id: EntryStep, status: StepStatus): StepStatus | null => {
  if (id === 'overview') return null;
  if (status.kind === 'done' || status.kind === 'attention') return status;
  if (NEEDED.includes(id)) return { kind: 'not_started', messageKey: 'polish_entry.status.needed' };
  if (CHECK_BEFORE_FILING.includes(id)) return { kind: 'started', messageKey: 'polish_entry.status.check_before_filing' };
  if (OPTIONAL.includes(id)) return { kind: 'started', messageKey: 'polish_entry.status.optional' };
  if (WORD_FILE.includes(id)) return { kind: 'not_started', messageKey: 'polish_entry.status.word_file' };
  return null;
};

const iconOf = (kind: StepStatus['kind']): IconName | null => {
  if (kind === 'done') return 'circle-check';
  if (kind === 'attention') return 'triangle-alert';
  return null;
};

/** The status word with its icon: never a number, and the word carries the meaning, not the colour. */
function StatusMark({ id, status }: { id: EntryStep; status: StepStatus }) {
  const t = useT();
  const shown = railStatusOf(id, status);
  if (shown === null) return null;
  const word = shown.messageKey === undefined ? t(`stagesix_brief.status.${shown.kind}`) : t(shown.messageKey);
  const needed = shown.messageKey === 'polish_entry.status.needed';
  const optional = shown.messageKey === 'polish_entry.status.optional';
  const wordFile = shown.messageKey === 'polish_entry.status.word_file';
  const icon = needed || optional || wordFile ? null : iconOf(shown.kind);
  const modifier = needed ? 'needed' : optional ? 'optional' : wordFile ? 'word-file' : shown.kind;
  return (
    <span className={`entry-steps__status entry-steps__status--${modifier}`}>
      {needed ? <span className="entry-steps__dot" aria-hidden="true" /> : null}
      {icon === null ? null : <Icon name={icon} size={16} />}
      <span>{word}</span>
    </span>
  );
}

/**
 * The fold of a step on a phone: the step's id sits on the fold's body there, while on a wide screen the id is on
 * the pane section itself. Returns the fold section, its head button and its body.
 */
function foldOfStep(id: EntryStep): { fold: HTMLElement; button: HTMLElement | null; body: HTMLElement | null } | null {
  const anchor = document.getElementById(`step-${id}`);
  if (anchor === null) return null;
  const fold = anchor.closest('section.fold');
  if (!(fold instanceof HTMLElement)) return null;
  const button = fold.querySelector('button.fold__button');
  const body = fold.querySelector('.fold__body');
  return {
    fold,
    button: button instanceof HTMLElement ? button : null,
    body: body instanceof HTMLElement ? body : null,
  };
}

/** The first control in a step body that is not hidden: a control inside a closed nested fold is skipped. */
function firstVisibleControl(body: HTMLElement | null): HTMLElement | null {
  if (body === null) return null;
  for (const element of Array.from(body.querySelectorAll<HTMLElement>('input, select, textarea, button'))) {
    if (element.getAttribute('type') === 'hidden') continue;
    if (element.hasAttribute('disabled')) continue;
    if (element.getAttribute('aria-hidden') === 'true') continue;
    if (element.closest('[hidden]') !== null) continue;
    return element;
  }
  return null;
}

export function EntrySteps({ steps, step, onStep, wide, onFinish, finishLabel, revealNonce = 0,
  revealFocus = 'target', revealField = null, openNonce }: EntryStepsProps) {
  const t = useT();
  // The phone rules apply below 640 px only: a tablet or a laptop keeps every fold open and its own foot bar.
  const phoneWidth = usePhone();
  const phone = !wide && phoneWidth;
  // The phone folds are controlled here so a reveal can open the step it names. On a phone only Overview and the
  // first step still to be done start open; the others start closed and keep their text (their bodies stay mounted).
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [firstNeeded] = useState<EntryStep | null>(() => firstStepStillNeeded(steps));
  // Below 640 px only Overview and the first step still to be done start open; a wider screen (a tablet's
  // stacked folds, or the laptop's rail) keeps every fold open at first as before.
  const isOpen = (id: EntryStep): boolean =>
    open[id] ?? (phone ? (id === 'overview' || id === firstNeeded) : true);
  // The step a phone shows "Next: Draft" after: the last step a draft cannot be written without.
  const lastNeededId = lastStepNeedingDraft(steps);
  // A press on a phone's "Next: <step>" opens the next fold with its head button focused and the keyboard down; a
  // repair link or any other reveal still puts the focus on the step's own field.
  const headNext = useRef<EntryStep | null>(null);
  // Every press of Next is its own reveal request: the nonce changes on each press, so a second press of
  // "Next: Parties" after Parties was closed by hand opens it and focuses its head again, even though the step
  // asked for is already the one selected.
  const [nextPress, setNextPress] = useState(0);
  const revealNext = (id: EntryStep): void => {
    headNext.current = id;
    setNextPress((count) => count + 1);
    onStep(id);
  };
  // The stacked folds show every step at once, so `step` says nothing about the one in use there. The step last
  // touched is kept, and turning a tablet to the wide layout shows that step, with the focus and any open sheet as
  // they were, instead of the step chosen long before.
  const used = useRef<EntryStep | null>(null);
  const quiet = useRef<EntryStep | null>(null);
  useLayoutEffect(() => { used.current = null; }, [step, openNonce]);
  useLayoutEffect(() => {
    if (!wide || used.current === null || used.current === step) return;
    // On another stage nothing of the Brief is on the screen, so its step stays as it was.
    if (document.getElementById(`step-${used.current}`)?.closest('[role="tabpanel"][hidden]')) {
      used.current = null;
      return;
    }
    quiet.current = used.current;
    onStep(used.current);
    // Only the turn itself asks this; a later step is the advocate's own choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide]);
  // A tablet or a laptop turned (or narrowed) to phone width: the step in use stays open, so what is being typed or
  // read never closes. A step the advocate closed by hand stays closed.
  const wasPhone = useRef(phone);
  useLayoutEffect(() => {
    const turned = phone && !wasPhone.current;
    wasPhone.current = phone;
    if (!turned) return;
    const id = used.current ?? step;
    setOpen((current) => (current[id] === undefined ? { ...current, [id]: true } : current));
  }, [phone, step]);
  // The first step shown is drawn without moving focus; every later change moves it to the new pane's heading.
  const shown = useRef<{ step: EntryStep; nonce: number; press: number } | null>(null);
  // Return visit: the Brief step and the scroll target kept on this device for the draft in the address are taken up
  // once, when the workspace opens anew (a reload or the next day). A fresh open from a list in the same session
  // keeps its rule: MatterWorkspace resets the step on every openNonce, and the stored place is not applied there.
  // The place belongs to the Brief panel: it is neither taken up nor recorded while that panel is hidden.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const placeRead = useRef(false);
  const placeApplied = useRef(false);
  const placeRef = useRef<LastPlace>({});
  const draftIdRef = useRef<string | null>(null);
  const stepRef = useRef(step);
  stepRef.current = step;
  const briefShown = (): boolean => {
    const root = rootRef.current;
    return root !== null && root.closest('[hidden]') === null;
  };
  useEffect(() => {
    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const applyScroll = (place: LastPlace): void => {
      const saved = place.scrollY ?? 0;
      const viewport = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
      const maxY = document.documentElement.scrollHeight > 0
        ? Math.max(0, document.documentElement.scrollHeight - viewport)
        : null;
      const beyond = maxY !== null && saved > maxY;
      let target: HTMLElement | null = null;
      if (place.scrollTarget !== undefined) {
        const found = document.getElementById(place.scrollTarget);
        if (found !== null && found.closest('[hidden]') === null) target = found;
      }
      if (saved > 0 && !beyond) {
        window.scrollTo(0, saved);
        return;
      }
      if (target !== null) {
        if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
        return;
      }
      if (saved > 0) {
        const y = maxY !== null ? Math.min(saved, maxY) : saved;
        if (y > 0) window.scrollTo(0, y);
      }
    };
    const apply = (): void => {
      if (!placeRead.current || placeApplied.current) return;
      if (!briefShown()) return;
      placeApplied.current = true;
      const place = placeRef.current;
      if (place.step !== undefined && place.step !== stepRef.current) onStep(place.step);
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        if (!briefShown()) return;
        applyScroll(place);
      }, 60);
    };
    const timer = setTimeout(() => {
      if (placeRead.current) return;
      const id = draftIdFromHash(window.location.hash);
      if (id === null) return;
      draftIdRef.current = id;
      placeRef.current = readLastPlace(id);
      placeRead.current = true;
      apply();
    }, 0);
    const observer = new MutationObserver(() => {
      if (briefShown()) apply();
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    return () => {
      clearTimeout(timer);
      if (scrollTimer !== null) clearTimeout(scrollTimer);
      observer.disconnect();
    };
    // Mount only: the place is taken up once for the draft that opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const placeId = (): string | null => {
    if (draftIdRef.current !== null) return draftIdRef.current;
    const id = draftIdFromHash(window.location.hash);
    if (id !== null) draftIdRef.current = id;
    return id;
  };
  useEffect(() => {
    if (!placeApplied.current || !briefShown()) return;
    const id = placeId();
    if (id === null) return;
    placeRef.current = { ...placeRef.current, step };
    saveLastPlace(id, placeRef.current);
  }, [step]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const topTarget = (): string | undefined => {
      let best: { id: string; top: number; rank: number } | null = null;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('[id^="step-"], [id^="section-"], [id^="panel-"]'))) {
        if (el.closest('[hidden]') !== null) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (rect.top > 160 || rect.bottom <= 160) continue;
        // The innermost block at the top of the screen is the target the advocate is reading: a step or section over
        // its enclosing panel, and the lower one over an ancestor that starts at the same line.
        const rank = el.id.startsWith('panel-') ? 0 : 1;
        if (best === null || rect.top > best.top || (rect.top === best.top && rank > best.rank)) {
          best = { id: el.id, top: rect.top, rank };
        }
      }
      return best?.id;
    };
    const record = (): void => {
      const id = placeId();
      if (id === null) return;
      const target = topTarget();
      const y = typeof window.scrollY === 'number' && Number.isFinite(window.scrollY) ? window.scrollY : 0;
      const next: LastPlace = { ...placeRef.current, scrollY: Math.round(y) };
      if (target !== undefined) next.scrollTarget = target;
      placeRef.current = next;
      saveLastPlace(id, next);
    };
    const onScroll = (): void => {
      if (!placeApplied.current || !briefShown()) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        record();
      }, 100);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
        if (placeApplied.current) record();
      }
    };
  }, []);
  const [reveal, setReveal] = useState<{ id: EntryStep; key: number; focusHead: boolean; field: string | null } | null>(null);
  const revealKey = useRef(0);
  const focused = useRef<number | null>(null);
  useEffect(() => {
    const previous = shown.current;
    shown.current = { step, nonce: revealNonce, press: nextPress };
    if (previous === null) return;
    const byNext = headNext.current === step;
    if (byNext) headNext.current = null;
    if (previous.step === step && previous.nonce === revealNonce && previous.press === nextPress) return;
    // The step in use, shown by a turn of the tablet: the focus stays where it is, in the step, in an open sheet or
    // anywhere else. Without one (the fold head just pressed is gone in the wide layout) the heading takes it.
    const turned = quiet.current === step;
    quiet.current = null;
    const active = document.activeElement;
    if (turned && active !== null && active !== document.body && active.closest('[hidden]') === null) return;
    // Only a nonce asked for with focus: 'head' (Overview's Continue), or a phone's Next button, puts the focus on
    // the fold head button and leaves the keyboard down; any other reveal puts it on the step's own target.
    const byNonce = previous.nonce !== revealNonce;
    const field = byNonce ? revealField : null;
    const focusHead = !wide && field === null
      && (byNext || (byNonce && revealFocus === 'head'));
    revealKey.current += 1;
    setReveal({ id: step, key: revealKey.current, focusHead, field });
    if (!wide) setOpen((current) => (current[step] === true ? current : { ...current, [step]: true }));
  }, [step, revealNonce, nextPress, wide, revealFocus, revealField]);
  useEffect(() => {
    if (reveal === null || focused.current === reveal.key) return;
    // An open sheet keeps the focus its opening gave it (the Name box of a party being added, or its heading):
    // a reveal asked for by the same press leaves the keyboard in the sheet.
    const active = document.activeElement;
    if (active !== null && active.closest('[role="dialog"]') !== null) return;
    if (wide) {
      // An explicit field target wins over the heading: a repair to an empty answer lands in that box.
      const named = reveal.field === null ? null : document.getElementById(reveal.field);
      if (named !== null && named.closest('[hidden]') === null) {
        focused.current = reveal.key;
        if (typeof named.scrollIntoView === 'function') named.scrollIntoView({ block: 'center' });
        named.focus();
        return;
      }
      const heading = document.getElementById(`step-${reveal.id}-heading`);
      if (heading === null) return;
      focused.current = reveal.key;
      if (typeof heading.scrollIntoView === 'function') heading.scrollIntoView({ block: 'start' });
      heading.focus();
      return;
    }
    const parts = foldOfStep(reveal.id);
    if (parts === null) return;
    // A closed fold hides its body: wait until the fold is drawn open.
    if (parts.button !== null && parts.button.getAttribute('aria-expanded') !== 'true') return;
    if (reveal.field !== null) {
      const named = document.getElementById(reveal.field);
      if (named !== null && named.closest('[hidden]') === null) {
        focused.current = reveal.key;
        if (typeof named.scrollIntoView === 'function') named.scrollIntoView({ block: 'center' });
        named.focus();
        return;
      }
    }
    const field = firstVisibleControl(parts.body);
    const target = reveal.focusHead ? parts.button ?? field : field ?? parts.button;
    if (target === null) return;
    focused.current = reveal.key;
    const anchor = parts.button ?? target;
    if (typeof anchor.scrollIntoView === 'function') anchor.scrollIntoView({ block: 'start' });
    target.focus();
  }, [reveal, open, wide]);

  // One tree at every width (a laptop zoomed past 1024 px, a tablet turned): each step keeps the same section and
  // the same body element around its content, so crossing the breakpoint never remounts a pane. Only the chrome
  // around the body changes: the rail and a plain heading on a wide screen, a fold head on a phone. The fold head
  // copies the markup of ui/Fold (section.fold, button.fold__button, .fold__body), which tests and links rely on.
  const lastId = steps[steps.length - 1]?.id;
  return (
    <div className="entry-steps" data-wide={wide ? 'true' : 'false'} ref={rootRef}>
      {wide ? (
        <nav className="entry-steps__rail" aria-label={t('stagesix_brief.rail_label')}>
          {steps.map((pane) => (
            <button key={pane.id} type="button" className="entry-steps__rail-row"
              aria-current={pane.id === step ? 'step' : undefined} onClick={() => onStep(pane.id)}>
              <span className="entry-steps__rail-name">{t(labelKeyOf(pane.id))}</span>
              <StatusMark id={pane.id} status={pane.status} />
            </button>
          ))}
        </nav>
      ) : null}
      <div className="entry-steps__current">
        {steps.map((pane, index) => {
          const current = pane.id === step;
          const previous = steps[index - 1];
          const next = steps[index + 1];
          const title = t(labelKeyOf(pane.id));
          if (wide) {
            return (
              <section key={pane.id} id={`step-${pane.id}`} className="entry-steps__pane form-pane"
                aria-labelledby={`step-${pane.id}-heading`} hidden={!current}>
                {/* Overview's heading stays for the focus and the landmark but is not drawn: the cause title in the
                    header already names the draft (final polish). */}
                <h2 id={`step-${pane.id}-heading`} tabIndex={-1}
                  className={pane.id === 'overview' ? 'entry-steps__heading visually-hidden' : 'entry-steps__heading'}>
                  {title}
                  {/* The heading carries the same status word the rail row shows, so the eye and the reader meet it here. */}
                  {' '}
                  <StatusMark id={pane.id} status={pane.status} />
                </h2>
                <div className="entry-steps__body">
                  {pane.content}
                  {/* Overview has one decision, its own button: no footer Next beside it. */}
                  {current && pane.id !== 'overview' ? (
                    <div className="entry-steps__foot">
                      {previous === undefined ? null : (
                        <button type="button" onClick={() => onStep(previous.id)}>{t('stagesix_brief.back')}</button>
                      )}
                      {next === undefined ? (
                        <button type="button" className="btn-primary" onClick={onFinish}>{finishLabel}</button>
                      ) : pane.id === 'order' ? (
                        // On the order step the filled button is the one that checks what will be sent; moving on
                        // without sending is the outlined one beside it.
                        <button type="button" onClick={() => onStep(next.id)}>
                          {t('polish_entry.continue_to', { step: t(labelKeyOf(next.id)) })}
                        </button>
                      ) : (
                        <button type="button" className="btn-primary" onClick={() => onStep(next.id)}>
                          {t('stagesix_brief.next', { step: t(labelKeyOf(next.id)) })}
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </section>
            );
          }
          const expanded = isOpen(pane.id);
          const buttonId = `step-${pane.id}-fold-button`;
          return (
            <section key={pane.id} className="card fold"
              onFocusCapture={() => { used.current = pane.id; }} onClickCapture={() => { used.current = pane.id; }}
              style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 0, marginBottom: 12 }}>
              <h2 className="section-title" style={{ margin: 0, fontSize: 'inherit' }}>
                <button type="button" id={buttonId} className="fold__button" aria-expanded={expanded}
                  aria-controls={`step-${pane.id}`}
                  onClick={() => {
                    // A step just closed is not the one in use.
                    if (expanded) used.current = null;
                    setOpen((currentOpen) => ({ ...currentOpen, [pane.id]: !expanded }));
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 'var(--tap-target, 44px)', padding: '12px 16px',
                    textAlign: 'start', overflowWrap: 'anywhere' }}>
                  <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={18} />
                  {/* Final design check, item 6: on a phone the status sits under the step name, so the name has the
                      whole row and stays on one line (the rail on a laptop already carries the status below it). */}
                  {phone ? (
                    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, flex: '1 1 auto', minWidth: 0 }}>
                      <span className="entry-steps__fold-name" style={{ maxWidth: '100%', overflowWrap: 'anywhere' }}>{title}</span>
                      <span className="muted fold__status entry-steps__fold-status" style={{ flex: 'none', maxWidth: '100%', textAlign: 'start' }}>
                        <StatusMark id={pane.id} status={pane.status} />
                      </span>
                    </span>
                  ) : (
                    <>
                      <span style={{ flex: '1 1 auto', minWidth: 0 }}>{title}</span>
                      <span className="muted fold__status" style={{ flex: '0 1 auto', minWidth: 0 }}><StatusMark id={pane.id} status={pane.status} /></span>
                    </>
                  )}
                </button>
              </h2>
              {/* The body stays mounted while closed, hidden with the `hidden` attribute: typed text survives a fold. */}
              <div id={`step-${pane.id}`} role="region" aria-labelledby={buttonId} className="entry-steps__body fold__body"
                hidden={!expanded} style={{ padding: '12px 16px 16px', minWidth: 0 }}>
                {pane.content}
                {phone && pane.id !== 'overview' ? (() => {
                  // On a phone each open step ends with "Next: <step>"; the last step a draft needs ends with
                  // "Next: Draft" (onFinish). The optional diary after it has no next step and carries no finish.
                  const finish = pane.id === lastNeededId;
                  const next = steps[index + 1];
                  if (!finish && next === undefined) return null;
                  return (
                    <div className="entry-steps__foot entry-steps__foot--narrow">
                      {finish ? (
                        <button type="button" className="btn-primary" onClick={onFinish}>{finishLabel}</button>
                      ) : (
                        // The order step's filled button is the one that checks what will be sent: moving on
                        // without sending is outlined beside it, as it is on a laptop.
                        <button type="button" className={pane.id === 'order' ? undefined : 'btn-primary'}
                          onClick={() => revealNext(next!.id)}>
                          {t('stagesix_brief.next', { step: t(labelKeyOf(next!.id)) })}
                        </button>
                      )}
                    </div>
                  );
                })() : null}
                {/* A tablet's stacked folds (640 to 1023 px) keep their one finish at the last step as before. */}
                {!phone && pane.id === lastId ? (
                  <div className="entry-steps__foot entry-steps__foot--narrow">
                    <button type="button" className="btn-primary" onClick={onFinish}>{finishLabel}</button>
                  </div>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
