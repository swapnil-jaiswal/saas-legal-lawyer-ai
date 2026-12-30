// Questions as a panel inside the Draft stage, with a count (decision 6.7). Children stay mounted while closed, so
// an answer being typed survives.
import type { ReactNode } from 'react';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import './questionsInDraft.css';

export interface QuestionsInDraftProps {
  /** Open questions and contradictions still to answer. */
  count: number;
  /** Questions already answered: they are read in this panel, so it still opens when none is left open. */
  answered?: number;
  /** Folded questions under "More questions": the tab's number does not count them, but it still opens. */
  folded?: number;
  /** Dismissed questions: they stay reachable under "Dismissed", so the panel still opens for them. */
  dismissed?: number;
  open: boolean;
  onToggle(open: boolean): void;
  children: ReactNode;
}

export function QuestionsInDraft({ count, answered = 0, folded = 0, dismissed = 0, open, onToggle, children }: QuestionsInDraftProps) {
  const t = useT();
  const empty = count === 0;
  const nothing = empty && answered === 0 && folded === 0 && dismissed === 0;
  const shown = !nothing && open;
  const label = !empty
    ? t('stagesix_questions.questions_head', { count })
    : folded > 0 ? t('interview.more_questions', { count: folded }) : t('interview.no_open_questions');
  return (
    <section id="questions-in-draft" className="questions-in-draft" data-empty={empty ? 'true' : 'false'}>
      <button
        type="button"
        className="questions-in-draft__head"
        aria-expanded={shown}
        aria-controls="questions-in-draft-panel"
        disabled={nothing}
        onClick={() => {
          if (!nothing) onToggle(!open);
        }}
      >
        <Icon name={shown ? 'chevron-down' : 'chevron-right'} size={18} />
        {label}
      </button>
      <div id="questions-in-draft-panel" className="questions-in-draft__body" hidden={!shown}>
        {children}
      </div>
    </section>
  );
}
