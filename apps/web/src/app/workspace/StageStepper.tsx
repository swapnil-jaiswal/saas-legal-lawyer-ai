// The four stages of an open draft as one stepper in the draft header (decision 6.7). Owned by piece S.
// Props must not change. It is a tablist: each stage is a tab with id `tab-<stage>` that
// controls `panel-<stage>`; its accessible name is the stage word alone. The strip carries no numbers and no
// completion ticks (stage 6 design): the four destinations are freely navigable.
import type { KeyboardEvent } from 'react';
import type { Stage } from '../stages';
import { STAGES } from '../stages';
import { tabIndexOf, tabStop } from '../tabKeys';
import { useT } from '../../i18n/language';
import './stageStepper.css';

export interface StageStepperProps {
  stage: Stage;
  /** Stages the advocate has finished. Kept for callers; the strip shows no completion mark. */
  done: Readonly<Partial<Record<Stage, boolean>>>;
  onStage(next: Stage): void;
}

export function StageStepper({ stage, done, onStage }: StageStepperProps) {
  void done;
  const t = useT();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const at = STAGES.findIndex((entry) => entry.id === stage);
    const next = tabIndexOf(event.key, at, STAGES.length);
    const target = next === null ? undefined : STAGES[next];
    if (target === undefined) return;
    event.preventDefault();
    onStage(target.id);
    document.getElementById(`tab-${target.id}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={t('workspace.label')} className="stage-stepper" onKeyDown={onKeyDown}>
      {STAGES.map((entry) => (
        <button key={entry.id} id={`tab-${entry.id}`} type="button" role="tab" className="stage-stepper__tab"
          aria-selected={stage === entry.id} aria-controls={`panel-${entry.id}`} tabIndex={tabStop(stage === entry.id)}
          onClick={() => onStage(entry.id)} style={{ minHeight: 44 }}>
          <span className="stage-stepper__label">{t(entry.labelKey)}</span>
        </button>
      ))}
    </div>
  );
}
