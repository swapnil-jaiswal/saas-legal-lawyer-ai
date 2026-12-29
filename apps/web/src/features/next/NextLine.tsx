// The one line "what to do next" under the draft's title (point 2 of the next-step task): the words of
// nextStep(state) and its one main button. The line is owned by nextStep alone; this file only draws it.
// Pressing the button hands the step back so the workspace opens its place and puts the focus in it.
// Beside the main button a step may offer one quieter choice (Draft without judgments): it stops nothing.
import { nextStep, type NextState, type NextStep } from '@arzi/core/nextStep';
import type { T } from '../../contractNext';

export interface NextLineProps {
  state: NextState;
  t: T;
  onGo(step: NextStep): void;
  /** The quiet choice beside the main button, when the step offers one. */
  onAlt?(step: NextStep): void;
}

export function NextLine({ state, t, onGo, onAlt }: NextLineProps) {
  const step = nextStep(state);
  const line = t(step.key, step.params);
  // Nothing left to do: the words stay, and there is no button because there is nothing to press.
  if (step.place === 'done') {
    return <p className="next-line next-line--done" data-next-place="done" data-next-focus={step.focus}>{line}</p>;
  }
  return (
    <div className="next-line" data-next-place={step.place} data-next-focus={step.focus}>
      <button type="button" className="btn-primary next-line__go" onClick={() => onGo(step)}>{line}</button>
      {step.alt === 'draft_without_judgments' && onAlt !== undefined ? (
        <button type="button" className="next-line__alt" onClick={() => onAlt(step)}>
          {t('next_step.draft_without_judgments')}
        </button>
      ) : null}
      {step.alt === 'questions' && onAlt !== undefined ? (
        <button type="button" className="next-line__alt" onClick={() => onAlt(step)}>
          {t('stagesix_brief.step.questions')}
        </button>
      ) : null}
    </div>
  );
}
