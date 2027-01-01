import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent, ReactNode } from 'react';
import { definitionFor } from '@arzi/core/buildDocument';
import type { PasteEntryProps } from '../../contract';
import type { PartyRole } from '@arzi/core/matter';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { usePhone } from '../entry/usePhone';
import { ImportEmbeddedContext } from './ImportPanel';
import { roleLabelKeyFor } from './PartySheet';
import { roleChoicesFor } from './roleAsk';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

// Design stage 6, decision 6.4: labels 15px at weight 600, body 17px, helper 14px, fields 44 px high.
const labelStyle: CSSProperties = { display: 'block', fontSize: '0.9375rem', fontWeight: 600, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '10px 12px',
  fontSize: '1.0625rem',
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

// Final design check, item 8: the note, the send button and any button handed in beside it (the Brief's "Read a
// document") stand in one column, 8 px between stacked buttons and 12 px between the note and the button.
const sendColumnStyle: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, marginTop: 4 };

const infoStyle: CSSProperties = { margin: '0 0 12px', fontSize: '1.0625rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 };

const staleStyle: CSSProperties = { margin: '0 0 12px', fontSize: '0.875rem', color: 'var(--danger)' };

const linkButtonStyle: CSSProperties = { minHeight: 44, padding: '6px 8px', fontSize: '0.9375rem', display: 'inline-flex', alignItems: 'center', gap: 6 };

const noteStyle: CSSProperties = { margin: '8px 0 0', fontSize: '0.875rem' };

const namesStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none' };

const nameButtonStyle: CSSProperties = { display: 'block', width: '100%', marginBottom: 6, textAlign: 'left' };

const orderFileStyle: CSSProperties = { margin: '8px 0 0' };

const orderHeadStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
  gap: 8, marginBottom: 4 };

const sendNoteStyle: CSSProperties = { margin: '0 0 4px', fontSize: '0.875rem' };

// The paste screen. Every value arrives as a prop and every action leaves as a prop, so the
// workspace alone decides what a review means. A missing party shows as an info line with Add a
// party and does not disable the review; the preview in hand must still match the text.
// A slot handed in under the order field (the Brief's one-line Hindi typing switch) stands between the order box and
// the bare facts, before every button of the card (review 24, Sol 3 and DeepSeek m1).
// orderBoxId: the id a note before the download brings the keyboard to.
type PasteEntryOwnProps = PasteEntryProps & { onAddParty?(): void; orderFile?: ReactNode; readingButton?: ReactNode;
  /** The paper's type: a notice is asked for no impugned order. */
  paper?: string;
  underOrder?: ReactNode; orderBoxId?: string;
  /** Adding a name with the role just pressed: the party is filed under that role, never silently as Other person. */
  onAddNameRole?(name: string, role: PartyRole): void;
  /** The header's next line already draws the one filled button: this card's send button stays plain beside it. */
  linePrimary?: boolean;
  /** The header's line button opens this same extraction sheet: the duplicate button is not drawn at all. */
  hideSend?: boolean };

// A register has a party to mask only when at least one party has a name; a blank row the advocate added but has not
// named yet counts for nothing, so the same Add a party line shows as for an empty register.
export const hasNamedParty = (parties: readonly { name: string }[]): boolean =>
  parties.some((party) => party.name.trim() !== '');

export const PasteEntry = ({ orderText, bareFacts, suggestedNames, registerHasParty, changedSinceSnapshot,
  stalePreview, onChange, onAddName, onAddNameRole, onSubmit, busy, onAddParty, orderFile, readingButton, underOrder,
  orderBoxId, paper, linePrimary, hideSend }: PasteEntryOwnProps) => {
  // The name the advocate pressed "Add ... to register" on: its roles are asked in place, and nothing is filed until
  // one is pressed. Only one name is asked about at a time.
  const [askingName, setAskingName] = useState<string | null>(null);
  const definition = paper === undefined ? null : definitionFor(paper);
  // A notice challenges no order, so its box asks for whatever document it rests on. A reply names the paper it answers.
  const notice = paper !== undefined && definitionFor(paper)?.family === 'notice';
  const reply = paper === 'replication' || paper === 'rejoinder';
  const counterReply = paper === 'writ_rejoinder_affidavit';
  const counterPetition = paper === 'counter_affidavit';
  const orderLabel = notice ? 'facts.notice_document'
    : counterReply ? 'facts.counter_affidavit_document'
    : counterPetition ? 'facts.petition_answered'
    : reply ? 'facts.reply_document' : 'facts.impugned_order';
  const intro = notice ? 'facts.paste_intro_notice'
    : counterReply ? 'facts.paste_intro_counter_affidavit'
    : counterPetition ? 'facts.paste_intro_petition'
    : reply ? 'facts.paste_intro_reply' : 'facts.paste_intro';
  const fieldId = useId();
  const orderRef = useRef<HTMLTextAreaElement | null>(null);
  const factsRef = useRef<HTMLTextAreaElement | null>(null);
  const fileHostRef = useRef<HTMLDivElement | null>(null);
  // Below 640 px (phone rules) the order box is three lines and grows with its text, and "Upload the order" opens the
  // phone's own file chooser directly instead of a panel with a second paste box (the phone query of entry.css).
  const phone = usePhone();
  // "Upload the order" sits inside the order box (final polish) and opens the file reader under it; the box itself
  // stays mounted either way, so nothing typed is lost. On a phone the press asks for the file chooser itself.
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pickRequest, setPickRequest] = useState(0);
  const orderId = orderBoxId ?? `${fieldId}-order`;
  const factsId = `${fieldId}-facts`;
  const hintId = `${fieldId}-hint`;
  const staleId = `${fieldId}-stale`;
  const uploadId = `${fieldId}-upload`;
  const noteId = `${fieldId}-nothing-sent`;
  const t = useT();

  // The order box grows with what is typed on a phone: three lines at first, then as tall as the words need.
  useEffect(() => {
    if (!phone) return;
    const box = orderRef.current;
    if (box === null) return;
    box.style.height = 'auto';
    // A real browser reports a height; jsdom (no layout) reports 0, and leaves the box to its rows.
    if (box.scrollHeight > 0) box.style.height = `${box.scrollHeight + 2}px`;
  }, [orderText, phone]);

  // A phone press on "Upload the order" opens the panel (for its notices and Keep question) and opens the file
  // chooser itself, once the panel's file input is in the page.
  useEffect(() => {
    if (pickRequest === 0 || !uploadOpen) return;
    const input = fileHostRef.current?.querySelector<HTMLInputElement>('input[type="file"]') ?? null;
    if (input !== null) input.click();
  }, [pickRequest, uploadOpen]);

  const uploadPress = (): void => {
    if (!phone) {
      setUploadOpen((open) => !open);
      return;
    }
    setUploadOpen(true);
    setPickRequest((request) => request + 1);
  };

  // A missing party is a step later in the rail (Parties), so it never holds the check on this step: the info line
  // offers Add a party while the advocate can read what will be sent.
  const canSend = !busy && !stalePreview;
  const describedBy = [noteId, registerHasParty ? null : hintId, stalePreview ? staleId : null].filter(Boolean).join(' ');

  return (
    <div className="card entry-flush-phone" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="copy" size={18} />
        {t(reply || counterPetition ? 'stagesix_entry.heading_reply' : 'stagesix_entry.heading')}
      </h2>
      <p className="muted" style={{ margin: '0 0 12px', fontSize: '1.0625rem' }}>{t(intro)}</p>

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
            {t(orderLabel)}
          </label>
          {orderFile === undefined ? null : (
            <button type="button" className="btn-quiet" style={linkButtonStyle} aria-expanded={uploadOpen}
              aria-controls={uploadId} onClick={uploadPress}>
              <Icon name="upload" size={16} />
              {t(notice ? 'facts.upload_document' : counterPetition ? 'facts.upload_petition' : 'polish_entry.upload_order')}
            </button>
          )}
        </div>
        <textarea
          id={orderId}
          ref={orderRef}
          className="paste-entry__order-box"
          style={controlStyle}
          rows={phone ? 3 : 8}
          value={orderText}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ orderText: event.target.value })}
        />
        <BoxDictation
          boxRef={orderRef}
          value={orderText}
          onChange={(next) => onChange({ orderText: next })}
          boxKey="paste:impugned_order"
          label={t(orderLabel)}
          tab="brief"
        />
        {uploadOpen && orderFile !== undefined ? (
          <div id={uploadId} ref={fileHostRef} style={orderFileStyle}>
            <ImportEmbeddedContext.Provider value={true}>{orderFile}</ImportEmbeddedContext.Provider>
          </div>
        ) : null}
      </div>

      {underOrder === undefined ? null : (
        <div style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 12px' }}>{underOrder}</div>
      )}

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
          {suggestedNames.map((name) => {
            const asking = askingName === name;
            const { choices } = roleChoicesFor(name, `${orderText}\n${bareFacts}`, definition,
              (role) => roleLabelKeyFor(role, definition ?? paper));
            const pick = (role: PartyRole): void => {
              setAskingName(null);
              if (onAddNameRole !== undefined) onAddNameRole(name, role);
              else onAddName(name);
            };
            return (
              <div key={name}>
                <button type="button" style={nameButtonStyle} aria-expanded={asking}
                  onClick={() => setAskingName(asking ? null : name)}>
                  {t('facts.add_name_to_register', { name })}
                </button>
                {!asking ? null : (
                  <div role="group" aria-label={t('parties.ask.name_role', { name })}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 8px' }}>
                    {choices.map((choice) => (
                      <button key={choice.role} type="button" className="btn-quiet" style={{ minHeight: 44, padding: '6px 10px' }}
                        onClick={() => pick(choice.role)}>
                        {t(choice.labelKey)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      ) : null}

      <div style={sendColumnStyle}>
        <p id={noteId} className="muted" style={sendNoteStyle}>{t('polish_entry.nothing_sent')}</p>
        {hideSend === true ? null : (
        <button
          type="button"
          className={linePrimary === true ? undefined : 'btn-primary'}
          onClick={onSubmit}
          disabled={!canSend}
          aria-describedby={describedBy === '' ? undefined : describedBy}
        >
          {t('polish_entry.check_sent')}
        </button>
        )}
        {readingButton === undefined ? null : readingButton}
      </div>

      {changedSinceSnapshot && !stalePreview ? (
        <p className="muted" style={noteStyle}>{t('facts.changed_since_preview')}</p>
      ) : null}
    </div>
  );
};
