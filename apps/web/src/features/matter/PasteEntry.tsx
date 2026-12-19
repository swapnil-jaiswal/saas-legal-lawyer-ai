import { useId, useRef } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import type { PasteEntryProps } from '../../contract';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';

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

const infoStyle: CSSProperties = { margin: '0 0 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 };

const staleStyle: CSSProperties = { margin: '0 0 12px', fontSize: 13, color: 'var(--danger)' };

const linkButtonStyle: CSSProperties = { minHeight: 44, padding: '6px 8px', fontSize: 14, display: 'inline-flex', alignItems: 'center' };

const noteStyle: CSSProperties = { margin: '8px 0 0', fontSize: 13 };

const namesStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none' };

const nameButtonStyle: CSSProperties = { display: 'block', width: '100%', marginBottom: 6, textAlign: 'left' };

// The paste screen. Every value arrives as a prop and every action leaves as a prop, so the
// workspace alone decides what a review means. The review button is offered only when there is a
// party to name and the preview in hand still matches the text.
type PasteEntryOwnProps = PasteEntryProps & { onAddParty?(): void };

// A register has a party to mask only when at least one party has a name; a blank row the advocate added but has not
// named yet counts for nothing, so the review stays closed and the same reason shows as for an empty register.
export const hasNamedParty = (parties: readonly { name: string }[]): boolean =>
  parties.some((party) => party.name.trim() !== '');

export const PasteEntry = ({ orderText, bareFacts, suggestedNames, registerHasParty, changedSinceSnapshot,
  stalePreview, onChange, onAddName, onSubmit, busy, onAddParty }: PasteEntryOwnProps) => {
  const fieldId = useId();
  const factsRef = useRef<HTMLTextAreaElement | null>(null);
  const orderId = `${fieldId}-order`;
  const factsId = `${fieldId}-facts`;
  const hintId = `${fieldId}-hint`;
  const staleId = `${fieldId}-stale`;
  const t = useT();

  const canSend = registerHasParty && !busy && !stalePreview;
  const describedBy = [registerHasParty ? null : hintId, stalePreview ? staleId : null].filter(Boolean).join(' ');

  return (
    <div className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="copy" size={18} />
        {t('facts.paste_heading')}
      </h2>
      <p className="muted" style={{ margin: '0 0 12px' }}>{t('facts.paste_intro')}</p>

      {!registerHasParty ? (
        <div id={hintId} role="status" className="callout callout--info" style={infoStyle}>
          <span>{t('facts.need_party')}</span>
          <button type="button" className="btn-quiet" style={linkButtonStyle} onClick={() => onAddParty?.()}>
            {t('design_m.add_party')}
          </button>
        </div>
      ) : null}

      {stalePreview ? (
        <p id={staleId} role="status" style={staleStyle}>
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
          ref={factsRef}
          style={controlStyle}
          rows={6}
          value={bareFacts}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ bareFacts: event.target.value })}
        />
        <BoxDictation
          boxRef={factsRef}
          value={bareFacts}
          onChange={(next) => onChange({ bareFacts: next })}
          boxKey="paste:bare_facts"
          label={t('facts.bare_facts')}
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
          className="btn-primary"
          onClick={onSubmit}
          disabled={!canSend}
          aria-describedby={describedBy === '' ? undefined : describedBy}
        >
          {t('design_m.review_masked_text')}
        </button>
      </div>

      {changedSinceSnapshot && !stalePreview ? (
        <p className="muted" style={noteStyle}>{t('facts.changed_since_preview')}</p>
      ) : null}
    </div>
  );
};
