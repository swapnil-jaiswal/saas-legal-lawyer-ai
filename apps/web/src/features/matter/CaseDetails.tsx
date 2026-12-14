// The case details a court file needs, as a plain form on the Entry tab: court, bench, case number, the stay
// application's own number, the advocate's own name and enrolment, who counsel appears for, the deponent, the place,
// the date, and the advocate's own answer on an earlier petition. Controlled: every change leaves through onChange and
// nothing here keeps a copy. No field is prefilled and no hint suggests a court, a bench or a date; each hint says
// only what the field is for.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { CaseDetails as CaseDetailsValue } from '@arzi/core/matter';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';

export interface CaseDetailsProps {
  details: CaseDetailsValue;
  onChange(details: CaseDetailsValue): void;
}

/** One row of the form: which field, the key of its label, and the key of the one line that explains it. */
const FIELDS: readonly { field: keyof CaseDetailsValue; labelKey: string; hintKey: string }[] = [
  { field: 'court', labelKey: 'parties.case.court', hintKey: 'parties.case.court_hint' },
  { field: 'bench', labelKey: 'parties.case.bench', hintKey: 'parties.case.bench_hint' },
  { field: 'caseNumber', labelKey: 'parties.case.case_number', hintKey: 'parties.case.case_number_hint' },
  {
    field: 'applicationNumber',
    labelKey: 'parties.case.application_number',
    hintKey: 'parties.case.application_number_hint',
  },
  { field: 'advocateName', labelKey: 'parties.case.advocate_name', hintKey: 'parties.case.advocate_name_hint' },
  {
    field: 'advocateEnrolment',
    labelKey: 'parties.case.advocate_enrolment',
    hintKey: 'parties.case.advocate_enrolment_hint',
  },
  { field: 'counselFor', labelKey: 'parties.case.counsel_for', hintKey: 'parties.case.counsel_for_hint' },
  { field: 'deponent', labelKey: 'parties.case.deponent', hintKey: 'parties.case.deponent_hint' },
  { field: 'place', labelKey: 'parties.case.place', hintKey: 'parties.case.place_hint' },
  { field: 'date', labelKey: 'parties.case.date', hintKey: 'parties.case.date_hint' },
];

// The advocate's own answer on an earlier petition. Only a chosen answer is stored; 'Not answered yet' stores nothing
// at all, so the file says nothing about an earlier petition and no guess stands in its place.
const EARLIER_PETITION_CHOICES: readonly { value: string; labelKey: string }[] = [
  { value: '', labelKey: 'parties.case.earlier_unanswered' },
  { value: 'none_filed', labelKey: 'parties.case.earlier_none' },
  { value: 'filed', labelKey: 'parties.case.earlier_filed' },
];

const chosenEarlierPetition = (details: CaseDetailsValue): string =>
  details.earlierPetition === 'none_filed' || details.earlierPetition === 'filed' ? details.earlierPetition : '';

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 16 };

const headingStyle: CSSProperties = { fontSize: 18, margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 6 };

const introStyle: CSSProperties = { ...pageStyle, padding: 0, margin: '0 0 12px', fontSize: 13, overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, padding: 0, marginBottom: 12 };

const choiceSetStyle: CSSProperties = { ...pageStyle, padding: '8px 10px', margin: '0 0 12px', border: '1px solid var(--line)', borderRadius: 8 };

// The whole row is the target, so an answer is as easy to press on a phone as any other control.
const choiceRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };

const choiceLabelStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', flex: '1 1 auto', minWidth: 0, minHeight: 44, fontSize: 16, overflowWrap: 'anywhere',
};

const radioStyle: CSSProperties = { minWidth: 20, minHeight: 20, margin: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' };

const hintStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4, overflowWrap: 'anywhere' };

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
  const t = useT();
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
    <section className="card" style={pageStyle} aria-labelledby={headingId}>
      <h2 className="section-title" style={headingStyle} id={headingId}>
        <Icon name="landmark" size={18} />
        {t('parties.case.heading')}
      </h2>
      <p className="muted" style={introStyle}>{t('parties.case.intro')}</p>

      <div className="form-grid" style={{ alignItems: 'end' }}>
      {FIELDS.map(({ field, labelKey, hintKey }) => {
        const fieldId = `${id}-${field}`;
        const hintId = `${fieldId}-hint`;
        return (
          <div style={fieldStyle} key={field}>
            <label style={labelStyle} htmlFor={fieldId}>
              {t(labelKey)}
            </label>
            <span className="muted" style={hintStyle} id={hintId}>
              {t(hintKey)}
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
      </div>

      <fieldset style={choiceSetStyle}>
        <legend style={labelStyle}>{t('parties.case.earlier')}</legend>
        <span className="muted" style={hintStyle} id={choiceHintId}>
          {t('parties.case.earlier_hint')}
        </span>
        {EARLIER_PETITION_CHOICES.map((choice) => {
          const choiceId = `${id}-earlier-${choice.value === '' ? 'unanswered' : choice.value}`;
          return (
            <div style={choiceRowStyle} key={choice.labelKey}>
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
                {t(choice.labelKey)}
              </label>
            </div>
          );
        })}
      </fieldset>
    </section>
  );
};
