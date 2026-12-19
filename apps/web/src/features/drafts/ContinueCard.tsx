// The top of Due: "Continue: <last draft>" and "+ New draft", or "Start your first draft" when there are no drafts
// (decision 6.13, item 13). One filled button is the next thing to do; the outline button beside it starts a new
// draft. Both wrap onto their own line on a phone.
import type { CSSProperties } from 'react';
import { useT } from '../../i18n/language';
import './home.css';

export interface ContinueCardProps {
  last: { id: string; title: string } | null;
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

export function ContinueCard({ last, onContinue, onNew }: ContinueCardProps) {
  const t = useT();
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
    </div>
  );
}
