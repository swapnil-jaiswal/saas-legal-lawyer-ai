// The first screen of every open draft (decision 6.2): what the draft is, where it stands, and one filled button
// to the next step or stage. An empty draft shows the three start lines instead of the figures.
import type { EntryStep, Stage } from '../../app/stages';
import { STAGES } from '../../app/stages';
import { dateInWords } from '@arzi/core/dateWords';
import { docTypeName } from '../doctype/docTypeName';
import { labelKeyOf } from './EntrySteps';
import { useT, useUiLang } from '../../i18n/language';
import './overview.css';

export type ContinueTarget = { kind: 'step'; step: EntryStep } | { kind: 'stage'; stage: Stage };

export interface DraftOverviewProps {
  title: string;
  typeName: string;
  court: string;
  /** "A versus B" from the register, already built; null when no party is named. */
  partiesLine: string | null;
  /** The next court date as stored (YYYY-MM-DD); null when none. Shown in words in the screen's language. */
  nextDate: string | null;
  sectionsDrafted: number;
  sectionsTotal: number;
  /** True when no order, fact or party has been given: the three-line start text shows instead. */
  empty: boolean;
  /** True when the draft already holds at least one fact; absent means it may (keeps older callers). */
  factsExist?: boolean;
  /** The paper's type id, when known: a counter affidavit answers a petition, not an impugned order. */
  paper?: string;
  continueTo: ContinueTarget;
  onContinue(target: ContinueTarget): void;
  /** Open questions waiting in the draft now; when any are open, a smaller second choice offers them. */
  openQuestions?: number;
  onQuestions?(): void;
}

// The cause title shows in the header alone (final polish); `title` stays a prop so callers need not change.
export function DraftOverview({
  typeName,
  court,
  partiesLine,
  nextDate,
  sectionsDrafted,
  sectionsTotal,
  empty,
  factsExist = true,
  paper,
  continueTo,
  onContinue,
  openQuestions = 0,
  onQuestions,
}: DraftOverviewProps) {
  const t = useT();
  // The header's name is the type's own word; on a counter affidavit it is the reply wording throughout.
  const replyPaper = paper === 'counter_affidavit'
    || typeName.trim() === docTypeName('counter_affidavit', t).trim();
  // The date reads in words in the interface language; a value that is not a real date shows no line, as DateWords does.
  const uiLang = useUiLang();
  const nextDateWords = nextDate === null ? null : dateInWords(nextDate, uiLang);
  // A notice rests on no order, so its empty draft asks for the document and the facts instead.
  const notice = paper === 'notice_ni_138' || paper === 'notice_tpa_106'
    || typeName === docTypeName('notice_ni_138', t) || typeName === docTypeName('notice_tpa_106', t);
  const targetLabel = (target: ContinueTarget): string => {
    if (target.kind === 'step') return t(labelKeyOf(target.step, replyPaper ? 'counter_affidavit' : undefined));
    const entry = STAGES.find((stage) => stage.id === target.stage);
    return entry === undefined ? '' : t(entry.labelKey);
  };
  // One decision (final polish): the button names what comes next. A draft with no order goes to "Add order and
  // facts"; facts drafted but not all checked say so and offer "Review Facts".
  const factsWaiting = !empty && factsExist && continueTo.kind === 'step' && continueTo.step === 'facts';
  const buttonText = continueTo.kind === 'step' && continueTo.step === 'order'
    ? t(notice ? 'polish_entry.overview.add_document' : replyPaper ? 'polish_entry.overview.add_order_reply' : 'polish_entry.overview.add_order')
    : factsWaiting
      ? t('polish_entry.overview.review_facts')
      : t('stagesix_brief.overview.continue', { target: targetLabel(continueTo) });
  const typeAndCourt = [typeName.trim(), court.trim()].filter((part) => part !== '').join(' · ');

  return (
    <div className="draft-overview form-pane">
      {empty ? (
        <ol className="draft-overview__start">
          <li>{t(replyPaper ? 'stagesix_brief.overview.empty_order_reply' : notice ? 'stagesix_brief.overview.empty_document' : 'stagesix_brief.overview.empty_order')}</li>
          <li>{t('stagesix_brief.overview.empty_work')}</li>
          <li>{t('stagesix_brief.overview.empty_download')}</li>
        </ol>
      ) : (
        <>
          {typeAndCourt === '' ? null : <p className="draft-overview__line">{typeAndCourt}</p>}
          {partiesLine === null || partiesLine.trim() === ''
            ? null
            : <p className="draft-overview__line">{partiesLine}</p>}
          {nextDateWords === null
            ? null
            : <p className="draft-overview__line">{t('stagesix_brief.overview.next_date', { date: nextDateWords })}</p>}
          {factsWaiting ? <p className="draft-overview__line">{t('polish_entry.overview.facts_waiting')}</p> : null}
          <p className="draft-overview__line figures">
            {t('stagesix_brief.overview.sections_drafted', { done: sectionsDrafted, total: sectionsTotal })}
          </p>
        </>
      )}
      <div className="draft-overview__actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <button type="button" className="btn-primary" onClick={() => onContinue(continueTo)}>
          {buttonText}
        </button>
        {openQuestions > 0 && onQuestions !== undefined && continueTo.kind === 'stage' ? (
          <button type="button" onClick={onQuestions}>{t('stagesix_brief.step.questions')}</button>
        ) : null}
      </div>
    </div>
  );
}
