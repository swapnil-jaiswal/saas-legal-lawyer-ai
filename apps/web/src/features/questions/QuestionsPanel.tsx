import type { ContradictionCoverage } from '../sections/SectionsScreen';
import { useContext, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Contradiction, MatterBodyV1, Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { contradictionIn } from '../../i18n/contradictions';
import { useT, useUiLang } from '../../i18n/language';
import { indiaDateText } from '../../i18n/indiaDate';
import type { T } from '../../contractNext';
import { answeredPlaceName, firstGroups, restGroups, sectionName, visibleOpenGroups } from './questionGroups';
import type { QuestionGroup } from './questionGroups';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import './questionsInDraft.css';

// The amount check's question beside a KEPT paragraph is built by grounding.ts in the words of the catalogue
// (sections.doubtful_amount_one and sections.doubtful_amount_many), with the advocate's own figures placed in. Read
// back here, the figures stay exactly as they were typed and the sentence around them is read in the screen's
// language, so a Hindi screen asks the question in Hindi. A question of any other kind reads as it was stored.
const DOUBTFUL_ONE = /^This paragraph says (.+)\. Your facts do not show this figure\. Please check it\.$/;
const DOUBTFUL_MANY = /^This paragraph says (.+)\. Your facts do not show these figures\. Please check it\.$/;
// The question about an extracted entry whose date its quote does not state (grounding.ts), in the words of
// sections.extracted_entry_date. The entry and the date stay exactly as written; only the sentence around them is
// read in the screen's language.
const EXTRACTED_DATE = /^The extracted entry "(.+)" gives the date (.+), which its quote does not state\. Please confirm it or leave it out\.$/;

const questionWords = (t: T, text: string): string => {
  const one = DOUBTFUL_ONE.exec(text);
  if (one !== null) return t('sections.doubtful_amount_one', { figure: one[1] ?? '' });
  const many = DOUBTFUL_MANY.exec(text);
  if (many !== null) return t('sections.doubtful_amount_many', { figures: many[1] ?? '' });
  const dated = EXTRACTED_DATE.exec(text);
  if (dated !== null) return t('sections.extracted_entry_date', { event: dated[1] ?? '', date: dated[2] ?? '' });
  return text;
};

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
};

// One answered row inside the shared row list: the list draws the edges and the hairs between rows.
const answeredItemStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: '12px 16px',
};

const textStyle: CSSProperties = { margin: '0 0 8px', overflowWrap: 'anywhere', wordBreak: 'break-word' };

const smallTextStyle: CSSProperties = { fontSize: 'var(--small-text, 13px)', margin: '0 0 8px' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
  overflowWrap: 'anywhere',
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 14,
  marginBottom: 4,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 };

const primaryButtonStyle: CSSProperties = {
  ...controlStyle,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  width: 'auto',
  padding: '6px 10px',
  fontSize: 15,
};

const quietButtonStyle: CSSProperties = {
  ...primaryButtonStyle,
  cursor: 'pointer',
};

const headingStyle: CSSProperties = { fontSize: 15, fontWeight: 600, margin: '0 0 6px' };

// Decision 23: the Questions and Contradictions headings read alike: section-title, the same size and a line icon
// of the same size beside them.
const panelHeadingStyle: CSSProperties = { ...headingStyle, display: 'flex', alignItems: 'center', gap: 6 };

const openParagraphStyle: CSSProperties = { ...headingStyle, fontWeight: 400, margin: '6px 0 0', textDecoration: 'underline' };

// One contradiction: where it stands (when the caller knows), what was found, and the button to its paragraph.
const ContradictionItem = ({
  contradiction,
  place,
  onOpenParagraph,
}: {
  contradiction: Contradiction;
  place: string | undefined;
  onOpenParagraph?: (sectionId: string, paragraphId: string) => void;
}) => {
  const t = useT();
  const sectionId = contradiction.sectionIds[0];
  const paragraphId = contradiction.paragraphIds[0];
  return (
    <li
      className="callout callout--warn"
      style={{ ...cardStyle, display: 'flex', alignItems: 'flex-start', gap: 6 }}
    >
      <Icon name="triangle-alert" size={18} />
      <div style={{ minWidth: 0 }}>
        {place === undefined ? null : (
          <p style={{ ...textStyle, marginBottom: 2, fontWeight: 600 }}>{place}</p>
        )}
        <p style={{ ...textStyle, marginBottom: 0 }}>{contradictionIn(t, contradiction)}</p>
        {onOpenParagraph !== undefined && sectionId !== undefined && paragraphId !== undefined ? (
          <button
            type="button"
            className="btn-quiet"
            style={openParagraphStyle}
            onClick={() => onOpenParagraph(sectionId, paragraphId)}
          >
            {t('design_q.open_paragraph')}
          </button>
        ) : null}
      </div>
    </li>
  );
};

const disclosureButtonStyle: CSSProperties = {
  ...primaryButtonStyle,
  width: 'auto',
  padding: '6px 0',
  fontWeight: 600,
  textAlign: 'left',
};

// The unfinished sentence stays in the browser while the advocate visits another tab, keyed by the open draft and the
// question; it is never sent anywhere, and Save answer or Dismiss clears it.
const pendingAnswers = new Map<string, string>();

// The open draft's random id from the address, never a title or any word of the draft. Empty when there is none.
const draftScope = (): string => {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  const match = /^#\/draft\/([A-Za-z0-9_-]{1,64})\//.exec(hash);
  return match?.[1] ?? '';
};

const pendingKey = (questionId: string): string => `${draftScope()}\u0000${questionId}`;

// The folded questions stay remembered while the paper is open: whether "More questions" was opened, and whether the
// advocate pressed Leave the rest. Kept in the browser only, keyed by the open draft; nothing stored is changed.
const folds = new Map<string, { moreOpen: boolean; left: boolean }>();
const foldOf = (): { moreOpen: boolean; left: boolean } => {
  const scope = draftScope();
  let state = folds.get(scope);
  if (state === undefined) {
    state = { moreOpen: false, left: false };
    folds.set(scope, state);
  }
  return state;
};

/** Clears what the browser remembers of the folded questions. For tests and for a fresh session of the same page. */
export const resetQuestionFolds = (): void => {
  folds.clear();
};

/** Clears unfinished answers held in the browser. For tests and for a fresh session of the same page. */
export const resetPendingAnswers = (): void => {
  pendingAnswers.clear();
};

// One open question: its text, a box for the answer and the two actions. The answer text is the
// only state the panel keeps; the workspace decides what an answer or a dismissal does.
const OpenQuestion = ({
  group,
  number,
  onAnswer,
  onDismiss,
}: {
  group: QuestionGroup;
  /** The question's place in the open list, for the Dictate button's name. */
  number: number;
  onAnswer(id: string, answer: string): void;
  onDismiss(id: string): void;
}) => {
  const t = useT();
  const lang = useUiLang();
  const edits = useContext(UnsavedEditsContext);
  const fieldId = useId();
  const key = pendingKey(group.question.id);
  const answeredBy = group.answeredBy;
  const answeredDay = answeredBy === null ? null
    : indiaDateText(Date.parse(answeredBy.answeredAt ?? answeredBy.createdAt), lang);
  const answerRef = useRef<HTMLTextAreaElement | null>(null);
  const [answer, setAnswer] = useState(() => pendingAnswers.get(key) ?? '');
  // Typed and dictated words alike stay in the browser while the advocate visits another tab.
  const changeAnswer = (value: string): void => {
    setAnswer(value);
    if (value === '') pendingAnswers.delete(key);
    else pendingAnswers.set(key, value);
  };
  const sections = group.sectionIds.map((sectionId) => sectionName(t, sectionId)).join(', ');

  // An answered or dismissed question leaves the list at once, before the effect of useReportUnsaved can run, so its
  // entry is taken off here as well.
  const letGo = (): void => edits?.report(`question:${group.question.id}`, null);

  // The pressed button goes with its question: the keyboard moves to the question that takes its place, else to the
  // one before it, else to the panel's heading, so it never falls to the top of the page.
  const moveOn = (pressed: HTMLElement): void => {
    const item = pressed.closest('li');
    const next = item?.nextElementSibling ?? item?.previousElementSibling
      ?? pressed.closest('section')?.querySelector('h3');
    if (!(next instanceof HTMLElement)) return;
    next.tabIndex = -1;
    next.focus();
  };

  // Save answer: the words go into every question of the group and the box empties. Blank words are never saved.
  const save = (): boolean => {
    const text = answer.trim();
    if (text === '') return true;
    for (const question of group.questions) onAnswer(question.id, text);
    pendingAnswers.delete(key);
    setAnswer('');
    letGo();
    return true;
  };
  // Discard changes empties the box only: the question stays open, unlike Dismiss.
  const discard = (): void => {
    pendingAnswers.delete(key);
    setAnswer('');
  };
  // An unfinished answer is reported to the workspace's guard (decision 6.6), so a change of stage, Close, a switch
  // of draft or closing the tab asks first; answering, dismissing or emptying the box reports it no longer.
  useReportUnsaved(`question:${group.question.id}`, answer.trim() === '' ? null : { save, discard });

  return (
    <li style={cardStyle}>
      <p id={`${fieldId}-question`} style={textStyle}>{questionWords(t, group.question.text)}</p>
      {group.seemsAnsweredIn.length === 0 ? null : (
        <p className="muted" style={smallTextStyle}>
          {t('interview.seems_answered_in', {
            places: group.seemsAnsweredIn.map((place) => answeredPlaceName(t, place)).join(', '),
          })}
        </p>
      )}
      {answeredBy === null ? null : (
        <div>
          {answeredDay === null ? null : (
            <p className="muted" style={smallTextStyle}>{t('interview.you_answered_on', { date: answeredDay })}</p>
          )}
          {answeredBy.answer ? (
            <button
              type="button"
              style={primaryButtonStyle}
              aria-describedby={`${fieldId}-question`}
              onClick={(event) => {
                moveOn(event.currentTarget);
                const same = answeredBy.answer ?? '';
                for (const question of group.questions) onAnswer(question.id, same);
                pendingAnswers.delete(key);
                setAnswer('');
                letGo();
              }}
            >
              <Icon name="check" size={18} />
              {t('interview.use_same_answer')}
            </button>
          ) : null}
        </div>
      )}
      {sections === '' ? null : (
        <p className="muted" style={smallTextStyle}>{t('interview.needed_in', { sections })}</p>
      )}
      <label style={labelStyle} htmlFor={`${fieldId}-answer`}>
        {t('interview.answer')}
      </label>
      <textarea
        id={`${fieldId}-answer`}
        ref={answerRef}
        aria-describedby={`${fieldId}-question`}
        style={controlStyle}
        rows={2}
        value={answer}
        onChange={(event) => { changeAnswer(event.target.value); }}
      />
      <div style={rowStyle}>
        <BoxDictation
          boxRef={answerRef}
          value={answer}
          onChange={changeAnswer}
          boxKey={`question:${group.question.id}:answer`}
          label={`${t('interview.answer')} ${number}`}
          tab="draft"
        />
        <button
          type="button"
          style={primaryButtonStyle}
          aria-describedby={`${fieldId}-question`}
          onClick={(event) => { if (answer.trim() !== '') moveOn(event.currentTarget); save(); }}
        >
          <Icon name="check" size={18} />
          {t('interview.save_answer')}
        </button>
        <button type="button" className="btn-quiet" style={quietButtonStyle} aria-describedby={`${fieldId}-question`} onClick={(event) => {
          moveOn(event.currentTarget);
          for (const question of group.questions) onDismiss(question.id);
          pendingAnswers.delete(key);
          setAnswer('');
          letGo();
        }}>
          {t('interview.dismiss')}
        </button>
      </div>
    </li>
  );
};

const AnsweredItem = ({ question }: { question: Question }) => {
  const t = useT();
  return (
    <li style={answeredItemStyle}>
      <p style={textStyle}>{questionWords(t, question.text)}</p>
      {question.answer ? (
        <p className="muted" style={smallTextStyle}>{t('interview.answer_of', { answer: question.answer })}</p>
      ) : null}
    </li>
  );
};

export const QuestionsPanel = ({ questions, contradictions, limit, onAnswer, onDismiss, placeOf, contradictionCoverage = 'full', onOpenParagraph, matter, showHeading = false }: QuestionsPanelProps & {
  /** The section and paragraph a contradiction stands in, in words; absent shows the finding alone. */
  placeOf?(contradiction: Contradiction): string;
  /** How much of the draft the check reads. */
  contradictionCoverage?: ContradictionCoverage;
  /** Opens Sections at that paragraph and focuses it (decision 5); absent shows the finding without the button. */
  onOpenParagraph?(sectionId: string, paragraphId: string): void;
  /** The whole draft, so a question already answered in the party sheet, the dates, the case details or an answer
   * is not asked again. Absent: every open question is shown. */
  matter?: MatterBodyV1;
  /** The Draft stage draws the panel's own h2 "Questions" inside the panel when this is true. */
  showHeading?: boolean;
}) => {
  const t = useT();
  const [showAnswered, setShowAnswered] = useState(false);
  // Reading the fold map and bumping this makes a press of More questions or Leave the rest show at once.
  const [, setFoldTick] = useState(0);
  const fold = foldOf();
  const redraw = (): void => setFoldTick((tick) => tick + 1);

  const groups = visibleOpenGroups(questions, matter);
  const open = firstGroups(groups);
  const folded = restGroups(groups);
  const answered = questions.filter((question) => question.status === 'answered');
  // The limit counts every question of the matter, answered or dismissed ones included.
  const used = questions.length;
  const left = limit ? limit.total - used : 0;
  const nearLimit = limit !== null && left <= limit.warnRemaining;
  // One question left reads differently from more than one, so the two texts are separate keys.
  const leftKey = Math.max(0, left) === 1 ? 'interview.questions_left_one' : 'interview.questions_left_many';

  return (
    <section aria-label={t('interview.questions_label')} className="questions-panel">
      {showHeading ? <h2 className="questions-panel__heading">{t('workspace.questions_heading')}</h2> : null}
      <h3 className="section-title" style={panelHeadingStyle}>
        <Icon name="list" size={18} />
        {t('interview.questions_label')}
      </h3>
      {limit ? (
        <p style={headingStyle}>
          {t('interview.questions_count', { used, total: limit.total })}
        </p>
      ) : null}
      {nearLimit ? (
        <p role="status" className="callout callout--danger" style={{ fontSize: 'var(--small-text, 13px)', margin: '0 0 8px' }}>
          {t(leftKey, { left: Math.max(0, left) })}
        </p>
      ) : null}

      {open.length === 0 && folded.length === 0 ? <p className="empty-state" style={{ margin: '8px 0 0' }}>{t('interview.no_open_questions')}</p> : null}
      <ul
        aria-label={t('interview.open_questions_label')}
        className={open.length === 0 ? undefined : 'card'}
        style={{ ...listStyle, padding: 16 }}
      >
        {open.map((group, index) => (
          <OpenQuestion key={group.question.id} group={group} number={index + 1} onAnswer={onAnswer} onDismiss={onDismiss} />
        ))}
      </ul>

      {folded.length > 0 && !fold.left ? (
        <div>
          <button
            type="button"
            className="btn-quiet"
            style={disclosureButtonStyle}
            aria-expanded={fold.moreOpen}
            onClick={() => { fold.moreOpen = !fold.moreOpen; redraw(); }}
          >
            {t('interview.more_questions', { count: folded.length })}
          </button>
          {fold.moreOpen ? (
            <>
              <ul aria-label={t('interview.more_questions_label')} className="card" style={{ ...listStyle, padding: 16 }}>
                {folded.map((group, index) => (
                  <OpenQuestion key={group.question.id} group={group} number={open.length + index + 1}
                    onAnswer={onAnswer} onDismiss={onDismiss} />
                ))}
              </ul>
              <button
                type="button"
                className="btn-quiet"
                style={quietButtonStyle}
                onClick={() => { fold.left = true; fold.moreOpen = false; redraw(); }}
              >
                {t('interview.leave_the_rest')}
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {folded.length > 0 && fold.left ? (
        <p className="muted" style={smallTextStyle} role="status">
          {t('interview.left_the_rest')}{' '}
          <button
            type="button"
            className="btn-quiet"
            style={{ ...quietButtonStyle, minHeight: 'var(--tap-min, 44px)' }}
            onClick={() => { fold.left = false; fold.moreOpen = true; redraw(); }}
          >
            {t('interview.undo_leave_rest')}
          </button>
        </p>
      ) : null}

      {answered.length > 0 ? (
        <div>
          <button
            type="button"
            className="btn-quiet"
            style={disclosureButtonStyle}
            aria-expanded={showAnswered}
            onClick={() => setShowAnswered((shown) => !shown)}
          >
            {t('interview.answered_questions')}
          </button>
          {showAnswered ? (
            <ul className="row-list" style={listStyle}>
              {answered.map((question) => (
                <AnsweredItem key={question.id} question={question} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <h3 className="section-title" style={{ ...panelHeadingStyle, marginTop: 16 }}>
        <Icon name="triangle-alert" size={18} />
        {t('interview.contradictions')}
      </h3>
      {contradictionCoverage === 'full' ? null : (
        <p className="callout callout--info" style={smallTextStyle}>
          {t(contradictionCoverage === 'none' ? 'sections.contradictions_none_read' : 'sections.contradictions_not_covered')}
        </p>
      )}
      {contradictions.length === 0 ? (
        contradictionCoverage === 'full' ? <p className="muted" style={smallTextStyle}>{t('interview.no_contradictions')}</p> : null
      ) : (
        <ul aria-label={t('interview.contradictions')} style={listStyle}>
          {contradictions.map((contradiction) => (
            <ContradictionItem
              key={contradiction.id}
              contradiction={contradiction}
              place={placeOf === undefined ? undefined : placeOf(contradiction)}
              onOpenParagraph={onOpenParagraph}
            />
          ))}
        </ul>
      )}
    </section>
  );
};
