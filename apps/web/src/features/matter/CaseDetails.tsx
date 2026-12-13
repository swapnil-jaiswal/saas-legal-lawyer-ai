// The case details a court file needs, as a plain form on the Entry tab: court, bench, case number, the advocate's
// own name and enrolment, who counsel appears for, the deponent, the place and the date. Controlled: every change
// leaves through onChange and nothing here keeps a copy. No field is prefilled and no hint suggests a court, a bench
// or a date; each hint says only what the field is for.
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
  { field: 'advocateName', label: 'Advocate name', hint: 'Your name as it should appear on the file.' },
  { field: 'advocateEnrolment', label: 'Advocate enrolment', hint: 'Your enrolment number, as your certificate shows it.' },
  { field: 'counselFor', label: 'Counsel for', hint: 'The side you appear for, in your own words.' },
  { field: 'deponent', label: 'Deponent', hint: 'The person who signs the affidavit.' },
  { field: 'place', label: 'Place', hint: 'The place written above the signature.' },
  { field: 'date', label: 'Date', hint: 'The date written above the signature, as you want it written.' },
];

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const headingStyle: CSSProperties = { fontSize: 16, margin: '0 0 6px' };

const introStyle: CSSProperties = { ...pageStyle, margin: '0 0 12px', fontSize: 13, color: '#555', overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, marginBottom: 12 };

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
    </section>
  );
};
