import { useId, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { PaperSize } from '@arzi/core/types';
import { DEFAULT_TEMPLATE, PAPER_OPTIONS } from '@arzi/core/template';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import type { NewDraftFormProps } from '../../contract';
import { DocTypePicker } from '../doctype/DocTypePicker';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

// A whole-pixel line box, so every control this form holds is a whole number of pixels tall: a fraction left here
// moves everything below it, and a browser then scrolls a field below it a fraction past the top edge.
const labelStyle: CSSProperties = { display: 'block', fontSize: 13, lineHeight: '20px', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

// Every word comes from the catalogue; an English form without a `t` reads exactly as version 1 did.
const englishT: T = (key) => translate('en', key);

export const NewDraftForm = ({
  onCreate,
  defaultPaperSize = DEFAULT_TEMPLATE.defaultPaperSize,
  docTypeChoices = [],
  defaultDocType,
  t = englishT,
}: NewDraftFormProps) => {
  const fieldId = useId();
  const [title, setTitle] = useState('');
  const [paperSize, setPaperSize] = useState<PaperSize>(defaultPaperSize);
  const [error, setError] = useState<string | null>(null);
  // petition first: the definitions arrive in picker order and the first is what a new draft is until the advocate
  // says otherwise, so the common case is one click.
  const [docType, setDocType] = useState(() => defaultDocType ?? docTypeChoices[0]?.id);
  const chooseDocType = docTypeChoices.length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setError(t('drafts.form.title_required'));
      return;
    }
    // No picker means the version 1 form: the type key is absent rather than a guessed 'petition'.
    onCreate(docType === undefined ? { title: trimmed, paperSize } : { title: trimmed, paperSize, docType });
    setTitle('');
    setError(null);
  };

  return (
    <form onSubmit={handleSubmit} style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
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

      <fieldset style={{ ...fieldStyle, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>{t('drafts.form.paper_size')}</legend>
        {PAPER_OPTIONS.map((option) => (
          <div key={option.value} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
            <input
              id={`${fieldId}-${option.value}`}
              type="radio"
              name={`${fieldId}-paper`}
              value={option.value}
              checked={paperSize === option.value}
              onChange={() => setPaperSize(option.value)}
            />
            <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-${option.value}`}>
              {option.label}
            </label>
          </div>
        ))}
      </fieldset>

      {error !== null ? (
        <p role="alert" style={{ margin: '0 0 12px', fontSize: 13, color: '#a33' }}>
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        style={{
          boxSizing: 'border-box',
          width: '100%',
          padding: '10px 12px',
          fontSize: 16,
          cursor: 'pointer',
        }}
      >
        {t('drafts.form.create')}
      </button>
    </form>
  );
};
