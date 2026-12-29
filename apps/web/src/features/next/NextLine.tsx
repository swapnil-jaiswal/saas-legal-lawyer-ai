// The one line "what to do next" under the draft's title (gf100): the words of nextStep(state), and one button at a
// time beside it. The line is owned by nextStep alone; this file only draws it. Pressing the button hands the step
// back so the workspace opens its place and puts the focus in it. No second choice, no pop-up.
import { nextStep, type NextState, type NextStep } from '@arzi/core/nextStep';
import type { T } from '../../contractNext';

export interface NextLineProps {
  state: NextState;
  t: T;
  onGo(step: NextStep): void;
  /** Kept for callers that still pass it; the line offers one button only now. */
  onAlt?(step: NextStep): void;
}

export function NextLine({ state, t, onGo }: NextLineProps) {
  const step = nextStep(state);
  const line = t(step.key, step.params);
  if (step.button === null) {
    return <p className="next-line next-line--done" data-next-place={step.place} data-next-focus={step.focus}>{line}</p>;
  }
  const label = t(step.button, step.buttonParams ?? {});
  return (
    <div className="next-line" data-next-place={step.place} data-next-focus={step.focus}>
      <p className="next-line__text">{line}</p>
      <button type="button" className="btn-primary next-line__go" onClick={() => onGo(step)}>{label}</button>
    </div>
  );
}
