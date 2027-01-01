import type { ContradictionCoverage } from '../sections/SectionsScreen';
import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Contradiction, MatterBodyV1, Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { contradictionIn } from '../../i18n/contradictions';
import { useT, useUiLang } from '../../i18n/language';
import { indiaDateText } from '../../i18n/indiaDate';
import type { T } from '../../contractNext';
import { answeredPlaceName, firstGroups, foldedBySection, restGroups, sectionName, visibleOpenGroups } from './questionGroups';
import type { QuestionGroup } from './questionGroups';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import type { UnsavedEdits } from '../../app/unsavedEdits';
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
// The question about a dated blank kept for the advocate (grounding.ts), in the words of sections.dated_blank_typed_*.
// The typed date stays exactly as written; only the sentence around it is read in the screen's language.
const DATED_BLANK_CHEQUE = /^You entered (.+) as the date on the cheque\. If this blank means that cheque, write it in\.$/;
const DATED_BLANK_MEMO = /^You entered (.+) as the date on the return memo\. If this blank means that return memo, write it in\.$/;

const questionWords = (t: T, text: string): string => {
  const one = DOUBTFUL_ONE.exec(text);
  if (one !== null) return t('sections.doubtful_amount_one', { figure: one[1] ?? '' });
  const many = DOUBTFUL_MANY.exec(text);
  if (many !== null) return t('sections.doubtful_amount_many', { figures: many[1] ?? '' });
  const dated = EXTRACTED_DATE.exec(text);
  if (dated !== null) return t('sections.extracted_entry_date', { event: dated[1] ?? '', date: dated[2] ?? '' });
  const blankCheque = DATED_BLANK_CHEQUE.exec(text);
  if (blankCheque !== null) return t('sections.dated_blank_typed_cheque', { date: blankCheque[1] ?? '' });
  const blankMemo = DATED_BLANK_MEMO.exec(text);
  if (blankMemo !== null) return t('sections.dated_blank_typed_return_memo', { date: blankMemo[1] ?? '' });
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
  fontSize: '1rem',
  overflowWrap: 'anywhere',
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: '0.875rem',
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
  fontSize: '0.9375rem',
};

const quietButtonStyle: CSSProperties = {
  ...primaryButtonStyle,
  cursor: 'pointer',
};

const headingStyle: CSSProperties = { fontSize: '0.9375rem', fontWeight: 600, margin: '0 0 6px' };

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

// How each box on screen empties itself, by its pending key, so Save, Discard and Dismiss empty the box through one
// shared function.
const boxClearers = new Map<string, () => void>();

// The one thing Save, Discard and Dismiss do to a question's typed words: the pending answer goes, the box empties
// and the unsaved-edits entry leaves the workspace's guard. Dismiss all in this section uses it only on the questions
// it dismisses.
const clearTyped = (ids: readonly string[], edits: UnsavedEdits | null): void => {
  for (const id of ids) {
    const key = pendingKey(id);
    pendingAnswers.delete(key);
    boxClearers.get(key)?.();
    edits?.report(`question:${id}`, null);
  }
};

// The typed words a question holds that are not saved yet; spaces alone are no words at all.
const typedWords = (questionId: string): string => (pendingAnswers.get(pendingKey(questionId)) ?? '').trim();

// The folded questions stay remembered while the paper is open: whether "More questions" was opened, and whether the
// advocate pressed Leave the rest. Kept in the browser only, keyed by the open draft; nothing stored is changed.
const folds = new Map<string, { moreOpen: boolean; left: boolean; sections: Record<string, boolean>;
  dismissedOpen: boolean }>();
const foldOf = (): { moreOpen: boolean; left: boolean; sections: Record<string, boolean>; dismissedOpen: boolean } => {
  const scope = draftScope();
  let state = folds.get(scope);
  if (state === undefined) {
    state = { moreOpen: false, left: false, sections: {}, dismissedOpen: false };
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
  focusInitially = false,
  revealNonce = 0,
  docType,
  onAnswer,
  onDismiss,
}: {
  docType: string | undefined;
  group: QuestionGroup;
  /** The question's place in the open list, for the Dictate button's name. */
  number: number;
  /** True when a link led to this question inside a folded group: it takes the focus once shown. */
  focusInitially?: boolean;
  /** A new number focuses the question again when a link leads to it a second time. */
  revealNonce?: number;
  onAnswer(id: string, answer: string): void;
  onDismiss(id: string): void;
}) => {
  const t = useT();
  const lang = useUiLang();
  const edits = useContext(UnsavedEditsContext);
  const fieldId = useId();
  const key = pendingKey(group.question.id);
  const itemRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (focusInitially && itemRef.current !== null) itemRef.current.focus();
  }, [focusInitially, revealNonce]);
  const answeredBy = group.answeredBy;
  const answeredDay = answeredBy === null ? null
    : indiaDateText(Date.parse(answeredBy.answeredAt ?? answeredBy.createdAt), lang);
  const answerRef = useRef<HTMLTextAreaElement | null>(null);
  const [answer, setAnswer] = useState(() => pendingAnswers.get(key) ?? '');
  // The box empties through the one shared function when its question is saved, discarded or dismissed, by itself or by
  // Dismiss all in its section when it is dismissed with the rest.
  const clearBox = useCallback((): void => setAnswer(''), []);
  useEffect(() => {
    boxClearers.set(key, clearBox);
    return () => { if (boxClearers.get(key) === clearBox) boxClearers.delete(key); };
  }, [key, clearBox]);
  // Typed and dictated words alike stay in the browser while the advocate visits another tab.
  const changeAnswer = (value: string): void => {
    setAnswer(value);
    if (value === '') pendingAnswers.delete(key);
    else pendingAnswers.set(key, value);
  };
  const sections = group.sectionIds.map((sectionId) => sectionName(t, sectionId, docType)).join(', ');

  const groupIds = (): string[] => group.questions.map((question) => question.id);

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
    clearTyped(groupIds(), edits);
    return true;
  };
  // Discard changes empties the box only: the question stays open, unlike Dismiss.
  const discard = (): void => {
    clearTyped([group.question.id], edits);
  };
  // An unfinished answer is reported to the workspace's guard (decision 6.6), so a change of stage, Close, a switch
  // of draft or closing the tab asks first; answering, dismissing or emptying the box reports it no longer.
  useReportUnsaved(`question:${group.question.id}`, answer.trim() === '' ? null : { save, discard });

  return (
    <li ref={itemRef} tabIndex={focusInitially ? -1 : undefined} style={cardStyle}>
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
                clearTyped(groupIds(), edits);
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
          clearTyped(groupIds(), edits);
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

// One Dismiss all in this section: the section's title and key, every question id of the groups it dismissed (for
// Undo to bring back), and every question id of the groups it left open because they hold typed words that are not
// saved.
interface SectionDismiss {
  section: string;
  sectionKey: string;
  ids: string[];
  heldIds: string[];
}

export const QuestionsPanel = ({ questions, contradictions, limit, onAnswer, onDismiss, onRestore, revealQuestionId, revealQuestionNonce = 0, placeOf, contradictionCoverage = 'full', onOpenParagraph, matter, showHeading = false }: QuestionsPanelProps & {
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
  /** Puts a dismissed question back as open, so the Undo after Dismiss all brings back exactly those. */
  onRestore?(id: string): void;
  /** A question a link leads to: its folded section opens and the question takes the focus. */
  revealQuestionId?: string;
  /** Changes when a link leads to the same question again, so it takes the focus once more. */
  revealQuestionNonce?: number;
}) => {
  const t = useT();
  const edits = useContext(UnsavedEditsContext);
  const [showAnswered, setShowAnswered] = useState(false);
  // A section a link opened stays open until the advocate closes it; a new link opens it again.
  const [closedReveal, setClosedReveal] = useState<string | null>(null);
  const revealKey = revealQuestionId === undefined ? null : `${revealQuestionId}:${revealQuestionNonce}`;
  // Reading the fold map and bumping this makes a press of a section or Dismissed show at once.
  const [, setFoldTick] = useState(0);
  const fold = foldOf();
  const redraw = (): void => setFoldTick((tick) => tick + 1);
  // The last Dismiss all, kept to offer its Undo: the section, exactly the ids it dismissed and how many stayed open.
  const [undo, setUndo] = useState<SectionDismiss | null>(null);
  // A button that leaves the page (Dismiss all, Undo) hands the keyboard on once the next view is drawn.
  const [focusAfter, setFocusAfter] = useState<{ target: string; tick: number } | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const undoRef = useRef<HTMLButtonElement | null>(null);
  const sectionButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const focusOn = (target: string): void => {
    setFocusAfter((held) => ({ target, tick: (held?.tick ?? 0) + 1 }));
  };
  useEffect(() => {
    if (focusAfter === null) return;
    const el = focusAfter.target === 'undo' ? undoRef.current
      : sectionButtons.current.get(focusAfter.target) ?? headingRef.current;
    if (el === null) return;
    // A button is already in the tab order: taking focus must not take it out.
    if (!(el instanceof HTMLButtonElement)) el.tabIndex = -1;
    el.focus();
  }, [focusAfter]);

  const groups = visibleOpenGroups(questions, matter);
  const docType = matter?.docTypeId ?? undefined;
  const open = firstGroups(groups);
  const folded = restGroups(groups);
  const sections = foldedBySection(folded);
  // Folded questions are numbered on from the open list, so every Dictate target has its own number.
  const foldedNumbers = new Map<string, number>();
  let nextNumber = open.length;
  for (const section of sections) {
    for (const group of section.groups) {
      nextNumber += 1;
      foldedNumbers.set(group.key, nextNumber);
    }
  }
  const totalOpen = groups.length;
  const neededCount = open.length;
  const answered = questions.filter((question) => question.status === 'answered');
  const dismissed = questions.filter((question) => question.status === 'dismissed');
  const headKey = neededCount === 0 ? 'interview.questions_head_optional' : 'interview.questions_head_needed';
  const headText = neededCount === 0 ? t(headKey, { count: totalOpen })
    : t(headKey, { count: totalOpen, needed: neededCount, optional: totalOpen - neededCount });
  const sectionLabel = (sectionId: string | null, count: number): string => sectionId === null
    ? t('interview.other_section_questions', { count })
    : t('interview.section_questions', { section: sectionName(t, sectionId, docType), count });
  // The limit counts every question of the matter, answered or dismissed ones included.
  const used = questions.length;
  const left = limit ? limit.total - used : 0;
  const nearLimit = limit !== null && left <= limit.warnRemaining;
  // One question left reads differently from more than one, so the two texts are separate keys.
  const leftKey = Math.max(0, left) === 1 ? 'interview.questions_left_one' : 'interview.questions_left_many';

  // One press of Dismiss all in this section asks nothing: every question that holds no typed, unsaved words is
  // dismissed (its pending words, if only spaces, cleared through the same shared function as Dismiss), the rest stay
  // open with their words, the note says how many of each, and the Undo offered brings back exactly those dismissed.
  // A section with questions left open stays open, so the words kept are on screen.
  const dismissSection = (target: SectionDismiss): void => {
    // A press that dismisses nothing changes nothing: the note and Undo of an earlier press stay.
    if (target.ids.length === 0) return;
    for (const id of target.ids) onDismiss(id);
    clearTyped(target.ids, edits);
    setUndo(target);
    if (target.heldIds.length === 0) fold.sections[target.sectionKey] = false;
    focusOn('undo');
    redraw();
  };

  // Questions that stayed open for their words, counted as records, for as long as they still hold words.
  const heldWords = undo === null ? 0 : groups.reduce((n, group) => n + (group.questions.some((question) =>
    undo.heldIds.includes(question.id)) && group.questions.some((question) => typedWords(question.id) !== '')
    ? group.questions.length : 0), 0);

  return (
    <section aria-label={t('interview.questions_label')} className="questions-panel">
      {showHeading ? <h2 className="questions-panel__heading">{t('workspace.questions_heading')}</h2> : null}
      <h3 ref={headingRef} className="section-title" style={panelHeadingStyle}>
        <Icon name="list" size={18} />
        {headText}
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
          <OpenQuestion key={group.question.id} group={group} number={index + 1}
            focusInitially={group.questions.some((question) => question.id === revealQuestionId)}
            revealNonce={revealQuestionNonce}
            docType={docType} onAnswer={onAnswer} onDismiss={onDismiss} />
        ))}
      </ul>

      {sections.map((section) => {
        const sectionLabelText = section.sectionId === null ? t('interview.other_section_label')
          : sectionName(t, section.sectionId, docType);
        const sectionKey = section.sectionId ?? '';
        const leadsHere = revealKey !== null && closedReveal !== revealKey
          && section.groups.some((group) => group.questions.some((question) => question.id === revealQuestionId));
        // A link opens the section for good: answering or dismissing the revealed question must not fold the rest away.
        if (leadsHere) fold.sections[sectionKey] = true;
        const isOpen = leadsHere || fold.sections[sectionKey] === true;
        const ids = section.groups.flatMap((group) => group.questions.map((question) => question.id));
        return (
          <div key={sectionKey}>
            <button
              type="button"
              ref={(el) => { sectionButtons.current.set(`section:${sectionKey}`, el); }}
              className="btn-quiet"
              style={disclosureButtonStyle}
              aria-expanded={isOpen}
              onClick={() => {
                fold.sections[sectionKey] = !isOpen;
                if (leadsHere && revealKey !== null) setClosedReveal(revealKey);
                redraw();
              }}
            >
              {sectionLabel(section.sectionId, section.groups.length)}
            </button>
            {isOpen ? (
              <>
                <ul aria-label={sectionLabelText} className="card" style={{ ...listStyle, padding: 16 }}>
                  {section.groups.map((group) => (
                    <OpenQuestion key={group.question.id} group={group} number={foldedNumbers.get(group.key) ?? 1}
                      focusInitially={leadsHere && group.questions.some((question) => question.id === revealQuestionId)}
                      revealNonce={revealQuestionNonce}
                      docType={docType} onAnswer={onAnswer} onDismiss={onDismiss} />
                  ))}
                </ul>
                <button
                  type="button"
                  className="btn-quiet"
                  style={quietButtonStyle}
                  onClick={() => {
                    // A question is a group of same-text questions with one box, so a group holding typed words stays
                    // open whole and the rest are dismissed whole.
                    const kept = section.groups.filter((group) =>
                      group.questions.some((question) => typedWords(question.id) !== ''));
                    const keptIds = new Set(kept.flatMap((group) => group.questions.map((question) => question.id)));
                    dismissSection({
                      section: sectionLabelText,
                      sectionKey,
                      ids: ids.filter((id) => !keptIds.has(id)),
                      heldIds: [...keptIds],
                    });
                  }}
                >
                  {t('interview.dismiss_all_in_section')}
                </button>
              </>
            ) : null}
          </div>
        );
      })}

      {undo === null ? null : (
        <p className="muted" style={smallTextStyle} role="status">
          {t(heldWords === 0 ? 'interview.dismissed_section_note'
            : heldWords === 1 ? 'interview.dismissed_section_note_one_held'
              : 'interview.dismissed_section_note_many_held',
          { count: undo.ids.length, section: undo.section, held: heldWords })}
          {' '}
          <button
            type="button"
            ref={undoRef}
            className="btn-quiet"
            style={quietButtonStyle}
            onClick={() => {
              for (const id of undo.ids) onRestore?.(id);
              const sectionKey = undo.sectionKey;
              setUndo(null);
              focusOn(`section:${sectionKey}`);
            }}
          >
            {t('interview.undo_dismiss_section')}
          </button>
        </p>
      )}

      {dismissed.length > 0 ? (
        <div>
          <button
            type="button"
            className="btn-quiet"
            style={disclosureButtonStyle}
            aria-expanded={fold.dismissedOpen}
            onClick={() => { fold.dismissedOpen = !fold.dismissedOpen; redraw(); }}
          >
            {t('interview.dismissed_questions', { count: dismissed.length })}
          </button>
          {fold.dismissedOpen ? (
            <ul aria-label={t('interview.dismissed_questions_label')} className="row-list" style={listStyle}>
              {dismissed.map((question) => (
                <AnsweredItem key={question.id} question={question} />
              ))}
            </ul>
          ) : null}
        </div>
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
