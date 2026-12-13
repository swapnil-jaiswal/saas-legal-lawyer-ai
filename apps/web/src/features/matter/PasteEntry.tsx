import { useId } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import type { PasteEntryProps } from '../../contract';
import { useT } from '../../i18n/language';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '8px 10px',
  fontSize: 16,
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 };

const hintStyle: CSSProperties = { margin: '0 0 8px', fontSize: 13, color: '#a33' };

const noteStyle: CSSProperties = { margin: '8px 0 0', fontSize: 13, color: '#555' };

const namesStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none' };

const nameButtonStyle: CSSProperties = { display: 'block', width: '100%', marginBottom: 6, textAlign: 'left' };

// The paste screen. Every value arrives as a prop and every action leaves as a prop, so the
// workspace alone decides what a send or a refresh means. Send is offered only when there is a
// party to name and the preview in hand still matches the text.
export const PasteEntry = ({ orderText, bareFacts, suggestedNames, registerHasParty, changedSinceSnapshot,
  stalePreview, onChange, onAddName, onSubmit, onRefreshPreview, busy }: PasteEntryProps) => {
  const fieldId = useId();
  const orderId = `${fieldId}-order`;
  const factsId = `${fieldId}-facts`;
  const hintId = `${fieldId}-hint`;
  const staleId = `${fieldId}-stale`;
  const t = useT();

  const canSend = registerHasParty && !busy && !stalePreview;
  const describedBy = [registerHasParty ? null : hintId, stalePreview ? staleId : null].filter(Boolean).join(' ');

  return (
    <div style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
      <h2>{t('facts.paste_heading')}</h2>
      <p style={{ margin: '0 0 12px', color: '#555' }}>{t('facts.paste_intro')}</p>

      {!registerHasParty ? (
        <p id={hintId} role="status" style={hintStyle}>
          {t('facts.need_party')}
        </p>
      ) : null}

      {stalePreview ? (
        <p id={staleId} role="status" style={hintStyle}>
          {t('facts.stale_preview')}
        </p>
      ) : null}

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={orderId}>
          {t('facts.impugned_order')}
        </label>
        <textarea
          id={orderId}
          style={controlStyle}
          rows={8}
          value={orderText}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ orderText: event.target.value })}
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={factsId}>
          {t('facts.bare_facts')}
        </label>
        <textarea
          id={factsId}
          style={controlStyle}
          rows={6}
          value={bareFacts}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ bareFacts: event.target.value })}
        />
      </div>

      {suggestedNames.length > 0 ? (
        <fieldset style={namesStyle}>
          <legend style={labelStyle}>{t('facts.names_found')}</legend>
          {suggestedNames.map((name) => (
            <button key={name} type="button" style={nameButtonStyle} onClick={() => onAddName(name)}>
              {t('facts.add_name_to_register', { name })}
            </button>
          ))}
        </fieldset>
      ) : null}

      <div style={buttonRowStyle}>
        <button
          type="button"
          onClick={onRefreshPreview}
          disabled={busy}
          style={changedSinceSnapshot ? { borderColor: '#2a5a8f', fontWeight: 600 } : undefined}
        >
          {t('facts.refresh_preview')}
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSend}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          style={{ fontWeight: 600 }}
        >
          {t('facts.send')}
        </button>
      </div>

      {changedSinceSnapshot && !stalePreview ? (
        <p style={noteStyle}>{t('facts.changed_since_preview')}</p>
      ) : null}
    </div>
  );
};
