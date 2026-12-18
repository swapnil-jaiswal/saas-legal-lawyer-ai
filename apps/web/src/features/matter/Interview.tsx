import { useId, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import type { InterviewAnswer, InterviewKey } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';

// The seven topics of the plan, in plan order. The name is the interview's own wording, held as a key so it is read in
// the interface language; the topic is the contract's key, so an answer is stored against the right topic.
const TOPICS = [
  { topic: 'territorial_jurisdiction', titleKey: 'interview.topic.territorial_jurisdiction' },
  { topic: 'maintainability_alternative_remedy', titleKey: 'interview.topic.maintainability_alternative_remedy' },
  { topic: 'delay', titleKey: 'interview.topic.delay' },
  { topic: 'earlier_proceedings', titleKey: 'interview.topic.earlier_proceedings' },
  { topic: 'necessary_parties', titleKey: 'interview.topic.necessary_parties' },
  { topic: 'urgency', titleKey: 'interview.topic.urgency' },
  { topic: 'deponent_authority', titleKey: 'interview.topic.deponent_authority' },
] as const satisfies readonly { topic: InterviewKey; titleKey: string }[];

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
  fontSize: 15,
  fontWeight: 600,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 13,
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
  fontSize: 16,
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

// The row is the target, not the box alone: a 24 px box on a row at least 32 px tall, and the label covers the row, so
// a thumb that lands beside the word still ticks it.
const checkRowStyle: CSSProperties = { display: 'flex', alignItems: 'stretch', gap: 8, marginTop: 8, minHeight: 32 };
const checkBoxStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };
const checkLabelStyle: CSSProperties = { ...labelStyle, display: 'flex', alignItems: 'center', minHeight: 24,
  marginBottom: 0, padding: '4px 0', cursor: 'pointer' };

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 };

const progressStyle: CSSProperties = { margin: '0 0 8px', fontSize: 13 };

const now = (): string => new Date().toISOString();

const TopicField = ({ title, boxId, checkId, boxKey, stored, onAnswer }: {
  title: string;
  boxId: string;
  checkId: string;
  boxKey: string;
  stored: InterviewAnswer | undefined;
  onAnswer(patch: Partial<Pick<InterviewAnswer, 'answer' | 'notApplicable'>>): void;
}) => {
  const t = useT();
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  return (
    <fieldset style={cardStyle}>
      <legend style={legendStyle}>{title}</legend>
      <label style={labelStyle} htmlFor={boxId}>
        {title}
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
        boxKey={boxKey} label={title} />
      <div style={checkRowStyle}>
        <input
          id={checkId}
          type="checkbox"
          style={checkBoxStyle}
          checked={stored?.notApplicable ?? false}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onAnswer({ notApplicable: event.target.checked })}
        />
        <label style={checkLabelStyle} htmlFor={checkId}>
          {t('interview.not_applicable')}
        </label>
      </div>
    </fieldset>
  );
};

// The seven-topic interview with a full-form switch. Answers and stay choices are controlled by
// the workspace: the component only reports what the advocate typed or ticked, with the topic key.
export const Interview = ({ answers, mode, onModeChange, onAnswer, stay, onStayChange }: InterviewProps) => {
  const t = useT();
  const fieldId = useId();
  const reliefRef = useRef<HTMLTextAreaElement | null>(null);
  const [index, setIndex] = useState(0);

  const current = TOPICS[index] ?? TOPICS[0];

  const answerFor = (key: InterviewKey): InterviewAnswer | undefined => answers.find((a) => a.key === key);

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

  const renderTopic = (topic: Topic) => {
    const title = t(topic.titleKey);
    const stored = answerFor(topic.topic);
    const boxId = `${fieldId}-${topic.topic}`;
    const checkId = `${fieldId}-${topic.topic}-na`;
    return (
      <TopicField
        key={topic.topic}
        title={title}
        boxId={boxId}
        checkId={checkId}
        boxKey={`interview:${topic.topic}:answer`}
        stored={stored}
        onAnswer={(patch) => reportAnswer(topic.topic, patch)}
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
        <div style={{ marginTop: 12 }}>
          <p className="muted" style={progressStyle}>
            {t('interview.topic_of', { current: index + 1, total: TOPICS.length })}
          </p>
          {renderTopic(current)}
          <div style={buttonRowStyle}>
            <button type="button" onClick={() => setIndex((n) => Math.max(0, n - 1))} disabled={index === 0}>
              {t('interview.previous')}
            </button>
            <button
              type="button"
              onClick={() => setIndex((n) => Math.min(TOPICS.length - 1, n + 1))}
              disabled={index === TOPICS.length - 1}
            >
              {t('interview.next')}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>{TOPICS.map(renderTopic)}</div>
      )}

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
            label={t('interview.interim_relief')} />
        </div>
      </fieldset>
    </div>
  );
};
