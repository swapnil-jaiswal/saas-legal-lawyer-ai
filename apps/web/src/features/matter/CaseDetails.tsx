// The case details a court file needs, as a plain form on the Entry tab: court, bench, case number, the stay
// application's own number, the advocate's own name and enrolment, who counsel appears for, the deponent, the place,
// the date, and the advocate's own answer on an earlier petition. Controlled: every change leaves through onChange and
// nothing here keeps a copy. No field is prefilled and no hint suggests a court, a bench or a date; each hint says
// only what the field is for.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { CaseDetails as CaseDetailsValue } from '@arzi/core/matter';

export interface CaseDetailsProps {
  details: CaseDetailsValue;
  onChange(details: CaseDetailsValue): void;
}

/** One row of the form: which field, its label, and the one line that explains it. */
const FIELDS: readonly { field: keyof CaseDetailsValue; label: string; hint: string }[] = [
  { field: 'court', label: 'Court', hint: 'The court the file goes to, in the words the court uses.' },
  { field: 'bench', label: 'Bench', hint: 'The bench, if the court sits in more than one.' },
  { field: 'caseNumber', label: 'Case number', hint: 'The number on the file, if the registry has given one.' },
  { field: 'applicationNumber', label: 'Stay application number', hint: 'The number on the stay application, if the registry has given one.' },
  { field: 'advocateName', label: 'Advocate name', hint: 'Your name as it should appear on the file.' },
  { field: 'advocateEnrolment', label: 'Advocate enrolment', hint: 'Your enrolment number, as your certificate shows it.' },
  { field: 'counselFor', label: 'Counsel for', hint: 'The side you appear for, in your own words.' },
  { field: 'deponent', label: 'Deponent', hint: 'The person who signs the affidavit.' },
  { field: 'place', label: 'Place', hint: 'The place written above the signature.' },
  { field: 'date', label: 'Date', hint: 'The date written above the signature, as you want it written.' },
];

// The advocate's own answer on an earlier petition. Only a chosen answer is stored; 'Not answered yet' stores nothing
// at all, so the file says nothing about an earlier petition and no guess stands in its place.
const EARLIER_PETITION_CHOICES: readonly { value: string; label: string }[] = [
  { value: '', label: 'Not answered yet' },
  { value: 'none_filed', label: 'No earlier petition was filed' },
  { value: 'filed', label: 'An earlier petition was filed' },
];

const chosenEarlierPetition = (details: CaseDetailsValue): string =>
  details.earlierPetition === 'none_filed' || details.earlierPetition === 'filed' ? details.earlierPetition : '';

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const headingStyle: CSSProperties = { fontSize: 16, margin: '0 0 6px' };

const introStyle: CSSProperties = { ...pageStyle, margin: '0 0 12px', fontSize: 13, color: '#555', overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, marginBottom: 12 };

const choiceSetStyle: CSSProperties = { ...pageStyle, margin: '0 0 12px', padding: '8px 10px', border: '1px solid #d0d0d0', borderRadius: 8 };

// The whole row is the target, so an answer is as easy to press on a phone as any other control.
const choiceRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };

const choiceLabelStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', flex: '1 1 auto', minWidth: 0, minHeight: 44, fontSize: 16, overflowWrap: 'anywhere',
};

const radioStyle: CSSProperties = { minWidth: 20, minHeight: 20, margin: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4, overflowWrap: 'anywhere' };

const hintStyle: CSSProperties = { display: 'block', fontSize: 13, color: '#555', marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: 16,
};

export const CaseDetails = ({ details, onChange }: CaseDetailsProps) => {
  const id = useId();
  const headingId = `${id}-heading`;
  const choiceHintId = `${id}-earlier-hint`;
  const chosen = chosenEarlierPetition(details);

  // A chosen answer is stored exactly as chosen; 'Not answered yet' removes the key, so the matter carries no answer at
  // all and nothing is sworn about an earlier petition that the advocate did not say.
  const setEarlierPetition = (value: string): void => {
    if (value !== '') {
      onChange({ ...details, earlierPetition: value });
      return;
    }
    const cleared: CaseDetailsValue = { ...details };
    delete cleared.earlierPetition;
    onChange(cleared);
  };

  return (
    <section style={pageStyle} aria-labelledby={headingId}>
      <h2 style={headingStyle} id={headingId}>
        Case details
      </h2>
      <p style={introStyle}>
        These values are printed on the file. They stay in this browser, and a field left empty prints as a line to
        fill in by hand.
      </p>

      {FIELDS.map(({ field, label, hint }) => {
        const fieldId = `${id}-${field}`;
        const hintId = `${fieldId}-hint`;
        return (
          <div style={fieldStyle} key={field}>
            <label style={labelStyle} htmlFor={fieldId}>
              {label}
            </label>
            <span style={hintStyle} id={hintId}>
              {hint}
            </span>
            <input
              id={fieldId}
              style={controlStyle}
              type="text"
              value={details[field] ?? ''}
              aria-describedby={hintId}
              onChange={(event) => onChange({ ...details, [field]: event.target.value })}
            />
          </div>
        );
      })}

      <fieldset style={choiceSetStyle}>
        <legend style={labelStyle}>Earlier petition on this cause</legend>
        <span style={hintStyle} id={choiceHintId}>
          Answered here, the file states it; left unanswered, the file states nothing.
        </span>
        {EARLIER_PETITION_CHOICES.map((choice) => {
          const choiceId = `${id}-earlier-${choice.value === '' ? 'unanswered' : choice.value}`;
          return (
            <div style={choiceRowStyle} key={choice.label}>
              <input
                id={choiceId}
                style={radioStyle}
                type="radio"
                name={`${id}-earlier`}
                value={choice.value}
                checked={chosen === choice.value}
                aria-describedby={choiceHintId}
                onChange={() => setEarlierPetition(choice.value)}
              />
              <label style={choiceLabelStyle} htmlFor={choiceId}>
                {choice.label}
              </label>
            </div>
          );
        })}
      </fieldset>
    </section>
  );
};
