import { useId, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { PaperSize } from '@arzi/core/types';
import { DEFAULT_TEMPLATE, PAPER_OPTIONS } from '@arzi/core/template';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import type { NewDraftFormProps } from '../../contract';
import { DocTypePicker } from '../doctype/DocTypePicker';
import { Icon } from '../../ui/Icon';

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

// Every word comes from the catalogue; an English form without a `t` reads exactly as version 1 did. The parameters
// travel too, so a sentence with the set's name and its size is filled in on the default reader as well.
const englishT: T = (key, params) => translate('en', key, params);

export const NewDraftForm = ({
  onCreate,
  defaultPaperSize = DEFAULT_TEMPLATE.defaultPaperSize,
  docTypeChoices = [],
  defaultDocType,
  setPaperFor,
  t = englishT,
}: NewDraftFormProps) => {
  const fieldId = useId();
  const [title, setTitle] = useState('');
  // The paper the advocate picked, if they picked one: it wins over the paper of the set, and over the standard one.
  const [ownPaper, setOwnPaper] = useState<PaperSize | null>(null);
  const [error, setError] = useState<string | null>(null);
  // petition first: the definitions arrive in picker order and the first is what a new draft is until the advocate
  // says otherwise, so the common case is one click.
  const [docType, setDocType] = useState(() => defaultDocType ?? docTypeChoices[0]?.id);
  const chooseDocType = docTypeChoices.length > 0;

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
      ? { title: trimmed, paperSize, ...picked }
      : { title: trimmed, paperSize, docType, ...picked });
    setTitle('');
    setError(null);
  };

  // Twenty pixels below the form: the view switch that follows it sits against the Create draft button otherwise.
  // It carries no card of its own: inside a Fold the card would be a card within a card, so the form is only the fields.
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

      {chooseDocType ? (
        // lineHeight again: the picker's own label inherits it, so the picker is a whole number of pixels tall too.
        <div style={{ ...fieldStyle, lineHeight: '20px' }}>
          <DocTypePicker t={t} choices={docTypeChoices} value={docType ?? ''} onChange={setDocType} />
        </div>
      ) : null}

      <fieldset style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', columnGap: 20, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>{t('drafts.form.paper_size')}</legend>
        {PAPER_OPTIONS.map((option) => (
          <div key={option.value} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
            <input
              id={`${fieldId}-${option.value}`}
              type="radio"
              name={`${fieldId}-paper`}
              value={option.value}
              checked={shownPaper === option.value}
              onChange={() => setOwnPaper(option.value)}
            />
            <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-${option.value}`}>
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

      {error !== null ? (
        <p role="alert" className="span-all" style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--danger)' }}>
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        className="span-all"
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
        {t('drafts.form.create')}
      </button>
    </form>
  );
};
