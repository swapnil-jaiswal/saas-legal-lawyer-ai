import { useId, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { PaperSize } from '@arzi/core/types';
import { DEFAULT_TEMPLATE, PAPER_OPTIONS } from '@arzi/core/template';
import type { NewDraftFormProps } from '../../contract';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

export const NewDraftForm = ({ onCreate, defaultPaperSize = DEFAULT_TEMPLATE.defaultPaperSize }: NewDraftFormProps) => {
  const fieldId = useId();
  const [title, setTitle] = useState('');
  const [paperSize, setPaperSize] = useState<PaperSize>(defaultPaperSize);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setError('Enter a title before creating the draft.');
      return;
    }
    onCreate({ title: trimmed, paperSize });
    setTitle('');
    setError(null);
  };

  return (
    <form onSubmit={handleSubmit} style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-title`}>
          Title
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

      <fieldset style={{ ...fieldStyle, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>Paper size</legend>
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
        Create draft
      </button>
    </form>
  );
};
