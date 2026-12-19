// The Brief stage as steps (decision 6.1): a 240 px sticky rail and one step pane on a wide screen, every step
// stacked as a fold on a phone. Every pane stays mounted (hidden when not current) so nothing typed is lost, and
// the panes sit in one tree at every width, so crossing 1024 px keeps them mounted too.
// A change of step, or a reveal asked for by a nonce (a repair link, Continue), moves focus to the step's heading
// on a wide screen and opens, scrolls to and focuses it on a phone.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { EntryStep, StepStatus } from '../../app/stages';
import { ENTRY_STEPS } from '../../app/stages';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons';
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
}

const labelKeyOf = (id: EntryStep): string => ENTRY_STEPS.find((entry) => entry.id === id)?.labelKey ?? id;

const iconOf = (kind: StepStatus['kind']): IconName => {
  if (kind === 'done') return 'circle-check';
  if (kind === 'attention') return 'triangle-alert';
  if (kind === 'started') return 'pencil';
  return 'circle';
};

/** The status word with its icon: never a number, and the word carries the meaning, not the colour. */
function StatusMark({ status }: { status: StepStatus }) {
  const t = useT();
  const word = status.messageKey === undefined ? t(`stagesix_brief.status.${status.kind}`) : t(status.messageKey);
  return (
    <span className={`entry-steps__status entry-steps__status--${status.kind}`}>
      <Icon name={iconOf(status.kind)} size={16} />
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
  revealFocus = 'target' }: EntryStepsProps) {
  const t = useT();
  // The phone folds are controlled here so a reveal can open the step it names.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const isOpen = (id: EntryStep): boolean => open[id] ?? true;
  // The first step shown is drawn without moving focus; every later change moves it to the new pane's heading.
  const shown = useRef<{ step: EntryStep; nonce: number } | null>(null);
  const [reveal, setReveal] = useState<{ id: EntryStep; key: number; focusHead: boolean } | null>(null);
  const revealKey = useRef(0);
  const focused = useRef<number | null>(null);
  useEffect(() => {
    const previous = shown.current;
    shown.current = { step, nonce: revealNonce };
    if (previous === null) return;
    if (previous.step === step && previous.nonce === revealNonce) return;
    // Only a nonce asked for with focus: 'head' (Overview's Continue) puts the focus on the fold head button and
    // leaves the keyboard down; a plain step change or any other reveal puts it on the step's own target.
    const focusHead = !wide && previous.nonce !== revealNonce && revealFocus === 'head';
    revealKey.current += 1;
    setReveal({ id: step, key: revealKey.current, focusHead });
    if (!wide) setOpen((current) => (current[step] === true ? current : { ...current, [step]: true }));
  }, [step, revealNonce, wide, revealFocus]);
  useEffect(() => {
    if (reveal === null || focused.current === reveal.key) return;
    if (wide) {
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
    <div className="entry-steps" data-wide={wide ? 'true' : 'false'}>
      {wide ? (
        <nav className="entry-steps__rail" aria-label={t('stagesix_brief.rail_label')}>
          {steps.map((pane) => (
            <button key={pane.id} type="button" className="entry-steps__rail-row"
              aria-current={pane.id === step ? 'step' : undefined} onClick={() => onStep(pane.id)}>
              <span className="entry-steps__rail-name">{t(labelKeyOf(pane.id))}</span>
              <StatusMark status={pane.status} />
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
                <h2 id={`step-${pane.id}-heading`} className="entry-steps__heading" tabIndex={-1}>{title}</h2>
                <div className="entry-steps__body">
                  {pane.content}
                  {current ? (
                    <div className="entry-steps__foot">
                      {previous === undefined ? null : (
                        <button type="button" onClick={() => onStep(previous.id)}>{t('stagesix_brief.back')}</button>
                      )}
                      {next === undefined ? (
                        <button type="button" className="btn-primary" onClick={onFinish}>{finishLabel}</button>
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
              style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 0, marginBottom: 12 }}>
              <h2 className="section-title" style={{ margin: 0, fontSize: 'inherit' }}>
                <button type="button" id={buttonId} className="fold__button" aria-expanded={expanded}
                  aria-controls={`step-${pane.id}`}
                  onClick={() => setOpen((currentOpen) => ({ ...currentOpen, [pane.id]: !expanded }))}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '10px 16px',
                    textAlign: 'start', overflowWrap: 'anywhere' }}>
                  <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={18} />
                  <span style={{ flex: '1 1 auto', minWidth: 0 }}>{title}</span>
                  <span className="muted fold__status" style={{ flex: '0 1 auto', minWidth: 0 }}><StatusMark status={pane.status} /></span>
                </button>
              </h2>
              {/* The body stays mounted while closed, hidden with the `hidden` attribute: typed text survives a fold. */}
              <div id={`step-${pane.id}`} role="region" aria-labelledby={buttonId} className="entry-steps__body fold__body"
                hidden={!expanded} style={{ padding: '0 16px 16px', minWidth: 0 }}>
                {pane.content}
                {pane.id === lastId ? (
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
