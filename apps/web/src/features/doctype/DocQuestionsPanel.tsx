// The questions one document type asks on the "Questions about the case" step. A yes/no question is two radio
// options; any other question is a text box. The questions that reuse a version 1 interview topic (interviewKey) are
// asked by the interview itself and are not repeated here. Answers and their saving belong to the workspace.
import { useId, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import type { DocQuestion, DocTypeDefinition } from '@arzi/core/doctype';
import type { DocAnswerHint } from '@arzi/core/doctypeAnswerHints';
import { CIVIL_COURTS, formatSuitCourtAnswer, parseSuitCourtAnswer, plainSuitCourtName } from '@arzi/core/civilCourts';
import { questionRequired, docAnswerOf, docQuestionAnswerOf, questionAskedOf } from '@arzi/core/docAnswers';
import { hasVisibleText } from '@arzi/core/visibleText';
import { useT, useUiLang } from '../../i18n/language';
import { docQuestionName } from './docTypeName';

export interface DocQuestionsPanelProps {
  /** False for a draft written before some questions had to be answered. */
  newDraft?: boolean;
  definition: DocTypeDefinition;
  answers: Readonly<Record<string, string | boolean>>;
  // An undefined value takes the answer back to "not answered": the key is removed, as an untouched question has none.
  onChange(key: string, value: string | boolean | undefined): void;
  // Answers the draft already holds (doctypeAnswerHints.ts): a held one fills an unanswered box and is marked as
  // coming from the facts; a likely one is only offered and never taken by itself. A stored answer always wins.
  hints?: readonly DocAnswerHint[];
}

const panelStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 16,
  marginTop: 12,
};

const fieldStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none', minWidth: 0 };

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

const radioRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 4 };

const radioLabelStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 'var(--tap-min, 44px)',
  fontSize: '1rem',
  cursor: 'pointer',
};

const radioStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };

// A quiet text button: its words carry the line, beside the answered yes/no question only.
const clearButtonStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 'var(--tap-min, 44px)',
  margin: '2px 0 0',
  padding: 0,
  background: 'none',
  border: 'none',
  color: 'var(--accent)',
  textDecoration: 'underline',
  cursor: 'pointer',
  fontSize: '0.875rem',
  overflowWrap: 'anywhere',
};

const isYesNo = (question: DocQuestion): boolean => question.kind === 'yes_no';
const isCourt = (question: DocQuestion): boolean => question.kind === 'court';
const hasStoredAnswerText = (question: DocQuestion,
  answers: Readonly<Record<string, string | boolean>>): boolean => {
  const value = docAnswerOf(answers, question.key);
  return typeof value === 'boolean' || (typeof value === 'string' && hasVisibleText(value));
};
const guidanceStyle: CSSProperties = { margin: '6px 0 0', fontSize: '0.875rem' };
const requiredStyle: CSSProperties = { margin: '0 0 4px', fontSize: '0.8125rem', fontWeight: 600 };

const fromFactsStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)' };
const offerStyle: CSSProperties = { margin: '6px 0 0' };
const offerButtonStyle: CSSProperties = { ...clearButtonStyle, margin: 0 };

export const DocQuestionsPanel = ({ definition, answers, onChange, hints = [], newDraft = true }: DocQuestionsPanelProps) => {
  const needed = (question: DocQuestion): boolean => questionRequired(question, newDraft ? { paperLayout: 2 } : {});
  const t = useT();
  const lang = useUiLang();
  const prefix = useId();
  // The first choice (Yes) of each question, so clearing an answer puts the focus there.
  const firstChoices = useRef(new Map<string, HTMLInputElement>());
  // Questions whose court choice is the free typed line before any text is saved for them.
  const [otherCourts, setOtherCourts] = useState<ReadonlySet<string>>(new Set());
  const questions = definition.questions.filter((question) => question.interviewKey === null
    && questionAskedOf(question, answers, newDraft)
    && (question.hidden !== true
      || (question.showStored === true && hasStoredAnswerText(question, answers)))
    && (question.showWhen === undefined || answers[question.showWhen.question] === question.showWhen.answer));
  if (questions.length === 0) return null;

  const guidanceText = (_docTypeId: string, question: DocQuestion): string | null => {
    if (question.guidance === undefined || question.guidance.trim() === '') return null
    const key = `doctype.guidance.${definition.id}.${question.key}`
    const word = t(key)
    return word === key ? question.guidance : word
  }

  return (
    <section className="card" style={panelStyle} aria-labelledby={`${prefix}-heading`}>
      <h2 id={`${prefix}-heading`} className="section-title" style={{ fontSize: '1rem', margin: '0 0 12px' }}>
        {t('doctype.questions_heading')}
      </h2>
      {questions.map((question) => {
        const label = docQuestionName(definition.id, question, t);
        const held = docQuestionAnswerOf(question, answers);
        if (isYesNo(question)) {
          const name = `${prefix}-${question.key}`;
          return (
            <fieldset key={question.key} style={fieldStyle}>
              <legend style={legendStyle}>{label}</legend>
              {needed(question) ? (
                <p role="note" style={requiredStyle}>{t('doctype.question.required')}</p>
              ) : null}
              <div style={radioRowStyle}>
                <label style={radioLabelStyle}>
                  <input
                    type="radio"
                    name={name}
                    style={radioStyle}
                    aria-required={needed(question) ? true : undefined}
                    checked={held === true}
                    ref={(node) => {
                      if (node === null) firstChoices.current.delete(question.key);
                      else firstChoices.current.set(question.key, node);
                    }}
                    onChange={() => onChange(question.key, true)}
                  />
                  {t('doctype.answer.yes')}
                </label>
                <label style={radioLabelStyle}>
                  <input
                    type="radio"
                    name={name}
                    style={radioStyle}
                    aria-required={needed(question) ? true : undefined}
                    checked={held === false}
                    onChange={() => onChange(question.key, false)}
                  />
                  {t('doctype.answer.no')}
                </label>
              </div>
              {held === true || held === false ? (
                <button
                  type="button"
                  className="btn-quiet"
                  style={clearButtonStyle}
                  aria-label={`${t('doctype.answer.clear')}: ${label}`}
                  onClick={() => {
                    onChange(question.key, undefined);
                    firstChoices.current.get(question.key)?.focus();
                  }}
                >
                  {t('doctype.answer.clear')}
                </button>
              ) : null}
              {guidanceText(definition.id, question) === null ? null : (
                <p role="note" style={guidanceStyle}>{guidanceText(definition.id, question)}</p>
              )}
            </fieldset>
          );
        }
        if (isCourt(question)) {
          // The listed civil courts and their place or district and court number. A typed court line saved before
          // this choice stays as it is in its own line, editable, and is stored unchanged.
          const boxId = `${prefix}-${question.key}`;
          const raw = typeof held === 'string' ? held : '';
          const parsed = parseSuitCourtAnswer(raw) ?? plainSuitCourtName(raw);
          const typed = raw.trim() !== '' && parsed === null ? raw : null;
          const chosen = parsed?.court.en ?? '';
          const number = parsed?.number ?? '';
          const place = parsed?.place ?? '';
          const OTHER = '__other__';
          const otherOpen = typed !== null || otherCourts.has(question.key);
          const selectValue = otherOpen ? OTHER : chosen;
          const setOther = (open: boolean): void =>
            setOtherCourts((held) => {
              const next = new Set(held);
              if (open) next.add(question.key);
              else next.delete(question.key);
              return next;
            });
          return (
            <div key={question.key} style={fieldStyle}>
              <label style={labelStyle} htmlFor={boxId}>
                {label}
              </label>
              {needed(question) ? (
                <p role="note" style={requiredStyle}>{t('doctype.question.required')}</p>
              ) : null}
              <select
                id={boxId}
                style={controlStyle}
                aria-required={needed(question) ? true : undefined}
                value={selectValue}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                  const picked = event.target.value;
                  if (picked === OTHER) {
                    setOther(true);
                    if (chosen !== '') onChange(question.key, '');
                    return;
                  }
                  setOther(false);
                  if (picked === '') onChange(question.key, '');
                  else onChange(question.key, formatSuitCourtAnswer(picked, number, place) || picked);
                }}
              >
                <option value="">{t('doctype.court.choose')}</option>
                {CIVIL_COURTS.map((court) => (
                  <option key={court.id} value={court.en}>{lang === 'hi' ? court.hi : court.en}</option>
                ))}
                <option value={OTHER}>{t('doctype.court.other')}</option>
              </select>
              {otherOpen ? (
                <>
                  <label style={{ ...labelStyle, marginTop: 8 }} htmlFor={`${boxId}-other`}>
                    {t('doctype.court.other')}
                  </label>
                  <input
                    id={`${boxId}-other`}
                    style={controlStyle}
                    type="text"
                    value={typed ?? ''}
                    onChange={(event) => {
                      setOther(true);
                      onChange(question.key, event.target.value);
                    }}
                  />
                </>
              ) : null}
              <label style={{ ...labelStyle, marginTop: 8 }} htmlFor={`${boxId}-place`}>
                {t('doctype.court_place')}
              </label>
              <input
                id={`${boxId}-place`}
                style={controlStyle}
                type="text"
                value={place}
                disabled={chosen === ''}
                onChange={(event) => {
                  if (chosen === '') return;
                  onChange(question.key, formatSuitCourtAnswer(chosen, number, event.target.value));
                }}
              />
              <label style={{ ...labelStyle, marginTop: 8 }} htmlFor={`${boxId}-number`}>
                {t('doctype.court_number')}
              </label>
              <input
                id={`${boxId}-number`}
                style={controlStyle}
                type="text"
                value={number}
                disabled={chosen === ''}
                onChange={(event) => {
                  if (chosen === '') return;
                  onChange(question.key, formatSuitCourtAnswer(chosen, event.target.value, place));
                }}
              />
              {chosen !== '' ? null : (
                <p role="note" style={guidanceStyle}>{t('doctype.court_number_needs_court')}</p>
              )}
              {guidanceText(definition.id, question) === null ? null : (
                <p role="note" style={guidanceStyle}>{guidanceText(definition.id, question)}</p>
              )}
            </div>
          );
        }
        const boxId = `${prefix}-${question.key}`;
        const hint = hints.find((one) => one.key === question.key) ?? null;
        // A screen default is stored with a new draft; an old draft without the stored answer leaves the box empty
        // rather than showing a default the paper does not hold.
        const stored = typeof held === 'string'
          && (question.screenDefault === undefined || docAnswerOf(answers, question.key) !== undefined
            || (question.defaultFromAnswer !== undefined && docAnswerOf(answers, question.defaultFromAnswer) !== undefined))
          ? held : undefined;
        // Nothing is written into the box without a press: a stored answer is the advocate's own, and every hint
        // (held or likely) is only offered with its source named and the button 'Use this answer'.
        const value = stored !== undefined ? stored
          : (question.screenDefault === undefined ? (question.defaultAnswer ?? '') : '');
        const offered = hint !== null && stored === undefined ? hint : null;
        const offerSourceKey = offered === null ? null
          : offered.origin === 'facts' ? 'doctype.answer.from_facts'
            : offered.origin === 'order' ? 'doctype.answer.from_order'
              : offered.origin === 'answers' ? 'doctype.answer.from_answer' : 'doctype.answer.from_case_details';
        return (
          <div key={question.key} style={fieldStyle}>
            <label style={labelStyle} htmlFor={boxId}>
              {label}
            </label>
            {needed(question) ? (
              <p role="note" style={requiredStyle}>{t('doctype.question.required')}</p>
            ) : null}
            <textarea
              id={boxId}
              data-question-key={question.key}
              style={controlStyle}
              rows={3}
              aria-required={needed(question) ? true : undefined}
              value={value}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange(question.key, event.target.value)}
            />
            {offered === null || offerSourceKey === null ? null : (
              <div style={offerStyle}>
                <p role="note" className="muted" style={guidanceStyle}>
                  {t('doctype.answer.likely', { answer: offered.answer })}
                </p>
                <p role="note" className="muted" style={fromFactsStyle}>{t(offerSourceKey)}</p>
                <button type="button" className="btn-quiet" style={offerButtonStyle}
                  onClick={() => onChange(question.key, offered.answer)}>
                  {t('doctype.answer.use_offer')}
                </button>
              </div>
            )}
            {guidanceText(definition.id, question) === null ? null : (
              <p role="note" style={guidanceStyle}>{guidanceText(definition.id, question)}</p>
            )}
          </div>
        );
      })}
    </section>
  );
};
