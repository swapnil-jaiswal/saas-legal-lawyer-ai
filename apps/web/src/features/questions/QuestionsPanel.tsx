import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
};

const textStyle: CSSProperties = { margin: '0 0 8px', overflowWrap: 'anywhere', wordBreak: 'break-word' };

const smallTextStyle: CSSProperties = { fontSize: 13, color: '#666', margin: '0 0 8px' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
  overflowWrap: 'anywhere',
};

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4 };

const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 };

const primaryButtonStyle: CSSProperties = { ...controlStyle, width: 'auto', padding: '6px 10px', fontSize: 15 };

const quietButtonStyle: CSSProperties = {
  ...primaryButtonStyle,
  background: 'none',
  textDecoration: 'underline',
  cursor: 'pointer',
};

const headingStyle: CSSProperties = { fontSize: 15, fontWeight: 600, margin: '0 0 6px' };

const disclosureButtonStyle: CSSProperties = {
  ...primaryButtonStyle,
  width: 'auto',
  background: 'none',
  border: 'none',
  padding: '6px 0',
  fontWeight: 600,
  textAlign: 'left',
  textDecoration: 'underline',
};

// One open question: its text, a box for the answer and the two actions. The answer text is the
// only state the panel keeps; the workspace decides what an answer or a dismissal does.
const OpenQuestion = ({
  question,
  onAnswer,
  onDismiss,
}: {
  question: Question;
  onAnswer(id: string, answer: string): void;
  onDismiss(id: string): void;
}) => {
  const fieldId = useId();
  const [answer, setAnswer] = useState('');

  return (
    <li style={cardStyle}>
      <p style={textStyle}>{question.text}</p>
      <label style={labelStyle} htmlFor={`${fieldId}-answer`}>
        Answer
      </label>
      <textarea
        id={`${fieldId}-answer`}
        style={controlStyle}
        rows={2}
        value={answer}
        onChange={(event) => setAnswer(event.target.value)}
      />
      <div style={rowStyle}>
        <button
          type="button"
          style={primaryButtonStyle}
          onClick={() => {
            const text = answer.trim();
            if (text === '') return;
            onAnswer(question.id, text);
            setAnswer('');
          }}
        >
          Save answer
        </button>
        <button type="button" style={quietButtonStyle} onClick={() => onDismiss(question.id)}>
          Dismiss
        </button>
      </div>
    </li>
  );
};

const AnsweredItem = ({ question }: { question: Question }) => (
  <li style={cardStyle}>
    <p style={textStyle}>{question.text}</p>
    {question.answer ? <p style={smallTextStyle}>Answer: {question.answer}</p> : null}
  </li>
);

export const QuestionsPanel = ({ questions, contradictions, limit, onAnswer, onDismiss }: QuestionsPanelProps) => {
  const [showAnswered, setShowAnswered] = useState(false);

  const open = questions.filter((question) => question.status === 'open');
  const answered = questions.filter((question) => question.status === 'answered');
  // The limit counts every question of the matter, answered or dismissed ones included.
  const used = questions.length;
  const left = limit ? limit.total - used : 0;
  const nearLimit = limit !== null && left <= limit.warnRemaining;

  return (
    <section aria-label="Questions">
      {limit ? (
        <p style={headingStyle}>
          Questions: {used} of {limit.total}
        </p>
      ) : null}
      {nearLimit ? (
        <p role="status" style={{ ...smallTextStyle, color: '#a33' }}>
          {`${Math.max(0, left)} ${Math.max(0, left) === 1 ? 'question' : 'questions'} left before the limit`}
        </p>
      ) : null}

      {open.length === 0 ? <p style={smallTextStyle}>No open questions</p> : null}
      <ul aria-label="Open questions" style={listStyle}>
        {open.map((question) => (
          <OpenQuestion key={question.id} question={question} onAnswer={onAnswer} onDismiss={onDismiss} />
        ))}
      </ul>

      {answered.length > 0 ? (
        <div>
          <button
            type="button"
            style={disclosureButtonStyle}
            aria-expanded={showAnswered}
            onClick={() => setShowAnswered((shown) => !shown)}
          >
            Answered questions
          </button>
          {showAnswered ? (
            <ul style={listStyle}>
              {answered.map((question) => (
                <AnsweredItem key={question.id} question={question} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <h3 style={{ ...headingStyle, marginTop: 16 }}>Contradictions</h3>
      {contradictions.length === 0 ? (
        <p style={smallTextStyle}>No contradictions found</p>
      ) : (
        <ul aria-label="Contradictions" style={listStyle}>
          {contradictions.map((contradiction) => (
            <li key={contradiction.id} style={cardStyle}>
              <p style={{ ...textStyle, marginBottom: 0 }}>{contradiction.message}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
