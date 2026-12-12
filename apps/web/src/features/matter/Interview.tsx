import { useId, useState } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import type { InterviewAnswer, InterviewKey } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';

// The seven topics of the plan, in plan order. The title is the interview's own wording; the
// topic is the contract's key, so an answer is stored against the right topic.
const TOPICS = [
  { topic: 'territorial_jurisdiction', title: 'Territorial jurisdiction' },
  { topic: 'maintainability_alternative_remedy', title: 'Maintainability and alternative remedy' },
  { topic: 'delay', title: 'Delay' },
  { topic: 'earlier_proceedings', title: 'Earlier proceedings' },
  { topic: 'necessary_parties', title: 'Necessary parties' },
  { topic: 'urgency', title: 'Urgency' },
  { topic: 'deponent_authority', title: "Deponent's authority" },
] as const satisfies readonly { topic: InterviewKey; title: string }[];

type Topic = (typeof TOPICS)[number];

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  margin: '0 0 12px',
  padding: '10px 12px 12px',
  border: '1px solid #d6d2cb',
  borderRadius: 8,
  background: '#fff',
};

const legendStyle: CSSProperties = { padding: '0 4px', fontSize: 15, fontWeight: 600 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 };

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

const checkRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 };

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 };

const progressStyle: CSSProperties = { margin: '0 0 8px', fontSize: 13, color: '#555' };

const now = (): string => new Date().toISOString();

// The seven-topic interview with a full-form switch. Answers and stay choices are controlled by
// the workspace: the component only reports what the advocate typed or ticked, with the topic key.
export const Interview = ({ answers, mode, onModeChange, onAnswer, stay, onStayChange }: InterviewProps) => {
  const fieldId = useId();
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
    const stored = answerFor(topic.topic);
    const boxId = `${fieldId}-${topic.topic}`;
    const checkId = `${fieldId}-${topic.topic}-na`;
    return (
      <fieldset key={topic.topic} style={cardStyle}>
        <legend style={legendStyle}>{topic.title}</legend>
        <label style={labelStyle} htmlFor={boxId}>
          {topic.title}
        </label>
        <textarea
          id={boxId}
          style={controlStyle}
          rows={4}
          value={stored?.answer ?? ''}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => reportAnswer(topic.topic, { answer: event.target.value })}
        />
        <div style={checkRowStyle}>
          <input
            id={checkId}
            type="checkbox"
            checked={stored?.notApplicable ?? false}
            onChange={(event: ChangeEvent<HTMLInputElement>) => reportAnswer(topic.topic, { notApplicable: event.target.checked })}
          />
          <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={checkId}>
            Not applicable
          </label>
        </div>
      </fieldset>
    );
  };

  const stayFieldId = `${fieldId}-stay`;
  const reliefId = `${fieldId}-relief`;

  return (
    <div style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
      <h2>The interview</h2>

      <div style={buttonRowStyle}>
        {mode === 'interview' ? (
          <button type="button" onClick={() => onModeChange('full_form')}>
            Show full form
          </button>
        ) : (
          <button type="button" onClick={() => onModeChange('interview')}>
            Show interview
          </button>
        )}
      </div>

      {mode === 'interview' ? (
        <div style={{ marginTop: 12 }}>
          <p style={progressStyle}>
            Topic {index + 1} of {TOPICS.length}
          </p>
          {renderTopic(current)}
          <div style={buttonRowStyle}>
            <button type="button" onClick={() => setIndex((n) => Math.max(0, n - 1))} disabled={index === 0}>
              Previous
            </button>
            <button
              type="button"
              onClick={() => setIndex((n) => Math.min(TOPICS.length - 1, n + 1))}
              disabled={index === TOPICS.length - 1}
            >
              Next
            </button>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>{TOPICS.map(renderTopic)}</div>
      )}

      <fieldset style={cardStyle}>
        <legend style={legendStyle}>Stay</legend>
        <div style={checkRowStyle}>
          <input
            id={stayFieldId}
            type="checkbox"
            checked={stay.sought}
            onChange={(event: ChangeEvent<HTMLInputElement>) => onStayChange({ sought: event.target.checked, interimRelief: stay.interimRelief })}
          />
          <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={stayFieldId}>
            Stay sought
          </label>
        </div>
        <div style={{ marginTop: 8 }}>
          <label style={labelStyle} htmlFor={reliefId}>
            Interim relief
          </label>
          <textarea
            id={reliefId}
            style={controlStyle}
            rows={3}
            value={stay.interimRelief}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onStayChange({ sought: stay.sought, interimRelief: event.target.value })}
          />
        </div>
      </fieldset>
    </div>
  );
};
