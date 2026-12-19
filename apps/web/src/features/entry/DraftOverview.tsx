// The first screen of every open draft (decision 6.2): what the draft is, where it stands, and one filled button
// to the next step or stage. An empty draft shows the three start lines instead of the figures.
import type { EntryStep, Stage } from '../../app/stages';
import { ENTRY_STEPS, STAGES } from '../../app/stages';
import { useT } from '../../i18n/language';
import './overview.css';

export type ContinueTarget = { kind: 'step'; step: EntryStep } | { kind: 'stage'; stage: Stage };

export interface DraftOverviewProps {
  title: string;
  typeName: string;
  court: string;
  /** "A versus B" from the register, already built; null when no party is named. */
  partiesLine: string | null;
  /** The next court date already in words; null when none. */
  nextDate: string | null;
  sectionsDrafted: number;
  sectionsTotal: number;
  /** True when no order, fact or party has been given: the three-line start text shows instead. */
  empty: boolean;
  continueTo: ContinueTarget;
  onContinue(target: ContinueTarget): void;
}

export function DraftOverview({
  title,
  typeName,
  court,
  partiesLine,
  nextDate,
  sectionsDrafted,
  sectionsTotal,
  empty,
  continueTo,
  onContinue,
}: DraftOverviewProps) {
  const t = useT();
  const targetLabel = (target: ContinueTarget): string => {
    const entry = target.kind === 'step'
      ? ENTRY_STEPS.find((step) => step.id === target.step)
      : STAGES.find((stage) => stage.id === target.stage);
    return entry === undefined ? '' : t(entry.labelKey);
  };
  const typeAndCourt = [typeName.trim(), court.trim()].filter((part) => part !== '').join(' · ');

  return (
    <div className="draft-overview form-pane">
      <h2 className="draft-overview__title" style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem' }}>{title}</h2>
      {empty ? (
        <ol className="draft-overview__start">
          <li>{t('stagesix_brief.overview.empty_order')}</li>
          <li>{t('stagesix_brief.overview.empty_work')}</li>
          <li>{t('stagesix_brief.overview.empty_download')}</li>
        </ol>
      ) : (
        <>
          {typeAndCourt === '' ? null : <p className="draft-overview__line">{typeAndCourt}</p>}
          {partiesLine === null || partiesLine.trim() === ''
            ? null
            : <p className="draft-overview__line">{partiesLine}</p>}
          {nextDate === null || nextDate.trim() === ''
            ? null
            : <p className="draft-overview__line">{t('stagesix_brief.overview.next_date', { date: nextDate })}</p>}
          <p className="draft-overview__line figures">
            {t('stagesix_brief.overview.sections_drafted', { done: sectionsDrafted, total: sectionsTotal })}
          </p>
        </>
      )}
      <button type="button" className="btn-primary" onClick={() => onContinue(continueTo)}>
        {t('stagesix_brief.overview.continue', { target: targetLabel(continueTo) })}
      </button>
    </div>
  );
}
