import { useId, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent, ReactNode } from 'react';
import type { PasteEntryProps } from '../../contract';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { ImportEmbeddedContext } from './ImportPanel';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

// Design stage 6, decision 6.4: labels 15px at weight 600, body 17px, helper 14px, fields 44 px high.
const labelStyle: CSSProperties = { display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '10px 12px',
  fontSize: 17,
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 };

const infoStyle: CSSProperties = { margin: '0 0 12px', fontSize: 17, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 };

const staleStyle: CSSProperties = { margin: '0 0 12px', fontSize: 14, color: 'var(--danger)' };

const linkButtonStyle: CSSProperties = { minHeight: 44, padding: '6px 8px', fontSize: 15, display: 'inline-flex', alignItems: 'center' };

const noteStyle: CSSProperties = { margin: '8px 0 0', fontSize: 14 };

const namesStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none' };

const nameButtonStyle: CSSProperties = { display: 'block', width: '100%', marginBottom: 6, textAlign: 'left' };

const orderFileStyle: CSSProperties = { margin: '8px 0 0' };

const orderHeadStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
  gap: 8, marginBottom: 4 };

const sendNoteStyle: CSSProperties = { margin: '4px 0 4px', fontSize: 14, flexBasis: '100%' };

// The paste screen. Every value arrives as a prop and every action leaves as a prop, so the
// workspace alone decides what a review means. The review button is offered only when there is a
// party to name and the preview in hand still matches the text.
type PasteEntryOwnProps = PasteEntryProps & { onAddParty?(): void; orderFile?: ReactNode };

// A register has a party to mask only when at least one party has a name; a blank row the advocate added but has not
// named yet counts for nothing, so the review stays closed and the same reason shows as for an empty register.
export const hasNamedParty = (parties: readonly { name: string }[]): boolean =>
  parties.some((party) => party.name.trim() !== '');

export const PasteEntry = ({ orderText, bareFacts, suggestedNames, registerHasParty, changedSinceSnapshot,
  stalePreview, onChange, onAddName, onSubmit, busy, onAddParty, orderFile }: PasteEntryOwnProps) => {
  const fieldId = useId();
  const orderRef = useRef<HTMLTextAreaElement | null>(null);
  const factsRef = useRef<HTMLTextAreaElement | null>(null);
  // "Upload the order" sits inside the order box (final polish) and opens the file reader under it; the box itself
  // stays mounted either way, so nothing typed is lost.
  const [uploadOpen, setUploadOpen] = useState(false);
  const orderId = `${fieldId}-order`;
  const factsId = `${fieldId}-facts`;
  const hintId = `${fieldId}-hint`;
  const staleId = `${fieldId}-stale`;
  const uploadId = `${fieldId}-upload`;
  const noteId = `${fieldId}-nothing-sent`;
  const t = useT();

  const canSend = registerHasParty && !busy && !stalePreview;
  const describedBy = [noteId, registerHasParty ? null : hintId, stalePreview ? staleId : null].filter(Boolean).join(' ');

  return (
    <div className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="copy" size={18} />
        {t('stagesix_entry.heading')}
      </h2>
      <p className="muted" style={{ margin: '0 0 12px', fontSize: 17 }}>{t('facts.paste_intro')}</p>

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
        <div style={orderHeadStyle}>
          <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={orderId}>
            {t('facts.impugned_order')}
          </label>
          {orderFile === undefined ? null : (
            <button type="button" className="btn-quiet" style={linkButtonStyle} aria-expanded={uploadOpen}
              aria-controls={uploadId} onClick={() => setUploadOpen((open) => !open)}>
              <Icon name="upload" size={16} />
              {t('polish_entry.upload_order')}
            </button>
          )}
        </div>
        <textarea
          id={orderId}
          ref={orderRef}
          style={controlStyle}
          rows={8}
          value={orderText}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ orderText: event.target.value })}
        />
        <BoxDictation
          boxRef={orderRef}
          value={orderText}
          onChange={(next) => onChange({ orderText: next })}
          boxKey="paste:impugned_order"
          label={t('facts.impugned_order')}
          tab="brief"
        />
        {uploadOpen && orderFile !== undefined ? (
          <div id={uploadId} style={orderFileStyle}>
            <ImportEmbeddedContext.Provider value={true}>{orderFile}</ImportEmbeddedContext.Provider>
          </div>
        ) : null}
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
          tab="brief"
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
        <p id={noteId} className="muted" style={sendNoteStyle}>{t('polish_entry.nothing_sent')}</p>
        <button
          type="button"
          className="btn-primary"
          onClick={onSubmit}
          disabled={!canSend}
          aria-describedby={describedBy === '' ? undefined : describedBy}
        >
          {t('polish_entry.check_sent')}
        </button>
      </div>

      {changedSinceSnapshot && !stalePreview ? (
        <p className="muted" style={noteStyle}>{t('facts.changed_since_preview')}</p>
      ) : null}
    </div>
  );
};
