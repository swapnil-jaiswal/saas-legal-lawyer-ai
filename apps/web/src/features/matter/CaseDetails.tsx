// The case details a court file needs, as a plain form on the Entry tab: court, bench, case number, the stay
// application's own number, the advocate's own name and enrolment, who counsel appears for, the deponent, the place,
// the date, and the advocate's own answer on an earlier petition. Controlled: every change leaves through onChange and
// nothing here keeps a copy. No field is prefilled and no hint suggests a court, a bench or a date; each hint says
// only what the field is for.
//
// Design stage 6, item 14: a field that already has a value shows as a read-only line "Label: value" with a Change
// button, and Change opens just that one field again and puts the focus in it. Blank fields sit under two headings,
// "Needed for the file" and "Will appear blank in Word". Which fields are needed was decided from the export gate
// (packages/core/src/exportGate.ts): the gate blocks the download while a court paper's cause-title heading would
// print a blank court or bench line (details_missing, status 'block'); every other detail is an advisory warning
// only (status 'warn', never 'block'), and the Word template prints a blank rule for any detail it does not have
// (packages/core/src/parts.ts, placeholderValues). So advocate name sits under
// "Needed for the file" as what the file is headed and signed by, court and bench join it for the same reason and
// because the gate blocks their blank heading line, and the rest can be filled in on the printed page by hand. A
// detail the document type's file has no place for stands under "This paper does not print these": the drafts list
// still reads the court from here.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CaseDetails as CaseDetailsValue, DocumentId, InterviewAnswer, MatterBodyV1 } from '@arzi/core/matter';
import { CAUSE_TITLE_DETAIL_FIELDS, neededCaseDetailsFor, unprintedCaseDetailsFor } from '@arzi/core/neededCaseDetails';
import { definitionFor } from '@arzi/core/buildDocument';
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { noSuchDate } from '@arzi/core/noSuchDate';
import { draftCourtOf } from '@arzi/core/draftCourt';
import { hasVisibleText } from '@arzi/core/visibleText';
import { pendingCasePrintAnswer, pendingCasePrintChoice, withPendingCasePrintChoice } from '@arzi/core/caseNumber';
import type { PendingCasePrintChoice } from '@arzi/core/caseNumber';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { useT } from '../../i18n/language';
import { loadMyDetails, saveMyDetails } from '../settings/myDetails';
import { Icon } from '../../ui/Icon';

export interface CaseDetailsProps {
  details: CaseDetailsValue;
  onChange(details: CaseDetailsValue): void;
  /** The document type this draft is for; absent means the version 1 petition. */
  docType?: DocumentId;
  /** The signed-in account "My details" belong to; absent offers nothing to keep and keeps nothing. */
  accountKey?: string | null;
  /** The fields of this draft that came from My details when it was made; each says so once. */
  fromMyDetails?: readonly string[];
  /** The draft's court template; its own court and bench decide when a changed court empties the bench. */
  templateId?: string;
  /** The draft's paper layout mark: an old notice (not paperLayout 2) still shows its Date box. */
  paperLayout?: unknown;
  /** The draft's stored answers, read only for the pending case print question; absent asks nothing. */
  docAnswers?: DocAnswers;
  /** Stores the pending case print choice beside the answers; absent keeps nothing. */
  onDocAnswersChange?(answers: DocAnswers): void;
  /** Kept so older callers compile; never read: the radio shows only the stored choice. */
  interview?: readonly InterviewAnswer[];
}

// The fields of Case details that My details can supply. Typing any of them once in a draft quietly offers to keep
// them for the next draft.
const MY_DETAILS_FIELDS: ReadonlySet<keyof CaseDetailsValue> = new Set([
  'advocateName', 'advocateEnrolment', 'place',
]);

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

// The fields named under "Needed for the file" while blank. See the head comment: the export gate blocks a court
// paper on a blank court or bench heading line and treats every other detail as an advisory, so this is a choice of
// what a court file is headed and signed by, not a gate rule.
const NEEDED: ReadonlySet<keyof CaseDetailsValue> = new Set(['court', 'bench', 'advocateName']);

// The advocate's own answer on an earlier petition. Only a chosen answer is stored; 'Not answered yet' stores nothing
// at all, so the file says nothing about an earlier petition and no guess stands in its place.
const EARLIER_PETITION_CHOICES: readonly { value: string; labelKey: string }[] = [
  { value: '', labelKey: 'parties.case.earlier_unanswered' },
  { value: 'none_filed', labelKey: 'parties.case.earlier_none' },
  { value: 'filed', labelKey: 'parties.case.earlier_filed' },
];

const chosenEarlierPetition = (details: CaseDetailsValue): string =>
  details.earlierPetition === 'none_filed' || details.earlierPetition === 'filed' ? details.earlierPetition : '';

// The two answers to the pending case print question: print the answer trimmed, or leave the case number blank.
const PENDING_PRINT_CHOICES: readonly { value: PendingCasePrintChoice; labelKey: string }[] = [
  { value: 'yes', labelKey: 'parties.case.pending_print_yes' },
  { value: 'no', labelKey: 'parties.case.pending_print_no' },
];

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 16 };

const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 6 };

const introStyle: CSSProperties = { ...pageStyle, padding: 0, margin: '0 0 12px', fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, padding: 0, marginBottom: 12 };

const groupHeadingStyle: CSSProperties = { fontSize: '1rem', fontWeight: 600, margin: '12px 0 8px', overflowWrap: 'anywhere' };

const lineRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8, minWidth: 0 };

const lineStyle: CSSProperties = { margin: 0, fontSize: '1.0625rem', overflowWrap: 'anywhere', minWidth: 0 };

const changeButtonStyle: CSSProperties = {
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '8px 12px',
  fontSize: '0.9375rem',
  fontWeight: 600,
  // Long words wrap instead of pushing the page sideways on a narrow screen.
  whiteSpace: 'normal',
};

const choiceSetStyle: CSSProperties = { ...pageStyle, padding: '8px 10px', margin: '0 0 12px', border: '1px solid var(--line)', borderRadius: 8 };

// The whole row is the target, so an answer is as easy to press on a phone as any other control.
const choiceRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };

const choiceLabelStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', flex: '1 1 auto', minWidth: 0, minHeight: 44, fontSize: '1rem', overflowWrap: 'anywhere',
};

const radioStyle: CSSProperties = { minWidth: 20, minHeight: 20, margin: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' };

const tagStyle: CSSProperties = { fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

const offerStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12, minWidth: 0 };

const offerTextStyle: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

const offerButtonStyle: CSSProperties = {
  boxSizing: 'border-box', minHeight: 44, padding: '8px 12px', fontSize: '0.9375rem', fontWeight: 600, whiteSpace: 'normal',
};

const hintStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: '1rem',
};

// Which field is open for a change: the one whose Change was pressed (fromLine), or the one focused since. `inGroup`
// keeps a blank field that was typed into in its place under its heading while the advocate is still in it.
interface Editing { field: keyof CaseDetailsValue; inGroup: boolean }

export const CaseDetails = ({ details, onChange, docType = 'petition', accountKey = null, fromMyDetails, templateId, paperLayout, docAnswers, onDocAnswersChange }: CaseDetailsProps) => {
  const t = useT();
  const id = useId();
  const headingId = `${id}-heading`;
  const neededHeadingId = `${id}-needed`;
  const laterHeadingId = `${id}-later`;
  const unprintedHeadingId = `${id}-unprinted`;
  const choiceHintId = `${id}-earlier-hint`;
  const offerTextId = `${id}-my-details-offer`;
  // The radio shows only the advocate's own stored choice, on a new draft and an old one alike: a typed interview
  // answer never fills it in, so no declaration is ever guessed from the written answer.
  const chosen = chosenEarlierPetition(details);
  const [editing, setEditing] = useState<Editing | null>(null);
  // "Keep these for your next draft" is offered once, after the advocate themself types a detail here, and nothing is
  // kept unless Keep is pressed. Not now dismisses the line for this draft only.
  const [typedHere, setTypedHere] = useState(false);
  // The My details fields the advocate themself changed in this draft: only these are ever saved on Keep.
  const [typedFields, setTypedFields] = useState<ReadonlySet<keyof CaseDetailsValue>>(() => new Set());
  const [offerClosed, setOfferClosed] = useState(false);
  const fromSet = new Set(fromMyDetails ?? []);
  // A press on another control blurs the opened field while the pointer is still down. Closing the field then would
  // take its height out of the page before the release, so the pressed control would slide away and lose its click.
  // The field stays open until the press that moved the focus has finished. `closing` holds the field waiting to close.
  const pressed = useRef(false);
  const closing = useRef<keyof CaseDetailsValue | null>(null);
  useEffect(() => {
    const down = (): void => {
      pressed.current = true;
    };
    const up = (): void => {
      pressed.current = false;
      const field = closing.current;
      if (field === null) return;
      closing.current = null;
      setEditing((current) => (current !== null && current.field === field ? null : current));
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);

  const rawOf = (field: keyof CaseDetailsValue): string => details[field] ?? '';
  // A value the paper would print as a blank shows its box, under the same rule the gate reads: an invisible mark
  // alone is blank on every draft, old or new.
  const isBlank = (field: keyof CaseDetailsValue): boolean => !hasVisibleText(rawOf(field));

  // The offer: only after a detail was typed here, only while something typed differs from what is already kept for
  // this account, and only until Keep or Not now. Loaded fresh so it never stands on another account's details.
  const saved = accountKey === null || accountKey === '' ? null : loadMyDetails(accountKey);
  const typedDiffers = saved !== null && (
    ['advocateName', 'advocateEnrolment', 'place'] as const).some((field) => {
    if (!typedFields.has(field)) return false;
    const typed = rawOf(field).trim();
    const held = saved[field === 'advocateName' ? 'name' : field === 'advocateEnrolment' ? 'enrolment' : field];
    return typed !== '' && typed !== held;
  });
  const offer = typedHere && !offerClosed && typedDiffers;
  const keepForNext = (): void => {
    if (accountKey === null || accountKey === '') return;
    const held = loadMyDetails(accountKey);
    const typed = (field: keyof CaseDetailsValue): string => (typedFields.has(field) ? rawOf(field).trim() : '');
    // The saved court and bench are never written here: they come from the chosen template only.
    saveMyDetails(accountKey, {
      ...held,
      name: typed('advocateName') || held.name,
      enrolment: typed('advocateEnrolment') || held.enrolment,
      place: typed('place') || held.place,
    });
    setOfferClosed(true);
  };

  // The details this document type needs in its file. A type whose cause-title questions ask the court, the bench
  // and the case number does not ask them here: a blank one of the three is hidden, and one that already holds
  // text stays visible and editable as an optional detail so that nothing the advocate typed is hidden.
  const needed = new Set(neededCaseDetailsFor(docType, { paperLayout }).map(({ field }) => field));
  const unprinted = unprintedCaseDetailsFor(docType, { paperLayout });
  // The stay application's number and the earlier-petition declaration print only in a writ petition and its stay
  // application. Another paper is not asked for them, but shows one it already holds, and keeps showing it while the
  // screen is open so that changing it does not take the box away.
  const writ = docType === 'petition' || docType === 'stay';
  const held = useRef({ number: false, earlier: false });
  if (!isBlank('applicationNumber')) held.current.number = true;
  if (chosenEarlierPetition(details) !== '') held.current.earlier = true;
  const notice = definitionFor(docType)?.family === 'notice';
  // A new notice prints its own date and shows no Date box; an old notice keeps the box, as on 50aecd18.
  const noticeHidesDate = notice && isNewPaperLayout({ paperLayout });
  const fields = FIELDS.filter(({ field }) => !(noticeHidesDate && field === 'date')).filter(({ field }) => field !== 'applicationNumber' || writ || held.current.number).filter(({ field }) =>
    !CAUSE_TITLE_DETAIL_FIELDS.includes(field) || needed.has(field) || unprinted.has(field) || !isBlank(field)
    // Finding 4 (review 2): the field open for change stays while it is cleared, so the box under the keyboard
    // is never unmounted as its text goes blank.
    || editing?.field === field);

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

  const beginChange = (field: keyof CaseDetailsValue): void => {
    setEditing({ field, inGroup: false });
  };

  // A date no calendar holds prints under the signature as typed: the same quiet line as beside a row of the list of
  // dates. It stops nothing.
  const dateNote = (field: keyof CaseDetailsValue) => (field === 'date' && noSuchDate(rawOf(field))
    ? <p role="status" className="muted" style={lineStyle}>{t('facts.date_not_in_calendar')}</p> : null);

  // The question under the Case number box, on a new draft whose paper asks main_case: the answer of the pending
  // case and the advocate's own choice, today's result preselected. Nothing here is decided from the words alone.
  const pendingMatter = { docTypeId: docType, paperLayout, caseDetails: details, docAnswers } as unknown as MatterBodyV1;
  const pendingAnswer = docAnswers === undefined ? null : pendingCasePrintAnswer(pendingMatter);
  const pendingChoice = pendingAnswer === null ? null : pendingCasePrintChoice(pendingMatter);
  const setPendingChoice = (choice: PendingCasePrintChoice): void => {
    const next = withPendingCasePrintChoice(pendingMatter, choice);
    onDocAnswersChange?.(next.docAnswers ?? {});
  };
  const pendingQuestion = pendingAnswer === null || pendingChoice === null ? null : (
    <div style={{ ...choiceSetStyle, marginTop: 8 }} role="group" aria-label={t('parties.case.pending_print_question')}>
      <p style={{ ...lineStyle, fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4 }}>
        {t('parties.case.pending_print_question')}
      </p>
      <p style={{ ...lineStyle, marginBottom: 4 }}>{pendingAnswer}</p>
      {PENDING_PRINT_CHOICES.map((option) => {
        const optionId = `${id}-pending-print-${option.value}`;
        return (
          <div style={choiceRowStyle} key={option.value}>
            <input
              id={optionId}
              style={radioStyle}
              type="radio"
              name={`${id}-pending-print`}
              value={option.value}
              checked={pendingChoice === option.value}
              onChange={() => setPendingChoice(option.value)}
            />
            <label style={choiceLabelStyle} htmlFor={optionId}>{t(option.labelKey)}</label>
          </div>
        );
      })}
    </div>
  );

  const renderField = (field: keyof CaseDetailsValue, labelKey: string, hintKey: string) => {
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
          value={rawOf(field)}
          autoFocus={editing?.field === field}
          aria-describedby={hintId}
          onFocus={() => {
            if (editing?.field !== field) setEditing({ field, inGroup: isBlank(field) });
          }}
          onBlur={() => {
            if (field === 'court') {
              // Leaving the Court box for a court other than the template's empties the bench only while it still
              // holds the template's own bench; a typed bench is never touched.
              const picked = draftCourtOf(templateId);
              if (picked !== null && picked.bench !== '' && rawOf('court').trim() !== picked.court
                && rawOf('bench').trim() === picked.bench) {
                onChange({ ...details, bench: '' });
              }
            }
            if (editing?.field !== field) return;
            if (pressed.current) closing.current = field;
            else setEditing(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.blur();
          }}
          onChange={(event) => {
            const value = event.target.value;
            if (editing?.field !== field) setEditing({ field, inGroup: isBlank(field) });
            if (MY_DETAILS_FIELDS.has(field)) {
              setTypedHere(true);
              setTypedFields((previous) => (previous.has(field) ? previous : new Set(previous).add(field)));
            }
            onChange({ ...details, [field]: value });
          }}
        />
        {dateNote(field)}
        {field === 'caseNumber' ? pendingQuestion : null}
      </div>
    );
  };

  // A field sits in the "filled" list while it holds a value or while it is open for a change from its line; a
  // blank field, and a blank field the advocate is typing into, sits under its group heading. A filled field the
  // paper does not print stays under the group that says so, never under the values printed on the file.
  const inGroup = (field: keyof CaseDetailsValue): boolean => {
    if (editing?.field === field) return editing.inGroup;
    return isBlank(field);
  };
  const isFilled = (field: keyof CaseDetailsValue): boolean => {
    if (editing?.field === field) return !editing.inGroup;
    return !isBlank(field);
  };
  const filledFields = fields.filter(({ field }) => !unprinted.has(field) && isFilled(field));
  const filledUnprintedFields = fields.filter(({ field }) => unprinted.has(field) && isFilled(field));
  // A counter affidavit's heading and opening name the deponent, and the impleadment application's affidavit names
  // its deponent from the added-party answer or register row, so that field is needed for those papers.
  const neededGroup = docType === 'counter_affidavit' || docType === 'other_party_application'
    ? new Set<keyof CaseDetailsValue>([...NEEDED, 'deponent']) : NEEDED;
  const groupFields = (isNeeded: boolean) => fields.filter(({ field }) => !unprinted.has(field)
    && (neededGroup.has(field) && needed.has(field)) === isNeeded && inGroup(field));
  const neededFields = groupFields(true);
  const laterFields = groupFields(false);
  const unprintedFields = fields.filter(({ field }) => unprinted.has(field) && inGroup(field));

  const renderLine = (field: keyof CaseDetailsValue, labelKey: string, hintKey: string) => {
    if (editing?.field === field) return renderField(field, labelKey, hintKey);
    const lineId = `${id}-${field}-line`;
    return (
      <div style={lineRowStyle} key={field}>
        <p id={lineId} style={lineStyle}>{`${t(labelKey)}: ${rawOf(field)}`}</p>
        <button
          type="button"
          style={changeButtonStyle}
          aria-describedby={lineId}
          onClick={() => beginChange(field)}
        >
          {t('stagesix_entry.change')}
        </button>
        {fromSet.has(field) ? (
          <span className="muted" style={tagStyle}>{t('my_details.from')}</span>
        ) : null}
        {dateNote(field)}
      </div>
    );
  };

  return (
    <section className="card" style={pageStyle} aria-labelledby={headingId}>
      <h2 className="section-title" style={headingStyle} id={headingId}>
        <Icon name="landmark" size={18} />
        {t('parties.case.heading')}
      </h2>
      <p className="muted" style={introStyle}>{t('parties.case.intro')}</p>

      {filledFields.map(({ field, labelKey, hintKey }) => renderLine(field, labelKey, hintKey))}

      {neededFields.length > 0 ? (
        <div role="group" aria-labelledby={neededHeadingId}>
          <h3 id={neededHeadingId} style={groupHeadingStyle}>{t('stagesix_entry.needed')}</h3>
          <div className="form-grid" style={{ alignItems: 'end' }}>
            {neededFields.map(({ field, labelKey, hintKey }) => renderField(field, labelKey, hintKey))}
          </div>
        </div>
      ) : null}

      {laterFields.length > 0 ? (
        <div role="group" aria-labelledby={laterHeadingId}>
          <h3 id={laterHeadingId} style={groupHeadingStyle}>{t('stagesix_entry.later')}</h3>
          <div className="form-grid" style={{ alignItems: 'end' }}>
            {laterFields.map(({ field, labelKey, hintKey }) => renderField(field, labelKey, hintKey))}
          </div>
        </div>
      ) : null}

      {unprintedFields.length > 0 || filledUnprintedFields.length > 0 ? (
        <div role="group" aria-labelledby={unprintedHeadingId}>
          <h3 id={unprintedHeadingId} style={groupHeadingStyle}>{t('stagesix_entry.unprinted')}</h3>
          {filledUnprintedFields.map(({ field, labelKey, hintKey }) => renderLine(field, labelKey, hintKey))}
          {unprintedFields.length > 0 ? (
            <div className="form-grid" style={{ alignItems: 'end' }}>
              {unprintedFields.map(({ field, labelKey, hintKey }) => renderField(field, labelKey, hintKey))}
            </div>
          ) : null}
        </div>
      ) : null}

      {offer ? (
        <div style={offerStyle} role="group" aria-labelledby={offerTextId}>
          <p id={offerTextId} className="muted" style={offerTextStyle}>{t('my_details.offer')}</p>
          <button type="button" style={offerButtonStyle} onClick={keepForNext}>{t('my_details.keep')}</button>
          <button type="button" style={offerButtonStyle} onClick={() => { setOfferClosed(true); }}>{t('my_details.not_now')}</button>
        </div>
      ) : null}

      {writ || held.current.earlier ? (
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
      ) : null}
    </section>
  );
};
