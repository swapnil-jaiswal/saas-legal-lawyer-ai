// The top of Due: "Continue: <last draft>" and "+ New draft", or "Start your first draft" when there are no drafts
// (decision 6.13, item 13). One filled button is the next thing to do; the outline button beside it starts a new
// draft. Both wrap onto their own line on a phone.
import type { CSSProperties } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { useT, useUiLang } from '../../i18n/language';
import './home.css';

export interface ContinueCardProps {
  // The draft's dates, when the shell hands them: the card then says the draft's next event, the earlier of the two,
  // in the words its row under Due uses, so that row need not be said again under Later.
  last: { id: string; title: string; dueDate?: string | null; nextDate?: string | null } | null;
  onContinue(id: string): void;
  onNew(): void;
}

// Labels can be long (a draft's own title), so a button never forces the row wider than the screen.
const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  textAlign: 'left',
};

const eventLineStyle: CSSProperties = { flexBasis: '100%', margin: 0, fontSize: 14, lineHeight: '20px', overflowWrap: 'anywhere' };

export function ContinueCard({ last, onContinue, onNew }: ContinueCardProps) {
  const t = useT();
  const lang = useUiLang();
  if (last === null) {
    return (
      <div className="continue-card">
        <button type="button" className="btn-primary continue-card__primary" style={buttonStyle} onClick={onNew}>
          {t('stagesix_home.start_first')}
        </button>
      </div>
    );
  }
  return (
    <div className="continue-card">
      <button
        type="button"
        className="btn-primary continue-card__primary"
        style={buttonStyle}
        onClick={() => onContinue(last.id)}
      >
        {t('stagesix_home.continue', { title: last.title })}
      </button>
      <button type="button" className="continue-card__new" style={buttonStyle} onClick={onNew}>
        {t('design_a.new_draft')}
      </button>
      {(() => {
        const due = last.dueDate ?? null;
        const next = last.nextDate ?? null;
        const date = due === null ? next : next === null ? due : (next < due ? next : due);
        if (date === null) return null;
        const hearing = next !== null && date === next && due !== next;
        return (
          <p className="continue-card__event muted" style={eventLineStyle}>
            {dateInWords(date, lang) ?? date} · {t(hearing ? 'polish_due_drafts.due.event_next' : 'polish_due_drafts.due.event_due')}
          </p>
        );
      })()}
    </div>
  );
}
