// The one line "what to do next" under the draft's title (point 2 of the next-step task): the words of
// nextStep(state) and its one main button. The line is owned by nextStep alone; this file only draws it.
// Pressing the button hands the step back so the workspace opens its place and puts the focus in it.
import { nextStep, type NextState, type NextStep } from '@arzi/core/nextStep';
import type { T } from '../../contractNext';

export interface NextLineProps {
  state: NextState;
  t: T;
  onGo(step: NextStep): void;
}

export function NextLine({ state, t, onGo }: NextLineProps) {
  const step = nextStep(state);
  const line = t(step.key, step.params);
  // Nothing left to do: the words stay, and there is no button because there is nothing to press.
  if (step.place === 'done') {
    return <p className="next-line next-line--done" data-next-place="done" data-next-focus={step.focus}>{line}</p>;
  }
  return (
    <div className="next-line" data-next-place={step.place} data-next-focus={step.focus}>
      <button type="button" className="btn-primary next-line__go" onClick={() => onGo(step)}>{line}</button>
    </div>
  );
}
