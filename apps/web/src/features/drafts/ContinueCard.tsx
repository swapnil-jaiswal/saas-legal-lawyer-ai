// The top of Due: "Continue: <last draft>" and "+ New draft", or "Start your first draft" when there are no drafts
// (decision 6.13, item 13). One filled button is the next thing to do; the outline button beside it starts a new
// draft. Both wrap onto their own line on a phone.
import type { CSSProperties } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { useT, useUiLang } from '../../i18n/language';
import './home.css';

export interface ContinueCardProps {
  // The draft's dates and its Urgent mark, when the shell hands them: the card then says what the draft's row under Due
  // says (both labelled dates, earliest first, and Urgent), so that row need not be said again under Later.
  last: { id: string; title: string; dueDate?: string | null; nextDate?: string | null; urgent?: boolean } | null;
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
const urgentLineStyle: CSSProperties = { flexBasis: '100%', margin: 0 };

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
        // Both labelled dates, earliest first: the day the work is due and the next hearing. On the same day the due
        // day comes first, as the row's leading line names it.
        const due = last.dueDate ?? null;
        const next = last.nextDate ?? null;
        const dueEvent = due === null ? [] : [{ date: due, key: 'polish_due_drafts.due.event_due' }];
        const nextEvent = next === null ? [] : [{ date: next, key: 'polish_due_drafts.due.event_next' }];
        const events = due !== null && next !== null && next < due ? [...nextEvent, ...dueEvent] : [...dueEvent, ...nextEvent];
        return events.map((event) => (
          <p key={event.key} className="continue-card__event muted" style={eventLineStyle}>
            {dateInWords(event.date, lang) ?? event.date} · {t(event.key)}
          </p>
        ));
      })()}
      {last.urgent === true ? (
        // The Urgent mark the row carries, in words with its colour.
        <p className="continue-card__urgent" style={urgentLineStyle}>
          <span className="badge badge--danger" style={{ fontSize: 13 }}>{t('frame.due.urgent')}</span>
        </p>
      ) : null}
    </div>
  );
}
