// The one line "what to do next" under the draft's title (gf100): the words of nextStep(state), and one button at a
// time beside it. The line is owned by nextStep alone; this file only draws it. Pressing the button hands the step
// back so the workspace opens its place and puts the focus in it. No second choice, no pop-up.
import { useCallback, useRef } from 'react';
import { nextStep, type NextStage, type NextState, type NextStep } from '@arzi/core/nextStep';
import type { T } from '../../contractNext';

export interface NextLineProps {
  state: NextState;
  t: T;
  onGo(step: NextStep): void;
  /** The quiet way on when the step offers one (Draft without judgments); it never replaces the main button. */
  onAlt?(step: NextStep): void;
  /** The stage on screen: on Check the Download button itself is the one filled button, so a download step keeps its words alone.
   * The workspace's own stage adds the Authorities screen, which never draws a download. */
  stage?: NextStage | 'authorities';
  /** Set while the facts are being read: the line's button waits so a held Enter never opens a second sheet. */
  busy?: boolean;
}

export function NextLine({ state, t, onGo, onAlt, stage, busy = false }: NextLineProps) {
  const step = nextStep(state);
  const line = t(step.key, step.params);
  const onCheck = stage === 'check';
  const goHidden = onCheck && (step.place === 'download' || step.place === 'word_check');
  // The bar's measured height, kept on the root as --next-line-h: the phone navigation stacks above the bar, the page
  // keeps room under it and the scroll padding clears both, however tall large text makes the bar.
  const observerRef = useRef<ResizeObserver | null>(null);
  const setBar = useCallback((node: HTMLElement | null): void => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    const root = document.documentElement;
    if (node === null) {
      root.style.removeProperty('--next-line-h');
      return;
    }
    const write = (): void => {
      root.style.setProperty('--next-line-h', `${Math.ceil(node.getBoundingClientRect().height)}px`);
    };
    write();
    if (typeof ResizeObserver !== 'undefined') {
      observerRef.current = new ResizeObserver(write);
      observerRef.current.observe(node);
    }
  }, []);
  if (step.button === null || goHidden) {
    return step.button === null
      ? <p ref={setBar} className="next-line next-line--done" data-next-place={step.place} data-next-focus={step.focus}>{line}</p>
      : <div ref={setBar} className="next-line" data-next-place={step.place} data-next-focus={step.focus}><p className="next-line__text">{line}</p></div>;
  }
  const label = t(step.button, step.buttonParams ?? {});
  return (
    <div ref={setBar} className="next-line" data-next-place={step.place} data-next-focus={step.focus}>
      <p className="next-line__text">{line}</p>
      <button type="button" className="btn-primary next-line__go" disabled={busy}
        onClick={() => { if (!busy) onGo(step); }}>{label}</button>
      {step.alt === 'draft_without_judgments' && onAlt !== undefined ? (
        <a href="#draft-without-judgments" className="next-line__alt"
          onClick={(event) => { event.preventDefault(); onAlt(step); }}>
          {t('next_step.draft_without_judgments')}
        </a>
      ) : null}
    </div>
  );
}
