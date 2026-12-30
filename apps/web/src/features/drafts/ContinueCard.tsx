// The top of Due: the draft's title, then "Continue · <stage>" and "+ New draft", or "Start your first draft" when
// there are no drafts (decision 6.13, item 13; follow-up after the phone round: the button names the stage the draft
// opens on, and the card names the draft, review 20). One filled button is the next thing to do; the outline button
// beside it starts a new draft. Both wrap onto their own line on a phone.
import { useId, type CSSProperties } from 'react';
import { useT, useUiLang } from '../../i18n/language';
import type { NextSummary } from '@arzi/core/nextStep';
import { savedWordsFor } from '../next/savedWords';
import { STAGES, type Stage } from '../../app/stages';
import './home.css';

export interface ContinueCardProps {
  // The stage the draft opens on, when the shell hands it. Its dates and Urgent mark are not said on the card (phone
  // round, item 9; final design check, item 5(a)): the draft's row under Due says them once; the fields stay in the
  // type so a caller that hands them still builds. A draft with no stored stage opens on Brief.
  last: { id: string; title: string; stage?: Stage; dueDate?: string | null; nextDate?: string | null; urgent?: boolean;
    /** The draft's last saved stamp and the small next-step answer stored with it (gf57 point 6). */
    updatedAt?: string; nextSummary?: NextSummary } | null;
  /** The app's Indian day, for "Saved today". Absent: no saved-time line is drawn. */
  today?: string;
  onContinue(id: string): void;
  onNew(): void;
  /** While a limit stops drafting, "Start your first draft" stays plain, never the page's filled button. */
  plainStart?: boolean;
  /** Opens the sample case kept in this browser, beside "Start your first draft" on the empty Due screen. */
  onOpenSample?: () => void;
}

// Labels can be long (a stage name in either language), so a button never forces the row wider than the screen.
// 44 px on a laptop and 48 px on a phone (--tap-target). The Drafts screen's "+ New draft" shares this style and the
// continue-card__new class, so the two buttons never drift apart.
export const continueCardButtonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  minHeight: 'var(--tap-target, 44px)',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  textAlign: 'left',
};
const buttonStyle = continueCardButtonStyle;


// The draft's own title, on a line of its own above the buttons; a long title wraps rather than widening the row.
const titleLineStyle: CSSProperties = {
  flexBasis: '100%',
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  margin: 0,
  overflowWrap: 'anywhere',
};

const stageLabelKey = (stage: Stage | undefined): string =>
  (STAGES.find((entry) => entry.id === stage) ?? STAGES[0])?.labelKey ?? 'stagesix_header.stage.brief';

export function ContinueCard({ last, onContinue, onNew, plainStart = false, onOpenSample, today }: ContinueCardProps) {
  const t = useT();
  const lang = useUiLang();
  const titleId = useId();
  if (last === null) {
    return (
      <div className="continue-card">
        <button
          type="button"
          className={plainStart ? 'continue-card__primary' : 'btn-primary continue-card__primary'}
          style={buttonStyle}
          onClick={onNew}
        >
          {t('stagesix_home.start_first')}
        </button>
        {onOpenSample === undefined ? null : (
          <button type="button" className="continue-card__new" style={buttonStyle} onClick={onOpenSample}>
            {t('sample_case.open')}
          </button>
        )}
      </div>
    );
  }
  const stageName = t(stageLabelKey(last.stage));
  const saved = last.updatedAt === undefined || today === undefined ? null : savedWordsFor(last.updatedAt, today, lang);
  return (
    <div className="continue-card">
      {/* The title is the advocate's own words: shown as they came. It also describes the Continue button, so a
          screen reader hears which draft opens, not only the stage. */}
      <p className="continue-card__title" id={titleId} style={titleLineStyle} data-continue-title={last.id}>
        {last.title}
      </p>
      {saved !== null && last.nextSummary !== undefined ? (
        <p className="continue-card__next" style={titleLineStyle}>
          {t(saved.key, saved.params)} {t(last.nextSummary.key, last.nextSummary.params)}
        </p>
      ) : null}
      <button
        type="button"
        className="btn-primary continue-card__primary"
        style={buttonStyle}
        aria-describedby={titleId}
        onClick={() => onContinue(last.id)}
      >
        {t('design_n.continue_stage', { stage: stageName })}
      </button>
      <button type="button" className="continue-card__new" style={buttonStyle} onClick={onNew}>
        {t('design_a.new_draft')}
      </button>
      {/* Phone round, item 9: no dates under the card. Final design check, item 5(a): no Urgent pill either; the
          draft's own row under Due says both, once. */}
    </div>
  );
}
