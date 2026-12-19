import { useId, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { PaperSize } from '@arzi/core/types';
import type { DocTypeId } from '@arzi/core/doctype';
import { DEFAULT_TEMPLATE, PAPER_OPTIONS } from '@arzi/core/template';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import type { NewDraftFormProps } from '../../contract';
import { DocTypePicker } from '../doctype/DocTypePicker';
import { Icon } from '../../ui/Icon';
import './home.css';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

// A whole-pixel line box, so every control this form holds is a whole number of pixels tall: a fraction left here
// moves everything below it, and a browser then scrolls a field below it a fraction past the top edge.
const labelStyle: CSSProperties = { display: 'block', fontSize: 14, lineHeight: '20px', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

// The radio of a 56 px row (item 11): the whole row is the label, so a thumb anywhere on it chooses the row.
const choiceRowStyle: CSSProperties = { lineHeight: '20px', minHeight: 56 };

// One option of a short radio group (a paper, a draft language): a 44 px target with its word beside the radio.
const optionRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };
const optionLabelStyle: CSSProperties = { ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 };

// Every word comes from the catalogue; an English form without a `t` reads exactly as version 1 did. The parameters
// travel too, so a sentence with the set's name and its size is filled in on the default reader as well.
const englishT: T = (key, params) => translate('en', key, params);

type TypeChoice = 'petition' | 'stay' | 'other';

// The id the draft gets for a first choice: the two named types keep their own ids ('petition' is the writ petition,
// 'stay' the stay application); any other type is offered under "Other document types" and travels as its own id.
const choiceFor = (docType: DocTypeId | undefined, offered: readonly string[]): TypeChoice => {
  if (docType === 'petition' && offered.includes('petition')) return 'petition';
  if (docType === 'stay' && offered.includes('stay')) return 'stay';
  return 'other';
};

// defaultDraftLanguage is the advocate's stored drafting language (Settings > Language). The form starts on it and
// keeps following it until the advocate picks a language for this draft; that pick overrides the stored one.
export type NewDraftFormOwnProps = NewDraftFormProps & { defaultDraftLanguage?: 'en' | 'hi' };

export const NewDraftForm = ({
  onCreate,
  defaultPaperSize = DEFAULT_TEMPLATE.defaultPaperSize,
  docTypeChoices = [],
  defaultDocType,
  setPaperFor,
  defaultDraftLanguage = 'en',
  t = englishT,
}: NewDraftFormOwnProps) => {
  const fieldId = useId();
  const [title, setTitle] = useState('');
  // The paper the advocate picked, if they picked one: it wins over the paper of the set, and over the standard one.
  const [ownPaper, setOwnPaper] = useState<PaperSize | null>(null);
  const [error, setError] = useState<string | null>(null);
  // petition first: the definitions arrive in picker order and the first is what a new draft is until the advocate
  // says otherwise, so the common case is one click.
  const [docType, setDocType] = useState<DocTypeId | undefined>(() => defaultDocType ?? docTypeChoices[0]?.id);
  const chooseDocType = docTypeChoices.length > 0;
  // Item 11: "Writ petition" and "Stay application only" are the two common starts; every other type sits behind
  // "Other document types", which opens the picker of all the definitions.
  const offered = docTypeChoices.map((choice) => choice.id);
  const hasPetition = offered.includes('petition');
  const hasStay = offered.includes('stay');
  const otherChoices = docTypeChoices.filter((choice) => choice.id !== 'petition' && choice.id !== 'stay');
  const hasOther = otherChoices.length > 0;
  // A form whose definitions hold neither of the two named types has only the picker, as before (decision 17).
  const offerChoices = chooseDocType && (hasPetition || hasStay);
  const [typeChoice, setTypeChoice] = useState<TypeChoice>(() => choiceFor(defaultDocType ?? docTypeChoices[0]?.id, offered));
  // Item 11: the language the new draft is written in is chosen here, in sight, before the draft exists. Until the
  // advocate picks one it is the saved drafting language, so a Hindi default is never silently overridden.
  const [ownLanguage, setOwnLanguage] = useState<'en' | 'hi' | null>(null);
  const draftLanguage = ownLanguage ?? defaultDraftLanguage;

  const pickType = (choice: TypeChoice): void => {
    setTypeChoice(choice);
    if (choice === 'petition') {
      setDocType('petition');
      return;
    }
    if (choice === 'stay') {
      setDocType('stay');
      return;
    }
    // "Other document types": open the picker on the first of the other types, or keep the one already chosen.
    const current = docType === undefined ? undefined : docTypeChoices.find((option) => option.id === docType);
    if (current === undefined || current.id === 'petition' || current.id === 'stay') {
      setDocType(otherChoices[0]?.id ?? docTypeChoices[0]?.id);
    }
  };

  // The paper the default set of the chosen type prints on, asked again on every change of the type. Until the
  // advocate picks a paper this is the paper the control shows; a set that prints on its own size has no radio here.
  const setPaper = setPaperFor === undefined ? null : setPaperFor(docType);
  const setSize = setPaper?.paper?.size;
  const setNamed = setSize === undefined || setSize === 'custom' ? null : setSize;
  const setOwnSize = setPaper?.paper !== undefined && setSize === 'custom' ? setPaper.paper : null;
  // No radio can stand for a set's own size, so none is shown as chosen until the advocate picks one.
  const shownPaper: PaperSize | null = ownPaper ?? setNamed ?? (setOwnSize === null ? defaultPaperSize : null);
  // What the draft is made on: the pick, else the set's named paper, else the standard paper (a set's own size is
  // carried by the copy of the set itself, so the draft's meta keeps the paper it was handed).
  const paperSize: PaperSize = ownPaper ?? setNamed ?? defaultPaperSize;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setError(t('drafts.form.title_required'));
      return;
    }
    // No picker means the version 1 form: the type key is absent rather than a guessed 'petition'. ownPaper travels
    // only when the advocate chose a paper, so a draft on its set's paper is not given a paper it does not own.
    const picked = ownPaper === null ? {} : { ownPaper };
    onCreate(docType === undefined
      ? { title: trimmed, paperSize, draftLanguage, ...picked }
      : { title: trimmed, paperSize, docType, draftLanguage, ...picked });
    setTitle('');
    setError(null);
    // The next draft starts again on the saved default, not on this draft's override.
    setOwnLanguage(null);
  };

  const typeRows: readonly { id: TypeChoice; labelKey: string }[] = [
    ...(hasPetition ? [{ id: 'petition' as const, labelKey: 'stagesix_home.type.petition' }] : []),
    ...(hasStay ? [{ id: 'stay' as const, labelKey: 'stagesix_home.type.stay' }] : []),
    ...(hasOther ? [{ id: 'other' as const, labelKey: 'stagesix_home.type.other' }] : []),
  ];

  // Twenty pixels below the form: the view switch that follows it sits against the Create and open draft button
  // otherwise. It carries no card of its own: inside a Fold the card would be a card within a card, so the form is
  // only the fields.
  return (
    <form className="form-grid" onSubmit={handleSubmit} style={{ boxSizing: 'border-box', maxWidth: '100%', marginBottom: 20, padding: 0 }}>
      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-title`}>
          {t('drafts.form.title')}
        </label>
        <input
          id={`${fieldId}-title`}
          style={controlStyle}
          type="text"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error !== null) setError(null);
          }}
        />
      </div>

      {offerChoices ? (
        <fieldset style={{ ...fieldStyle, border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
          <legend style={{ ...labelStyle, padding: 0 }}>{t('doctype.label')}</legend>
          <div className="draft-choice-list">
            {typeRows.map((row) => (
              <label key={row.id} className="draft-choice-row" style={choiceRowStyle} htmlFor={`${fieldId}-type-${row.id}`}>
                <input
                  id={`${fieldId}-type-${row.id}`}
                  type="radio"
                  name={`${fieldId}-type`}
                  value={row.id}
                  checked={typeChoice === row.id}
                  onChange={() => pickType(row.id)}
                />
                <span>{t(row.labelKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {chooseDocType && (!offerChoices || typeChoice === 'other') ? (
        // "Other document types" opens the picker over the definitions that are not the two named rows above; a form
        // that offers neither of those two rows shows the picker alone, as it did before.
        // lineHeight again: the picker's own label inherits it, so the picker is a whole number of pixels tall too.
        <div style={{ ...fieldStyle, lineHeight: '20px' }}>
          <DocTypePicker t={t} choices={offerChoices ? otherChoices : docTypeChoices} value={docType ?? ''} onChange={setDocType} />
        </div>
      ) : null}

      <fieldset style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', columnGap: 20, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>{t('drafts.form.paper_size')}</legend>
        {PAPER_OPTIONS.map((option) => (
          <div key={option.value} style={optionRowStyle}>
            <input
              id={`${fieldId}-${option.value}`}
              type="radio"
              name={`${fieldId}-paper`}
              value={option.value}
              checked={shownPaper === option.value}
              onChange={() => setOwnPaper(option.value)}
            />
            <label style={optionLabelStyle} htmlFor={`${fieldId}-${option.value}`}>
              {option.label}
            </label>
          </div>
        ))}
        {setOwnSize !== null && setPaper !== null ? (
          // A set that prints on its own size is said in plain words, with that size: no paper of the list is its paper.
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '20px' }}>
            {t('drafts.form.set_custom_paper', {
              set: setPaper.setName,
              width: setOwnSize.widthMm,
              height: setOwnSize.heightMm,
            })}
          </p>
        ) : null}
      </fieldset>

      {/* Item 11: the language the draft is written in, chosen in sight before the button. English to begin with. */}
      <fieldset style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', columnGap: 20, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>{t('settings.draft_language')}</legend>
        {(['en', 'hi'] as const).map((lang) => (
          <div key={lang} style={optionRowStyle}>
            <input
              id={`${fieldId}-draft-lang-${lang}`}
              type="radio"
              name={`${fieldId}-draft-lang`}
              value={lang}
              checked={draftLanguage === lang}
              onChange={() => setOwnLanguage(lang)}
            />
            <label style={optionLabelStyle} htmlFor={`${fieldId}-draft-lang-${lang}`}>
              {t(lang === 'en' ? 'settings.lang.en' : 'settings.lang.hi')}
            </label>
          </div>
        ))}
      </fieldset>

      {error !== null ? (
        <p role="alert" className="span-all" style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--danger)' }}>
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        className="span-all btn-primary"
        style={{
          boxSizing: 'border-box',
          width: '100%',
          // The whole row on a phone; a button and not a bar on a wide screen.
          maxWidth: '22.5rem',
          padding: '10px 12px',
          fontSize: 16,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          cursor: 'pointer',
        }}
      >
        <Icon name="plus" size={18} />
        {t('stagesix_home.form.create')}
      </button>
    </form>
  );
};
