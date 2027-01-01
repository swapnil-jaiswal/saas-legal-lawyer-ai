import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent, ReactNode } from 'react';
import type { InterviewAnswer, InterviewKey } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';
import type { DocTypeId } from '@arzi/core/doctype';
import { interviewAsksStay, interviewAsksTopic } from '@arzi/core/interviewTopics';
import { definitionFor } from '@arzi/core/buildDocument';
import { docQuestionName } from '../doctype/docTypeName';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { useDictationRevealer } from '../dictation/dictationBar';
import { useWide } from '../../ui/useWide';

// The seven topics of the plan, in plan order. The name is the interview's own wording, held as a key so it is read in
// the interface language; the topic is the contract's key, so an answer is stored against the right topic. Each topic
// also asks its real question on the wide one-topic screen (item 12).
const TOPICS = [
  { topic: 'territorial_jurisdiction', titleKey: 'interview.topic.territorial_jurisdiction', questionKey: 'stagesix_questions.question.territorial_jurisdiction' },
  { topic: 'maintainability_alternative_remedy', titleKey: 'interview.topic.maintainability_alternative_remedy', questionKey: 'stagesix_questions.question.maintainability_alternative_remedy' },
  { topic: 'delay', titleKey: 'interview.topic.delay', questionKey: 'stagesix_questions.question.delay' },
  { topic: 'earlier_proceedings', titleKey: 'interview.topic.earlier_proceedings', questionKey: 'stagesix_questions.question.earlier_proceedings' },
  { topic: 'necessary_parties', titleKey: 'interview.topic.necessary_parties', questionKey: 'stagesix_questions.question.necessary_parties' },
  { topic: 'urgency', titleKey: 'interview.topic.urgency', questionKey: 'stagesix_questions.question.urgency' },
  { topic: 'deponent_authority', titleKey: 'interview.topic.deponent_authority', questionKey: 'stagesix_questions.question.deponent_authority' },
] as const satisfies readonly { topic: InterviewKey; titleKey: string; questionKey: string }[];

type Topic = (typeof TOPICS)[number];

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  margin: '0 0 12px',
  padding: '10px 0 12px',
  border: 'none',
};
// Longer names in Hindi wrap rather than push past a narrow screen.
const legendStyle: CSSProperties = {
  padding: '0 4px',
  fontSize: '0.9375rem',
  fontWeight: 600,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 'var(--small-text, 13px)',
  fontWeight: 600,
  marginBottom: 4,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '8px 10px',
  fontSize: '1rem',
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

// The row is the target, not the box alone: a 24 px box on a row at least 32 px tall (48 px on a phone, --tap-row),
// and the label covers the row, so a thumb that lands beside the word still ticks it.
const checkRowStyle: CSSProperties = { display: 'flex', alignItems: 'stretch', gap: 8, marginTop: 8, minHeight: 'var(--tap-row, 32px)' };
const checkBoxStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };
const checkLabelStyle: CSSProperties = { ...labelStyle, display: 'flex', alignItems: 'center', minHeight: 'var(--tap-row, 24px)',
  marginBottom: 0, padding: '4px 0', cursor: 'pointer' };

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 };

const progressStyle: CSSProperties = { margin: '0 0 8px', fontSize: 'var(--small-text, 13px)' };

// Item 12: one topic per screen on a wide screen. Topic as a quiet heading, the real question at 18px semibold, the
// topic names as a short row above it and the two ways out under the answer box.
const topicRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px' };
const currentTopicButtonStyle: CSSProperties = { fontWeight: 600, borderColor: 'var(--accent)', background: 'var(--tint)' };
const wideTopicStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px', padding: 0, minWidth: 0 };
const topicHeadingStyle: CSSProperties = { margin: '0 0 6px', fontSize: '0.9375rem', fontWeight: 600, color: 'var(--ink-soft)', overflowWrap: 'anywhere' };
const questionStyle: CSSProperties = { display: 'block', margin: '0 0 10px', fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.4, overflowWrap: 'anywhere', wordBreak: 'break-word' };
const wideControlStyle: CSSProperties = { ...controlStyle, marginBottom: 8 };

const now = (): string => new Date().toISOString();

// The earlier-petition print question, one line under the answer box: Yes first (primary look), then No.
const printQuestionRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '8px 0 0', minWidth: 0 };
const printQuestionLineStyle: CSSProperties = { margin: 0, fontSize: '0.9375rem', fontWeight: 600, overflowWrap: 'anywhere' };

const TopicField = ({ title, ask, headingId, boxId, checkId, boxKey, stored, onAnswer, onNotApplicable, afterAnswer }: {
  title: string;
  /** What stands above the box: the paper's own question, else the topic again. */
  ask: string;
  headingId: string;
  boxId: string;
  checkId: string;
  boxKey: string;
  stored: InterviewAnswer | undefined;
  onAnswer(patch: Partial<Pick<InterviewAnswer, 'answer' | 'notApplicable'>>): void;
  /** When given, the checkbox is reported through it so a new mark can move on; the full form keeps its own. */
  onNotApplicable?(checked: boolean): void;
  /** A line under the answer box, used for the earlier-petition print question on the Brief step. */
  afterAnswer?: ReactNode;
}) => {
  const t = useT();
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  return (
    <fieldset style={cardStyle}>
      <legend id={headingId} tabIndex={-1} style={legendStyle}>{title}</legend>
      <label style={labelStyle} htmlFor={boxId}>
        {ask}
      </label>
      <textarea
        id={boxId}
        ref={boxRef}
        style={controlStyle}
        rows={4}
        value={stored?.answer ?? ''}
        onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onAnswer({ answer: event.target.value })}
      />
      <BoxDictation boxRef={boxRef} value={stored?.answer ?? ''} onChange={(next) => onAnswer({ answer: next })}
        boxKey={boxKey} label={title} tab="brief" />
      {afterAnswer}
      <div style={checkRowStyle}>
        <input
          id={checkId}
          type="checkbox"
          style={checkBoxStyle}
          checked={stored?.notApplicable ?? false}
          onChange={(event: ChangeEvent<HTMLInputElement>) => (onNotApplicable
            ? onNotApplicable(event.target.checked)
            : onAnswer({ notApplicable: event.target.checked }))}
        />
        <label style={checkLabelStyle} htmlFor={checkId}>
          {t('interview.not_applicable')}
        </label>
      </div>
    </fieldset>
  );
};

// Item 12: one topic on a wide screen, asked as a real question with its two ways out under the answer box.
const WideTopicAsk = ({ title, question, headingId, boxId, boxKey, stored, last, onAnswer, onLater, onNotApplicable, afterAnswer }: {
  title: string;
  question: string;
  headingId: string;
  boxId: string;
  boxKey: string;
  stored: InterviewAnswer | undefined;
  onAnswer(patch: Partial<Pick<InterviewAnswer, 'answer' | 'notApplicable'>>): void;
  /** The last topic: there is no later one to go to, as for "Next topic". */
  last: boolean;
  onLater(): void;
  onNotApplicable(): void;
  /** A line under the answer box, used for the earlier-petition print question on the Brief step. */
  afterAnswer?: ReactNode;
}) => {
  const t = useT();
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  return (
    <div style={wideTopicStyle}>
      <h3 id={headingId} tabIndex={-1} style={topicHeadingStyle}>{title}</h3>
      <label style={questionStyle} htmlFor={boxId}>{question}</label>
      <textarea
        id={boxId}
        ref={boxRef}
        style={wideControlStyle}
        rows={4}
        value={stored?.answer ?? ''}
        onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onAnswer({ answer: event.target.value })}
      />
      <BoxDictation boxRef={boxRef} value={stored?.answer ?? ''} onChange={(next) => onAnswer({ answer: next })}
        boxKey={boxKey} label={question} tab="brief" />
      {afterAnswer}
      <div style={buttonRowStyle}>
        <button type="button" onClick={onLater} disabled={last}>
          {t('stagesix_questions.answer_later')}
        </button>
        <button type="button" aria-pressed={stored?.notApplicable ?? false} onClick={onNotApplicable}>
          {t('interview.not_applicable')}
        </button>
      </div>
    </div>
  );
};

// The seven-topic interview with a full-form switch. Answers and stay choices are controlled by
// the workspace: the component only reports what the advocate typed or ticked, with the topic key.
export const Interview = ({ answers, mode, onModeChange, onAnswer, stay, onStayChange, asks, paper = 'petition',
  earlierQuestion = false, onEarlierPrint, onEarlierQuestionNo }:
InterviewProps & {
  /** The kind of paper asked about: a topic that cannot apply to it is left out unless the draft already holds it. */
  paper?: DocTypeId;
  /** A new draft with a plain no typed and no stored choice: offer to print the declaration under that answer. */
  earlierQuestion?: boolean;
  /** Yes, print it: stores caseDetails.earlierPetition = none_filed. */
  onEarlierPrint?(): void;
  /** No: stores that the question was answered No for this same typed answer, and does not ask again. */
  onEarlierQuestionNo?(): void;
}) => {
  const t = useT();
  const fieldId = useId();
  const reliefRef = useRef<HTMLTextAreaElement | null>(null);
  // The topic on screen is held by its key: a topic that joins the list (another copy brought an answer for it) must
  // not change the question under the advocate's hands.
  const [topicAt, setTopicAt] = useState<InterviewKey>(TOPICS[0].topic);
  // Whatever the draft holds is shown, so it can be read and changed: an entry is there once a topic was typed in or
  // ticked, and stays after it is emptied.
  const topics = TOPICS.filter((entry) => interviewAsksTopic(paper, entry.topic)
    || answers.some((given) => given.key === entry.topic));
  const index = Math.max(0, topics.findIndex((entry) => entry.topic === topicAt));
  const setIndex = (next: number): void => {
    const entry = topics[next];
    if (entry !== undefined) setTopicAt(entry.topic);
  };
  // Once shown, the stay boxes stay while the screen is open, so emptying one does not take it away mid-word.
  const stayHeld = useRef(false);
  if (stay.sought || stay.interimRelief !== '') stayHeld.current = true;
  const askStay = interviewAsksStay(paper) || stayHeld.current;
  const wide = useWide();
  const oneAtATime = wide && mode === 'interview';

  // Both one-at-a-time views mount only the current topic's answer box. Show switches the view to the topic that
  // holds the box; a boxKey for a topic that is not one of the seven cannot be shown, so return false.
  useDictationRevealer('interview:', (boxKey) => {
    if (boxKey === 'interview:stay:interim_relief') return true
    const match = /^interview:([a-z_]+):answer$/.exec(boxKey)
    if (match === null) return false
    const at = topics.findIndex((entry) => entry.topic === match[1])
    if (at < 0) return false
    setIndex(at)
    return true
  })

  const current = topics[index];

  // A step that takes the focused control away still keeps the keyboard in the interview. "Answer later" goes with
  // its topic, so the next question's answer box takes the focus; a Next that reaches the last topic and is drawn
  // disabled hands the focus to Previous (and a Previous at the first topic to Next), so no move drops it to the page
  // body. A button that stays usable keeps the focus it has, and the first topic is drawn without moving the focus.
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const previousRef = useRef<HTMLButtonElement | null>(null);
  const boxToFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = boxToFocus.current;
    if (id === null) return;
    boxToFocus.current = null;
    const box = document.getElementById(id);
    if (box instanceof HTMLElement) box.focus();
  }, [index, fieldId]);
  const stepNext = (): void => {
    const next = Math.min(topics.length - 1, index + 1);
    if (next === index) return;
    setIndex(next);
    if (next === topics.length - 1) previousRef.current?.focus();
  };
  const stepPrevious = (): void => {
    const next = Math.max(0, index - 1);
    if (next === index) return;
    setIndex(next);
    if (next === 0) nextRef.current?.focus();
  };

  const answerFor = (key: InterviewKey): InterviewAnswer | undefined => answers.find((a) => a.key === key);

  // A topic stays on screen when "Not applicable" is ticked or cleared if it holds a typed answer, or if it has
  // been marked not applicable before (a cleared mark keeps its entry); only a new mark on a topic with neither
  // moves on, and the move lands the focus on the new topic's heading.
  const markedBefore = useRef<Set<InterviewKey>>(new Set());
  useEffect(() => {
    for (const given of answers) if (given.notApplicable) markedBefore.current.add(given.key);
  }, [answers]);
  const alreadyAnswered = (key: InterviewKey): boolean => {
    const held = answerFor(key);
    if (held === undefined) return false;
    return held.answer.trim() !== '' || held.notApplicable === true || markedBefore.current.has(key);
  };
  const headingToFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = headingToFocus.current;
    if (id === null) return;
    headingToFocus.current = null;
    const heading = document.getElementById(id);
    if (heading instanceof HTMLElement) heading.focus();
  }, [index, fieldId]);
  const moveOnAfterNotApplicable = (key: InterviewKey, checked: boolean): void => {
    if (!checked || alreadyAnswered(key)) return;
    const at = topics.findIndex((entry) => entry.topic === key);
    const next = topics[at + 1];
    if (next === undefined) return;
    headingToFocus.current = `${fieldId}-${next.topic}-heading`;
    setTopicAt(next.topic);
  };

  const reportAnswer = (key: InterviewKey, patch: Partial<Pick<InterviewAnswer, 'answer' | 'notApplicable'>>) => {
    const existing = answerFor(key);
    onAnswer({
      key,
      answer: existing?.answer ?? '',
      notApplicable: existing?.notApplicable ?? false,
      answeredAt: now(),
      ...patch,
    });
  };

  // An application asks its own question under a topic where it has one (a condonation application asks what has held
  // up the filing, not why a petition is filed now); other papers keep the topic's question.
  const paperDefinition = definitionFor(paper);
  const paperQuestion = (topic: Topic): string | undefined => {
    if (paperDefinition === null || paperDefinition.family !== 'application') return undefined;
    const question = paperDefinition.questions?.find((one) => one.interviewKey === topic.topic);
    return question === undefined ? undefined : docQuestionName(paperDefinition.id, question, t);
  };
  const questionFor = (topic: Topic): string => asks?.[topic.topic] ?? paperQuestion(topic) ?? t(topic.questionKey);

  // The print question sits right under the earlier-proceedings answer only while the draft holds a plain no and no
  // stored choice, and not after the advocate answered No for that same answer.
  const earlierPrint = (topic: Topic): ReactNode => {
    if (topic.topic !== 'earlier_proceedings' || !earlierQuestion
      || onEarlierPrint === undefined || onEarlierQuestionNo === undefined) return undefined;
    return (
      <div style={printQuestionRowStyle} role="group" aria-label={t('parties.case.earlier_print_question')}>
        <p style={printQuestionLineStyle}>{t('parties.case.earlier_print_question')}</p>
        <button type="button" className="btn-primary" onClick={onEarlierPrint}>{t('parties.case.earlier_print_yes')}</button>
        <button type="button" onClick={onEarlierQuestionNo}>{t('parties.case.earlier_print_no')}</button>
      </div>
    );
  };

  // One topic at a time asks the same real question on the phone as on the wide screen; the full form keeps the
  // topic names it has always shown above each box.
  const renderTopic = (topic: Topic, askQuestion: boolean) => {
    const title = t(topic.titleKey);
    const stored = answerFor(topic.topic);
    const boxId = `${fieldId}-${topic.topic}`;
    const checkId = `${fieldId}-${topic.topic}-na`;
    return (
      <TopicField
        key={topic.topic}
        title={title}
        ask={askQuestion ? questionFor(topic) : asks?.[topic.topic] ?? title}
        headingId={`${fieldId}-${topic.topic}-heading`}
        boxId={boxId}
        checkId={checkId}
        boxKey={`interview:${topic.topic}:answer`}
        stored={stored}
        afterAnswer={earlierPrint(topic)}
        onAnswer={(patch) => reportAnswer(topic.topic, patch)}
        {...(askQuestion ? {
          onNotApplicable: (checked: boolean) => {
            reportAnswer(topic.topic, { notApplicable: checked });
            moveOnAfterNotApplicable(topic.topic, checked);
          },
        } : {})}
      />
    );
  };

  const goTo = (next: number): void => {
    setIndex(Math.max(0, Math.min(topics.length - 1, next)));
  };

  // Item 12, on a wide screen: one topic per screen as a real question.
  const renderWideTopic = (topic: Topic) => {
    const title = t(topic.titleKey);
    const question = questionFor(topic);
    const stored = answerFor(topic.topic);
    const boxId = `${fieldId}-${topic.topic}`;
    return (
      <WideTopicAsk
        key={topic.topic}
        title={title}
        question={question}
        headingId={`${fieldId}-${topic.topic}-heading`}
        boxId={boxId}
        boxKey={`interview:${topic.topic}:answer`}
        stored={stored}
        afterAnswer={earlierPrint(topic)}
        onAnswer={(patch) => reportAnswer(topic.topic, patch)}
        onLater={() => {
          const next = topics[index + 1];
          if (next === undefined) return;
          boxToFocus.current = `${fieldId}-${next.topic}`;
          setIndex(index + 1);
        }}
        last={index === topics.length - 1}
        onNotApplicable={() => {
          const checked = stored?.notApplicable !== true;
          reportAnswer(topic.topic, { notApplicable: checked });
          moveOnAfterNotApplicable(topic.topic, checked);
        }}
      />
    );
  };

  const stayFieldId = `${fieldId}-stay`;
  const reliefId = `${fieldId}-relief`;

  return (
    <div className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="list" size={18} />
        {t('interview.heading')}
      </h2>

      <div style={buttonRowStyle}>
        {mode === 'interview' ? (
          <button type="button" onClick={() => onModeChange('full_form')}>
            {t('interview.mode.full_form')}
          </button>
        ) : (
          <button type="button" onClick={() => onModeChange('interview')}>
            {t('interview.mode.interview')}
          </button>
        )}
      </div>

      {mode === 'interview' ? (
        topics.length === 0 ? (
          <p className="muted" style={{ margin: '12px 0 0' }}>{t('interview.no_topics')}</p>
        ) : oneAtATime ? (
          <div style={{ marginTop: 12 }}>
            <nav aria-label={t('stagesix_questions.topics_label')} style={topicRowStyle}>
              {topics.map((entry, at) => (
                <button
                  key={entry.topic}
                  type="button"
                  aria-current={at === index ? 'true' : undefined}
                  style={at === index ? currentTopicButtonStyle : undefined}
                  onClick={() => goTo(at)}
                >
                  {t(entry.titleKey)}
                </button>
              ))}
            </nav>
            {current === undefined ? null : renderWideTopic(current)}
            <div style={buttonRowStyle}>
              <button type="button" ref={previousRef} onClick={stepPrevious} disabled={index === 0}>
                {t('stagesix_questions.previous_topic')}
              </button>
              <button type="button" ref={nextRef} onClick={stepNext}
                disabled={topics.length === 0 || index === topics.length - 1}>
                {t('stagesix_questions.next_topic')}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 12 }}>
            {topics.length === 0 ? null : (
              <p className="muted" style={progressStyle}>
                {t('interview.topic_of', { current: index + 1, total: topics.length })}
              </p>
            )}
            {current === undefined ? null : renderTopic(current, true)}
            <div style={buttonRowStyle}>
              <button type="button" ref={previousRef} onClick={stepPrevious} disabled={index === 0}>
                {t('interview.previous')}
              </button>
              <button
                type="button"
                ref={nextRef}
                onClick={stepNext}
                disabled={topics.length === 0 || index === topics.length - 1}
              >
                {t('interview.next')}
              </button>
            </div>
          </div>
        )
      ) : (
        <div style={{ marginTop: 12 }}>
          {topics.length === 0
            ? <p className="muted" style={{ margin: 0 }}>{t('interview.no_topics')}</p>
            : topics.map((entry) => renderTopic(entry, false))}
        </div>
      )}

      {askStay ? (
        <fieldset style={cardStyle}>
          <legend style={legendStyle}>{t('interview.stay')}</legend>
          <div style={checkRowStyle}>
            <input
              id={stayFieldId}
              type="checkbox"
              style={checkBoxStyle}
              checked={stay.sought}
              onChange={(event: ChangeEvent<HTMLInputElement>) => onStayChange({ sought: event.target.checked, interimRelief: stay.interimRelief })}
            />
            <label style={checkLabelStyle} htmlFor={stayFieldId}>
              {t('interview.stay_sought')}
            </label>
          </div>
          <div style={{ marginTop: 8 }}>
            <label style={labelStyle} htmlFor={reliefId}>
              {t('interview.interim_relief')}
            </label>
            <textarea
              id={reliefId}
              ref={reliefRef}
              style={controlStyle}
              rows={3}
              value={stay.interimRelief}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onStayChange({ sought: stay.sought, interimRelief: event.target.value })}
            />
            <BoxDictation boxRef={reliefRef} value={stay.interimRelief}
              onChange={(next) => onStayChange({ sought: stay.sought, interimRelief: next })}
              boxKey="interview:stay:interim_relief"
              label={t('interview.interim_relief')} tab="brief" />
          </div>
        </fieldset>
      ) : null}
    </div>
  );
};
