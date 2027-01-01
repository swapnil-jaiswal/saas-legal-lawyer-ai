// S2-4: the form to record "I checked this citation myself" for ONE citation occurrence. Closed until the advocate
// opens it from that citation's row. There is no way to record several at once.
//
// What this file decides: the form holds only what is being typed, never a store (the caller stores the record), and
// it checks nothing itself — every answer to "may this be recorded" comes from validateSelfCheckEntry in
// @arzi/core/selfCheck. A failed save records nothing, says the first problem in one alert line and moves the reader
// to the field that is wrong. Words come from the s2cite.form.* keys through useS2T, so the form reads in English or
// Hindi with the screen. The citation stays in the Latin letters it was written in, on either screen.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { IsoDate } from '@arzi/core/types';
import { SELF_CHECK_SOURCES, validateSelfCheckEntry } from '@arzi/core/selfCheck';
import type { EntryProblem, SelfCheckEntry, SelfCheckSource } from '@arzi/core/selfCheck';
import { useS2T } from './s2Words';
import { Icon } from '../../ui/Icon';

export interface SelfCheckFormProps {
  /** The citation as it stands in the text, shown so the advocate knows which one this is. */
  citation: string;
  /** Where it stands, in the words the panel uses, e.g. "Grounds, paragraph 2". */
  place: string;
  /** The advocate's local date; the date field defaults to it and may not go past it. */
  today: IsoDate;
  /** Called once with a validated entry (validateSelfCheckEntry). Never called with an invalid one. */
  onRecord(entry: SelfCheckEntry): void;
  onCancel(): void;
}

/** The three places a check can be made, each with the word the catalogue holds for it. */
const SOURCE_KEYS: Readonly<Record<SelfCheckSource, string>> = {
  book: 's2cite.form.where.book',
  website: 's2cite.form.where.website',
  certified_copy: 's2cite.form.where.certified_copy',
};

/** One plain line for each problem the contract can name. The first one is the only one shown. */
const PROBLEM_KEYS: Readonly<Record<EntryProblem, string>> = {
  where: 's2cite.form.problem.where',
  reference: 's2cite.form.problem.reference',
  date: 's2cite.form.problem.date',
  future_date: 's2cite.form.problem.future_date',
  not_affirmed: 's2cite.form.problem.not_affirmed',
};

const PROBLEM_KEY_OF = (problem: EntryProblem): string => PROBLEM_KEYS[problem] ?? 's2cite.form.problem.where';

// Two narrow words share a 375px screen without a sideways scroll: everything is border-box, never wider than its
// parent, and a long citation wraps at any letter rather than pushing the page out.
const formStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: 0 };
const headingStyle: CSSProperties = { margin: '0 0 12px', fontSize: '1.0625rem', lineHeight: '1.5rem', overflowWrap: 'anywhere' };
const subjectStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 16px', padding: 10,
  border: '1px solid var(--line)', borderRadius: 8,
};
const citationStyle: CSSProperties = { margin: 0, fontSize: '0.9375rem', lineHeight: '1.375rem', overflowWrap: 'anywhere' };
const placeStyle: CSSProperties = {
  margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', lineHeight: '1.25rem', overflowWrap: 'anywhere',
};
const alertStyle: CSSProperties = {
  boxSizing: 'border-box', margin: '0 0 16px', padding: '8px 10px',
  fontSize: '0.875rem', lineHeight: '1.25rem', overflowWrap: 'anywhere',
};
const groupStyle: CSSProperties = { border: 'none', padding: 0, margin: '0 0 16px', minWidth: 0, maxWidth: '100%' };
const legendStyle: CSSProperties = { padding: 0, fontSize: '0.875rem', fontWeight: 600, lineHeight: '1.25rem', marginBottom: 8 };
const fieldStyle: CSSProperties = { marginBottom: 16, minWidth: 0, maxWidth: '100%' };
const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', lineHeight: '1.25rem', marginBottom: 4 };
const controlStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, maxWidth: '100%', padding: '8px',
  fontSize: '1rem',
};
// A labelled radio row: 44 px on a laptop and 48 px on a phone (--tap-min, set for phones only).
const choiceRowStyle: CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 8, minHeight: 'var(--tap-min, 44px)' };
const choiceLabelStyle: CSSProperties = {
  ...labelStyle, marginBottom: 0, fontSize: '0.9375rem', lineHeight: '1.375rem', display: 'inline-flex', alignItems: 'center',
  minHeight: 'var(--tap-min, 44px)',
};
const buttonsStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: '100%' };
const primaryStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  flex: '1 1 160px', minWidth: 0, padding: '10px 12px', fontSize: '1rem', cursor: 'pointer',
};
const secondaryStyle: CSSProperties = { ...primaryStyle, flex: '0 1 auto' };

// One form per citation. The workspace keeps the form on screen when another citation is chosen, so the fields are
// keyed by what the form is about: a tick or a page given for one citation is never carried over to another.
// The place is no part of the key: it changes when the paper is numbered again, and the typed words must stay.
export const SelfCheckForm = (props: SelfCheckFormProps) => (
  <SelfCheckFields key={props.citation} {...props} />
);

const SelfCheckFields = ({ citation, place, today, onRecord, onCancel }: SelfCheckFormProps) => {
  const t = useS2T();
  const id = useId();

  // Nothing is chosen until the advocate chooses it: no place, no page, no tick. The date starts at today.
  const [where, setWhere] = useState<SelfCheckSource | null>(null);
  const [reference, setReference] = useState('');
  const [checkedOn, setCheckedOn] = useState<string>(today);
  const [affirmed, setAffirmed] = useState(false);
  // The first problem of the last save, with a counter so the same problem said twice still moves the reader again.
  const [problem, setProblem] = useState<{ kind: EntryProblem; at: number } | null>(null);

  const whereRef = useRef<HTMLFieldSetElement | null>(null);
  const referenceRef = useRef<HTMLInputElement | null>(null);
  const dateRef = useRef<HTMLInputElement | null>(null);
  const affirmRef = useRef<HTMLInputElement | null>(null);
  const alertRef = useRef<HTMLParagraphElement | null>(null);

  // After a failed save the reader lands on the field to put right, or on the alert when no field is to blame. The
  // alert is drawn in the same pass as the problem, so this waits for it.
  useEffect(() => {
    if (problem === null) return;
    const field = problem.kind === 'where' ? (whereRef.current?.querySelector('input') ?? null)
      : problem.kind === 'reference' ? referenceRef.current
        : problem.kind === 'date' || problem.kind === 'future_date' ? dateRef.current
          : problem.kind === 'not_affirmed' ? affirmRef.current
            : null;
    (field ?? alertRef.current)?.focus();
  }, [problem]);

  // Typing something new clears the old problem, so the line on screen always refers to the last save.
  const changed = (): void => { if (problem !== null) setProblem(null); };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const verdict = validateSelfCheckEntry({ where, reference, checkedOn, affirmed }, today);
    if (verdict.ok) {
      setProblem(null);
      onRecord(verdict.entry);
      return;
    }
    setProblem((prev) => ({ kind: verdict.problem, at: (prev?.at ?? 0) + 1 }));
  };

  const problemId = `${id}-problem`;
  const belongsTo = (kinds: readonly EntryProblem[]): boolean => problem !== null && kinds.includes(problem.kind);
  const errorFor = (kinds: readonly EntryProblem[]): {
    'aria-invalid'?: true; 'aria-describedby'?: string } => (belongsTo(kinds)
      ? { 'aria-invalid': true, 'aria-describedby': problemId }
      : {});

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-heading`} style={formStyle}>
      <h2 id={`${id}-heading`} className="section-title" style={headingStyle}>
        <Icon name="pencil" size={18} />
        {t('s2cite.form.heading')}
      </h2>

      {/* The one citation this form is about, in its own words, and where it stands. Neither is a word of ours. */}
      <div style={subjectStyle}>
        <p style={citationStyle}>{citation}</p>
        <p className="muted" style={placeStyle}>{place}</p>
      </div>

      {problem === null ? null : (
        <p id={problemId} ref={alertRef} role="alert" tabIndex={-1} className="callout callout--danger" style={alertStyle}>
          {t(PROBLEM_KEY_OF(problem.kind))}
        </p>
      )}

      <fieldset ref={whereRef} style={groupStyle} {...errorFor(['where'])}>
        <legend style={legendStyle}>{t('s2cite.form.where')}</legend>
        {SELF_CHECK_SOURCES.map((source) => {
          const controlId = `${id}-where-${source}`;
          return (
            <div key={source} style={choiceRowStyle}>
              <input
                id={controlId}
                type="radio"
                name={`${id}-where`}
                value={source}
                checked={where === source}
                onChange={() => { setWhere(source); changed(); }}
              />
              <label htmlFor={controlId} style={choiceLabelStyle}>{t(SOURCE_KEYS[source])}</label>
            </div>
          );
        })}
      </fieldset>

      <div style={fieldStyle}>
        <label htmlFor={`${id}-reference`} style={labelStyle}>{t('s2cite.form.reference')}</label>
        <input
          id={`${id}-reference`}
          ref={referenceRef}
          type="text"
          value={reference}
          style={controlStyle}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => { setReference(event.target.value); changed(); }}
          {...errorFor(['reference'])}
        />
      </div>

      <div style={fieldStyle}>
        <label htmlFor={`${id}-date`} style={labelStyle}>{t('s2cite.form.date')}</label>
        <input
          id={`${id}-date`}
          ref={dateRef}
          type="date"
          value={checkedOn}
          max={today}
          style={controlStyle}
          onChange={(event) => { setCheckedOn(event.target.value); changed(); }}
          {...errorFor(['date', 'future_date'])}
        />
      </div>

      <div style={{ ...choiceRowStyle, marginBottom: 16 }}>
        <input
          id={`${id}-affirm`}
          ref={affirmRef}
          type="checkbox"
          checked={affirmed}
          onChange={(event) => { setAffirmed(event.target.checked); changed(); }}
          {...errorFor(['not_affirmed'])}
        />
        <label htmlFor={`${id}-affirm`} style={choiceLabelStyle}>{t('s2cite.form.affirm')}</label>
      </div>

      <div style={buttonsStyle}>
        <button type="submit" className="btn-primary" style={primaryStyle}>
          <Icon name="check" size={18} />
          {t('s2cite.form.save')}
        </button>
        <button type="button" style={secondaryStyle} onClick={onCancel}>{t('s2cite.form.cancel')}</button>
      </div>
    </form>
  );
};
