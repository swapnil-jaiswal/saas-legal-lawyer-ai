// Q5 manual citation: the form to confirm ONE judgment that is not on Indian Kanoon. The advocate pastes the
// supporting passage (at most 4000 characters), its paragraph number and an https source link, and ticks the
// affirmation. The passage is kept only in the form until the caller hands it to the browser store as a hash; it is
// never sent to the relay or to a model.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import {
  MAX_MANUAL_PASSAGE,
  validateManualConfirmation,
} from '@arzi/core/manualCitation';
import type { ManualConfirmationEntry, ManualConfirmationProblem } from '@arzi/core/manualCitation';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';

export interface ManualConfirmFormProps {
  /** The citation this judgment is relied on for, shown so the advocate knows which one this is. */
  citation: string;
  /** Called once with a validated entry and the citation text. Never called with an invalid one. */
  onConfirm(citation: string, entry: ManualConfirmationEntry): void;
  onCancel(): void;
}

const PROBLEM_KEYS: Readonly<Record<ManualConfirmationProblem | 'citation', string>> = {
  citation: 'authorities.manual.problem.citation',
  passage: 'authorities.manual.problem.passage',
  passage_too_long: 'authorities.manual.problem.passage_too_long',
  paragraph: 'authorities.manual.problem.paragraph',
  source_url: 'authorities.manual.problem.source_url',
  not_affirmed: 'authorities.manual.problem.not_affirmed',
};

const formStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 16px' };
const headingStyle: CSSProperties = { margin: '0 0 12px', fontSize: '1.0625rem', lineHeight: '1.5rem', overflowWrap: 'anywhere' };
const fieldStyle: CSSProperties = { marginBottom: 14, minWidth: 0, maxWidth: '100%' };
const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', lineHeight: '1.25rem', marginBottom: 4 };
const controlStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, maxWidth: '100%', padding: '8px',
  fontSize: '1rem',
};
const hintStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', lineHeight: '1.25rem', overflowWrap: 'anywhere' };
const alertStyle: CSSProperties = {
  boxSizing: 'border-box', margin: '0 0 14px', padding: '8px 10px', fontSize: '0.875rem', lineHeight: '1.25rem', overflowWrap: 'anywhere',
};
const choiceRowStyle: CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 8, minHeight: 'var(--tap-min, 44px)' };
const choiceLabelStyle: CSSProperties = {
  ...labelStyle, marginBottom: 0, fontSize: '0.9375rem', lineHeight: '1.375rem', display: 'inline-flex', alignItems: 'center',
  minHeight: 'var(--tap-min, 44px)',
};
const subjectStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 14px', padding: 10,
  border: '1px solid var(--line)', borderRadius: 8, overflowWrap: 'anywhere',
};
const buttonsStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: '100%' };

export const ManualConfirmForm = ({ citation, onConfirm, onCancel }: ManualConfirmFormProps) => {
  const t = useT();
  const id = useId();
  const [citationText, setCitationText] = useState(citation);
  const [passage, setPassage] = useState('');
  const [paragraphNumber, setParagraphNumber] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [affirmed, setAffirmed] = useState(false);
  const [problem, setProblem] = useState<{ kind: ManualConfirmationProblem | 'citation'; at: number } | null>(null);
  const citationRef = useRef<HTMLInputElement | null>(null);
  const passageRef = useRef<HTMLTextAreaElement | null>(null);
  const paragraphRef = useRef<HTMLInputElement | null>(null);
  const sourceRef = useRef<HTMLInputElement | null>(null);
  const affirmRef = useRef<HTMLInputElement | null>(null);
  const alertRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    citationRef.current?.focus();
  }, []);

  useEffect(() => {
    if (problem === null) return;
    const field = problem.kind === 'citation' ? citationRef.current
      : problem.kind === 'passage' || problem.kind === 'passage_too_long' ? passageRef.current
      : problem.kind === 'paragraph' ? paragraphRef.current
        : problem.kind === 'source_url' ? sourceRef.current
          : problem.kind === 'not_affirmed' ? affirmRef.current : null;
    (field ?? alertRef.current)?.focus();
  }, [problem]);

  const changed = (): void => { if (problem !== null) setProblem(null); };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const citationNow = citationText.trim();
    if (citationNow === '') {
      setProblem((prev) => ({ kind: 'citation', at: (prev?.at ?? 0) + 1 }));
      return;
    }
    const verdict = validateManualConfirmation({ passage, paragraphNumber, sourceUrl, affirmed });
    if (verdict.ok) {
      setProblem(null);
      onConfirm(citationNow, verdict.entry);
      return;
    }
    setProblem((prev) => ({ kind: verdict.problem, at: (prev?.at ?? 0) + 1 }));
  };

  const problemId = `${id}-problem`;
  const belongsTo = (kinds: readonly (ManualConfirmationProblem | 'citation')[]): boolean => problem !== null && kinds.includes(problem.kind);
  const errorFor = (kinds: readonly (ManualConfirmationProblem | 'citation')[],
    hints: readonly string[] = []): {
    'aria-invalid'?: true; 'aria-describedby'?: string } => {
    const describedBy = belongsTo(kinds) ? [...hints, problemId] : hints;
    return {
      ...(belongsTo(kinds) ? { 'aria-invalid': true as const } : {}),
      ...(describedBy.length === 0 ? {} : { 'aria-describedby': describedBy.join(' ') }),
    };
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-heading`} style={formStyle}>
      <h2 id={`${id}-heading`} className="section-title" style={headingStyle}>
        <Icon name="pencil" size={18} />
        {t('authorities.manual.heading')}
      </h2>
      <div style={subjectStyle}>
        <label htmlFor={`${id}-citation`} style={labelStyle}>{t('authorities.manual.citation')}</label>
        <input
          id={`${id}-citation`}
          ref={citationRef}
          type="text"
          value={citationText}
          style={{ ...controlStyle, margin: 0 }}
          autoComplete="off"
          required
          aria-required="true"
          onChange={(event) => { setCitationText(event.target.value); changed(); }}
          {...errorFor(['citation'])}
        />
      </div>
      {problem === null ? null : (
        <p id={problemId} ref={alertRef} role="alert" tabIndex={-1} className="callout callout--danger" style={alertStyle}>
          {t(PROBLEM_KEYS[problem.kind])}
        </p>
      )}
      <div style={fieldStyle}>
        <label htmlFor={`${id}-passage`} style={labelStyle}>{t('authorities.manual.passage')}</label>
        <textarea
          id={`${id}-passage`}
          ref={passageRef}
          value={passage}
          maxLength={MAX_MANUAL_PASSAGE}
          rows={6}
          style={controlStyle}
          onChange={(event) => { setPassage(event.target.value); changed(); }}
          {...errorFor(['passage', 'passage_too_long'], [`${id}-passage-hint`])}
        />
        <p id={`${id}-passage-hint`} className="muted" style={hintStyle}>
          {t('authorities.manual.passage_hint')}
          {' '}
          {t('authorities.manual.passage_count', { count: passage.length })}
        </p>
      </div>
      <div style={fieldStyle}>
        <label htmlFor={`${id}-paragraph`} style={labelStyle}>{t('authorities.manual.paragraph')}</label>
        <input
          id={`${id}-paragraph`}
          ref={paragraphRef}
          type="text"
          value={paragraphNumber}
          style={controlStyle}
          autoComplete="off"
          onChange={(event) => { setParagraphNumber(event.target.value); changed(); }}
          {...errorFor(['paragraph'])}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor={`${id}-source`} style={labelStyle}>{t('authorities.manual.source')}</label>
        <input
          id={`${id}-source`}
          ref={sourceRef}
          type="url"
          value={sourceUrl}
          style={controlStyle}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => { setSourceUrl(event.target.value); changed(); }}
          {...errorFor(['source_url'], [`${id}-source-hint`])}
        />
        <p id={`${id}-source-hint`} className="muted" style={hintStyle}>{t('authorities.manual.source_hint')}</p>
      </div>
      <div style={{ ...choiceRowStyle, marginBottom: 14 }}>
        <input
          id={`${id}-affirm`}
          ref={affirmRef}
          type="checkbox"
          checked={affirmed}
          onChange={(event) => { setAffirmed(event.target.checked); changed(); }}
          {...errorFor(['not_affirmed'])}
        />
        <label htmlFor={`${id}-affirm`} style={choiceLabelStyle}>{t('authorities.manual.affirm')}</label>
      </div>
      <div style={buttonsStyle}>
        <button type="submit" className="btn-primary">
          <Icon name="check" size={18} />
          {t('authorities.manual.save')}
        </button>
        <button type="button" onClick={onCancel}>{t('authorities.manual.cancel')}</button>
      </div>
    </form>
  );
};
